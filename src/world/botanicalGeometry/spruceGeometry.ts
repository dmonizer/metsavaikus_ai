import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../terrainMath';
import { seededRand } from './botanicalRandom';
import { buildButtressedTrunk, buildConnectedTube } from './tubePrimitives';
import { makeArchedSprigCard } from './sprigCard';
import type { AtlasQuad } from './sprigCard';


export type SpruceGrowthForm = 'lone' | 'woodland';

export function classifySpruceGrowthForm(
  openness: number,
  nearbyTallTrees: number,
  thicketFactor: number
): SpruceGrowthForm {
  if (thicketFactor >= 0.56) return 'woodland';
  if (nearbyTallTrees <= 1) return 'lone';
  if (openness >= 0.32 && nearbyTallTrees <= 2) return 'lone';
  return 'woodland';
}

export function buildSpruceGeometries() {
  const spine = [
    new THREE.Vector3(0, -0.42, 0),
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0, 0.72, 0),
    new THREE.Vector3(0.02, 2.5, 0.01),
    new THREE.Vector3(0.03, 5.4, -0.02),
    new THREE.Vector3(0.01, 8.6, 0.01),
    new THREE.Vector3(0, 11.4, 0),
    new THREE.Vector3(0, 13.8, 0),
  ];
  const radii = [0.34, 0.275, 0.23, 0.205, 0.17, 0.125, 0.068, 0.016];
  const trunkParts: THREE.BufferGeometry[] = [
    buildButtressedTrunk(spine, radii, {
      radialSegs: 10,
      rootCount: 5,
      rootFlare: 1.48,
      flareHeight: 1.25,
      rootPhase: 0.22,
      uvYScale: 0.3,
      colRoot: new THREE.Color(0x6c7c52),
      colTrunk: new THREE.Color(0xffffff),
    }),
  ];

  const deadRand = seededRand(331);
  const deadStartCol = new THREE.Color(0x786e66);
  const deadTipCol = new THREE.Color(0x524c47);
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const h = 1.12 + t * 2.15 + (deadRand() - 0.5) * 0.16;
    const a = i * 2.39996 + (deadRand() - 0.5) * 0.45;
    const trunkR = lerp(0.22, 0.185, t);
    const start = new THREE.Vector3(Math.cos(a) * (trunkR * 0.65), h, Math.sin(a) * (trunkR * 0.65));
    const len = 0.48 + (0.4 + 0.6 * t) * (0.42 + deadRand() * 0.58);
    const droop = -0.08 - deadRand() * 0.28;
    const mid = start.clone().add(
      new THREE.Vector3(
        Math.cos(a) * len * 0.56,
        droop * 0.42 + (deadRand() - 0.5) * 0.08,
        Math.sin(a) * len * 0.56
      )
    );
    const end = start.clone().add(
      new THREE.Vector3(
        Math.cos(a + (deadRand() - 0.5) * 0.25) * len,
        droop,
        Math.sin(a + (deadRand() - 0.5) * 0.25) * len
      )
    );
    trunkParts.push(
      buildConnectedTube({
        start,
        end: mid,
        rBot: 0.022 + deadRand() * 0.008,
        rTop: 0.012,
        radialSegs: 4,
        overlapStart: 0.05,
        colorStart: deadStartCol,
        colorEnd: deadTipCol,
      }),
      buildConnectedTube({
        start: mid,
        end,
        rBot: 0.012,
        rTop: 0.005,
        radialSegs: 3,
        overlapStart: 0.025,
        colorStart: deadTipCol,
        colorEnd: deadTipCol,
      })
    );
  }

  const liveRibCol = new THREE.Color(0x88766a);
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const h = 3.2 + t * 5.2;
    const a = i * 2.39996 + 0.8;
    const len = lerp(2.0, 1.0, t);
    const start = new THREE.Vector3(0, h, 0);
    const end = new THREE.Vector3(Math.cos(a) * len, h - 0.44 + t * 0.30, Math.sin(a) * len);
    trunkParts.push(
      buildConnectedTube({
        start,
        end,
        rBot: lerp(0.044, 0.024, t),
        rTop: 0.011,
        radialSegs: 4,
        overlapStart: 0.06,
        colorStart: liveRibCol,
        colorEnd: deadTipCol,
      })
    );
  }
  const trunkLod0 = mergeGeometries(trunkParts)!;

  const boughParts: THREE.BufferGeometry[] = [];
  const rand = seededRand(33);
  const spCore = new THREE.Color(0x5c754a);
  const spInner = new THREE.Color(0x7d9868);
  const spMid = new THREE.Color(0x9fb980);
  const spTip = new THREE.Color(0xcde09e);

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
    { y: 2.85, r: 0.24, w: 2.35, l: 2.75, count: 7, pitch: 1.72, arch: 0.42, quad: 0, drapes: 4 },
    { y: 3.78, r: 0.22, w: 2.28, l: 2.68, count: 8, pitch: 1.70, arch: 0.42, quad: 0, drapes: 4 },
    { y: 4.72, r: 0.20, w: 2.18, l: 2.55, count: 8, pitch: 1.66, arch: 0.40, quad: 0, drapes: 4 },
    { y: 5.66, r: 0.18, w: 2.04, l: 2.38, count: 7, pitch: 1.60, arch: 0.38, quad: 1, drapes: 4 },
    { y: 6.60, r: 0.16, w: 1.90, l: 2.22, count: 7, pitch: 1.54, arch: 0.36, quad: 1, drapes: 3 },
    { y: 7.54, r: 0.14, w: 1.74, l: 2.04, count: 7, pitch: 1.46, arch: 0.34, quad: 1, drapes: 3 },
    { y: 8.48, r: 0.12, w: 1.58, l: 1.84, count: 6, pitch: 1.38, arch: 0.30, quad: 1, drapes: 3 },
    { y: 9.42, r: 0.10, w: 1.40, l: 1.62, count: 6, pitch: 1.28, arch: 0.26, quad: 2, drapes: 2 },
    { y: 10.34, r: 0.08, w: 1.20, l: 1.42, count: 5, pitch: 1.16, arch: 0.22, quad: 2, drapes: 2 },
    { y: 11.22, r: 0.06, w: 0.98, l: 1.22, count: 5, pitch: 1.00, arch: 0.18, quad: 2, drapes: 0 },
    { y: 12.04, r: 0.04, w: 0.80, l: 1.06, count: 4, pitch: 0.80, arch: 0.12, quad: 2, drapes: 0 },
  ];

  for (let t = 0; t < tiers.length; t++) {
    const tier = tiers[t];
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + t * 0.72 + (rand() - 0.5) * 0.22;
      const q: AtlasQuad =
        tier.quad === 0 ? (i % 3 === 0 ? 1 : 0) : tier.quad === 1 ? (i % 3 === 0 ? 0 : 1) : 2;
      const wScale = 0.88 + rand() * 0.28;
      const lScale = 0.88 + rand() * 0.28;
      const py = tier.y + (rand() - 0.5) * 0.22;
      boughParts.push(
        makeArchedSprigCard(
          tier.w * wScale,
          tier.l * lScale,
          tier.arch,
          Math.sin(a) * tier.r,
          py,
          Math.cos(a) * tier.r,
          tier.pitch + (rand() - 0.5) * 0.18,
          a,
          (rand() - 0.5) * 0.32,
          i % 2 === 0 ? spInner : spMid,
          spTip,
          7.8,
          q
        )
      );
    }

    for (let d = 0; d < tier.drapes; d++) {
      const a = ((d + 0.5) / tier.drapes) * Math.PI * 2 + t * 1.15 + (rand() - 0.5) * 0.25;
      const rollSign = d % 2 === 0 ? 1 : -1;
      boughParts.push(
        makeArchedSprigCard(
          tier.w * 0.74,
          tier.l * 0.78,
          tier.arch * 0.55,
          Math.sin(a) * (tier.r * 0.45),
          tier.y + 0.18 + (rand() - 0.5) * 0.16,
          Math.cos(a) * (tier.r * 0.45),
          Math.min(2.12, tier.pitch + 0.34 + (rand() - 0.5) * 0.14),
          a,
          rollSign * (0.58 + rand() * 0.26),
          spCore,
          spMid,
          7.6,
          t < 5 ? 0 : 1
        )
      );
    }
  }

  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI + 0.15;
    boughParts.push(
      makeArchedSprigCard(1.08, 2.35, 0.08, 0, 12.18, 0, 0.14, a, (k % 2 === 0 ? 0.08 : -0.08), spMid, spTip, 13.5, 3)
    );
  }
  const crownLod0 = mergeGeometries(boughParts)!;

  const trunkLod1 = buildButtressedTrunk(
    [
      new THREE.Vector3(0, -0.35, 0),
      new THREE.Vector3(0, 0.7, 0),
      new THREE.Vector3(0, 6.8, 0),
      new THREE.Vector3(0, 13.5, 0),
    ],
    [0.29, 0.21, 0.14, 0.025],
    { radialSegs: 5, rootCount: 5, rootFlare: 1.0, flareHeight: 1.1, uvYScale: 0.3 }
  );
  const c1Parts: THREE.BufferGeometry[] = [];
  const lod1Tiers: Array<{ y: number; w: number; l: number; count: number; pitch: number; quad: AtlasQuad }> = [
    { y: 3.0, w: 2.85, l: 2.95, count: 5, pitch: 1.70, quad: 0 },
    { y: 4.55, w: 2.65, l: 2.75, count: 5, pitch: 1.64, quad: 0 },
    { y: 6.1, w: 2.40, l: 2.50, count: 5, pitch: 1.56, quad: 1 },
    { y: 7.65, w: 2.08, l: 2.20, count: 4, pitch: 1.46, quad: 1 },
    { y: 9.2, w: 1.72, l: 1.86, count: 4, pitch: 1.32, quad: 2 },
    { y: 10.65, w: 1.32, l: 1.50, count: 4, pitch: 1.10, quad: 2 },
    { y: 11.85, w: 0.96, l: 1.24, count: 3, pitch: 0.82, quad: 2 },
  ];
  for (let t = 0; t < lod1Tiers.length; t++) {
    const tier = lod1Tiers[t];
    for (let i = 0; i < tier.count; i++) {
      const a = (i / tier.count) * Math.PI * 2 + t * 0.75;
      c1Parts.push(
        makeArchedSprigCard(tier.w, tier.l, 0.42, 0, tier.y, 0, tier.pitch, a, (i % 2 === 0 ? 0.26 : -0.26), spInner, spTip, 7.6, tier.quad)
      );
    }
  }
  for (let k = 0; k < 3; k++) {
    c1Parts.push(
      makeArchedSprigCard(1.06, 2.35, 0.08, 0, 12.15, 0, 0.14, (k / 3) * Math.PI + 0.25, 0, spMid, spTip, 13.4, 3)
    );
  }
  const crownLod1 = mergeGeometries(c1Parts)!;

  const trunkLod2 = buildConnectedTube({
    start: new THREE.Vector3(0, -0.25, 0),
    end: new THREE.Vector3(0, 12.6, 0),
    rBot: 0.22,
    rTop: 0.035,
    radialSegs: 4,
  });
  const c2Parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    c2Parts.push(makeArchedSprigCard(4.6, 5.4, 0.26, 0, 2.7, 0, 0.28, a, 0, spCore, spMid, 7.2, 0));
    c2Parts.push(makeArchedSprigCard(3.8, 5.2, 0.24, 0, 6.2, 0, 0.24, a + 0.52, 0, spInner, spMid, 9.2, 1));
    c2Parts.push(makeArchedSprigCard(2.6, 4.8, 0.16, 0, 9.5, 0, 0.16, a + 0.26, 0, spMid, spTip, 12.0, 3));
  }
  const crownLod2 = mergeGeometries(c2Parts)!;

  return { trunkLod0, crownLod0, trunkLod1, crownLod1, trunkLod2, crownLod2 };
}
