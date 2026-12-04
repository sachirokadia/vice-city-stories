import * as THREE from 'three';
import { SUN_DIRECTION } from './Lighting';

/** Shared animated water for the ocean and the sheltered harbor. */
export function waterMaterial(clock: { value: number }, shoreX?: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    defines: shoreX === undefined ? {} : { BEACH_BREAKERS: 1 },
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      waterTime: clock,
      shoreX: { value: shoreX ?? 0 },
      sunDirection: { value: SUN_DIRECTION },
      skyTexture: { value: null },
      haveSky: { value: false },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float waterTime;
      uniform float shoreX;
      varying vec3 waterPosition;

      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        float amplitude = .028;
        #ifdef BEACH_BREAKERS
          amplitude = mix(.018, .11, smoothstep(0.0, 15.0, world.x - shoreX));
        #endif
        world.y += amplitude * sin(dot(world.xz, vec2(.43, .14)) - waterTime * 1.15);
        vec4 mvPosition = viewMatrix * world;
        waterPosition = world.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform float waterTime;
      uniform float shoreX;
      uniform vec3 sunDirection;
      uniform sampler2D skyTexture;
      uniform bool haveSky;
      varying vec3 waterPosition;

      void main() {
        vec2 p = waterPosition.xz;
        vec3 viewDirection = normalize(cameraPosition - waterPosition);
        float distanceToCamera = length(cameraPosition - waterPosition);
        vec2 slope = .091 * vec2(.86, .52) * cos(dot(p, vec2(1.64, .81)) - waterTime * 2.25);
        slope += .065 * vec2(-.41, .91) * cos(dot(p, vec2(-1.38, 2.7)) - waterTime * 1.62);
        slope += .045 * vec2(.73, -.68) * cos(dot(p, vec2(4.6, -3.4)) + waterTime * 3.03);
        slope *= mix(1.0, .32, smoothstep(18.0, 170.0, distanceToCamera));
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 reflectDirection = reflect(-viewDirection, normal);
        float fresnel = .028 + .81 * pow(1.0 - max(dot(normal, viewDirection), 0.0), 4.5);
        vec3 reflectedSky = mix(vec3(.47, .61, .70), vec3(.19, .34, .55), max(0.0, reflectDirection.y));
        if (haveSky) {
          vec2 uv = vec2(atan(reflectDirection.z, reflectDirection.x) * .15915494 + .5,
            asin(clamp(reflectDirection.y, -1.0, 1.0)) * .31830989 + .5);
          reflectedSky = texture2D(skyTexture, uv).rgb;
        }
        vec3 scattering = vec3(.026, .104, .124);
        float foam = 0.0;
        #ifdef BEACH_BREAKERS
          float shoreDistance = waterPosition.x - shoreX;
          scattering = mix(vec3(.095, .27, .225), vec3(.019, .091, .142), smoothstep(0.0, 59.0, shoreDistance));
          float crest = sin(1.05 * shoreDistance + .37 * sin(p.y * .55) + waterTime * 1.7);
          float bubbles = .62 + .38 * sin(dot(p, vec2(5.4, 6.2)) + .9 * sin(p.y * 2.8));
          foam = smoothstep(.84, .99, crest) * (1.0 - smoothstep(2.0, 11.0, shoreDistance)) * bubbles;
          foam = max(foam * .69, (1.0 - smoothstep(.05, .55, shoreDistance)) * (.40 + .42 * bubbles));
        #endif
        vec3 halfVector = normalize(sunDirection + viewDirection);
        float sunGlint = pow(max(dot(normal, halfVector), 0.0), 95.0) * .69;
        vec3 color = mix(scattering, reflectedSky, fresnel) + sunGlint * vec3(1.0, .93, .79);
        gl_FragColor = vec4(mix(color, vec3(.68, .74, .73), foam), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

export function bindWaterSky(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>): void {
  mesh.onBeforeRender = (_renderer, scene) => {
    const sky = scene.userData.daylightSky as THREE.Texture | undefined;
    if (mesh.material.uniforms.skyTexture.value === (sky ?? null)) return;
    mesh.material.uniforms.skyTexture.value = sky ?? null;
    mesh.material.uniforms.haveSky.value = sky !== undefined;
    mesh.material.uniformsNeedUpdate = true;
  };
}
