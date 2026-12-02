import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../terrainMath';
import { seededRand } from './botanicalRandom';
import { buildConnectedTube } from './tubePrimitives';
import { makeArchedSprigCard } from './sprigCard';
import type { AtlasQuad } from './sprigCard';


export function buildSpruceSaplingGeometries() {
  const trunkParts: THREE.BufferGeometry[] = [
    buildConnectedTube({
      start: new THREE.Vector3(0, -0.2, 0),
      end: new THREE.Vector3(0, 2.48, 0),
      rBot: 0.048,
      rTop: 0.008,
      radialSegs: 5,
      colorStart: new THREE.Color(0x7c5a44),
      colorEnd: new THREE.Color(0x9a6d4b),
    }),
  ];

  const rand = seededRand(39);
  for (let w = 0; w < 4; w++) {
    const y = 0.28 + w * 0.42;
    const reach = lerp(0.55, 0.24, w / 3);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + w * 0.72;
      trunkParts.push(
        buildConnectedTube({
          start: new THREE.Vector3(0, y, 0),
          end: new THREE.Vector3(Math.cos(a) * reach, y + 0.18, Math.sin(a) * reach),
          rBot: 0.012,
          rTop: 0.004,
          radialSegs: 3,
          colorStart: new THREE.Color(0x765640),
          colorEnd: new THREE.Color(0x8c6448),
        })
      );
    }
  }
  const trunk = mergeGeometries(trunkParts)!;

  const parts: THREE.BufferGeometry[] = [];
  const spDark = new THREE.Color(0x7a9a5c);
  const spMid = new THREE.Color(0xa6c878);
  const spTip = new THREE.Color(0xd8ec9e);

  const whorls: Array<{ y: number; w: number; l: number; count: number; pitch: number; quad: AtlasQuad }> = [
    { y: 0.14, w: 0.78, l: 1.08, count: 7, pitch: 1.54, quad: 0 },
    { y: 0.42, w: 0.72, l: 1.00, count: 7, pitch: 1.44, quad: 1 },
    { y: 0.70, w: 0.64, l: 0.90, count: 6, pitch: 1.34, quad: 1 },
    { y: 0.98, w: 0.56, l: 0.80, count: 6, pitch: 1.22, quad: 2 },
    { y: 1.26, w: 0.46, l: 0.68, count: 5, pitch: 1.08, quad: 2 },
    { y: 1.52, w: 0.38, l: 0.56, count: 5, pitch: 0.92, quad: 2 },
    { y: 1.76, w: 0.30, l: 0.44, count: 4, pitch: 0.70, quad: 3 },
  ];
  for (let t = 0; t < whorls.length; t++) {
    const wh = whorls[t];
    for (let i = 0; i < wh.count; i++) {
      const a = (i / wh.count) * Math.PI * 2 + t * 0.78 + (rand() - 0.5) * 0.24;
      parts.push(
        makeArchedSprigCard(
          wh.w * (0.88 + rand() * 0.26),
          wh.l * (0.88 + rand() * 0.26),
          0.10,
          Math.sin(a) * 0.03,
          wh.y + (rand() - 0.5) * 0.05,
          Math.cos(a) * 0.03,
          wh.pitch + (rand() - 0.5) * 0.16,
          a,
          (rand() - 0.5) * 0.28,
          t < 3 ? spDark : spMid,
          spTip,
          1.25,
          wh.quad
        )
      );
    }
  }
  for (let k = 0; k < 4; k++) {
    parts.push(
      makeArchedSprigCard(0.48, 1.02, 0.03, 0, 1.80, 0, 0.05, (k / 4) * Math.PI + 0.15, 0, spMid, spTip, 2.35, 3)
    );
  }
  const foliage = mergeGeometries(parts)!;

  return { trunk, foliage };
}
