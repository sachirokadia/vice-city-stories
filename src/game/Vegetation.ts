/**
 * Vegetation and street furniture: palms along the promenade and
 * avenues, trees and benches in the parks, beach umbrellas.
 * Everything repeated is an InstancedMesh.
 */
import * as THREE from 'three';
import type { QualitySettings } from './Quality';
import type { CityLayout } from './CityGenerator';
import { CITY_HALF, mulberry32 } from './CityGenerator';
import type { Track } from './Buildings';
import { GeometryBatch, composeMatrix } from './Merge';

function palmCrown(size: number, leaves: number, leaflets: number): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const light = new THREE.Color();
  for (let leaf = 0; leaf < leaves; leaf++) {
    const angle = leaf * 2.39996;
    const u = Math.cos(angle);
    const v = Math.sin(angle);
    const reach = size * (.78 + (leaf % 4) * .075);
    const rise = .44 + (leaf % 4) * .16;
    const arcY = (t: number) => rise * Math.sin(t * Math.PI) - .86 * t * t;
    const point = (t: number, side: number, lift: number, luminance: number) => {
      vertices.push(u * reach * t - v * side, arcY(Math.min(1, t)) + lift, v * reach * t + u * side);
      light.setRGB(.12, .235, .071).multiplyScalar(luminance);
      colors.push(light.r, light.g, light.b);
    };
    const start = vertices.length / 3;
    for (let step = 0; step <= 8; step++) {
      const t = step / 8;
      const width = leaflets ? .018 * (1 - t) + .003 : .23 * Math.sin(Math.PI * t ** .75) + .006;
      for (const side of [-1, 0, 1]) {
        point(t, side * width, -Math.abs(side) * width * .45, side === 0 ? 1.1 : .85);
      }
      if (step === 0) continue;
      const i = start + (step - 1) * 3;
      indices.push(i, i + 1, i + 3, i + 1, i + 4, i + 3, i + 1, i + 2, i + 4, i + 2, i + 5, i + 4);
    }
    for (let row = 0; row < leaflets; row++) {
      const t = .12 + .8 * row / leaflets;
      const span = reach * .20 * Math.sin(Math.PI * t ** .78);
      for (const side of [-1, 1]) {
        const first = vertices.length / 3;
        const curve = .075 * Math.sin(row + leaf * 2.3);
        const width = t < .72 ? .026 : .018;
        const tint = .78 + .34 * (.5 + .5 * Math.sin(row * 1.7 + leaf));
        point(t, 0, 0, tint * .84);
        point(t + .040, span * side * .46, -span * .11, tint);
        point(t + .055 + width, span * side * .4, -span * .21, tint * .78);
        point(t + .093 + curve * .22, span * side, -span * .43, tint * 1.08);
        indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function duneGrass(): THREE.BufferGeometry {
  const vertices: number[] = [];
  const indices: number[] = [];
  const colors: number[] = [];
  const rand = mulberry32(569);
  const root = new THREE.Color('#5e6635');
  const tip = new THREE.Color('#c5b477');
  for (let blade = 0; blade < 25; blade++) {
    const angle = blade * 2.39996;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const height = .16 + rand() * .37;
    const spread = .12 + rand() * .27;
    const base = vertices.length / 3;
    for (let step = 0; step <= 3; step++) {
      const t = step / 3;
      const reach = spread * (.26 + t * t);
      const width = .018 * (1 - .98 * t);
      const color = root.clone().lerp(tip, t * (.68 + rand() * .3));
      vertices.push(x * reach - z * width, t * height, z * reach + x * width);
      vertices.push(x * reach + z * width, t * height, z * reach - x * width);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
      if (!step) continue;
      const i = base + (step - 1) * 2;
      indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildVegetation(
  group: THREE.Group,
  layout: CityLayout,
  quality: QualitySettings,
  track: Track,
): void {
  const rand = mulberry32(777);
  const fineLeaves = quality.tier === 'high' || quality.tier === 'ultra' ? 15 : quality.tier === 'medium' ? 8 : 0;
  const frondMaterial = track(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: .84, side: THREE.DoubleSide,
  }));
  const dummy = new THREE.Object3D();
  const setInst = (inst: THREE.InstancedMesh, xf: THREE.Matrix4[]) => {
    xf.forEach((m, i) => inst.setMatrixAt(i, m));
    group.add(inst);
  };

  // --- Palms: promenade row + avenue rows (capped by quality) ---------
  // WS4: no two palms match now. Each palm gets its own height
  // (0.8–1.3x), a slight lean, a random yaw and — for a minority — a
  // short bushy variant. The trunk/leaf offsets are applied in the
  // palm's local space (after scale + lean), so the crown stays on
  // top of its own trunk.
  const palmBase: THREE.Matrix4[] = [];
  const shortPalmBase: THREE.Matrix4[] = [];
  const palmMatrix = (x: number, z: number, s: number): THREE.Matrix4 => {
    dummy.position.set(x, 0, z);
    // Lean up to ~4 degrees, yaw anywhere.
    dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  };
  for (let z = -CITY_HALF + 10; z < CITY_HALF; z += 14) {
    // Promenade palms run tallest (the beachfront row).
    palmBase.push(palmMatrix(134.5, z, 1.05 + rand() * 0.25));
  }
  const avenuePalms: THREE.Matrix4[] = [];
  for (const sx of layout.streetsX) {
    for (let z = -CITY_HALF + 20; z < CITY_HALF; z += 36) {
      // Keep the spawn plaza clear — a palm next to spawn hangs its
      // leaves straight over the opening camera shot.
      if (Math.hypot(sx + 8.6, z - 8) < 16) continue;
      avenuePalms.push(palmMatrix(sx + 8.6, z, 0.8 + rand() * 0.45));
    }
  }
  // Shuffle the avenue palms deterministically and take the budget.
  for (let i = avenuePalms.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [avenuePalms[i], avenuePalms[j]] = [avenuePalms[j], avenuePalms[i]];
  }
  const keptAvenue = avenuePalms.slice(0, Math.max(0, quality.palmCount));
  // One in five kept avenue palms is the short bushy variant.
  for (const m of keptAvenue) {
    (rand() < 0.2 ? shortPalmBase : palmBase).push(m);
  }
  const palmXf = palmBase;
  const up = (m: THREE.Matrix4, y: number): THREE.Matrix4 =>
    m.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0));
  // WS5 — crown-width variety: each palm's crown gets its own
  // horizontal spread (0.85–1.2x), so silhouettes differ even between
  // palms of the same height. A dedicated seeded RNG keeps the main
  // rand() sequence (and every other placement) untouched.
  const crownRand = mulberry32(20261123);
  const leafUp = (m: THREE.Matrix4, y: number): THREE.Matrix4 => {
    const w = 0.85 + crownRand() * 0.35;
    return up(m, y).multiply(new THREE.Matrix4().makeScale(w, 1, w));
  };

  if (palmXf.length > 0) {
    const trunkGeo = track(new THREE.CylinderGeometry(0.16, 0.24, 4.6, fineLeaves ? 11 : 7));
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x8a6f4d, roughness: 0.9 }));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmXf.length);
    palmXf.forEach((m, i) => trunks.setMatrixAt(i, up(m, 2.3)));
    trunks.castShadow = true;
    group.add(trunks);
    const leafGeo = track(palmCrown(2.5, fineLeaves ? 15 : 8, fineLeaves));
    const leaves = new THREE.InstancedMesh(leafGeo, frondMaterial, palmXf.length);
    palmXf.forEach((m, i) => leaves.setMatrixAt(i, leafUp(m, 4.57)));
    leaves.castShadow = true;
    group.add(leaves);
  }
  if (shortPalmBase.length > 0) {
    // Short bushy palms: squatter trunk, wider crown.
    const trunkGeo = track(new THREE.CylinderGeometry(0.14, 0.22, 3.0, fineLeaves ? 11 : 7));
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x7d6244, roughness: 0.9 }));
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, shortPalmBase.length);
    shortPalmBase.forEach((m, i) => trunks.setMatrixAt(i, up(m, 1.5)));
    trunks.castShadow = true;
    group.add(trunks);
    const leafGeo = track(palmCrown(2.3, fineLeaves ? 16 : 8, fineLeaves));
    const leaves = new THREE.InstancedMesh(leafGeo, frondMaterial, shortPalmBase.length);
    shortPalmBase.forEach((m, i) => leaves.setMatrixAt(i, leafUp(m, 2.98)));
    leaves.castShadow = true;
    group.add(leaves);
  }

  // --- Sidewalk shrubs: low planters along the avenues ----------------
  // One merged instanced set, placed on the sidewalk edge opposite the
  // palm rows so they never block a lane or a doorway. WS5: taller
  // and a lighter green, so they read as shrubs instead of dark
  // sidewalk stains.
  const shrubXf: THREE.Matrix4[] = [];
  for (const sx of layout.streetsX) {
    for (let z = -CITY_HALF + 26; z < CITY_HALF; z += 24) {
      if (Math.hypot(sx - 8.6, z - 8) < 14) continue; // spawn plaza clear
      dummy.position.set(sx - 8.6, 0.42, z);
      dummy.rotation.set(0, rand() * Math.PI, 0);
      dummy.scale.set(0.9 + rand() * 0.5, 0.7 + rand() * 0.3, 0.9 + rand() * 0.5);
      dummy.updateMatrix();
      shrubXf.push(dummy.matrix.clone());
    }
  }
  if (shrubXf.length > 0) {
    const shrubs = new THREE.InstancedMesh(
      track(new THREE.IcosahedronGeometry(0.9, 2)),
      track(new THREE.MeshStandardMaterial({ color: 0x4b6439, roughness: 0.95 })),
      shrubXf.length,
    );
    setInst(shrubs, shrubXf);
    shrubs.castShadow = true;
  }

  // --- Beach dune grass: thin tufts scattered across the sand ---------
  const grassXf: THREE.Matrix4[] = [];
  const duneRand = mulberry32(4242);
  for (let i = 0; i < 90; i++) {
    const x = layout.beachStartX + 2 + duneRand() * 48;
    const z = -CITY_HALF + 12 + duneRand() * (CITY_HALF * 2 - 24);
    dummy.position.set(x, .01, z);
    dummy.rotation.set((duneRand() - 0.5) * 0.5, duneRand() * Math.PI, (duneRand() - 0.5) * 0.5);
    dummy.scale.set(0.7 + duneRand() * 0.9, 0.8 + duneRand() * 0.9, 0.7 + duneRand() * 0.9);
    dummy.updateMatrix();
    grassXf.push(dummy.matrix.clone());
  }
  if (grassXf.length > 0) {
    const tufts = new THREE.InstancedMesh(
      track(duneGrass()),
      track(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 })),
      grassXf.length,
    );
    setInst(tufts, grassXf);
  }

  // --- Parks: grass, trees, benches ------------------------------------
  const grassMat = track(new THREE.MeshStandardMaterial({ color: 0x557341, roughness: 1 }));
  const pathBatch = new GeometryBatch();
  const pathGeo = track(new THREE.PlaneGeometry());
  const treeTrunkXf: THREE.Matrix4[] = [];
  const treeTopXf: THREE.Matrix4[] = [];
  const benchXf: THREE.Matrix4[] = [];
  for (const park of layout.parks) {
    const grass = new THREE.Mesh(
      track(new THREE.PlaneGeometry(park.maxX - park.minX, park.maxZ - park.minZ)),
      grassMat,
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(park.cx, 0.025, park.cz);
    grass.receiveShadow = true;
    group.add(grass);
    pathBatch.add(pathGeo, composeMatrix(park.cx, .039, park.cz, 0, park.maxX - park.minX, 2.8, 1, -Math.PI / 2));
    pathBatch.add(pathGeo, composeMatrix(park.cx, .041, park.cz, 0, 2.8, park.maxZ - park.minZ, 1, -Math.PI / 2));
    pathBatch.add(pathGeo, composeMatrix(park.cx, .043, park.cz, 0, 8, 8, 1, -Math.PI / 2));
    const prand = mulberry32(1000 + Math.floor(park.cx * 10 + park.cz));
    for (let i = 0; i < 9; i++) {
      const x = park.minX + 6 + prand() * (park.maxX - park.minX - 12);
      const z = park.minZ + 6 + prand() * (park.maxZ - park.minZ - 12);
      if (Math.abs(x - park.cx) < 3 || Math.abs(z - park.cz) < 3) continue;
      // WS4: park trees vary in size (0.85–1.2x) instead of clones.
      const ts = 0.85 + prand() * 0.35;
      dummy.position.set(x, 1.4 * ts, z);
      dummy.rotation.set(0, prand() * Math.PI * 2, 0);
      dummy.scale.set(ts, ts, ts);
      dummy.updateMatrix();
      treeTrunkXf.push(dummy.matrix.clone());
      dummy.position.set(x, 3.4 * ts, z);
      dummy.updateMatrix();
      treeTopXf.push(dummy.matrix.clone());
    }
    for (let i = 0; i < 4; i++) {
      dummy.position.set(park.cx - 8 + i * 5, 0.45, park.cz + 8);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      benchXf.push(dummy.matrix.clone());
    }
  }
  const paths = pathBatch.build();
  if (paths) {
    const mesh = new THREE.Mesh(track(paths), track(new THREE.MeshStandardMaterial({ color: 0xb3a68e, roughness: .94 })));
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  if (treeTrunkXf.length > 0) {
    const trunks = new THREE.InstancedMesh(
      track(new THREE.CylinderGeometry(0.2, 0.3, 2.8, 6)),
      track(new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.95 })),
      treeTrunkXf.length,
    );
    setInst(trunks, treeTrunkXf);
    trunks.castShadow = true;
    const tops = new THREE.InstancedMesh(
      track(new THREE.IcosahedronGeometry(2.2, 0)),
      track(new THREE.MeshStandardMaterial({ color: 0x3f8f3f, roughness: 0.9 })),
      treeTopXf.length,
    );
    setInst(tops, treeTopXf);
    tops.castShadow = true;
  }
  if (benchXf.length > 0) {
    const benches = new THREE.InstancedMesh(
      track(new THREE.BoxGeometry(2.2, 0.9, 0.7)),
      track(new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 })),
      benchXf.length,
    );
    setInst(benches, benchXf);
    benches.castShadow = true;
  }

  // --- Beach umbrellas (instanced, coloured canopies) -------------------
  const umbrellaCount = quality.tier === 'low' ? 8 : 16;
  const poleXf: THREE.Matrix4[] = [];
  const canopyXf: THREE.Matrix4[] = [];
  const colors = [0xab5f4f, 0x507e8d, 0xdebc7e, 0xd99784, 0x758b6d];
  for (let i = 0; i < umbrellaCount; i++) {
    const x = layout.beachStartX + 6 + rand() * 42;
    const z = -CITY_HALF + 20 + rand() * (CITY_HALF * 2 - 40);
    dummy.position.set(x, 1.1, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleXf.push(dummy.matrix.clone());
    dummy.position.set(x, 2.06, z);
    dummy.updateMatrix();
    canopyXf.push(dummy.matrix.clone());
  }
  if (poleXf.length > 0) {
    const poles = new THREE.InstancedMesh(
      track(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6)),
      track(new THREE.MeshStandardMaterial({ color: 0xe8e2d2, roughness: 0.7 })),
      poleXf.length,
    );
    setInst(poles, poleXf);
    const canopies = new THREE.InstancedMesh(
      track(new THREE.LatheGeometry([
        new THREE.Vector2(0, .68), new THREE.Vector2(.48, .63), new THREE.Vector2(1.2, .47),
        new THREE.Vector2(1.78, .21), new THREE.Vector2(1.86, .06), new THREE.Vector2(1.86, -.04),
      ], 32)),
      track(new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.88 })),
      canopyXf.length,
    );
    canopyXf.forEach((m, i) => {
      canopies.setMatrixAt(i, m);
      canopies.setColorAt(i, new THREE.Color(colors[i % colors.length]));
    });
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    canopies.castShadow = true;
    group.add(canopies);
  }
}
