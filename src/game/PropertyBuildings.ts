import * as THREE from 'three';
import { PROPERTIES, type Portfolio } from './PropertyMarket';

export function createPropertyBuildings(scene: THREE.Scene) {
  const district = new THREE.Group();
  const geometry = new THREE.BoxGeometry();
  const steel = new THREE.MeshStandardMaterial({ color: '#535d5d', roughness: .46, metalness: .35 });
  const timber = new THREE.MeshStandardMaterial({ color: '#997556', roughness: .86 });
  const concrete = new THREE.MeshStandardMaterial({ color: '#d3cbc0', roughness: .88 });
  const glazing = new THREE.MeshPhysicalMaterial({ color: '#536976', metalness: .22, roughness: .17, clearcoat: .9 });
  function box(parent: THREE.Group, material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  }
  const sites = PROPERTIES.map(site => {
    const roof = new THREE.Group();
    roof.name = site.name + ' rooftop';
    roof.position.set(site.x, site.height + .04, site.z);
    district.add(roof);
    const terrace = new THREE.Group(), studio = new THREE.Group();
    roof.add(terrace, studio);
    box(terrace, timber, 0, .12, 0, 8, .24, 10);
    for (const side of [-1, 1]) {
      box(terrace, steel, side * 3.92, 1.17, 0, .08, .08, 10);
      box(terrace, steel, 0, 1.17, side * 4.92, 8, .08, .08);
      for (let z = -4.9; z < 5; z += 1.96) box(terrace, steel, side * 3.92, .7, z, .06, .92, .06);
    }
    box(studio, glazing, 0, 1.64, 0, 5.6, 2.8, 6);
    box(studio, concrete, 0, 3.16, 0, 6.3, .26, 6.7);
    for (const side of [-1, 1]) {
      for (let z = -3; z <= 3; z += 1.5) box(studio, steel, side * 2.81, 1.64, z, .09, 2.82, .09);
      for (let x = -2.8; x <= 2.81; x += 1.4) box(studio, steel, x, 1.64, side * 3.01, .09, 2.82, .09);
    }
    return { id: site.id, terrace, studio };
  });
  scene.add(district);
  return {
    sync(deeds: Portfolio) {
      for (const site of sites) {
        const level = deeds[site.id]?.level ?? 0;
        site.terrace.visible = level >= 1;
        site.studio.visible = level >= 2;
      }
    },
    dispose() {
      district.removeFromParent();
      for (const resource of [geometry, steel, timber, concrete, glazing]) resource.dispose();
    },
  };
}
