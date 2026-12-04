import * as THREE from 'three';
import type { QualitySettings } from './Quality';

// Measured from the brightest part of the bundled Poly Haven panorama.
export const SUN_DIRECTION = new THREE.Vector3(.555, .742, .377).normalize();

export interface LightingHandle {
  sun: THREE.DirectionalLight;
  ready: Promise<void>;
  setShadows: (enabled: boolean) => void;
  followShadowAnchor: (anchor: THREE.Vector3) => boolean;
  dispose: () => void;
}

export function createLighting(scene: THREE.Scene, quality: QualitySettings): LightingHandle {
  const group = new THREE.Group();
  group.name = 'lighting';
  scene.add(group);
  const haze = new THREE.Color('#b8c9d4');
  scene.background = haze.clone();
  scene.backgroundIntensity = 1.03;
  scene.environmentIntensity = .72;
  scene.fog = new THREE.Fog(haze, quality.fogNear, quality.fogFar);

  const skyGeometry = new THREE.SphereGeometry(600, 40, 24);
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: { skyMap: { value: null } },
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 skyDirection;
      uniform sampler2D skyMap;
      void main() {
        vec3 direction = normalize(skyDirection);
        vec2 uv = vec2(atan(direction.z, direction.x) * .15915494 + .5,
          asin(clamp(direction.y, -1.0, 1.0)) * .31830989 + .5);
        gl_FragColor = vec4(texture2D(skyMap, uv).rgb, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(skyGeometry, skyMaterial);
  dome.renderOrder = -100;
  dome.frustumCulled = false;
  dome.visible = false;
  group.add(dome);

  let disposed = false;
  const textures: THREE.Texture[] = [];
  const loader = new THREE.TextureLoader();
  const folder = `${import.meta.env?.BASE_URL ?? '/'}world-v2/surfaces/`;
  const load = async (file: string, assign: (texture: THREE.Texture) => void) => {
    try {
      const texture = await loader.loadAsync(folder + file);
      if (disposed) {
        texture.dispose();
        return;
      }
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      textures.push(texture);
      assign(texture);
    } catch (error) {
      if (!disposed) console.warn('[vcs] Daylight texture could not load.', error);
    }
  };

  // The photographed background keeps its resolution. The renderer filters
  // a separate small copy for paint and glass highlights.
  const ready = Promise.all([
    load('daylight.webp', texture => {
      skyMaterial.uniforms.skyMap.value = texture;
      scene.userData.daylightSky = texture;
      dome.visible = true;
    }),
    load('daylight-reflections.webp', texture => {
      texture.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = texture;
    }),
  ]).then(() => {});
  const hemi = new THREE.HemisphereLight('#d4e7ff', '#948d7c', .82);
  group.add(hemi);

  const sun = new THREE.DirectionalLight('#fff0da', 2.50);
  const offset = SUN_DIRECTION.clone().multiplyScalar(105);
  sun.position.copy(offset);
  sun.castShadow = quality.shadows;
  sun.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  sun.shadow.camera.left = -63;
  sun.shadow.camera.right = 63;
  sun.shadow.camera.top = 63;
  sun.shadow.camera.bottom = -63;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 220;
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.00018;
  sun.shadow.normalBias = .045;
  sun.shadow.radius = 2;
  group.add(sun, sun.target);

  return {
    ready,
    sun,
    setShadows(enabled) {
      sun.castShadow = enabled;
      if (!enabled && sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    },
    followShadowAnchor(anchor) {
      // Snap in world space so a slow pan does not slide every shadow texel.
      const cellSize = 12;
      const x = Math.round(anchor.x / cellSize) * cellSize;
      const z = Math.round(anchor.z / cellSize) * cellSize;
      if (sun.target.position.x === x && sun.target.position.z === z) return false;
      sun.target.position.set(x, 0, z);
      sun.position.copy(sun.target.position).add(offset);
      return true;
    },
    dispose() {
      disposed = true;
      scene.remove(group);
      scene.background = null;
      scene.environment = null;
      scene.fog = null;
      delete scene.userData.daylightSky;
      for (const texture of textures) texture.dispose();
      skyGeometry.dispose();
      skyMaterial.dispose();
      sun.shadow.dispose();
      sun.dispose();
      hemi.dispose();
    },
  };
}
