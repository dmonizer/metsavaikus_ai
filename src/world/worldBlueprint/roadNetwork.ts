import { ROAD_STYLES } from '../roadStyles';
import {
  WORLD_LAYOUT_SCALE,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { clampWorld, makeRoadSegment, randRange, subdivideCatmullRom } from './seededGeometry';
import { isInsideAnyLake, sampleBaseDryTerrain } from './terrainSampling';
import type { LakeBlueprint, RoadKind, RoadSegmentBlueprint, RoadShapeKind } from './types';

const ROAD_SHAPES: RoadShapeKind[] = [
  'sweeping_ns',
  'diagonal_ne',
  'diagonal_nw',
  'elbow_bend',
  'forked_y',
];

/**
 * Nudges a polyline control point off the peat bog and freshwater lakes onto dry land.
 */
export function nudgeToDryRoadPoint(
  x: number,
  z: number,
  dryCos: number,
  drySin: number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[]
): { x: number; z: number } {
  let px = clampWorld(x, 38);
  let pz = clampWorld(z, 38);

  for (let iter = 0; iter < 18 * WORLD_LAYOUT_SCALE; iter++) {
    let pushed = false;
    const bogMask = evaluateRawBogMask(px, pz, bogLobes, bogBounds);
    if (bogMask > 0.08) {
      // Always push steadily toward the dry side of the map (never trapping a point in a bog corner)
      px = clampWorld(px + dryCos * 36, 38);
      pz = clampWorld(pz + drySin * 36, 38);
      pushed = true;
    }

    for (let i = 0; i < lakes.length; i++) {
      const lk = lakes[i];
      const safeR = Math.max(lk.rx, lk.rz) * 1.28 + 14;
      const dx = px - lk.x;
      const dz = pz - lk.z;
      const d = Math.hypot(dx, dz);
      if (d < safeR) {
        const inv = d > 0.1 ? 1 / d : 1;
        px = clampWorld(lk.x + (d > 0.1 ? dx * inv : dryCos) * (safeR + 6), 38);
        pz = clampWorld(lk.z + (d > 0.1 ? dz * inv : drySin) * (safeR + 6), 38);
        pushed = true;
      }
    }
    if (!pushed) break;
  }
  return { x: px, z: pz };
}

/**
 * Generates varied main road networks per seed (N-S sweep, NE/NW diagonals, elbow curve, Y-fork)
 * routing cleanly outside the peat bog and freshwater lakes, and determines dry road spawn.
 */
export function generateRoadNetwork(
  seed: number,
  rng: () => number,
  bogSectorAngle: number,
  bogCenterX: number,
  bogCenterZ: number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[]
): {
  roadShape: RoadShapeKind;
  roadSegments: RoadSegmentBlueprint[];
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  roadAmp1: number;
  roadFreq1: number;
  roadPhase1: number;
  roadAmp2: number;
  roadFreq2: number;
  roadPhase2: number;
} {
  // Dry side axis runs opposite the bog sector
  const dryAngle = bogSectorAngle + Math.PI;
  const dryCos = Math.cos(dryAngle);
  const drySin = Math.sin(dryAngle);
  const perpX = -drySin;
  const perpZ = dryCos;

  const roadShape = ROAD_SHAPES[Math.floor(rng() * ROAD_SHAPES.length)];
  const roadAmp1 = randRange(rng, 28, 65);
  const roadFreq1 = randRange(rng, 0.0052, 0.0082);
  const roadPhase1 = randRange(rng, -Math.PI, Math.PI);
  const roadAmp2 = randRange(rng, 10, 26);
  const roadFreq2 = randRange(rng, 0.011, 0.017);
  const roadPhase2 = randRange(rng, -Math.PI, Math.PI);

  const rawSpines: Array<Array<{ x: number; z: number }>> = [];
  const dryOffset = randRange(rng, 135, 225);

  const buildSpineFromAnchors = (anchors: Array<{ x: number; z: number }>) => {
    const nudged = anchors.map((pt) =>
      nudgeToDryRoadPoint(pt.x * WORLD_LAYOUT_SCALE, pt.z * WORLD_LAYOUT_SCALE, dryCos, drySin, bogLobes, bogBounds, lakes)
    );
    const smooth = subdivideCatmullRom(nudged, 4 * WORLD_LAYOUT_SCALE).map((pt) =>
      evaluateRawBogMask(pt.x, pt.z, bogLobes, bogBounds) > 0.14 || isInsideAnyLake(pt.x, pt.z, lakes, 8)
        ? nudgeToDryRoadPoint(pt.x, pt.z, dryCos, drySin, bogLobes, bogBounds, lakes)
        : pt
    );
    // Keep the longest contiguous dry run (prevents stale bog-corner points from poisoning the spine)
    let bestRun: Array<{ x: number; z: number }> = [];
    let curRun: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < smooth.length; i++) {
      const pt = smooth[i];
      const inBog = evaluateRawBogMask(pt.x, pt.z, bogLobes, bogBounds) > 0.22;
      if (inBog) {
        if (curRun.length > bestRun.length) bestRun = curRun;
        curRun = [];
        continue;
      }
      if (curRun.length > 0) {
        const prev = curRun[curRun.length - 1];
        const mx = (prev.x + pt.x) * 0.5;
        const mz = (prev.z + pt.z) * 0.5;
        if (evaluateRawBogMask(mx, mz, bogLobes, bogBounds) > 0.25) {
          if (curRun.length > bestRun.length) bestRun = curRun;
          curRun = [pt];
          continue;
        }
      }
      curRun.push(pt);
    }
    if (curRun.length > bestRun.length) bestRun = curRun;
    void bogCenterX;
    void bogCenterZ;
    return bestRun.length >= 2 ? bestRun : smooth;
  };

  if (roadShape === 'sweeping_ns') {
    const baseShift = dryCos * dryOffset * 0.72;
    const pts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i <= 8; i++) {
      const z = -545 + (i / 8) * 1090;
      const x =
        baseShift +
        Math.sin(z * roadFreq1 + roadPhase1) * roadAmp1 +
        Math.cos(z * roadFreq2 + roadPhase2) * roadAmp2;
      pts.push({ x, z });
    }
    rawSpines.push(buildSpineFromAnchors(pts));
  } else if (roadShape === 'diagonal_ne' || roadShape === 'diagonal_nw') {
    const diagSign = roadShape === 'diagonal_ne' ? 1 : -1;
    const shiftX = dryCos * dryOffset * 0.55;
    const shiftZ = drySin * dryOffset * 0.55;
    const pts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i <= 8; i++) {
      const u = (i / 8) * 2 - 1; // -1..1
      const baseX = u * 490 * diagSign + shiftX;
      const baseZ = u * 490 + shiftZ;
      const wave = Math.sin(u * Math.PI * 1.45 + roadPhase1) * roadAmp1 * 1.1;
      pts.push({
        x: baseX - wave * 0.7,
        z: baseZ + wave * 0.7 * diagSign,
      });
    }
    rawSpines.push(buildSpineFromAnchors(pts));
  } else if (roadShape === 'elbow_bend') {
    // Sweeps around the dry flank in a wide country arc connecting two sides of the map
    const cx = dryCos * dryOffset;
    const cz = drySin * dryOffset;
    const bendDir = rng() < 0.5 ? 1 : -1;
    const anchors = [
      { x: cx + perpX * -490 + dryCos * 25, z: cz + perpZ * -490 + drySin * 25 },
      { x: cx + perpX * -300 + dryCos * 60, z: cz + perpZ * -300 + drySin * 60 },
      { x: cx + perpX * -110 + dryCos * 105, z: cz + perpZ * -110 + drySin * 105 },
      { x: cx + perpX * 85 + dryCos * 95, z: cz + perpZ * 85 + drySin * 95 },
      { x: cx + perpX * 280 + dryCos * (55 + 30 * bendDir), z: cz + perpZ * 280 + drySin * (55 + 30 * bendDir) },
      { x: cx + perpX * 470 + dryCos * (20 - 45 * bendDir), z: cz + perpZ * 470 + drySin * (20 - 45 * bendDir) },
    ];
    rawSpines.push(buildSpineFromAnchors(anchors));
  } else {
    // 'forked_y': main trunk entering from the dry flank and forking into two dry gravel branches
    const jx = clampWorld(dryCos * (dryOffset * 0.78), 210);
    const jz = clampWorld(drySin * (dryOffset * 0.78), 210);
    const trunk = buildSpineFromAnchors([
      { x: jx + dryCos * 380 + perpX * randRange(rng, -85, 85), z: jz + drySin * 380 + perpZ * randRange(rng, -85, 85) },
      { x: jx + dryCos * 195 + perpX * randRange(rng, -45, 45), z: jz + drySin * 195 + perpZ * randRange(rng, -45, 45) },
      { x: jx, z: jz },
      { x: jx + perpX * 235 + dryCos * 45, z: jz + perpZ * 235 + drySin * 45 },
      { x: jx + perpX * 465 + dryCos * 15, z: jz + perpZ * 465 + drySin * 15 },
    ]);
    const branch = buildSpineFromAnchors([
      { x: jx, z: jz },
      { x: jx + perpX * -220 + dryCos * 45, z: jz + perpZ * -220 + drySin * 45 },
      { x: jx + perpX * -455 + dryCos * 20, z: jz + perpZ * -455 + drySin * 20 },
    ]);
    rawSpines.push(trunk, branch);
  }

  const roadSegments: RoadSegmentBlueprint[] = [];
  for (let spineIdx = 0; spineIdx < rawSpines.length; spineIdx++) {
    const spine = rawSpines[spineIdx];
    const spineKind: RoadKind = spineIdx === 0 ? 'gravel_road' : 'forest_track';
    for (let i = 0; i < spine.length - 1; i++) {
      const mx = (spine[i].x + spine[i + 1].x) * 0.5;
      const mz = (spine[i].z + spine[i + 1].z) * 0.5;
      if (evaluateRawBogMask(mx, mz, bogLobes, bogBounds) > 0.25) continue;
      roadSegments.push(
        makeRoadSegment(spine[i].x, spine[i].z, spine[i + 1].x, spine[i + 1].z, spineKind)
      );
    }
  }

  // Pick a clean dry spawn point on the primary spine near the central region
  const primarySpine = rawSpines[0];
  let bestSpawnIdx = Math.floor(primarySpine.length * 0.5);
  let bestSpawnScore = Infinity;
  for (let i = 4; i < primarySpine.length - 4; i++) {
    const pt = primarySpine[i];
    if (evaluateRawBogMask(pt.x, pt.z, bogLobes, bogBounds) > 0.02) continue;
    if (isInsideAnyLake(pt.x, pt.z, lakes, 28)) continue;
    // Keep seed 2026 spawn away from (-100, -100) test pad and close to center
    if (seed === 2026 && Math.hypot(pt.x + 100, pt.z + 100) < 65) continue;
    const score = Math.hypot(pt.x, pt.z);
    if (score < bestSpawnScore) {
      bestSpawnScore = score;
      bestSpawnIdx = i;
    }
  }

  const spawnPt = primarySpine[bestSpawnIdx];
  const nextPt = primarySpine[Math.max(0, bestSpawnIdx - 1)];
  const spawnYaw = Math.atan2(-(nextPt.x - spawnPt.x), -(nextPt.z - spawnPt.z));

  return {
    roadShape,
    roadSegments,
    spawnX: spawnPt.x,
    spawnZ: spawnPt.z,
    spawnYaw,
    roadAmp1,
    roadFreq1,
    roadPhase1,
    roadAmp2,
    roadFreq2,
    roadPhase2,
  };
}

export function populateRoadSegmentCants(
  roadSegments: RoadSegmentBlueprint[],
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): void {
  const endpointKey = (x: number, z: number): string => `${Math.round(x * 4)},${Math.round(z * 4)}`;
  const rawSums = new Map<string, { sum: number; count: number }>();

  const recordSample = (key: string, cant: number): void => {
    const prev = rawSums.get(key);
    if (prev) {
      prev.sum += cant;
      prev.count++;
    } else {
      rawSums.set(key, { sum: cant, count: 1 });
    }
  };

  for (let i = 0; i < roadSegments.length; i++) {
    const s = roadSegments[i];
    if (s.kind === 'single_track') {
      s.aCant = 0;
      s.bCant = 0;
      continue;
    }
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      s.aCant = 0;
      s.bCant = 0;
      continue;
    }
    const nx = -dz / len;
    const nz = dx / len;
    const span = s.kind === 'gravel_road' ? 3.25 : 1.65;
    const sampleCantAt = (px: number, pz: number): number => {
      if (evaluateRawBogMask(px, pz, bogLobes, bogBounds) > 0.18) return 0;
      const hPlus = sampleBaseDryTerrain(px + nx * span, pz + nz * span, hills, bogLobes, bogBounds);
      const hMinus = sampleBaseDryTerrain(px - nx * span, pz - nz * span, hills, bogLobes, bogBounds);
      return Math.abs(hPlus - hMinus) / (2 * span);
    };
    const cA = sampleCantAt(s.ax, s.az);
    const cB = sampleCantAt(s.bx, s.bz);
    s.aCant = cA;
    s.bCant = cB;
    recordSample(`${s.kind}:${endpointKey(s.ax, s.az)}`, cA);
    recordSample(`${s.kind}:${endpointKey(s.bx, s.bz)}`, cB);
  }

  for (let i = 0; i < roadSegments.length; i++) {
    const s = roadSegments[i];
    if (s.kind === 'single_track') continue;
    const aEntry = rawSums.get(`${s.kind}:${endpointKey(s.ax, s.az)}`);
    const bEntry = rawSums.get(`${s.kind}:${endpointKey(s.bx, s.bz)}`);
    if (aEntry && aEntry.count > 0) s.aCant = aEntry.sum / aEntry.count;
    if (bEntry && bEntry.count > 0) s.bCant = bEntry.sum / bEntry.count;
  }
}
