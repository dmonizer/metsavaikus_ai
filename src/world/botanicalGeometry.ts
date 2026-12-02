import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, smoothNoise } from './terrainMath';
import { seededRand } from './botanicalGeometry/botanicalRandom';
import { buildButtressedTrunk, buildConnectedTube } from './botanicalGeometry/tubePrimitives';
import { makeArchedSprigCard } from './botanicalGeometry/sprigCard';
import type { AtlasQuad } from './botanicalGeometry/sprigCard';

// ============================================================================
// 1. Silver Birch (Betula pendula) — Tall slender white trunk, dark fissured base,
//    fine ascending dark branches, tall airy columnar-oval feathery crown (kaasik.jpg)
// ============================================================================
export function buildBirchGeometries() {
  const spine = [
    new THREE.Vector3(0, -0.36, 0),
    new THREE.Vector3(0.01, 0.0, 0),
    new THREE.Vector3(0.03, 0.65, -0.02),
    new THREE.Vector3(0.08, 2.2, -0.04),
    new THREE.Vector3(0.18, 4.5, 0.05),
    new THREE.Vector3(0.24, 7.0, 0.14),
    new THREE.Vector3(0.17, 9.6, 0.11),
    new THREE.Vector3(0.26, 12.1, 0.06),
  ];
  const radii = [0.22, 0.175, 0.155, 0.138, 0.112, 0.082, 0.048, 0.018];
  const trunkParts: THREE.BufferGeometry[] = [
    buildButtressedTrunk(spine, radii, {
      radialSegs: 9,
      rootCount: 4,
      rootFlare: 0.72,
      flareHeight: 1.05,
      rootPhase: 0.35,
      uvYScale: 0.32,
      colRoot: new THREE.Color(0x9a9690),
      colTrunk: new THREE.Color(0xffffff),
    }),
  ];

  // 8 slender ascending dark-twigged birch limbs + secondary forks (kaasik2.webp)
  const twigBase = new THREE.Color(0xd2cbc2);
  const twigTip = new THREE.Color(0x4c4036);
  const branchSpecs: Array<{ tIdx: number; frac: number; dx: number; dy: number; dz: number; rBot: number }> = [
    { tIdx: 4, frac: 0.08, dx: -1.15, dy: 2.35, dz: 0.72, rBot: 0.048 },
    { tIdx: 4, frac: 0.36, dx: 1.18, dy: 2.25, dz: -0.68, rBot: 0.046 },
    { tIdx: 4, frac: 0.68, dx: 0.82, dy: 2.15, dz: 0.96, rBot: 0.042 },
    { tIdx: 4, frac: 0.94, dx: -0.88, dy: 2.05, dz: -0.82, rBot: 0.04 },
    { tIdx: 5, frac: 0.25, dx: -0.96, dy: 1.95, dz: 0.38, rBot: 0.036 },
    { tIdx: 5, frac: 0.56, dx: 0.92, dy: 1.85, dz: 0.44, rBot: 0.034 },
    { tIdx: 5, frac: 0.84, dx: -0.45, dy: 1.75, dz: -0.86, rBot: 0.03 },
    { tIdx: 6, frac: 0.28, dx: 0.64, dy: 1.55, dz: -0.52, rBot: 0.026 },
  ];

  const branchTips: THREE.Vector3[] = [];
  for (let i = 0; i < branchSpecs.length; i++) {
    const bs = branchSpecs[i];
    const start = spine[bs.tIdx].clone().lerp(spine[bs.tIdx + 1], bs.frac);
    const mid = start.clone().add(new THREE.Vector3(bs.dx * 0.52, bs.dy * 0.56, bs.dz * 0.52));
    const end = start.clone().add(new THREE.Vector3(bs.dx, bs.dy, bs.dz));
    trunkParts.push(
      buildConnectedTube({
        start,
        end: mid,
        rBot: bs.rBot,
        rTop: bs.rBot * 0.58,
        radialSegs: 5,
        overlapStart: 0.05,
        colorStart: twigBase,
        colorEnd: twigTip,
      }),
      buildConnectedTube({
        start: mid,
        end,
        rBot: bs.rBot * 0.58,
        rTop: 0.011,
        radialSegs: 4,
        overlapStart: 0.04,
        colorStart: twigTip,
        colorEnd: twigTip,
      })
    );
    // Secondary fine ascending fork off the mid-limb
    const forkEnd = mid.clone().add(new THREE.Vector3(-bs.dz * 0.42, bs.dy * 0.46, bs.dx * 0.42));
    trunkParts.push(
      buildConnectedTube({
        start: mid,
        end: forkEnd,
        rBot: bs.rBot * 0.42,
        rTop: 0.009,
        radialSegs: 4,
        overlapStart: 0.03,
        colorStart: twigTip,
        colorEnd: twigTip,
      })
    );
    branchTips.push(end, forkEnd);
  }
  const trunkLod0 = mergeGeometries(trunkParts)!;

  // 28 airy layered Silver Birch leaf sprays across all 4 atlas quadrants (tall feathery oval silhouette)
  const leafParts: THREE.BufferGeometry[] = [];
  const rand = seededRand(11);
  const colInner = new THREE.Color(0x88a464);
  const colMid = new THREE.Color(0xbcd286);
  const colSun = new THREE.Color(0xeef6ac);

  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    const a = i * 2.39996 + rand() * 0.45; // Golden-angle spiral around crown
    // Narrower elegant Baltic birch profile tapering smoothly at bottom & top
    const crownProfile = Math.sin(Math.pow(t, 0.78) * Math.PI * 0.92);
    const r = (0.28 + crownProfile * 1.18) * (0.72 + rand() * 0.46);
    const y = 4.65 + t * 6.85 + (rand() - 0.5) * 0.45;
    const cardW = 1.65 + (1 - Math.abs(t - 0.45)) * 0.72 + rand() * 0.35;
    const cardL = 1.95 + (1 - Math.abs(t - 0.4)) * 0.78 + rand() * 0.35;
    const isOuter = r > 0.85 || t > 0.68;
    // Choose botanically matched atlas quadrant: Q0 weeping outer/lower, Q1 airy mid-outer, Q2 core, Q3 crown tip
    const quad: AtlasQuad =
      t > 0.78 ? 3 : isOuter ? (i % 2 === 0 ? 0 : 1) : 2;
    const droopPitch = quad === 0 ? 0.88 + rand() * 0.36 : 0.46 + (rand() - 0.5) * 0.52;

    leafParts.push(
      makeArchedSprigCard(
        cardW,
        cardL,
        quad === 0 ? 0.52 : 0.36,
        0.2 + Math.cos(a) * r,
        y,
        0.09 + Math.sin(a) * r,
        droopPitch,
        a + (rand() - 0.5) * 0.7,
        (rand() - 0.5) * 0.45,
        isOuter ? colMid : colInner,
        isOuter ? colSun : colMid,
        8.6,
        quad
      )
    );
  }
  const crownLod0 = mergeGeometries(leafParts)!;

  // LOD1: Proportioned 12.0m slender birch trunk + 12 multi-quadrant sprays
  const trunkLod1 = mergeGeometries([
    buildButtressedTrunk(
      [
        new THREE.Vector3(0, -0.3, 0),
        new THREE.Vector3(0.02, 0.55, 0),
        new THREE.Vector3(0.14, 4.4, 0.04),
        new THREE.Vector3(0.22, 8.2, 0.1),
        new THREE.Vector3(0.25, 11.9, 0.06),
      ],
      [0.19, 0.145, 0.105, 0.065, 0.025],
      {
        radialSegs: 5,
        rootCount: 4,
        rootFlare: 0.55,
        flareHeight: 0.9,
        uvYScale: 0.32,
      }
    ),
    buildConnectedTube({
      start: new THREE.Vector3(0.18, 6.2, 0.08),
      end: new THREE.Vector3(-0.85, 8.5, 0.65),
      rBot: 0.042,
      rTop: 0.015,
      radialSegs: 4,
      colorStart: twigBase,
      colorEnd: twigTip,
    }),
    buildConnectedTube({
      start: new THREE.Vector3(0.2, 6.8, 0.09),
      end: new THREE.Vector3(0.95, 9.0, -0.62),
      rBot: 0.042,
      rTop: 0.015,
      radialSegs: 4,
      colorStart: twigBase,
      colorEnd: twigTip,
    }),
  ])!;
  const crownLod1Parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const a = i * 2.39996;
    const r = Math.sin(t * Math.PI * 0.9) * 0.95 + 0.18;
    const y = 4.9 + t * 6.5;
    const quad = (i % 4) as AtlasQuad;
    crownLod1Parts.push(
      makeArchedSprigCard(
        2.65 + rand() * 0.45,
        2.95 + rand() * 0.45,
        0.34,
        0.2 + Math.cos(a) * r,
        y,
        0.08 + Math.sin(a) * r,
        0.52 + (rand() - 0.5) * 0.4,
        a,
        (rand() - 0.5) * 0.35,
        t > 0.45 ? colMid : colInner,
        t > 0.45 ? colSun : colMid,
        8.6,
        quad
      )
    );
  }
  const crownLod1 = mergeGeometries(crownLod1Parts)!;

  // LOD2: Slender distant silhouette matching 12m height
  const trunkLod2 = buildConnectedTube({
    start: new THREE.Vector3(0, -0.25, 0),
    end: new THREE.Vector3(0.22, 11.4, 0.06),
    rBot: 0.165,
    rTop: 0.032,
    radialSegs: 4,
  });
  const crownLod2Parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    crownLod2Parts.push(
      makeArchedSprigCard(3.8, 6.8, 0.28, 0.2, 4.9, 0.08, 0.18, a, 0, colInner, colSun, 8.6, (i % 4) as AtlasQuad)
    );
  }
  const crownLod2 = mergeGeometries(crownLod2Parts)!;

  return { trunkLod0, crownLod0, trunkLod1, crownLod1, trunkLod2, crownLod2 };
}

export type { SpruceGrowthForm } from './botanicalGeometry/spruceGeometry';
export { classifySpruceGrowthForm, buildSpruceGeometries } from './botanicalGeometry/spruceGeometry';
export { buildLoneSpruceGeometries } from './botanicalGeometry/loneSpruceGeometry';
export { buildSpruceSaplingGeometries } from './botanicalGeometry/spruceSaplingGeometry';
export { buildErraticBoulderGeo } from './botanicalGeometry/boulderGeometry';
export type { ConnectedTubeSegment, ButtressedTrunkOpts } from './botanicalGeometry/tubePrimitives';
export { buildConnectedTube, buildButtressedTrunk } from './botanicalGeometry/tubePrimitives';
export type { AtlasQuad } from './botanicalGeometry/sprigCard';
export { makeArchedSprigCard } from './botanicalGeometry/sprigCard';
export type { TreeTopologyReport } from './botanicalGeometry/pineGeometry';
export { createBogPineSegments, buildBogPineGeometries, buildPineGeometries } from './botanicalGeometry/pineGeometry';
export { prepGeo, applyHeightGradient, measureGeometryBounds } from './botanicalGeometry/geometryAttributes';
