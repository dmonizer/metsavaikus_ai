import * as THREE from 'three';
import { createSeededRandom as seededRand } from '../seededRandom';

export interface SunbeamShafts {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly geometry: THREE.BufferGeometry;
  dispose(): void;
}

/**
 * Lightweight 1-draw-call morning/golden-hour volumetric sunbeam shafts filtering through pine crowns.
 */
export function createSunbeamShafts(): SunbeamShafts {
  const SHAFT_COUNT = 8;
  const rand = seededRand(5150);
  const positions: number[] = [];
  const uvs: number[] = [];
  const seeds: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < SHAFT_COUNT; i++) {
    const angle = (i / SHAFT_COUNT) * Math.PI * 2 + rand() * 0.45;
    const dist = 14 + rand() * 24;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    const w = 3.2 + rand() * 2.8;
    const h = 24 + rand() * 10;
    const rotY = rand() * Math.PI;
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const seedVal = rand();

    const baseVert = i * 4;
    const corners: Array<[number, number, number, number]> = [
      [-w * 0.5, 0, 0, 0],
      [w * 0.5, 0, 1, 0],
      [w * 0.65, h, 1, 1],
      [-w * 0.65, h, 0, 1],
    ];
    for (const [lx, ly, u, v] of corners) {
      const wx = cx + lx * cosY;
      const wz = cz + lx * sinY;
      positions.push(wx, ly - 1.5, wz);
      uvs.push(u, v);
      seeds.push(seedVal);
    }
    indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
  geometry.setIndex(indices);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.5, 0.4, 0.3).normalize() },
      uColor: { value: new THREE.Color(0xffe4ad) },
      uOpacity: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      attribute float aSeed;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying float vSeed;
      varying float vFade;

      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 p = position;
        // Lean upper shaft tips gently toward the sun direction
        float topWeight = clamp(uv.y, 0.0, 1.0);
        p.xz += uSunDir.xz * (topWeight * 12.0);
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        float dist = length(mvPos.xyz);
        vFade = smoothstep(5.0, 14.0, dist) * (1.0 - smoothstep(32.0, 52.0, dist));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      varying float vSeed;
      varying float vFade;

      void main() {
        float edgeX = sin(vUv.x * 3.14159265);
        edgeX = edgeX * edgeX;
        float edgeY = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
        float shimmer = 0.72 + 0.28 * sin(uTime * 0.45 + vSeed * 12.0 + vUv.x * 4.0);
        float alpha = edgeX * edgeY * shimmer * vFade * uOpacity;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
  };

  return { mesh, material, geometry, dispose };
}
