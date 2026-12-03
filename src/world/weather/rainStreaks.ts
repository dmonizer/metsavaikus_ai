import * as THREE from 'three';
import { createSeededRandom as seededRand } from '../seededRandom';
import { ShelterGeometry, shelterShader } from '../shelterGeometry';

export interface RainStreaks {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly geometry: THREE.InstancedBufferGeometry;
  readonly maxCount: number;
  shelterCoverAttached: boolean;
  dispose(): void;
}

export function createRainStreakSystem(): RainStreaks {
  // Concentrated forward-frustum rain volume: denser in view with ~75% less GPU overdraw!
  const RAIN_MAX_COUNT = 760;
  const rand = seededRand(4099);

  const baseGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const instGeo = new THREE.InstancedBufferGeometry();
  instGeo.index = baseGeo.index;
  instGeo.attributes.position = baseGeo.attributes.position;
  instGeo.attributes.uv = baseGeo.attributes.uv;
  instGeo.instanceCount = 480;

  const seeds = new Float32Array(RAIN_MAX_COUNT * 4);
  const scales = new Float32Array(RAIN_MAX_COUNT * 3);

  for (let i = 0; i < RAIN_MAX_COUNT; i++) {
    seeds[i * 4] = rand() * 16.0;
    seeds[i * 4 + 1] = rand() * 13.0;
    seeds[i * 4 + 2] = rand() * 16.0;
    seeds[i * 4 + 3] = 0.84 + rand() * 0.42;

    scales[i * 3] = 0.015 + rand() * 0.011;
    scales[i * 3 + 1] = 0.56 + rand() * 0.64;
    scales[i * 3 + 2] = 0.55 + rand() * 0.45;
  }

  instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  instGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uRainCenter: { value: new THREE.Vector3() },
      uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
      uWindX: { value: 1.8 },
      uFallSpeed: { value: 22.0 },
      uOpacity: { value: 0.0 },
      uColor: { value: new THREE.Color(0xdcebf5) },
    },
    vertexShader: `
      attribute vec4 aSeed;
      attribute vec3 aScale;
      uniform float uTime;
      uniform vec3 uRainCenter;
      uniform vec3 uCamFwd;
      uniform float uWindX;
      uniform float uFallSpeed;
      varying vec2 vUv;
      varying float vFade;

      void main() {
        vUv = uv;
        float speed = uFallSpeed * aSeed.w;
        float boxXZ = 16.0;
        float boxY = 13.0;

        vec3 rel = vec3(
          mod(aSeed.x + uTime * uWindX - uRainCenter.x, boxXZ) - boxXZ * 0.5,
          mod(aSeed.y - uTime * speed - uRainCenter.y, boxY) - 2.4,
          mod(aSeed.z - uRainCenter.z, boxXZ) - boxXZ * 0.5
        );
        vec3 worldCenter = uRainCenter + rel;

        // Early vertex-stage frustum + near-lens cull: prevents close overhead drops from projecting giant screen-filling quads when looking up!
        vec3 fromCam = worldCenter - cameraPosition;
        float fwdDot = dot(fromCam, uCamFwd);
        if (fwdDot < 1.35) {
          vFade = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float camDist = max(length(fromCam), 0.1);
        vec3 toCam = -fromCam / camDist;
        vec3 streakDir = normalize(vec3(-uWindX, speed, 0.0));
        vec3 rawSide = cross(streakDir, toCam);
        float sideLen = length(rawSide);
        vec3 side = sideLen > 0.001 ? rawSide / sideLen : vec3(1.0, 0.0, 0.0);

        // Keep close drops crisp and narrow so they never create giant screen-filling overdraw ribbons
        float closeThin = mix(0.65, 1.0, smoothstep(1.2, 4.5, camDist));
        vec3 vertexWorld = worldCenter
          + side * (position.x * aScale.x * closeThin)
          + streakDir * (position.y * aScale.y);

        float nearFade = smoothstep(0.95, 2.4, camDist);
        float farFade = 1.0 - smoothstep(10.0, 15.2, camDist);
        vFade = aScale.z * nearFade * farFade;

        gl_Position = projectionMatrix * viewMatrix * vec4(vertexWorld, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vFade;

      void main() {
        // Pure polynomial streak taper (zero exp/sin per fragment!)
        float taperY = vUv.y * (1.0 - vUv.y) * 4.0;
        float dx = (vUv.x - 0.5) * 2.0;
        float profileX = max(0.0, 1.0 - dx * dx);
        float alpha = taperY * profileX * profileX * vFade * uOpacity;
        if (alpha < 0.025) discard;
        // rain-cover-test
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const mesh = new THREE.Mesh(instGeo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  baseGeo.dispose();

  const dispose = (): void => {
    instGeo.dispose();
    material.dispose();
  };

  return {
    mesh,
    material,
    geometry: instGeo,
    maxCount: RAIN_MAX_COUNT,
    shelterCoverAttached: false,
    dispose,
  };
}

export function attachRainShelterCover(rain: RainStreaks, shelters: ShelterGeometry): void {
  const material = rain.material;
  Object.assign(material.uniforms, shelters.uniforms);
  if (rain.shelterCoverAttached) return;
  rain.shelterCoverAttached = true;
  material.vertexShader = 'varying vec3 vRainWorld;\n' + material.vertexShader;
  material.vertexShader = material.vertexShader.replace('gl_Position = projectionMatrix * viewMatrix * vec4(vertexWorld, 1.0);',
    'vRainWorld = vertexWorld;\ngl_Position = projectionMatrix * viewMatrix * vec4(vertexWorld, 1.0);');
  material.fragmentShader = shelterShader + '\nvarying vec3 vRainWorld;\n' + material.fragmentShader;
  material.fragmentShader = material.fragmentShader.replace('// rain-cover-test', 'if (shelterContains(vRainWorld, 0.0, true)) discard;');
  material.needsUpdate = true;
}
