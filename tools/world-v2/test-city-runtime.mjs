import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { loadGameModule, loadRuntimeWorld } from './load-runtime-world.mjs';

const { generateLayout, GARAGE_ENTRANCE, STORE_ENTRANCE } = await loadGameModule('CityGenerator');
const { COASTAL_BUILDINGS, OCEAN_DRIVE_ENTRY, OCEAN_DRIVE_PARKING } = await loadGameModule('CoastalDistrictLayout');
const { STORY_MISSIONS } = await loadGameModule('StoryDefinitions');
const { MISSION_DEFS } = await loadGameModule('MissionDefinitions');
const { COLLECTIBLE_DEFS } = await loadGameModule('Collectibles');
const { SPRINT_START, SPRINT_CHECKPOINTS } = await loadGameModule('Sprint');
const { RANGE_LINE, RANGE_RACK, RANGE_SIGN } = await loadGameModule('Range');
const { HARBOR_BOUNDS, HARBOR_BUILDINGS, HARBOR_CONNECTOR, HARBOR_ENTRY, HARBOR_PARKING, HARBOR_ROADS } =
  await loadGameModule('HarborLayout');
const { polygonPush } = await loadGameModule('FootprintCollision');
const { createVehicle } = await loadGameModule('Vehicle');
const { createInputState } = await loadGameModule('Input');
const layout = generateLayout();
const anchors = [
  ...STORY_MISSIONS.flatMap(m => [m.startMarker, ...m.objectives.map(s => s.target)]),
  ...MISSION_DEFS.flatMap(m => [m.startMarker, ...m.objectives.map(s => s.target)]),
  ...COLLECTIBLE_DEFS, SPRINT_START, ...SPRINT_CHECKPOINTS, RANGE_LINE, RANGE_RACK, RANGE_SIGN,
  GARAGE_ENTRANCE, STORE_ENTRANCE, OCEAN_DRIVE_ENTRY, OCEAN_DRIVE_PARKING, HARBOR_ENTRY, HARBOR_PARKING,
].filter(Boolean);
const unique = new Map(anchors.map(a => [`${a.x}, ${a.z}`, a]));
const results = [];
let plannedCollision;
for (const tier of ['low', 'high']) {
  const { scene, world, status } = await loadRuntimeWorld(tier);
  assert.deepEqual(status, { loaded: COASTAL_BUILDINGS.length, failed: 0, total: COASTAL_BUILDINGS.length });
  assert.equal(world.buildings.length, layout.plots.length + COASTAL_BUILDINGS.length + HARBOR_BUILDINGS.length + 6);
  const push = new Vector3();
  const blocks = (b, x, z, radius) => b.footprint ? polygonPush(b, x, z, radius, push)
    : x > b.minX - radius && x < b.maxX + radius && z > b.minZ - radius && z < b.maxZ + radius;
  for (const [name, { x, z }] of unique) {
    // The Beacon handoff circle intentionally overlaps its landmark's box.
    if (x === 0 && z === -165) {
      assert(world.buildings.every(b => x < b.minX || x > b.maxX || -162 < b.minZ || -162 > b.maxZ));
      continue;
    }
    const blocking = world.buildings.find(b => blocks(b, x, z, .58));
    assert(!blocking, `World location (${name}) intersects ${JSON.stringify(blocking)}`);
  }
  const architecture = world.group.getObjectByName('city-architecture');
  const harbor = world.group.getObjectByName('north-harbor');
  assert(harbor.children.length >= 10);
  for (const mesh of harbor.children) {
    assert(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  assert(world.buildings.some(b => blocks(b, 193, -325, .6)), 'Water beyond the harbor must block entry');
  assert(world.buildings.some(b => blocks(b, HARBOR_BOUNDS.minX - 1, -325, .6)), 'Harbor west boundary must block entry');
  const route = [...HARBOR_CONNECTOR, ...HARBOR_ROADS.find(r => r.osmId === 45715915).points.slice(1)];
  const car = createVehicle(scene, new Vector3(...[route[0][0], 0, route[0][1]]), Math.PI);
  const input = createInputState();
  for (const [x, z] of route.slice(1)) {
    for (let frame = 0; frame < 800; frame++) {
      const dx = x - car.position.x, dz = z - car.position.z;
      if (Math.hypot(dx, dz) < .19) break;
      car.heading = Math.atan2(dx, dz);
      car.setSpeed(6);
      car.update(1 / 60, input, world.buildings);
    }
    assert(Math.hypot(car.position.x - x, car.position.z - z) < .19, `Car blocked on harbor approach at ${x}, ${z}`);
  }
  assert(car.position.z < -245, 'The main road must reach the waterfront blocks');
  car.dispose();
  let triangles = 0;
  architecture.traverse(mesh => {
    if (!mesh.isInstancedMesh) return;
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count;
    assert(mesh.instanceMatrix.array.every(Number.isFinite));
  });
  const districts = new Set(layout.plots.map(p => p.district));
  assert.equal(districts.size, 5);
  for (const block of layout.blocks.filter(b => b.district !== 'park')) {
    assert([...layout.plots, ...COASTAL_BUILDINGS].some(p =>
      p.x >= block.minX && p.x <= block.maxX && p.z >= block.minZ && p.z <= block.maxZ),
      `No architecture on block ${block.cx}, ${block.cz}`);
  }
  if (plannedCollision) assert.deepEqual(world.buildings, plannedCollision);
  plannedCollision = world.buildings;
  results.push({ tier, buildings: layout.plots.length + COASTAL_BUILDINGS.length + HARBOR_BUILDINGS.length + 3,
    ordinaryBuildingTriangles: triangles, architectureBatches: architecture.children.length, accessibleAnchors: unique.size,
    connectedHarborRoad: true });
  world.dispose();
  assert.equal(scene.children.length, 0);
}
assert(results[0].ordinaryBuildingTriangles < results[1].ordinaryBuildingTriangles);
console.log(JSON.stringify({ blocks: layout.blocks.length, parks: layout.parks.length, results }, null, 2));
