import snapshot from './halifax-layout.json' with { type: 'json' };

export type GroundPoint = readonly [x: number, z: number];
const point = ([x, z]: number[]): GroundPoint => [x, z];

export const HARBOR_BOUNDS = snapshot.bounds;
export const HARBOR_JOIN_Z = -195;
export const HARBOR_SHORE = snapshot.shore.map(point);
export const HARBOR_BUILDINGS = snapshot.buildings.map(building => ({ ...building, ring: building.ring.map(point) }));
export const HARBOR_ROADS = snapshot.roads.map(road => ({ ...road, points: road.points.map(point) }));

export const HARBOR_LAND: GroundPoint[] = [
  [HARBOR_BOUNDS.minX, HARBOR_JOIN_Z], [188, HARBOR_JOIN_Z],
  ...HARBOR_SHORE, [HARBOR_BOUNDS.minX, HARBOR_BOUNDS.minZ],
];
export const HARBOR_CONNECTOR: GroundPoint[] = [
  [120, -186], [120, -192], [117, -196], [110, -201], point(snapshot.entry),
];
export const HARBOR_PARKING = { x: 104, z: -219, heading: Math.PI };
export const HARBOR_ENTRY = { x: 109, z: -218 };
