import * as THREE from 'three';
import { createSeededRandom as seededRand } from '../seededRandom';

export interface Starfield {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  readonly geometry: THREE.BufferGeometry;
  dispose(): void;
}

export function createProceduralStarfield(): Starfield {
  const STAR_COUNT = 950;
  const rand = seededRand(8842);

  const positions = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const brightness = new Float32Array(STAR_COUNT);
  const colors = new Float32Array(STAR_COUNT * 3);
  const twinkle = new Float32Array(STAR_COUNT * 2);

  const palette = [
    new THREE.Color(0xffc994),
    new THREE.Color(0xffe9c8),
    new THREE.Color(0xf7f8ff),
    new THREE.Color(0xc7ddff),
    new THREE.Color(0xa6c8ff),
  ];

  const r = 340;
  const dir = new THREE.Vector3();
  const mwAxis = new THREE.Vector3(0.45, 0.72, -0.52).normalize();
  const tmpQuat = new THREE.Quaternion();

  for (let i = 0; i < STAR_COUNT; i++) {
    const inMilkyWay = i < STAR_COUNT * 0.36;
    if (inMilkyWay) {
      const az = rand() * Math.PI * 2;
      const bandOffset = (rand() + rand() - 1) * 0.24;
      dir.set(Math.cos(az), bandOffset, Math.sin(az)).normalize();
      tmpQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), mwAxis);
      dir.applyQuaternion(tmpQuat);
      if (dir.y < 0.02) dir.y = Math.abs(dir.y) + 0.03;
      dir.normalize();
    } else {
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const cosPhi = 0.03 + v * 0.97;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      dir.set(sinPhi * Math.cos(theta), cosPhi, sinPhi * Math.sin(theta));
    }

    positions[i * 3] = dir.x * r;
    positions[i * 3 + 1] = dir.y * r;
    positions[i * 3 + 2] = dir.z * r;

    const mag = Math.pow(rand(), 3.8);
    const baseBright = inMilkyWay ? 0.18 + mag * 0.72 : 0.28 + mag * 0.92;
    brightness[i] = Math.min(1.0, baseBright);
    sizes[i] = (inMilkyWay ? 1.6 : 1.9) + mag * 4.4;

    const col = palette[Math.floor(Math.pow(rand(), 0.9) * palette.length)];
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;

    twinkle[i * 2] = rand() * Math.PI * 2;
    twinkle[i * 2 + 1] = 1.1 + rand() * 3.2;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aTwinkle', new THREE.BufferAttribute(twinkle, 2));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0 },
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aBrightness;
      attribute vec3 aColor;
      attribute vec2 aTwinkle;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vAlpha;
      varying vec3 vColor;
      varying float vBright;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float elev = clamp(normalize(position).y, 0.0, 1.0);
        float scintAmp = mix(0.28, 0.07, elev);
        float scint = 1.0 + sin(uTime * aTwinkle.y + aTwinkle.x) * scintAmp;
        float horizonFade = smoothstep(0.01, 0.16, elev);
        vAlpha = aBrightness * scint * horizonFade;
        vBright = aBrightness;
        vColor = aColor;
        gl_PointSize = aSize * uPixelRatio;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying float vAlpha;
      varying vec3 vColor;
      varying float vBright;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float dist2 = dot(uv, uv);
        if (dist2 > 0.25) discard;
        float core = exp(-dist2 * 24.0);
        float halo = exp(-dist2 * 7.5) * 0.35 * vBright;
        float spike = 0.0;
        if (vBright > 0.74) {
          float sx = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 8.0);
          float sy = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 8.0);
          spike = (sx + sy) * 0.24 * (vBright - 0.74) * 3.5;
        }
        float intensity = (core + halo + spike) * vAlpha * uOpacity;
        gl_FragColor = vec4(vColor * intensity * (1.0 + core * 0.5), intensity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
  };

  return { points, material, geometry, dispose };
}
