import * as THREE from 'three';
import type { Track } from './Buildings';
import { polygonFootprint, polygonPush } from './FootprintCollision';
import { HARBOR_BOUNDS, HARBOR_BUILDINGS, HARBOR_CONNECTOR, HARBOR_JOIN_Z, HARBOR_LAND, HARBOR_ROADS, HARBOR_SHORE } from './HarborLayout';
import type { GroundPoint } from './HarborLayout';
import { composeMatrix, GeometryBatch } from './Merge';
import type { QualitySettings } from './Quality';
import type { BuildingBox } from './World';
import type { ApplyWorldSurface } from './WorldSurfaces';
import { bindWaterSky, waterMaterial } from './WaterSurface';

const WALL_COLORS = [0xb59477, 0xa16f5c, 0xc6b69c, 0x96a5a0, 0xa1a2a2];

function flatPolygon(ring: readonly GroundPoint[]): THREE.ShapeGeometry {
  const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
  shape.closePath();
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
}

/** Draw the snapshotted map and return its building and shore colliders in world metres. */
export function buildHarbor(
  parent: THREE.Group, quality: QualitySettings, track: Track, applySurface: ApplyWorldSurface,
  waterClock: { value: number },
): BuildingBox[] {
  const group = new THREE.Group();
  group.name = 'north-harbor';
  parent.add(group);
  const geo = track(new THREE.BoxGeometry());
  const disc = track(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2));
  const mat = (color: number, roughness = .92) => track(new THREE.MeshStandardMaterial({ color, roughness }));
  const paving = applySurface(mat(0xc5bfb0, .96), 'pavers', 2.4);
  const asphalt = applySurface(mat(0xc3c3be, .96), 'asphalt');
  const sea = new THREE.Mesh(track(new THREE.PlaneGeometry(1140, 765, 52, 36)), track(waterMaterial(waterClock)));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(265, -.42, -577.5);
  sea.name = 'harbor-water';
  bindWaterSky(sea);
  group.add(sea);
  const land = new THREE.Mesh(track(flatPolygon(HARBOR_LAND)), applySurface(mat(0xaba999), 'concrete', 4));
  land.position.y = .023;
  land.receiveShadow = true;
  group.add(land);

  const batches = new Map<THREE.MeshStandardMaterial, GeometryBatch>();
  const add = (material: THREE.MeshStandardMaterial, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) => {
    let batch = batches.get(material);
    if (!batch) { batch = new GeometryBatch(); batches.set(material, batch); }
    batch.add(geometry, matrix);
  };
  const box = (material: THREE.MeshStandardMaterial, x: number, y: number, z: number, angle: number,
    w: number, h: number, d: number,
  ) => add(material, geo, composeMatrix(x, y, z, angle, w, h, d));
  const segment = (material: THREE.MeshStandardMaterial, a: GroundPoint, b: GroundPoint, y: number, width: number, height: number) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < .02) return;
    box(material, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.atan2(-dz, dx), len, height, width);
  };
  const route = (points: readonly GroundPoint[], surface: THREE.MeshStandardMaterial, y: number, width: number) => {
    for (let i = 1; i < points.length; i++) segment(surface, points[i - 1], points[i], y - .008, width, .016);
    for (const [x, z] of points) add(surface, disc, composeMatrix(x, y, z, 0, width / 2, 1, width / 2));
  };
  for (const road of HARBOR_ROADS) {
    if (road.drivable) {
      route(road.points, paving, .053, road.width + 2);
      route(road.points, asphalt, .074, road.width);
    } else route(road.points, paving, .053, road.width);
  }
  route(HARBOR_CONNECTOR, paving, .053, 11);
  route(HARBOR_CONNECTOR, asphalt, .074, 8);
  const lanePaint = mat(0xbca778);
  for (const { width, points } of HARBOR_ROADS) {
    if (width < 7) continue;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const angle = Math.atan2(-dz, dx);
      for (let meters = 5; meters < length - 4; meters += 10) {
        box(lanePaint, a[0] + dx * meters / length, .079, a[1] + dz * meters / length, angle, 2.4, .005, .12);
      }
    }
  }

  const seawall = mat(0x747a73);
  const steel = mat(0x52605b, .63);
  for (let i = 1; i < HARBOR_SHORE.length; i++) {
    const a = HARBOR_SHORE[i - 1], b = HARBOR_SHORE[i];
    segment(seawall, a, b, -.17, .31, .43);
    segment(steel, a, b, .89, .075, .09);
    const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3);
    for (let n = 0; n < count; n++) {
      box(steel, THREE.MathUtils.lerp(a[0], b[0], n / count), .45,
        THREE.MathUtils.lerp(a[1], b[1], n / count), 0, .065, .9, .065);
    }
  }
  const walls = WALL_COLORS.map((color, i) => i === 1 ? applySurface(mat(color), 'brick', 1.44)
    : applySurface(mat(color), 'plaster', 2));
  const roof = applySurface(mat(0x85857e), 'concrete', 3.2);
  const frame = applySurface(mat(0xc7ba9d), 'concrete', 2.4);
  const windowFrame = mat(0x343d3c, .44);
  const glass = track(new THREE.MeshPhysicalMaterial({
    color: 0x435964, roughness: .17, clearcoat: .8, clearcoatRoughness: .14, envMapIntensity: 1.25,
  }));
  const warm = track(new THREE.MeshPhysicalMaterial({
    color: 0x665e4f, roughness: .32, clearcoat: .55, emissive: 0x44301b, emissiveIntensity: .16,
  }));
  const details = quality.tier === 'high' || quality.tier === 'ultra';
  const identity = new THREE.Matrix4();
  const colliders: BuildingBox[] = [];
  for (const { osmId, height, ring } of HARBOR_BUILDINGS) {
    const wall = walls[osmId % walls.length];
    colliders.push(polygonFootprint(ring, height));
    const top = flatPolygon(ring).translate(0, height, 0);
    add(roof, top, identity);
    top.dispose();
    const floorCount = Math.max(1, Math.round(height / 3.3));
    const story = height / floorCount;
    const area = ring.reduce((sum, [x, z], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      return sum + x * bz - bx * z;
    }, 0);
    for (const [i, a] of ring.entries()) {
      const b = ring[(i + 1) % ring.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < .02) continue;
      const angle = Math.atan2(-dz, dx);
      const nx = dz / length * Math.sign(area), nz = -dx / length * Math.sign(area);
      const facade = (material: THREE.MeshStandardMaterial, along: number, y: number, inset: number, w: number, h: number, d: number) =>
        box(material, a[0] + dx / length * along + nx * inset, y,
          a[1] + dz / length * along + nz * inset, angle, w, h, d);
      if (length < 4) {
        facade(wall, length / 2, height / 2, -.12, length + .015, height, .24);
        continue;
      }
      const bays = Math.max(1, Math.round(length / (details ? 3.1 : 4.9)));
      const bay = length / bays;
      const pier = bay * .35;
      for (let level = 0; level < floorCount; level++) {
        const base = level * story;
        const sill = story * (level === 0 ? .18 : .27), topBand = story * .20;
        const windowHeight = story - sill - topBand;
        const mid = base + sill + windowHeight / 2;
        facade(level === 0 ? frame : wall, length / 2, base + sill / 2, -.12, length, sill, .24);
        facade(wall, length / 2, base + story - topBand / 2, -.12, length, topBand, .24);
        for (let j = 0; j <= bays; j++) {
          const end = j === 0 || j === bays;
          const along = j * bay + (j === 0 ? pier / 4 : j === bays ? -pier / 4 : 0);
          facade(wall, along, mid, -.12, end ? pier / 2 : pier, windowHeight, .24);
        }
        for (let j = 0; j < bays; j++) {
          const along = (j + .5) * bay;
          const width = bay - pier + .015;
          const pane = (osmId + level + j) % 9 === 0 ? warm : glass;
          facade(pane, along, mid, -.23, width, windowHeight, .052);
          if (!details) continue;
          facade(frame, along, base + sill, -.025, width + .14, .075, .22);
          for (const side of [-1, 1]) {
            facade(windowFrame, along + side * (width / 2 - .027), mid, -.183, .055, windowHeight, .05);
            facade(windowFrame, along, mid + side * (windowHeight / 2 - .027), -.183, width, .055, .05);
          }
          facade(windowFrame, along, mid, -.179, .045, windowHeight, .047);
          if (level === 0 || (osmId + i) % 3 === 0) {
            facade(windowFrame, along, mid + windowHeight * .16, -.179, width, .045, .047);
          }
        }
      }
      facade(frame, length / 2, height - .11, -.065, length, .22, .32);
    }
  }

  const lamp = track(new THREE.MeshStandardMaterial({ color: 0xffebc1, emissive: 0xffd596, emissiveIntensity: .65 }));
  const clear = new THREE.Vector3();
  for (const { name, width, points } of HARBOR_ROADS) {
    if (name !== 'Lower Water Street' && name !== 'Upper Water Street') continue;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const curbOffset = width / 2 + .65;
      for (let meters = 7; meters < length - 6; meters += 23) {
        const x = a[0] + (dx * meters + dz * curbOffset) / length;
        const z = a[1] + (dz * meters - dx * curbOffset) / length;
        if (colliders.some(b => polygonPush(b, x, z, .4, clear))) continue;
        box(steel, x, 2.16, z, 0, .10, 4.3, .10);
        box(steel, x, 4.27, z, 0, .23, .09, .36);
        box(lamp, x, 4.20, z, 0, .17, .08, .28);
      }
    }
  }

  for (const [material, batch] of batches) {
    const geometry = track(batch.build()!);
    if (material === asphalt) {
      const { position, uv } = geometry.attributes;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 4.8, -position.getZ(i) / 4.8);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = walls.includes(material) || material === roof || material === seawall;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  const { minX, maxX, minZ } = HARBOR_BOUNDS;
  const shorelineBarrier = polygonFootprint([[maxX, HARBOR_JOIN_Z], ...HARBOR_SHORE, [550, minZ], [550, HARBOR_JOIN_Z]], 1);
  return [...colliders, shorelineBarrier,
    { minX: -440, maxX: minX, minZ: minZ - 10, maxZ: HARBOR_JOIN_Z, maxY: 1 }];
}
