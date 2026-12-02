import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp } from '../terrainMath';
import { seededRand } from './botanicalRandom';
import { buildButtressedTrunk, buildConnectedTube } from './tubePrimitives';
import type { ConnectedTubeSegment } from './tubePrimitives';
import { makeArchedSprigCard } from './sprigCard';
import type { AtlasQuad } from './sprigCard';

export interface TreeTopologyReport {
  segments: ConnectedTubeSegment[];
  trunkEnd: THREE.Vector3;
  branchCount: number;
}

export function createBogPineSegments(): TreeTopologyReport {
  const p0 = new THREE.Vector3(0, -0.06, 0);
  const p1 = new THREE.Vector3(0.08, 1.05, 0.05);
  const p2 = new THREE.Vector3(-0.04, 1.94, 0.13);
  const p3 = new THREE.Vector3(-0.11, 2.62, 0.07);

  const b1Start = p1.clone().lerp(p2, 0.44);
  const b1End = b1Start.clone().add(new THREE.Vector3(-0.62, 0.62, -0.34));
  const b2Start = p1.clone().lerp(p2, 0.78);
  const b2End = b2Start.clone().add(new THREE.Vector3(0.58, 0.66, 0.26));
  const b3Start = p2.clone().lerp(p3, 0.42);
  const b3End = b3Start.clone().add(new THREE.Vector3(0.24, 0.56, -0.52));

  return {
    segments: [
      { start: p0, end: p1, rBot: 0.135, rTop: 0.095, radialSegs: 6, overlapStart: 0.02, overlapEnd: 0.04 },
      { start: p1, end: p2, rBot: 0.095, rTop: 0.062, radialSegs: 6, overlapStart: 0.04, overlapEnd: 0.04 },
      { start: p2, end: p3, rBot: 0.062, rTop: 0.025, radialSegs: 5, overlapStart: 0.04, overlapEnd: 0.02 },
      { start: b1Start, end: b1End, rBot: 0.052, rTop: 0.018, radialSegs: 5, overlapStart: 0.05, overlapEnd: 0.015 },
      { start: b2Start, end: b2End, rBot: 0.046, rTop: 0.016, radialSegs: 5, overlapStart: 0.05, overlapEnd: 0.015 },
      { start: b3Start, end: b3End, rBot: 0.036, rTop: 0.014, radialSegs: 5, overlapStart: 0.045, overlapEnd: 0.015 },
    ],
    trunkEnd: p3,
    branchCount: 3,
  };
}

export function buildPineGeometries() {
  const spine = [
    new THREE.Vector3(0, -0.38, 0),
    new THREE.Vector3(0, 0.0, 0),
    new THREE.Vector3(0.02, 0.8, 0.01),
    new THREE.Vector3(0.07, 3.6, 0.04),
    new THREE.Vector3(0.14, 7.2, -0.04),
    new THREE.Vector3(0.07, 10.8, -0.09),
    new THREE.Vector3(-0.02, 13.6, -0.04),
    new THREE.Vector3(-0.06, 15.1, 0.02),
  ];
  const radii = [0.32, 0.26, 0.225, 0.195, 0.162, 0.122, 0.072, 0.032];
  const trunkParts: THREE.BufferGeometry[] = [
    buildButtressedTrunk(spine, radii, {
      radialSegs: 9,
      rootCount: 5,
      rootFlare: 0.92,
      flareHeight: 1.35,
      rootPhase: 0.8,
      uvYScale: 0.26,
      colRoot: new THREE.Color(0x7c766e),
      colTrunk: new THREE.Color(0xffffff),
    }),
  ];

  const deadStubCol = new THREE.Color(0x6e665e);
  const stubRand = seededRand(218);
  for (let i = 0; i < 5; i++) {
    const h = 4.4 + i * 1.05 + (stubRand() - 0.5) * 0.4;
    const t = Math.min(1, h / 10.8);
    const start = spine[3].clone().lerp(spine[5], Math.max(0, (h - 3.6) / 7.2));
    const a = i * 2.25 + 0.5;
    const len = 0.42 + stubRand() * 0.48;
    const end = start.clone().add(
      new THREE.Vector3(Math.cos(a) * len, -0.14 + stubRand() * 0.16, Math.sin(a) * len)
    );
    trunkParts.push(
      buildConnectedTube({
        start,
        end,
        rBot: 0.032 - t * 0.008,
        rTop: 0.011,
        radialSegs: 4,
        overlapStart: 0.05,
        colorStart: deadStubCol,
        colorEnd: deadStubCol,
      })
    );
  }

  const boughConfigs = [
    { y: 9.8, ang: 0.4, reach: 2.95, rise: 1.05, kinkX: 0.35, kinkY: -0.22, rBot: 0.088 },
    { y: 10.4, ang: 2.45, reach: 2.85, rise: 1.15, kinkX: -0.32, kinkY: -0.18, rBot: 0.084 },
    { y: 11.1, ang: 4.55, reach: 2.65, rise: 1.28, kinkX: 0.28, kinkY: 0.14, rBot: 0.078 },
    { y: 11.7, ang: 1.38, reach: 2.5, rise: 1.2, kinkX: -0.26, kinkY: -0.12, rBot: 0.074 },
    { y: 12.3, ang: 3.62, reach: 2.32, rise: 1.25, kinkX: 0.25, kinkY: 0.18, rBot: 0.068 },
    { y: 12.9, ang: 5.58, reach: 2.05, rise: 1.18, kinkX: -0.22, kinkY: 0.12, rBot: 0.062 },
    { y: 13.5, ang: 0.92, reach: 1.72, rise: 1.12, kinkX: 0.18, kinkY: 0.16, rBot: 0.052 },
    { y: 14.0, ang: 3.12, reach: 1.42, rise: 0.96, kinkX: -0.16, kinkY: 0.18, rBot: 0.044 },
  ];

  const crownAnchors: Array<{ pos: THREE.Vector3; ang: number; tier: number; outer: boolean }> = [];
  for (let i = 0; i < boughConfigs.length; i++) {
    const bc = boughConfigs[i];
    const segT = Math.min(1, Math.max(0, (bc.y - 7.2) / 7.9));
    const baseX = lerp(0.14, -0.05, segT);
    const baseZ = lerp(-0.04, 0.01, segT);
    const start = new THREE.Vector3(baseX, bc.y, baseZ);
    const dirX = Math.cos(bc.ang);
    const dirZ = Math.sin(bc.ang);
    const perpX = -dirZ;
    const perpZ = dirX;

    const mid = start.clone().add(
      new THREE.Vector3(
        dirX * bc.reach * 0.54 + perpX * bc.kinkX,
        bc.rise * 0.42 + bc.kinkY,
        dirZ * bc.reach * 0.54 + perpZ * bc.kinkX
      )
    );
    const end = start.clone().add(
      new THREE.Vector3(dirX * bc.reach, bc.rise, dirZ * bc.reach)
    );
    const forkEnd = mid.clone().add(
      new THREE.Vector3(
        dirX * bc.reach * 0.44 + perpX * (i % 2 === 0 ? 0.72 : -0.72),
        bc.rise * 0.58 + 0.25,
        dirZ * bc.reach * 0.44 + perpZ * (i % 2 === 0 ? 0.72 : -0.72)
      )
    );

    trunkParts.push(
      buildConnectedTube({
        start,
        end: mid,
        rBot: bc.rBot,
        rTop: bc.rBot * 0.62,
        radialSegs: 5,
        overlapStart: 0.07,
      }),
      buildConnectedTube({
        start: mid,
        end,
        rBot: bc.rBot * 0.62,
        rTop: 0.022,
        radialSegs: 5,
        overlapStart: 0.05,
      }),
      buildConnectedTube({
        start: mid,
        end: forkEnd,
        rBot: bc.rBot * 0.46,
        rTop: 0.016,
        radialSegs: 4,
        overlapStart: 0.04,
      })
    );

    const tier = i / (boughConfigs.length - 1);
    crownAnchors.push(
      { pos: end, ang: bc.ang, tier, outer: true },
      { pos: forkEnd, ang: bc.ang + (i % 2 === 0 ? 0.6 : -0.6), tier, outer: true },
      { pos: mid.clone().lerp(end, 0.55), ang: bc.ang + 0.25, tier, outer: false }
    );
  }
  const trunkLod0 = mergeGeometries(trunkParts)!;

  const needleParts: THREE.BufferGeometry[] = [];
  const rand = seededRand(22);
  const pineInner = new THREE.Color(0x96b280);
  const pineMid = new THREE.Color(0xc0d898);
  const pineSun = new THREE.Color(0xe4f2b4);

  for (let i = 0; i < crownAnchors.length; i++) {
    const anc = crownAnchors[i];
    const quad: AtlasQuad =
      anc.tier > 0.75 ? 3 : anc.outer ? ((i % 2 === 0 ? 0 : 1) as AtlasQuad) : 2;
    const w = (anc.outer ? 2.25 : 1.95) + rand() * 0.65;
    const l = (anc.outer ? 2.15 : 1.85) + rand() * 0.58;
    const cx = anc.pos.x + (rand() - 0.5) * 0.22;
    const cy = anc.pos.y - 0.16 + (rand() - 0.5) * 0.18;
    const cz = anc.pos.z + (rand() - 0.5) * 0.22;
    const baseYaw = anc.ang + (rand() - 0.5) * 0.55;

    needleParts.push(
      makeArchedSprigCard(
        w,
        l,
        0.34,
        cx,
        cy,
        cz,
        0.96 + (rand() - 0.5) * 0.36,
        baseYaw,
        (rand() - 0.5) * 0.32,
        anc.outer ? pineMid : pineInner,
        anc.tier > 0.4 ? pineSun : pineMid,
        13.2,
        quad
      )
    );

    if (anc.outer || i % 2 === 0) {
      const crossQuad = ((quad + 1) % 4) as AtlasQuad;
      needleParts.push(
        makeArchedSprigCard(
          w * 0.86,
          l * 0.84,
          0.26,
          cx + (rand() - 0.5) * 0.28,
          cy + 0.14,
          cz + (rand() - 0.5) * 0.28,
          0.52 + (rand() - 0.5) * 0.34,
          baseYaw + 1.38 + (rand() - 0.5) * 0.4,
          (rand() - 0.5) * 0.36,
          pineInner,
          anc.tier > 0.35 ? pineSun : pineMid,
          13.4,
          crossQuad
        )
      );
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + 0.35;
    needleParts.push(
      makeArchedSprigCard(
        2.55,
        2.35,
        0.36,
        -0.04 + Math.cos(a) * 0.26,
        14.45 + (k % 2) * 0.26,
        0.02 + Math.sin(a) * 0.26,
        0.74 + (k % 2) * 0.22,
        a,
        0.1,
        pineMid,
        pineSun,
        14.2,
        k % 2 === 0 ? 3 : 1
      )
    );
  }
  const crownLod0 = mergeGeometries(needleParts)!;

  const trunkLod1 = mergeGeometries([
    buildButtressedTrunk(
      [
        new THREE.Vector3(0, -0.32, 0),
        new THREE.Vector3(0.02, 0.7, 0),
        new THREE.Vector3(0.12, 7.2, -0.04),
        new THREE.Vector3(-0.04, 14.8, 0),
      ],
      [0.27, 0.21, 0.15, 0.042],
      { radialSegs: 5, rootCount: 4, rootFlare: 0.65, flareHeight: 1.1, uvYScale: 0.26 }
    ),
    buildConnectedTube({
      start: new THREE.Vector3(0.05, 10.6, -0.04),
      end: new THREE.Vector3(-2.45, 11.9, 0.8),
      rBot: 0.068,
      rTop: 0.022,
      radialSegs: 4,
    }),
    buildConnectedTube({
      start: new THREE.Vector3(0.03, 11.2, -0.05),
      end: new THREE.Vector3(2.35, 12.5, -0.9),
      rBot: 0.066,
      rTop: 0.022,
      radialSegs: 4,
    }),
    buildConnectedTube({
      start: new THREE.Vector3(0.01, 12.1, -0.04),
      end: new THREE.Vector3(0.4, 13.4, 2.05),
      rBot: 0.06,
      rTop: 0.02,
      radialSegs: 4,
    }),
  ])!;
  const crownLod1Parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const a = i * 2.39996;
    const r = (1 - t * 0.48) * (0.55 + rand() * 1.45);
    const y = 10.6 + t * 4.1;
    crownLod1Parts.push(
      makeArchedSprigCard(
        2.85 + rand() * 0.45,
        2.65 + rand() * 0.45,
        0.32,
        Math.cos(a) * r,
        y,
        Math.sin(a) * r,
        0.86 + (rand() - 0.5) * 0.4,
        a,
        (rand() - 0.5) * 0.35,
        t < 0.4 ? pineInner : pineMid,
        t > 0.55 ? pineSun : pineMid,
        13.2,
        (i % 4) as AtlasQuad
      )
    );
  }
  const crownLod1 = mergeGeometries(crownLod1Parts)!;

  const trunkLod2 = buildConnectedTube({
    start: new THREE.Vector3(0, -0.25, 0),
    end: new THREE.Vector3(-0.04, 14.4, 0),
    rBot: 0.22,
    rTop: 0.048,
    radialSegs: 4,
  });
  const crownLod2Parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    crownLod2Parts.push(
      makeArchedSprigCard(5.1, 4.6, 0.34, 0, 10.6, 0, 0.34, a, 0, pineInner, pineSun, 13.2, (i % 4) as AtlasQuad)
    );
  }
  const crownLod2 = mergeGeometries(crownLod2Parts)!;

  return { trunkLod0, crownLod0, trunkLod1, crownLod1, trunkLod2, crownLod2 };
}

export function buildBogPineGeometries() {
  const topo = createBogPineSegments();
  const trunk = mergeGeometries(topo.segments.map((s) => buildConnectedTube(s)))!;

  const anchors = [
    topo.trunkEnd,
    topo.segments[3].end,
    topo.segments[4].end,
    topo.segments[5].end,
    topo.segments[2].start.clone().lerp(topo.segments[2].end, 0.6),
  ];
  const needleParts: THREE.BufferGeometry[] = [];
  const rand = seededRand(29);
  const bogDark = new THREE.Color(0x6e8854);
  const bogTip = new THREE.Color(0xa4be72);
  for (let i = 0; i < 16; i++) {
    const anchor = anchors[i % anchors.length];
    const a = (i / 16) * Math.PI * 5 + rand() * 0.6;
    const r = 0.04 + rand() * 0.22;
    const dy = (rand() - 0.35) * 0.22;
    needleParts.push(
      makeArchedSprigCard(
        0.78 + rand() * 0.36,
        0.72 + rand() * 0.32,
        0.18,
        anchor.x + Math.cos(a) * r,
        anchor.y + dy - 0.15,
        anchor.z + Math.sin(a) * r,
        0.65 + (rand() - 0.5) * 0.6,
        a,
        (rand() - 0.5) * 0.45,
        bogDark,
        bogTip,
        2.6,
        (i % 4) as AtlasQuad
      )
    );
  }
  return { trunk, crown: mergeGeometries(needleParts)! };
}
