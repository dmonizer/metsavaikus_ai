import { createSeededRandom } from './seededRandom';
import { ROAD_STYLES } from './roadStyles';
import {
  WORLD_HALF,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from './terrainRelief';
import {
  generateBogLakeSystems,
  generateLargePeatBog,
  generateSwampIslands,
} from './worldBlueprint/bog';
import { generateAbandonedForestHuts } from './worldBlueprint/forestHuts';
import { generateEstonianHills } from './worldBlueprint/hills';
import { generateFreshwaterLakes } from './worldBlueprint/lakes';
import {
  buildUniformGrid,
  clampWorld,
  distToSegment2D,
  makeRoadSegment,
  nearestPointOnSegments,
  randRange,
  subdivideCatmullRom,
} from './worldBlueprint/seededGeometry';
import { populateStreamCulverts } from './worldBlueprint/streamCulverts';
import { generateDownhillStreams } from './worldBlueprint/streams';
import { generateVillages } from './worldBlueprint/villages';
import { isInsideAnyLake, minDistToStreams, sampleBaseDryTerrain } from './worldBlueprint/terrainSampling';
import type {
  BuildingPadBlueprint,
  LakeBlueprint,
  MajorStructureSiteBlueprint,
  RoadKind,
  RoadSegmentBlueprint,
  RoadShapeKind,
  StreamBlueprint,
  SwampIslandBlueprint,
  VillageBlueprint,
  WorldBlueprint,
} from './worldBlueprint/types';

export { STREAM_SAMPLE_MARGIN } from './worldBlueprint/types';
export { MIN_VILLAGE_HOUSE_SEPARATION } from './worldBlueprint/villages';
export type {
  BuildingBlueprint,
  BuildingPadBlueprint,
  ForestHutBlueprint,
  HutDecayState,
  LakeBlueprint,
  MajorStructureArchetype,
  MajorStructureSiteBlueprint,
  RoadKind,
  RoadSegmentBlueprint,
  RoadShapeKind,
  StreamBlueprint,
  StreamCulvertBlueprint,
  StreamPointBlueprint,
  StreamRegime,
  SwampIslandBlueprint,
  UniformSpatialGrid,
  VillageBlueprint,
  WorldBlueprint,
} from './worldBlueprint/types';

const ROAD_SHAPES: RoadShapeKind[] = [
  'sweeping_ns',
  'diagonal_ne',
  'diagonal_nw',
  'elbow_bend',
  'forked_y',
];

/**
 * Evaluates the approximate primary road X for a given Z from main-road segments.
 * Kept for compatibility with helpers that query a horizontal road offset.
 */
export function evalMainRoadX(z: number, bp: WorldBlueprint): number {
  let bestX = bp.spawnX;
  let bestErr = Infinity;
  for (let i = 0; i < bp.roadSegments.length; i++) {
    const seg = bp.roadSegments[i];
    if (!seg.isMainRoad) continue;
    const minZ = Math.min(seg.az, seg.bz);
    const maxZ = Math.max(seg.az, seg.bz);
    if (z >= minZ && z <= maxZ) {
      const dz = seg.bz - seg.az;
      const t = Math.abs(dz) > 1e-4 ? (z - seg.az) / dz : 0.5;
      const x = seg.ax + (seg.bx - seg.ax) * t;
      const err = Math.abs(x - bp.spawnX) * 0.001;
      if (err < bestErr) {
        bestErr = err;
        bestX = x;
      }
    } else {
      const dEdge = Math.min(Math.abs(z - minZ), Math.abs(z - maxZ)) + 1;
      if (dEdge < bestErr) {
        bestErr = dEdge;
        bestX = Math.abs(z - seg.az) < Math.abs(z - seg.bz) ? seg.ax : seg.bx;
      }
    }
  }
  return bestX;
}

/**
 * Nudges a polyline control point off the peat bog and freshwater lakes onto dry land.
 */
function nudgeToDryRoadPoint(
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

  for (let iter = 0; iter < 18; iter++) {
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
function generateRoadNetwork(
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
      nudgeToDryRoadPoint(pt.x, pt.z, dryCos, drySin, bogLobes, bogBounds, lakes)
    );
    const smooth = subdivideCatmullRom(nudged, 4).map((pt) =>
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

/**
 * Links a dry bog-edge trailhead to nearby bog islands (preferring large hut islands) via wooden boardwalks.
 */
function generateBoardwalkLinks(
  bogCenterX: number,
  bogCenterZ: number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  swampIslands: readonly SwampIslandBlueprint[],
  roadSegments: RoadSegmentBlueprint[]
): Array<{ ax: number; az: number; bx: number; bz: number }> {
  const boardwalkLinks: Array<{ ax: number; az: number; bx: number; bz: number }> = [];
  if (swampIslands.length === 0) return boardwalkLinks;

  // Pick the bog island closest to any main gravel road to start the boardwalk
  let firstIsl = swampIslands[0];
  let bestRoadDist = Infinity;
  let bestRoadPt = { x: 0, z: 0 };

  for (const isl of swampIslands) {
    const np = nearestPointOnSegments(isl.x, isl.z, roadSegments, true);
    if (np.dist < bestRoadDist) {
      bestRoadDist = np.dist;
      firstIsl = isl;
      bestRoadPt = { x: np.x, z: np.z };
    }
  }

  // March from firstIsl toward the nearest main road until exiting the peat bog for the trailhead
  const dx = bestRoadPt.x - firstIsl.x;
  const dz = bestRoadPt.z - firstIsl.z;
  const totalD = Math.hypot(dx, dz) || 1;
  const ux = dx / totalD;
  const uz = dz / totalD;

  let trailheadX = firstIsl.x + ux * (firstIsl.radius + 32);
  let trailheadZ = firstIsl.z + uz * (firstIsl.radius + 32);
  for (let d = firstIsl.radius + 14; d <= Math.min(totalD, 260); d += 10) {
    const px = firstIsl.x + ux * d;
    const pz = firstIsl.z + uz * d;
    if (evaluateRawBogMask(px, pz, bogLobes, bogBounds) < 0.24) {
      trailheadX = px;
      trailheadZ = pz;
      break;
    }
  }

  const trailheadSpan = Math.hypot(trailheadX - bestRoadPt.x, trailheadZ - bestRoadPt.z);
  if (trailheadSpan >= 4 && trailheadSpan < 260) {
    const dirX = (trailheadX - bestRoadPt.x) / trailheadSpan;
    const dirZ = (trailheadZ - bestRoadPt.z) / trailheadSpan;
    const perpX = -dirZ;
    const perpZ = dirX;
    const wobble = Math.min(7, trailheadSpan * 0.08);
    const anchors =
      trailheadSpan > 34
        ? [
            { x: bestRoadPt.x, z: bestRoadPt.z },
            {
              x: bestRoadPt.x + dirX * trailheadSpan * 0.33 + perpX * wobble,
              z: bestRoadPt.z + dirZ * trailheadSpan * 0.33 + perpZ * wobble,
            },
            {
              x: bestRoadPt.x + dirX * trailheadSpan * 0.67 - perpX * wobble * 0.8,
              z: bestRoadPt.z + dirZ * trailheadSpan * 0.67 - perpZ * wobble * 0.8,
            },
            { x: trailheadX, z: trailheadZ },
          ]
        : [
            { x: bestRoadPt.x, z: bestRoadPt.z },
            {
              x: (bestRoadPt.x + trailheadX) * 0.5 + perpX * wobble * 0.5,
              z: (bestRoadPt.z + trailheadZ) * 0.5 + perpZ * wobble * 0.5,
            },
            { x: trailheadX, z: trailheadZ },
          ];
    const smooth = subdivideCatmullRom(anchors, 4);
    for (let i = 0; i < smooth.length - 1; i++) {
      const a = smooth[i];
      const b = smooth[i + 1];
      if (evaluateRawBogMask((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, bogLobes, bogBounds) > 0.28) continue;
      roadSegments.push(makeRoadSegment(a.x, a.z, b.x, b.z, 'single_track'));
    }
  }

  // Boardwalk from trailhead to first island, then chain 2-3 nearby islands (prioritizing hut islands)
  boardwalkLinks.push({
    ax: trailheadX,
    az: trailheadZ,
    bx: firstIsl.x,
    bz: firstIsl.z,
  });

  const visited = new Set<string>([firstIsl.id]);
  let current = firstIsl;
  for (let step = 0; step < 3; step++) {
    let bestNext: SwampIslandBlueprint | null = null;
    let bestScore = Infinity;
    for (const cand of swampIslands) {
      if (visited.has(cand.id)) continue;
      const d = Math.hypot(cand.x - current.x, cand.z - current.z);
      if (d > 220) continue;
      // Gently favor larger hut islands so boardwalk leads somewhere atmospheric
      const score = d - (cand.hut ? 45 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestNext = cand;
      }
    }
    if (!bestNext) break;
    visited.add(bestNext.id);
    boardwalkLinks.push({
      ax: current.x,
      az: current.z,
      bx: bestNext.x,
      bz: bestNext.z,
    });
    current = bestNext;
  }

  // Suppress unused variable warning while keeping signature clean
  void bogCenterX;
  void bogCenterZ;

  return boardwalkLinks;
}

function generateWoodlandTracksAndFootpaths(
  seed: number,
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  streams: readonly StreamBlueprint[],
  villages: readonly VillageBlueprint[],
  roadSegments: RoadSegmentBlueprint[]
): void {
  const housePositions: Array<{ x: number; z: number }> = [];
  for (const v of villages) {
    for (const b of v.buildings) {
      housePositions.push({ x: v.x + b.offsetX, z: v.z + b.offsetZ });
    }
  }

  const isDryTrackPoint = (x: number, z: number, minHouseDist: number): boolean => {
    if (Math.abs(x) > WORLD_HALF - 58 || Math.abs(z) > WORLD_HALF - 58) return false;
    if (seed === 2026 && Math.hypot(x + 100, z + 100) < 34) return false;
    if (evaluateRawBogMask(x, z, bogLobes, bogBounds) > 0.14) return false;
    if (isInsideAnyLake(x, z, lakes, 10)) return false;
    if (minDistToStreams(x, z, streams) < 7.5) return false;
    for (let i = 0; i < housePositions.length; i++) {
      if (Math.hypot(x - housePositions[i].x, z - housePositions[i].z) < minHouseDist) return false;
    }
    return true;
  };

  const trySpawnBranch = (
    sourcePool: readonly RoadSegmentBlueprint[],
    kind: RoadKind,
    minLength: number,
    maxLength: number,
    anchorCount: number,
    maxTurnRad: number,
    minHouseDist: number
  ): boolean => {
    if (sourcePool.length === 0) return false;
    for (let attempt = 0; attempt < 36; attempt++) {
      const seg = sourcePool[Math.floor(rng() * sourcePool.length)];
      const t = randRange(rng, 0.2, 0.8);
      const startX = seg.ax + (seg.bx - seg.ax) * t;
      const startZ = seg.az + (seg.bz - seg.az) * t;
      if (evaluateRawBogMask(startX, startZ, bogLobes, bogBounds) > 0.1) continue;

      const segDx = seg.bx - seg.ax;
      const segDz = seg.bz - seg.az;
      const baseAngle = Math.atan2(segDz, segDx);
      const side = rng() < 0.5 ? 1 : -1;
      let heading = baseAngle + side * randRange(rng, Math.PI * 0.34, Math.PI * 0.66);

      const totalLength = randRange(rng, minLength, maxLength);
      const stepLength = totalLength / anchorCount;
      const anchors: Array<{ x: number; z: number }> = [{ x: startX, z: startZ }];
      let curX = startX;
      let curZ = startZ;
      let valid = true;

      for (let s = 0; s < anchorCount; s++) {
        heading += randRange(rng, -maxTurnRad, maxTurnRad);
        const nextX = curX + Math.cos(heading) * stepLength;
        const nextZ = curZ + Math.sin(heading) * stepLength;
        const midX = (curX + nextX) * 0.5;
        const midZ = (curZ + nextZ) * 0.5;
        if (!isDryTrackPoint(nextX, nextZ, minHouseDist) || !isDryTrackPoint(midX, midZ, minHouseDist)) {
          valid = false;
          break;
        }
        anchors.push({ x: nextX, z: nextZ });
        curX = nextX;
        curZ = nextZ;
      }

      if (!valid) continue;

      const smooth = subdivideCatmullRom(anchors, kind === 'single_track' ? 4 : 3);
      let pathClear = true;
      for (let i = 1; i < smooth.length; i++) {
        const pt = smooth[i];
        if (!isDryTrackPoint(pt.x, pt.z, minHouseDist * 0.82)) {
          pathClear = false;
          break;
        }
      }
      if (!pathClear) continue;

      for (let i = 0; i < smooth.length - 1; i++) {
        roadSegments.push(makeRoadSegment(smooth[i].x, smooth[i].z, smooth[i + 1].x, smooth[i + 1].z, kind));
      }
      return true;
    }
    return false;
  };

  const gravelPool = roadSegments.filter((s) => s.kind === 'gravel_road');
  const targetForestTracks = 2;
  for (let i = 0; i < targetForestTracks; i++) {
    trySpawnBranch(gravelPool, 'forest_track', 85, 165, 4, 0.38, 22);
  }

  const singleSourcePool = roadSegments.filter((s) => s.kind !== 'single_track');
  const targetSingleTracks = 3;
  for (let i = 0; i < targetSingleTracks; i++) {
    trySpawnBranch(singleSourcePool, 'single_track', 60, 130, 5, 0.62, 18);
  }
}

export interface HouseObstacle {
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
}

export function relocateHouseOffRoad(
  house: HouseObstacle,
  roadSegments: readonly RoadSegmentBlueprint[]
): HouseObstacle & { moved: boolean } {
  const gravelOnly = roadSegments.filter((s) => s.kind === 'gravel_road');
  const nearest = nearestPointOnSegments(house.x, house.z, gravelOnly, true);
  const minClear = Math.hypot(house.w * 0.5, house.d * 0.5) + 5.8;
  if (nearest.dist >= minClear || !Number.isFinite(nearest.dist)) {
    return { ...house, moved: false };
  }
  let dx = house.x - nearest.x;
  let dz = house.z - nearest.z;
  let len = Math.hypot(dx, dz);
  if (len < 1e-3) {
    dx = Math.cos(house.rotY);
    dz = -Math.sin(house.rotY);
    len = Math.hypot(dx, dz) || 1;
  }
  const targetDist = minClear + 3.5;
  const nx = clampWorld(nearest.x + (dx / len) * targetDist, 65);
  const nz = clampWorld(nearest.z + (dz / len) * targetDist, 65);
  const facingRotY = Math.atan2(nearest.x - nx, nearest.z - nz);
  return {
    ...house,
    x: nx,
    z: nz,
    rotY: facingRotY,
    moved: true,
  };
}

export function detourTracksAroundHouses(
  roadSegments: RoadSegmentBlueprint[],
  houses: readonly HouseObstacle[]
): RoadSegmentBlueprint[] {
  if (houses.length === 0 || roadSegments.length === 0) return roadSegments;

  let current = roadSegments;
  for (const house of houses) {
    const houseRadius = Math.hypot(house.w * 0.5, house.d * 0.5);
    const fwdX = Math.sin(house.rotY);
    const fwdZ = Math.cos(house.rotY);
    const rightX = Math.cos(house.rotY);
    const rightZ = -Math.sin(house.rotY);

    const next: RoadSegmentBlueprint[] = [];
    let i = 0;
    while (i < current.length) {
      const seg = current[i];
      if (seg.kind === 'gravel_road') {
        next.push(seg);
        i++;
        continue;
      }

      const clearR = houseRadius + (seg.kind === 'forest_track' ? 3.2 : 1.9);
      if (distToSegment2D(house.x, house.z, seg.ax, seg.az, seg.bx, seg.bz) >= clearR) {
        next.push(seg);
        i++;
        continue;
      }

      const kind = seg.kind;
      let j = i;
      while (j + 1 < current.length) {
        const cur = current[j];
        const nxt = current[j + 1];
        if (nxt.kind !== kind) break;
        if (Math.hypot(cur.bx - nxt.ax, cur.bz - nxt.az) > 0.25) break;
        if (distToSegment2D(house.x, house.z, nxt.ax, nxt.az, nxt.bx, nxt.bz) >= clearR) break;
        j++;
      }

      const startPt = { x: current[i].ax, z: current[i].az };
      const endPt = { x: current[j].bx, z: current[j].bz };
      const startInside = Math.hypot(startPt.x - house.x, startPt.z - house.z) < clearR;
      const endInside = Math.hypot(endPt.x - house.x, endPt.z - house.z) < clearR;

      const frontPassDist = Math.max(clearR + 0.8, house.d * 0.5 + (kind === 'forest_track' ? 6.5 : 4.8));
      const sidePassDist = Math.max(clearR + 0.8, house.w * 0.5 + (kind === 'forest_track' ? 6.0 : 4.4));
      const frontPt = {
        x: house.x + fwdX * frontPassDist,
        z: house.z + fwdZ * frontPassDist,
      };

      const pushDetour = (anchors: Array<{ x: number; z: number }>) => {
        if (anchors.length < 2) return;
        const smooth = subdivideCatmullRom(anchors, 3);
        for (let k = 0; k < smooth.length - 1; k++) {
          const a = smooth[k];
          const b = smooth[k + 1];
          if (Math.hypot(b.x - a.x, b.z - a.z) < 0.25) continue;
          next.push(makeRoadSegment(a.x, a.z, b.x, b.z, kind));
        }
      };

      const sideWaypointFor = (pt: { x: number; z: number }) => {
        const dx = pt.x - house.x;
        const dz = pt.z - house.z;
        const sideSign = dx * rightX + dz * rightZ >= 0 ? 1 : -1;
        return {
          x: house.x + rightX * sidePassDist * sideSign + fwdX * (house.d * 0.3),
          z: house.z + rightZ * sidePassDist * sideSign + fwdZ * (house.d * 0.3),
        };
      };

      if (startInside && endInside) {
        i = j + 1;
        continue;
      }

      if (startInside) {
        const endDot = (endPt.x - house.x) * fwdX + (endPt.z - house.z) * fwdZ;
        const anchors = endDot < 0 ? [frontPt, sideWaypointFor(endPt), endPt] : [frontPt, endPt];
        pushDetour(anchors);
      } else if (endInside) {
        const startDot = (startPt.x - house.x) * fwdX + (startPt.z - house.z) * fwdZ;
        const anchors = startDot < 0 ? [startPt, sideWaypointFor(startPt), frontPt] : [startPt, frontPt];
        pushDetour(anchors);
      } else {
        const startDot = (startPt.x - house.x) * fwdX + (startPt.z - house.z) * fwdZ;
        const endDot = (endPt.x - house.x) * fwdX + (endPt.z - house.z) * fwdZ;
        const anchors: Array<{ x: number; z: number }> = [startPt];
        if (startDot < house.d * 0.15) anchors.push(sideWaypointFor(startPt));
        anchors.push(frontPt);
        if (endDot < house.d * 0.15) anchors.push(sideWaypointFor(endPt));
        anchors.push(endPt);
        pushDetour(anchors);
      }

      i = j + 1;
    }
    current = next;
  }

  return current;
}

function populateRoadSegmentCants(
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

export function createWorldBlueprint(seed: number): WorldBlueprint {
  const rng = createSeededRandom(seed, 0x9e3779b9);

  const {
    bogLobes,
    bogBounds,
    bogCenterX,
    bogCenterZ,
    bogRadius,
    bogAreaFraction,
    sectorAngle,
  } = generateLargePeatBog(seed, rng);

  const bogPools = generateBogLakeSystems(rng, bogLobes, bogBounds);
  const swampIslands = generateSwampIslands(rng, bogLobes, bogBounds, bogPools);
  const hillMassifs = generateEstonianHills(rng, bogLobes, bogBounds);
  const lakes = generateFreshwaterLakes(seed, rng, hillMassifs, bogLobes, bogBounds);

  const {
    roadShape,
    roadSegments,
    spawnX,
    spawnZ,
    spawnYaw,
    roadAmp1,
    roadFreq1,
    roadPhase1,
    roadAmp2,
    roadFreq2,
    roadPhase2,
  } = generateRoadNetwork(seed, rng, sectorAngle, bogCenterX, bogCenterZ, bogLobes, bogBounds, lakes);

  const streamRng = createSeededRandom((Math.imul(seed | 0, 2654435761) + 1013904223) >>> 0);
  const streams = generateDownhillStreams(
    seed,
    streamRng,
    hillMassifs,
    bogLobes,
    bogBounds,
    lakes,
    roadSegments
  );

  const villages = generateVillages(
    seed,
    rng,
    spawnX,
    spawnZ,
    hillMassifs,
    bogLobes,
    bogBounds,
    lakes,
    streams,
    roadSegments
  );

  const boardwalkLinks = generateBoardwalkLinks(
    bogCenterX,
    bogCenterZ,
    bogLobes,
    bogBounds,
    swampIslands,
    roadSegments
  );

  const trackRng = createSeededRandom((Math.imul(seed | 0, 1597334677) + 374761393) >>> 0);
  generateWoodlandTracksAndFootpaths(
    seed,
    trackRng,
    bogLobes,
    bogBounds,
    lakes,
    streams,
    villages,
    roadSegments
  );

  const villageHouseObstacles: HouseObstacle[] = [];
  for (const v of villages) {
    for (let bIdx = 0; bIdx < v.buildings.length; bIdx++) {
      const b = v.buildings[bIdx];
      const worldX = v.x + b.offsetX;
      const worldZ = v.z + b.offsetZ;
      const relocated = relocateHouseOffRoad(
        { x: worldX, z: worldZ, w: b.w, d: b.d, rotY: b.rotY },
        roadSegments
      );
      if (relocated.moved) {
        if (bIdx === 0) {
          const shiftX = relocated.x - v.x;
          const shiftZ = relocated.z - v.z;
          v.x = relocated.x;
          v.z = relocated.z;
          for (let k = 1; k < v.buildings.length; k++) {
            v.buildings[k].offsetX -= shiftX;
            v.buildings[k].offsetZ -= shiftZ;
          }
        } else {
          b.offsetX = relocated.x - v.x;
          b.offsetZ = relocated.z - v.z;
        }
        b.rotY = relocated.rotY;
        b.flattenHeight = sampleBaseDryTerrain(relocated.x, relocated.z, hillMassifs, bogLobes, bogBounds);
        if (bIdx === 0) v.flattenHeight = b.flattenHeight;
      }
      villageHouseObstacles.push({
        x: v.x + b.offsetX,
        z: v.z + b.offsetZ,
        w: b.w,
        d: b.d,
        rotY: b.rotY,
      });
    }
  }

  const detouredSegments = detourTracksAroundHouses(roadSegments, villageHouseObstacles);
  roadSegments.length = 0;
  for (let i = 0; i < detouredSegments.length; i++) {
    roadSegments.push(detouredSegments[i]);
  }

  populateStreamCulverts(streams, roadSegments, hillMassifs, bogLobes, bogBounds);

  const forestHuts = generateAbandonedForestHuts(
    seed,
    rng,
    spawnX,
    spawnZ,
    hillMassifs,
    bogLobes,
    bogBounds,
    lakes,
    streams,
    villages,
    roadSegments
  );

  populateRoadSegmentCants(roadSegments, hillMassifs, bogLobes, bogBounds);

  const majorStructures: MajorStructureSiteBlueprint[] = [];

  const buildingPads: BuildingPadBlueprint[] = [];
  for (let vIdx = 0; vIdx < villages.length; vIdx++) {
    const v = villages[vIdx];
    for (let bIdx = 0; bIdx < v.buildings.length; bIdx++) {
      const b = v.buildings[bIdx];
      buildingPads.push({
        id: b.id,
        kind: 'village_house',
        x: v.x + b.offsetX,
        z: v.z + b.offsetZ,
        clearingRadius: b.clearingRadius,
        flattenHeight: b.flattenHeight,
        villageIndex: vIdx,
        buildingIndex: bIdx,
        abandoned: b.abandoned,
        label: v.estonianLabel,
      });
    }
  }
  for (const fh of forestHuts) {
    buildingPads.push({
      id: fh.id,
      kind: 'forest_hut',
      x: fh.x,
      z: fh.z,
      clearingRadius: fh.clearingRadius,
      flattenHeight: fh.flattenHeight,
      villageIndex: -1,
      buildingIndex: -1,
      abandoned: true,
      label: fh.name,
    });
  }
  for (const ms of majorStructures) {
    buildingPads.push({
      id: ms.id,
      kind: 'major_structure',
      x: ms.x,
      z: ms.z,
      clearingRadius: ms.clearingRadius,
      flattenHeight: ms.flattenHeight,
      villageIndex: -1,
      buildingIndex: -1,
      abandoned: ms.decayState !== 'intact',
      label: ms.name,
    });
  }

  const roadGrid = buildUniformGrid(
    roadSegments.length,
    (idx) => {
      const s = roadSegments[idx];
      const margin = ROAD_STYLES[s.kind].gridMargin;
      return {
        minX: s.minX - margin,
        maxX: s.maxX + margin,
        minZ: s.minZ - margin,
        maxZ: s.maxZ + margin,
      };
    },
    50
  );

  const buildingPadGrid = buildUniformGrid(
    buildingPads.length,
    (idx) => {
      const p = buildingPads[idx];
      const reach = p.clearingRadius + 20;
      return {
        minX: p.x - reach,
        maxX: p.x + reach,
        minZ: p.z - reach,
        maxZ: p.z + reach,
      };
    },
    50
  );

  return {
    seed,
    roadShape,
    spawnX,
    spawnZ,
    spawnYaw,
    roadAmp1,
    roadFreq1,
    roadPhase1,
    roadAmp2,
    roadFreq2,
    roadPhase2,
    bogCenterX,
    bogCenterZ,
    bogRadius,
    bogWobblePhase: randRange(rng, 0, Math.PI * 2),
    bogLobes,
    bogPools,
    bogBounds,
    bogAreaFraction,
    hillMassifs,
    lakes,
    streams,
    villages,
    swampIslands,
    forestHuts,
    majorStructures,
    buildingPads,
    buildingPadGrid,
    roadSegments,
    roadGrid,
    boardwalkLinks,
    thicketPhaseX: randRange(rng, -50, 50),
    thicketPhaseZ: randRange(rng, -50, 50),
  };
}

export const generateWorldBlueprint = createWorldBlueprint;
