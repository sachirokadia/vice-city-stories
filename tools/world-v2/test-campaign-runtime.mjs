import assert from 'node:assert/strict';
import { Scene } from 'three';
import { loadGameModule } from './load-runtime-world.mjs';

const { createStoryCampaign } = await loadGameModule('StoryCampaign');
const { createDialogue } = await loadGameModule('Dialogue');
const { STORY_MISSIONS } = await loadGameModule('StoryDefinitions');
const { loadStoryProgress } = await loadGameModule('StoryProgress');
const { validateStoryCinematics } = await loadGameModule('StoryCinematics');
assert.deepEqual(validateStoryCinematics().errors, []);

const saved = new Map();
globalThis.window = { localStorage: {
  getItem: key => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, value),
} };
let now = 200;
Object.defineProperty(globalThis, 'performance', { value: { now: () => now } });

function createSession(chooseEnding) {
  const scene = new Scene();
  const activeEncounters = new Set();
  const enemies = id => Array.from({ length: 6 }, (_, i) => `${id}-${i}`);
  const tail = { x: 0, z: 0, travelled: 0 };
  let cash = 0;
  let selectedCar = 'velocity-gt';
  let restored = null;
  let campaign = createStoryCampaign(scene, {
    addCash: amount => { cash += amount; },
    getCash: () => cash,
    teleport: state => { restored = state; },
    setWanted: () => {},
    openDialogue: id => dialogue.start(id),
    openCinematic: () => false,
    combat: {
      getEncounterEnemyIds: enemies,
      activateEncounter: id => activeEncounters.add(id),
      deactivateEncounter: id => activeEncounters.delete(id),
      resetEncounter: () => {},
      setObjective: () => {},
      clearObjective: () => {},
      getObjectiveHealth: () => ({ health: 100, max: 100 }),
      resetObjective: () => {},
    },
    followVehicle: {
      reset: () => { tail.travelled = 0; },
      getState: () => tail,
      setVisible: () => {},
      start: () => {},
      stop: () => {},
      update: () => {},
    },
    grantVehicle: id => { selectedCar = id; return id; },
    grantOutfit: () => true,
    getSelectedVehicleId: () => selectedCar,
  });
  const dialogue = createDialogue({
    hasFlag: flag => campaign.hasFlag(flag),
    onEvent(event) {
      if (event.type === 'setFlag') campaign.setFlag(event.flag, event.value);
      if (event.type === 'completeObjective') campaign.onDialogueComplete(event.objectiveId);
    },
    onClose: () => {},
    onReport: () => {},
  });
  assert.deepEqual(dialogue.validateAll().errors, []);

  function talk() {
    assert(campaign.tryInteract(), 'The current dialogue must be reachable');
    if (dialogue.getState()?.dialogueId === 'silas-finale') {
      now += 200;
      assert.equal(dialogue.getState().canSkip, false);
      dialogue.skip();
      assert(dialogue.isOpen(), 'A skip must never bypass the ending choice');
    }
    for (let i = 0; dialogue.isOpen() && i < 25; i++) {
      now += 200;
      const state = dialogue.getState();
      if (state.choices) dialogue.choose(state.dialogueId === 'silas-finale' && chooseEnding === 'june' ? 1 : 0);
      else dialogue.advance();
    }
    assert.equal(dialogue.isOpen(), false);
  }

  return {
    campaign,
    get restored() { return restored; },
    playObjective() {
      const objective = campaign.getCurrentObjective();
      assert(objective);
      const driving = ['enterVehicle', 'follow', 'checkpoint', 'deliver'].includes(objective.type);
      const position = objective.type === 'follow'
        ? { x: tail.x + (objective.follow.minDist + objective.follow.maxDist) / 2, z: tail.z }
        : { ...objective.target };
      const ctx = {
        playerPos: position, vehiclePos: position, playerSpeed: 0, vehicleSpeed: 0,
        driving, vehicleHeading: 0, arrestState: 'none', camYaw: 0, wantedLevel: 0,
        wantedStatus: 'clear', avenueGreen: true, downed: false,
      };
      if (objective.vehicleId) assert.equal(selectedCar, objective.vehicleId);
      campaign.update(.016, ctx);
      if (objective.type === 'follow') {
        tail.travelled = objective.follow.routeLength;
        campaign.update(.016, ctx);
      }
      if (objective.type === 'dialogue') talk();
      if (objective.type === 'defeat' || objective.type === 'defend') {
        for (const encounter of objective.waves ?? [objective.encounterId]) {
          assert(activeEncounters.has(encounter));
          enemies(encounter).forEach(id => campaign.onEnemyDefeated(id, encounter));
          campaign.update(.016, ctx);
          if (campaign.getCurrentObjective() === objective && objective.type === 'defend') campaign.update(8, ctx);
        }
      }
      assert.notEqual(campaign.getCurrentObjective(), objective, `Objective ${objective.id} did not progress`);
    },
    dispose() {
      dialogue.dispose();
      campaign.dispose();
      assert.equal(scene.children.length, 0);
    },
  };
}

for (const ending of ['mara', 'june']) {
  saved.clear();
  let session = createSession(ending);
  for (const mission of STORY_MISSIONS) {
    assert.equal(session.campaign.getHudState().state, 'available');
    assert.equal(session.campaign.getHudState().missionId, mission.id);
    for (let i = 0; i < mission.objectives.length; i++) {
      session.playObjective();
      if (mission.id === 'story-first-light' && i === 3) {
        session.dispose();
        session = createSession(ending);
        assert(session.campaign.restoreSavedCheckpoint());
        assert.equal(session.campaign.getCurrentObjective().id, 'deliver');
        assert(session.restored.driving);
      }
    }
    assert.equal(session.campaign.getHudState().state, 'complete');
    if (mission.outroCinematicIds) {
      assert.equal(session.campaign.getHudState().outroCinematicId, mission.outroCinematicIds[ending]);
      session.dispose();
      session = createSession(ending);
      assert.equal(session.campaign.getHudState().state, 'complete', 'An unwatched finale must survive reload');
    }
    session.campaign.continueAfterComplete();
  }
  assert.equal(loadStoryProgress().ending, ending);
  assert.equal(Object.values(loadStoryProgress().missions).filter(mission => mission.completed).length, 10);
  assert.equal(session.campaign.getHudState().state, 'finished');
  session.dispose();
  const reloaded = createSession(ending);
  assert.equal(reloaded.campaign.getHudState().state, 'finished');
  assert.equal(reloaded.campaign.getHudState().marker, null);
  reloaded.dispose();
  console.log(`All ten missions, checkpoint resume, and the ${ending} ending passed.`);
}
