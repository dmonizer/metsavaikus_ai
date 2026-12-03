import * as THREE from 'three';
import { createSeededRandom } from '../seededRandom';

interface TongueSpec {
  cx: number;
  cy: number;
  cz: number;
  width: number;
  height: number;
  yaw: number;
  tilt: number;
  seed: number;
  phase: number;
  cycleRate: number;
  tier: number;
}

function buildTongueClusterGeometry(specs: TongueSpec[]): THREE.BufferGeometry {
  const segY = 6;
  const segX = 2;
  const finsPerTongue = 2;
  const vertsPerFin = (segY + 1) * (segX + 1);
  const trisPerFin = segY * segX * 2;
  const totalVerts = specs.length * finsPerTongue * vertsPerFin;
  const totalIndices = specs.length * finsPerTongue * trisPerFin * 3;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const flameAttr = new Float32Array(totalVerts * 4);
  const anchorAttr = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIndices);

  let vCursor = 0;
  let iCursor = 0;

  for (let s = 0; s < specs.length; s++) {
    const sp = specs[s];
    for (let fin = 0; fin < finsPerTongue; fin++) {
      const finYaw = sp.yaw + fin * (Math.PI * 0.46);
      const cosY = Math.cos(finYaw);
      const sinY = Math.sin(finYaw);
      const finBaseVertex = vCursor;

      for (let iy = 0; iy <= segY; iy++) {
        const v = iy / segY;
        const widthProfile = Math.sin(Math.PI * Math.pow(v, 0.62)) * (1.0 - v * 0.28);
        const halfW = Math.max(0.008, sp.width * 0.5 * (0.25 * (1 - v) + widthProfile));
        const lean = Math.sin(v * Math.PI * 0.85) * sp.tilt * sp.height;

        for (let ix = 0; ix <= segX; ix++) {
          const u = ix / segX;
          const lx = (u - 0.5) * 2.0 * halfW;
          const lz = (fin === 0 ? 1 : -1) * Math.sin(v * 3.14 + u * 1.4) * 0.018 + lean * 0.35;
          const ly = v * sp.height;

          positions[vCursor * 3] = sp.cx + lx * cosY - lz * sinY;
          positions[vCursor * 3 + 1] = sp.cy + ly;
          positions[vCursor * 3 + 2] = sp.cz + lx * sinY + lz * cosY;

          uvs[vCursor * 2] = u;
          uvs[vCursor * 2 + 1] = v;

          flameAttr[vCursor * 4] = sp.seed;
          flameAttr[vCursor * 4 + 1] = sp.phase;
          flameAttr[vCursor * 4 + 2] = sp.cycleRate;
          flameAttr[vCursor * 4 + 3] = sp.tier;

          anchorAttr[vCursor * 3] = sp.cx;
          anchorAttr[vCursor * 3 + 1] = sp.cy;
          anchorAttr[vCursor * 3 + 2] = sp.cz;

          vCursor++;
        }
      }

      const stride = segX + 1;
      for (let iy = 0; iy < segY; iy++) {
        for (let ix = 0; ix < segX; ix++) {
          const a = finBaseVertex + iy * stride + ix;
          const b = a + 1;
          const c = a + stride;
          const d = c + 1;
          indices[iCursor++] = a;
          indices[iCursor++] = b;
          indices[iCursor++] = c;
          indices[iCursor++] = b;
          indices[iCursor++] = d;
          indices[iCursor++] = c;
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aFlame', new THREE.BufferAttribute(flameAttr, 4));
  geo.setAttribute('aAnchor', new THREE.BufferAttribute(anchorAttr, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

export function buildFlameClusterGeometry(seed: number): THREE.BufferGeometry {
  const rng = createSeededRandom(seed ^ 0x517cc1b7);
  const specs: TongueSpec[] = [];

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + (rng() - 0.5) * 0.55;
    const r = 0.03 + rng() * 0.13;
    specs.push({
      cx: Math.cos(a) * r,
      cy: 0.12 + rng() * 0.07,
      cz: Math.sin(a) * r,
      width: 0.25 + rng() * 0.14,
      height: 0.78 + rng() * 0.36,
      yaw: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.14,
      seed: rng(),
      phase: rng(),
      cycleRate: 0.42 + rng() * 0.28,
      tier: 0.0,
    });
  }

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.4;
    const r = 0.13 + rng() * 0.18;
    specs.push({
      cx: Math.cos(a) * r,
      cy: 0.08 + rng() * 0.08,
      cz: Math.sin(a) * r,
      width: 0.15 + rng() * 0.1,
      height: 0.42 + rng() * 0.32,
      yaw: a + (rng() - 0.5) * 1.1,
      tilt: 0.06 + rng() * 0.14,
      seed: rng(),
      phase: rng(),
      cycleRate: 0.55 + rng() * 0.38,
      tier: 0.5,
    });
  }

  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + (rng() - 0.5) * 0.48;
    const r = 0.25 + rng() * 0.22;
    specs.push({
      cx: Math.cos(a) * r,
      cy: 0.04 + rng() * 0.06,
      cz: Math.sin(a) * r,
      width: 0.09 + rng() * 0.07,
      height: 0.18 + rng() * 0.17,
      yaw: a + (rng() - 0.5) * 1.4,
      tilt: 0.08 + rng() * 0.18,
      seed: rng(),
      phase: rng(),
      cycleRate: 0.72 + rng() * 0.48,
      tier: 1.0,
    });
  }

  return buildTongueClusterGeometry(specs);
}

export function buildLogFlameClusterGeometry(seed: number): THREE.BufferGeometry {
  const rng = createSeededRandom(seed ^ 0x6a09e667);
  const specs: TongueSpec[] = [];
  for (let i = 0; i < 5; i++) {
    const lx = (i / 4 - 0.5) * 0.38 + (rng() - 0.5) * 0.06;
    const lz = (rng() - 0.5) * 0.07;
    specs.push({
      cx: lx,
      cy: 0.02 + rng() * 0.03,
      cz: lz,
      width: 0.11 + rng() * 0.06,
      height: 0.24 + rng() * 0.22,
      yaw: rng() * Math.PI * 2,
      tilt: (rng() - 0.5) * 0.15,
      seed: rng(),
      phase: rng(),
      cycleRate: 0.58 + rng() * 0.45,
      tier: 0.4 + rng() * 0.4,
    });
  }
  return buildTongueClusterGeometry(specs);
}
