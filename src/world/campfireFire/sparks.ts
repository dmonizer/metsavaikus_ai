import * as THREE from 'three';
import { createSeededRandom } from '../seededRandom';

export function buildAmbientSparksGeometry(seed: number, count = 36): THREE.BufferGeometry {
  const rng = createSeededRandom(seed ^ 0x2c1b3c6d);
  const positions = new Float32Array(count * 3);
  const sparkAttr = new Float32Array(count * 4);
  const sparkExtraAttr = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = 0.04 + rng() * 0.34;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = 0.12 + rng() * 0.14;
    positions[i * 3 + 2] = Math.sin(a) * r;

    sparkAttr[i * 4] = rng();
    sparkAttr[i * 4 + 1] = 0.22 + rng() * 0.30;
    sparkAttr[i * 4 + 2] = 0.95 + rng() * 1.45;
    sparkAttr[i * 4 + 3] = rng() * Math.PI * 2;

    sparkExtraAttr[i * 2] = 0.26 + rng() * 0.18;
    sparkExtraAttr[i * 2 + 1] = 0.8 + rng() * 0.55;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSpark', new THREE.BufferAttribute(sparkAttr, 4));
  geo.setAttribute('aSparkExtra', new THREE.BufferAttribute(sparkExtraAttr, 2));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.4);
  return geo;
}

export function createAmbientSparksMaterial(seedPhase: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeedPhase: { value: seedPhase },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aSpark;
      attribute vec2 aSparkExtra;
      uniform float uTime;
      uniform float uSeedPhase;
      varying float vAge;
      varying float vFade;

      void main() {
        float t = uTime + uSeedPhase;
        float freq = aSpark.y;
        float duty = aSparkExtra.x;
        float rawCycle = t * freq + aSpark.x;
        float cycleIdx = floor(rawCycle);
        float cyclePos = fract(rawCycle);

        if (cyclePos >= duty) {
          vAge = 1.0;
          vFade = 0.0;
          gl_PointSize = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }

        float age = cyclePos / duty;
        vAge = age;
        vFade = aSparkExtra.y;

        // Per-cycle random horizontal offset variation so occasional sparks don't trace identical paths
        float jitterAng = aSpark.w + cycleIdx * 2.39996;
        vec3 pos = position;
        pos.y += pow(age, 0.85) * aSpark.z;
        float drift = age * 0.28;
        pos.x += sin(t * 3.2 + jitterAng + age * 6.5) * drift;
        pos.z += cos(t * 2.8 + jitterAng * 1.3 + age * 5.4) * drift;

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        float pxSize = mix(15.0, 3.8, age);
        gl_PointSize = clamp(pxSize / max(0.8, -mvPos.z), 1.5, 8.5);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAge;
      varying float vFade;

      void main() {
        if (vFade <= 0.001) discard;
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;

        float soft = smoothstep(0.5, 0.08, d);
        float fade = smoothstep(0.0, 0.10, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
        vec3 col = mix(vec3(1.55, 1.10, 0.36), vec3(0.78, 0.20, 0.025), smoothstep(0.15, 0.9, vAge));
        gl_FragColor = vec4(col, soft * fade * vFade * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

const MAX_BURST_SPARKS = 140;

interface BurstParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  seed: number;
}

export interface BurstSparkField {
  points: THREE.Points;
  triggerSparkBurst: (
    localX?: number,
    localY?: number,
    localZ?: number,
    intensity?: number
  ) => void;
  step: (elapsed: number, dt: number) => void;
  setTime: (elapsed: number) => void;
  clear: () => void;
  getActiveCount: () => number;
  dispose: () => void;
}

function createBurstSparksMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aBurst;
      uniform float uTime;
      varying float vAgeFrac;
      varying float vSeed;

      void main() {
        vAgeFrac = aBurst.x;
        vSeed = aBurst.y;

        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        float flicker = 0.78 + 0.22 * sin(uTime * 28.0 + vSeed * 40.0);
        float pxSize = mix(20.0, 4.5, vAgeFrac) * (0.75 + 0.5 * vSeed) * flicker;
        gl_PointSize = clamp(pxSize / max(0.75, -mvPos.z), 1.5, 12.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAgeFrac;
      varying float vSeed;

      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;

        float soft = smoothstep(0.5, 0.05, d);
        float fade = smoothstep(0.0, 0.06, vAgeFrac) * (1.0 - smoothstep(0.45, 1.0, vAgeFrac));

        vec3 hotGold = vec3(1.8, 1.4, 0.52);
        vec3 fieryOrange = vec3(1.32, 0.46, 0.045);
        vec3 coolingBrown = vec3(0.42, 0.11, 0.018);

        vec3 col = mix(hotGold, fieryOrange, smoothstep(0.08, 0.48, vAgeFrac));
        col = mix(col, coolingBrown, smoothstep(0.48, 0.95, vAgeFrac));

        gl_FragColor = vec4(col, soft * fade * 0.96);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createBurstSparkField(rng: () => number): BurstSparkField {
  const burstPosArr = new Float32Array(MAX_BURST_SPARKS * 3);
  const burstAttrArr = new Float32Array(MAX_BURST_SPARKS * 2);
  const burstGeo = new THREE.BufferGeometry();
  const burstPosAttr = new THREE.BufferAttribute(burstPosArr, 3);
  burstPosAttr.setUsage(THREE.DynamicDrawUsage);
  const burstDataAttr = new THREE.BufferAttribute(burstAttrArr, 2);
  burstDataAttr.setUsage(THREE.DynamicDrawUsage);
  burstGeo.setAttribute('position', burstPosAttr);
  burstGeo.setAttribute('aBurst', burstDataAttr);
  burstGeo.setDrawRange(0, 0);
  burstGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 4.5);

  const burstMat = createBurstSparksMaterial();
  const burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.renderOrder = 4;
  burstPoints.frustumCulled = false;
  burstPoints.visible = false;
  burstPoints.raycast = () => {};

  const burstParticles: BurstParticle[] = [];

  function triggerSparkBurst(
    localX = 0,
    localY = 0.18,
    localZ = 0,
    intensity = 1.0
  ): void {
    const count = Math.max(12, Math.round(92 * THREE.MathUtils.clamp(intensity, 0.2, 1.5)));
    for (let i = 0; i < count; i++) {
      if (burstParticles.length >= MAX_BURST_SPARKS) {
        burstParticles.shift();
      }
      const ang = rng() * Math.PI * 2;
      const radialSpeed = (0.7 + rng() * 2.6) * (0.65 + 0.45 * intensity);
      const upSpeed = (2.1 + rng() * 3.8) * (0.7 + 0.35 * intensity);
      const offsetR = rng() * 0.24;
      burstParticles.push({
        x: localX + Math.cos(ang) * offsetR,
        y: localY + rng() * 0.14,
        z: localZ + Math.sin(ang) * offsetR,
        vx: Math.cos(ang) * radialSpeed,
        vy: upSpeed,
        vz: Math.sin(ang) * radialSpeed,
        age: 0,
        maxAge: 0.72 + rng() * 1.18,
        seed: rng(),
      });
    }
    syncBurstGeometry();
  }

  function syncBurstGeometry(): void {
    const active = burstParticles.length;
    for (let i = 0; i < active; i++) {
      const p = burstParticles[i];
      burstPosArr[i * 3] = p.x;
      burstPosArr[i * 3 + 1] = p.y;
      burstPosArr[i * 3 + 2] = p.z;
      burstAttrArr[i * 2] = Math.min(1, p.age / Math.max(0.01, p.maxAge));
      burstAttrArr[i * 2 + 1] = p.seed;
    }
    burstPosAttr.needsUpdate = true;
    burstDataAttr.needsUpdate = true;
    burstGeo.setDrawRange(0, active);
    burstPoints.visible = active > 0;
  }

  function step(elapsed: number, dt: number): void {
    if (burstParticles.length > 0 && dt > 0) {
      const drag = Math.exp(-2.15 * dt);
      for (let i = burstParticles.length - 1; i >= 0; i--) {
        const p = burstParticles[i];
        p.age += dt;
        if (p.age >= p.maxAge) {
          burstParticles.splice(i, 1);
          continue;
        }
        const ageFrac = p.age / p.maxAge;
        p.vx *= drag;
        p.vz *= drag;
        p.vy = p.vy * Math.exp(-1.15 * dt) + (1.2 - 2.3 * ageFrac) * dt;
        p.vx += Math.sin(elapsed * 7.2 + p.seed * 25.0 + p.y * 4.0) * 0.55 * dt;
        p.vz += Math.cos(elapsed * 6.4 + p.seed * 19.0 + p.y * 3.5) * 0.55 * dt;

        p.x += p.vx * dt;
        p.y = Math.max(0.05, p.y + p.vy * dt);
        p.z += p.vz * dt;
      }
      syncBurstGeometry();
    }
  }

  return {
    points: burstPoints,
    triggerSparkBurst,
    step,
    setTime: (elapsed) => {
      burstMat.uniforms.uTime.value = elapsed;
    },
    clear: () => {
      burstParticles.length = 0;
      syncBurstGeometry();
    },
    getActiveCount: () => burstParticles.length,
    dispose: () => {
      burstGeo.dispose();
      burstMat.dispose();
      burstParticles.length = 0;
    },
  };
}
