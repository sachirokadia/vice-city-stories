import type { Vector3 } from 'three';
import type { GroundPoint } from './HarborLayout';
import type { BuildingBox } from './World';

export function polygonFootprint(ring: readonly GroundPoint[], maxY: number): BuildingBox {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of ring) {
    minX = Math.min(minX, x);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, minZ, maxX, maxZ, maxY, footprint: ring };
}

/** Resolve a circle against a concave footprint. The box rejects distant objects first. */
export function polygonPush(box: BuildingBox, x: number, z: number, radius: number, out: Vector3): boolean {
  const ring = box.footprint;
  if (!ring || x < box.minX - radius || x > box.maxX + radius ||
      z < box.minZ - radius || z > box.maxZ + radius) return false;
  let inside = false;
  let nearestSq = Infinity;
  let nearestX = 0, nearestZ = 0, normalX = 0, normalZ = 0;
  let signedArea = 0;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
    signedArea += ax * bz - bx * az;
    const sx = bx - ax, sz = bz - az;
    const lengthSq = sx * sx + sz * sz;
    if (lengthSq === 0) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * sx + (z - az) * sz) / lengthSq));
    const dx = x - ax - t * sx, dz = z - az - t * sz;
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq >= nearestSq) continue;
    nearestSq = distanceSq;
    nearestX = dx; nearestZ = dz;
    const length = Math.sqrt(lengthSq);
    normalX = sz / length; normalZ = -sx / length;
  }
  if (!inside && nearestSq >= radius * radius) return false;
  const distance = Math.sqrt(nearestSq);
  if (distance < 1e-6) {
    const sign = signedArea >= 0 ? 1 : -1;
    out.set(normalX * radius * sign, 0, normalZ * radius * sign);
  } else {
    const scale = (inside ? -radius : radius) / distance - 1;
    out.set(nearestX * scale, 0, nearestZ * scale);
  }
  return true;
}
