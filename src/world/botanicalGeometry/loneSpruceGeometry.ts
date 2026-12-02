import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../terrainMath';
import { seededRand } from './botanicalRandom';
import { buildButtressedTrunk, buildConnectedTube } from './tubePrimitives';
import { makeArchedSprigCard } from './sprigCard';
import type { AtlasQuad } from './sprigCard';


export function buildLoneSpruceGeometries() {
  const spine = [
    new THREE.Vector3(0, -0.44, 0),
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0, 0.8, 0),
    new THREE.Vector3(0.01, 3.0, 0.01),
    new THREE.Vector3(0.02, 6.0, -0.01),
    new THREE.Vector3(0.01, 9.2, 0.01),
    new THREE.Vector3(0, 12.0, 0),
    new THREE.Vector3(0, 14.1, 0),
  ];
  const radii = [0.38, 0.30, 0.245, 0.215, 0.175, 0.125, 0.068, 0.016];
  const trunkParts: THREE.BufferGeometry[] = [
    buildButtressedTrunk(spine, radii, {
      radialSegs: 9,
      rootCount: 5,
      rootFlare: 1.45,
      flareHeight: 1.2,
      rootPhase: 0.35,
      uvYScale: 0.3,
      colRoot: new THREE.Color(0x5e6e48),
      colTrunk: new THREE.Color(0xd8cfc6),
    }),
  ];

  const ribCol = new THREE.Color(0x6d5c50);
  const tipCol = new THREE.Color(0x4b423c);
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const h = 1.1 + t * 5.8;
    const a = i * 2.39996 + 0.4;
    const len = lerp(2.55, 1.35, t);
    trunkParts.push(
      buildConnectedTube({
        start: new THREE.Vector3(0, h, 0),
        end: new THREE.Vector3(Math.cos(a) * len, h - 0.52 + t * 0.26, Math.sin(a) * len),
        rBot: lerp(0.052, 0.026, t),
        rTop: 0.012,
        radialSegs: 4,
        overlapStart: 0.06,
        colorStart: ribCol,
        colorEnd: tipCol,
      })
    );
  }
  const trunkLod0 = mergeGeometries(trunkParts)!;

  const boughParts: THREE.BufferGeometry[] = [];
  const rand = seededRand(77);
  const spDeepCore = new THREE.Color(0x4a633b);
  const spInner = new THREE.Color(0x6d8958);
  const spMid = new THREE.Color(0x90ad72);
  const spTip = new THREE.Color(0xc4db94);

  const tiers: Array<{
    y: number;
    r: number;
    w: number;
    l: number;
    count: number;
    pitch: number;
    arch: number;
    quad: AtlasQuad;
    drapes: number;
  }> = [
    { y: 1.05, r: 0.24, w: 3.15, l: 3.72, count: 9, pitch: 1.84, arch: 0.54, quad: 0, drapes: 5 },
    { y: 1.88, r: 0.23, w: 3.05, l: 3.60, count: 9, pitch: 1.80, arch: 0.52, quad: 0, drapes: 5 },
    { y: 2.74, r: 0.22, w: 2.94, l: 3.44, count: 9, pitch: 1.76, arch: 0.50, quad: 0, drapes: 5 },
    { y: 3.60, r: 0.20, w: 2.82, l: 3.28, count: 9, pitch: 1.72, arch: 0.48, quad: 0, drapes: 5 },
    { y: 4.48, r: 0.19, w: 2.68, l: 3.10, count: 8, pitch: 1.68, arch: 0.46, quad: 0, drapes: 4 },
    { y: 5.38, r: 0.18, w: 2.52, l: 2.92, count: 8, pitch: 1.64, arch: 0.44, quad: 1, drapes: 4 },
    { y: 6.28, r: 0.16, w: 2.36, l: 2.72, count: 8, pitch: 1.58, arch: 0.42, quad: 1, drapes: 4 },
    { y: 7.20, r: 0.15, w: 2.18, l: 2.50, count: 8, pitch: 1.52, arch: 0.38, quad: 1, drapes: 4 },
    { y: 8.12, r: 0.13, w: 1.98, l: 2.28, count: 7, pitch: 1.44, arch: 0.34, quad: 1, drapes: 3 },
    { y: 9.04, r: 0.11, w: 1.76, l: 2.04, count: 7, pitch: 1.36, arch: 0.30, quad: 1, drapes: 3 },
    { y: 9.96, r: 0.10, w: 1.54, l: 1.78, count: 6, pitch: 1.24, arch: 0.26, quad: 2, drapes: 3 },
    { y: 10.86, r: 0.08, w: 1.30, l: 1.52, count: 6, pitch: 1.12, arch: 0.22, quad: 2, drapes: 2 },
    { y: 11.72, r: 0.06, w: 1.06, l: 1.30, count: 5, pitch: 0.96, arch: 0.16, quad: 2, drapes: 0 },
    { y: 12.50, r: 0.04, w: 0.86, l: 1.12, count: 5, pitch: 0.76, arch: 0.12, quad: 2, drapes: 0 },
  ];

  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + t * 0.69 + (rand() - 0.5) * 0.20;
      const q: AtlasQuad =
        tier.quad === 0 ? (i % 3 === 0 ? 1 : 0) : tier.quad === 1 ? (i % 3 === 0 ? 0 : 1) : 2;
      const wScale = 0.88 + rand() * 0.28;
      const lScale = 0.86 + rand() * 0.30;
      const py = tier.y + (rand() - 0.5) * 0.20;
      boughParts.push(
        makeArchedSprigCard(
          tier.w * wScale,
          tier.l * lScale,
          tier.arch,
          Math.sin(a) * tier.r,
          py,
          Math.cos(a) * tier.r,
          tier.pitch + (rand() - 0.5) * 0.16,
          a,
          (rand() - 0.5) * 0.34,
          i % 2 === 0 ? spInner : spMid,
          spTip,
          6.8,
          q
        )
      );
    }

    for (let d = 0; d < tier.drapes; d++) {
      const a = ((d + 0.45) / tier.drapes) * Math.PI * 2 + t * 1.08 + (rand() - 0.5) * 0.24;
      const rollSign = d % 2 === 0 ? 1 : -1;
      boughParts.push(
        makeArchedSprigCard(
          tier.w * 0.78,
          tier.l * 0.82,
          tier.arch * 0.55,
          Math.sin(a) * (tier.r * 0.42),
          tier.y + 0.22 + (rand() - 0.5) * 0.16,
          Math.cos(a) * (tier.r * 0.42),
          Math.min(2.18, tier.pitch + 0.32 + (rand() - 0.5) * 0.14),
          a,
          rollSign * (0.62 + rand() * 0.26),
          spDeepCore,
          spInner,
          6.6,
          t < 6 ? 0 : 1
        )
      );
    }
  }

  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI + 0.1;
    boughParts.push(
      makeArchedSprigCard(1.24, 2.55, 0.08, 0, 12.42, 0, 0.14, a, (k % 2 === 0 ? 0.1 : -0.1), spMid, spTip, 13.8, 3)
    );
  }
  const crownLod0 = mergeGeometries(boughParts)!;

  const trunkLod1 = buildButtressedTrunk(
    [
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0, 0.8, 0),
      new THREE.Vector3(0, 7.0, 0),
      new THREE.Vector3(0, 13.8, 0),
    ],
    [0.32, 0.23, 0.15, 0.025],
    { radialSegs: 5, rootCount: 5, rootFlare: 1.0, flareHeight: 1.0, uvYScale: 0.3 }
  );
  const c1Parts: THREE.BufferGeometry[] = [];
  const lod1Tiers: Array<{ y: number; w: number; l: number; count: number; pitch: number; quad: AtlasQuad }> = [
    { y: 1.1, w: 3.55, l: 3.85, count: 6, pitch: 1.82, quad: 0 },
    { y: 2.75, w: 3.30, l: 3.55, count: 6, pitch: 1.76, quad: 0 },
    { y: 4.45, w: 2.98, l: 3.22, count: 5, pitch: 1.68, quad: 0 },
    { y: 6.15, w: 2.62, l: 2.86, count: 5, pitch: 1.60, quad: 1 },
    { y: 7.85, w: 2.22, l: 2.46, count: 5, pitch: 1.48, quad: 1 },
    { y: 9.5, w: 1.80, l: 2.02, count: 4, pitch: 1.32, quad: 2 },
    { y: 11.0, w: 1.38, l: 1.62, count: 4, pitch: 1.08, quad: 2 },
    { y: 12.25, w: 1.02, l: 1.32, count: 4, pitch: 0.80, quad: 2 },
  ];
  for (let t = 0; t < lod1Tiers.length; t++) {
    const tier = lod1Tiers[t];
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + t * 0.72;
      c1Parts.push(
        makeArchedSprigCard(tier.w, tier.l, 0.48, 0, tier.y, 0, tier.pitch, a, (i % 2 === 0 ? 0.32 : -0.32), spInner, spTip, 6.8, tier.quad)
      );
    }
  }
  for (let k = 0; k < 4; k++) {
    c1Parts.push(
      makeArchedSprigCard(1.22, 2.52, 0.08, 0, 12.38, 0, 0.14, (k / 4) * Math.PI + 0.2, 0, spMid, spTip, 13.7, 3)
    );
  }
  const crownLod1 = mergeGeometries(c1Parts)!;

  const trunkLod2 = buildConnectedTube({
    start: new THREE.Vector3(0, -0.25, 0),
    end: new THREE.Vector3(0, 12.8, 0),
    rBot: 0.24,
    rTop: 0.035,
    radialSegs: 4,
  });
  const c2Parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    c2Parts.push(makeArchedSprigCard(6.2, 5.8, 0.30, 0, 0.75, 0, 0.28, a, 0, spDeepCore, spInner, 5.2, 0));
    c2Parts.push(makeArchedSprigCard(5.1, 5.6, 0.26, 0, 4.6, 0, 0.24, a + 0.52, 0, spInner, spMid, 8.2, 1));
    c2Parts.push(makeArchedSprigCard(3.4, 5.4, 0.18, 0, 8.8, 0, 0.16, a + 0.26, 0, spMid, spTip, 11.8, 3));
  }
  const crownLod2 = mergeGeometries(c2Parts)!;

  return { trunkLod0, crownLod0, trunkLod1, crownLod1, trunkLod2, crownLod2 };
}
