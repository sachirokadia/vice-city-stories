import * as THREE from 'three';
import type { Track } from './Buildings';
import type { QualitySettings } from './Quality';

type Surface = 'asphalt' | 'pavers' | 'brick' | 'plaster' | 'concrete';

/** One texture set per world, shared by roads, building batches and the harbor. */
export function createWorldSurfaces(track: Track, quality: QualitySettings) {
  const loader = new THREE.TextureLoader();
  const cache = new Map<string, THREE.Texture>();
  const detail = quality.tier === 'high' || quality.tier === 'ultra';
  const texture = (file: string, colorSpace: string) => {
    const cached = cache.get(file);
    if (cached) return cached;
    const map = track(loader.load(`${import.meta.env?.BASE_URL ?? '/'}world-v2/surfaces/${file}`));
    map.colorSpace = colorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = detail ? 8 : 4;
    cache.set(file, map);
    return map;
  };

  return (material: THREE.MeshStandardMaterial, surface: Surface, tileMeters?: number) => {
    const colorFile = surface === 'asphalt' || surface === 'pavers' ? `${surface}.jpg` : `${surface}.webp`;
    material.map = texture(colorFile, THREE.SRGBColorSpace);
    if (detail) {
      material.normalMap = texture(`${surface}-normal.webp`, THREE.NoColorSpace);
      material.roughnessMap = texture(`${surface}-roughness.webp`, THREE.NoColorSpace);
      const normalStrength = surface === 'plaster' ? .35 : .56;
      material.normalScale.setScalar(normalStrength);
    }
    if (!tileMeters) return material;

    // Instanced walls use the same metre scale even when their components have
    // different dimensions. Choosing a single projection also costs one sample
    // per map, including on the lighter tier.
    material.userData.surfaceTileMeters = tileMeters;
    material.onBeforeCompile = shader => {
      shader.uniforms.surfaceTileMeters = { value: tileMeters };
      shader.vertexShader = 'uniform float surfaceTileMeters;\n' + shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vec4 surfacePoint = vec4(position, 1.0);
        vec3 surfaceAxis = normal;
        #ifdef USE_INSTANCING
          surfacePoint = instanceMatrix * surfacePoint;
          surfaceAxis = mat3(instanceMatrix) * surfaceAxis;
        #endif
        vec3 surfaceWorld = (modelMatrix * surfacePoint).xyz / surfaceTileMeters;
        vec3 axis = abs(mat3(modelMatrix) * surfaceAxis);
        vec2 metricUv = axis.y > max(axis.x, axis.z) ? vec2(surfaceWorld.x, -surfaceWorld.z)
          : axis.x > axis.z ? surfaceWorld.zy : surfaceWorld.xy;
        #ifdef USE_MAP
          vMapUv = metricUv;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = metricUv;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = metricUv;
        #endif`,
      );
    };
    return material;
  };
}

export type ApplyWorldSurface = ReturnType<typeof createWorldSurfaces>;
