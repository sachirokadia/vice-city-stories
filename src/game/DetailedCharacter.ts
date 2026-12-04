import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { CharacterRig } from './Character';
import { disposeImportedModel } from './CoastalDistrict';

interface SharedActor { users: number; abort: AbortController; ready: Promise<THREE.Group> }
const actors = new Map<string, SharedActor>();
const standingHeights = new Map([
  ['kai', 1.85], ['june', 1.85], ['lena', 1.85], ['mira', 1.72],
]);

function acquire(id: string, standingHeight: number): { ready: Promise<THREE.Group>; release: () => void } {
  let entry = actors.get(id);
  if (!entry) {
    const abort = new AbortController();
    const ready = (async () => {
      const response = await fetch(`${import.meta.env?.BASE_URL ?? '/'}world-v2/models/${id}-realism-v3.glb`, { signal: abort.signal });
      if (!response.ok) throw new Error(`Character download failed (${response.status})`);
      const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(await response.arrayBuffer(), '');
      // Box3's traversal alone does not refresh the inverse bind matrices.
      // Measure the deformed vertices after updating the entire skeleton.
      scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(scene, true);
      const height = bounds.max.y - bounds.min.y;
      if (!Number.isFinite(height) || height <= 0) {
        disposeImportedModel(scene);
        throw new Error('Invalid standing bounds in the character model');
      }
      const scale = standingHeight / height;
      scene.scale.multiplyScalar(scale);
      scene.position.y = (scene.position.y - bounds.min.y) * scale;
      return scene;
    })();
    entry = { users: 0, abort, ready }; actors.set(id, entry);
  }
  const current = entry; current.users++;
  let released = false;
  return { ready: current.ready, release: () => {
    if (released) return; released = true; current.users--;
    if (current.users) return;
    if (actors.get(id) === current) actors.delete(id);
    current.abort.abort();
    void current.ready.then(disposeImportedModel, () => {});
  } };
}

/** Drive the delivered MakeHuman skeleton from the existing game's gait and surrender poses. */
export function installDetailedCharacter(parent: THREE.Group, rig: CharacterRig, id: string) {
  const originals: THREE.Mesh[] = [];
  parent.traverse(object => { if (object instanceof THREE.Mesh) originals.push(object); });
  let model: THREE.Object3D | undefined, disposed = false;
  let standingY = 0;
  type ClothingColors = { jacket: number; trousers: number; shoes: number };
  const clothes = new Map<keyof ClothingColors, { material: THREE.MeshStandardMaterial; original: THREE.Color }>();
  const slotsByName = new Map<string, keyof ClothingColors>([
    ['Tailored_Jacket', 'jacket'], ['Denim_Trousers', 'trousers'], ['shoes04', 'shoes'],
  ]);
  let clothingColors: ClothingColors | undefined;
  const bindings: Array<{ bone: THREE.Bone; pose: THREE.Group; rest: THREE.Quaternion }> = [];
  const height = standingHeights.get(id);
  const lease = height === undefined ? undefined : acquire(id, height);
  const syncClothing = () => {
    for (const [slot, { material, original }] of clothes) {
      if (clothingColors) material.color.setHex(clothingColors[slot]);
      else material.color.copy(original);
    }
  };
  const ready = (async () => {
    if (!lease) return;
    try {
      const source = await lease.ready;
      if (disposed) return;
      model = clone(source);
      model.name = `detailed-actor-${id}`;
      standingY = model.position.y;
      const slots: Array<[string, THREE.Group]> = [
        ['spine01', rig.torso], ['head', rig.head],
        ['upperleg01.L', rig.legL], ['upperleg01.R', rig.legR],
        ['lowerleg01.L', rig.kneeL], ['lowerleg01.R', rig.kneeR],
        ['upperarm01.L', rig.armL], ['upperarm01.R', rig.armR],
        ['lowerarm01.L', rig.elbowL], ['lowerarm01.R', rig.elbowR],
      ];
      for (const [name, pose] of slots) {
        const bone = model.getObjectByName(name) ?? model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
        if (bone instanceof THREE.Bone) bindings.push({ bone, pose, rest: bone.quaternion.clone() });
      }
      model.traverse(object => {
        if (!(object instanceof THREE.Mesh)) return;
        object.castShadow = true;
        object.receiveShadow = true;
        const slot = slotsByName.get(object.name);
        if (id !== 'mira' || !slot || !(object.material instanceof THREE.MeshStandardMaterial)) return;
        const material = object.material.clone();
        object.material = material;
        clothes.set(slot, { material, original: material.color.clone() });
      });
      syncClothing();
      parent.add(model);
      parent.userData.detailedActor = id;
      originals.forEach(mesh => { mesh.visible = false; });
    } catch (error) {
      if (!disposed) console.warn(`[vcs] Detailed ${id} could not load; preserving the animated original.`, error);
    }
  })();
  return { ready,
    setClothingColors: (value?: ClothingColors) => { clothingColors = value; syncClothing(); },
    update: () => {
      if (!model) return;
      model.position.y = standingY + rig.body.position.y;
      bindings.forEach(({ bone, pose, rest }) => bone.quaternion.copy(rest).multiply(pose.quaternion));
    }, dispose: () => {
      if (disposed) return; disposed = true;
      if (model) {
        model.removeFromParent();
        model.traverse(object => { if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose(); });
      }
      clothes.forEach(({ material }) => material.dispose());
      clothes.clear();
      lease?.release();
    } };
}
