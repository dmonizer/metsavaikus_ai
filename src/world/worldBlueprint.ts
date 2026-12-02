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
import { generateEstonianHills } from './worldBlueprint/hills';
import { generateFreshwaterLakes } from './worldBlueprint/lakes';
import {
  buildUniformGrid,
  clampWorld,
  distToSegment2D,
  makeRoadSegment,
  minDistToSegments,
  nearestPointOnSegments,
  randRange,
  subdivideCatmullRom,
} from './worldBlueprint/seededGeometry';
import { populateStreamCulverts } from './worldBlueprint/streamCulverts';
import { generateDownhillStreams } from './worldBlueprint/streams';
import {
  estimateLocalSlope,
  isInsideAnyLake,
  minDistToStreams,
  sampleBaseDryTerrain,
} from './worldBlueprint/terrainSampling';
import type {
  BuildingBlueprint,
  BuildingPadBlueprint,
  ForestHutBlueprint,
  HutDecayState,
  LakeBlueprint,
  MajorStructureSiteBlueprint,
  RoadKind,
  RoadSegmentBlueprint,
  RoadShapeKind,
  StreamBlueprint,
  StreamPointBlueprint,
  StreamRegime,
  SwampIslandBlueprint,
  VillageBlueprint,
  WorldBlueprint,
} from './worldBlueprint/types';

export { STREAM_SAMPLE_MARGIN } from './worldBlueprint/types';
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

const VILLAGE_POOL: Array<{ id: string; name: string; estonianLabel: string }> = [
  { id: 'vana-kase', name: 'Vana-Kase Homestead', estonianLabel: 'Vana-Kase talu' },
  { id: 'metsakula', name: 'Metsaküla Hamlet', estonianLabel: 'Metsaküla' },
  { id: 'sookula', name: 'Sooküla Marsh Edge', estonianLabel: 'Sooküla' },
  { id: 'pohjamae', name: 'Põhjamäe Ridge', estonianLabel: 'Põhjamäe küla' },
  { id: 'kiviaru', name: 'Kiviaru Clearing', estonianLabel: 'Kiviaru' },
  { id: 'ojakula', name: 'Ojaküla Brookside', estonianLabel: 'Ojaküla' },
  { id: 'kuusiku', name: 'Kuusiku Farmsteads', estonianLabel: 'Kuusiku' },
  { id: 'allikmae', name: 'Allikmäe Heights', estonianLabel: 'Allikmäe' },
];

const FOREST_HUT_NAMES = [
  'Metsavahi hütt',
  'Lagunenud jahionn',
  'Unustatud saun',
  'Vana söepõletaja onn',
  'Samblane metsaonn',
  'Hüljatud palktalu',
];

const ROAD_SHAPES: RoadShapeKind[] = [
  'sweeping_ns',
  'diagonal_ne',
  'diagonal_nw',
  'elbow_bend',
  'forked_y',
];

export const MIN_VILLAGE_HOUSE_SEPARATION = 100;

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
 * Generates 3-6 villages, each with 1-5 spread-out houses separated by >= 100m
 * in varied decay states, plus connecting rustic dirt trails.
 */
function generateVillages(
  seed: number,
  rng: () => number,
  spawnX: number,
  spawnZ: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  streams: readonly StreamBlueprint[],
  roadSegments: RoadSegmentBlueprint[]
): VillageBlueprint[] {
  const villageCount = 3 + Math.floor(rng() * 4); // 3..6 villages
  const villages: VillageBlueprint[] = [];
  const allHousePositions: Array<{ x: number; z: number; villageIdx: number }> = [];

  const mainRoadSegs = roadSegments.filter((s) => s.isMainRoad);

  const isHouseSpotValid = (
    x: number,
    z: number,
    villageIdx: number,
    enforceStrictSameVillageSep: boolean
  ): boolean => {
    if (Math.abs(x) > WORLD_HALF - 65 || Math.abs(z) > WORLD_HALF - 65) return false;
    if (seed === 2026 && Math.hypot(x + 100, z + 100) < 28) return false;
    if (evaluateRawBogMask(x, z, bogLobes, bogBounds) > 0.03) return false;
    if (isInsideAnyLake(x, z, lakes, 24)) return false;
    if (minDistToStreams(x, z, streams) < 13) return false;
    if (minDistToSegments(x, z, mainRoadSegs, true) < 15.5) return false;
    for (let i = 0; i < roadSegments.length; i++) {
      const s = roadSegments[i];
      if (s.kind === 'gravel_road') continue;
      const minClear = s.kind === 'forest_track' ? 11.5 : 7.5;
      if (distToSegment2D(x, z, s.ax, s.az, s.bx, s.bz) < minClear) return false;
    }
    if (Math.hypot(x - spawnX, z - spawnZ) < 15) return false;

    const slope = estimateLocalSlope(x, z, hills, bogLobes, bogBounds);
    if (slope > 0.36) return false;

    for (let i = 0; i < allHousePositions.length; i++) {
      const other = allHousePositions[i];
      const d = Math.hypot(x - other.x, z - other.z);
      if (other.villageIdx === villageIdx) {
        if (enforceStrictSameVillageSep && d < MIN_VILLAGE_HOUSE_SEPARATION + 2) return false;
      } else if (d < 78) {
        return false;
      }
    }
    return true;
  };

  const pickDecayState = (
    villageAbandoned: boolean,
    isStarterHouse: boolean
  ): { decayState: HutDecayState; abandoned: boolean } => {
    if (isStarterHouse) return { decayState: 'intact', abandoned: false };
    const roll = rng();
    if (villageAbandoned) {
      if (roll < 0.38) return { decayState: 'sagging', abandoned: true };
      if (roll < 0.72) return { decayState: 'roofless', abandoned: true };
      return { decayState: 'ruins', abandoned: true };
    }
    // Non-abandoned rural villages still contain a realistic mix of lived-in homes and decaying outbuildings/neighbors
    if (roll < 0.48) return { decayState: 'intact', abandoned: false };
    if (roll < 0.72) return { decayState: 'sagging', abandoned: true };
    if (roll < 0.88) return { decayState: 'roofless', abandoned: true };
    return { decayState: 'ruins', abandoned: true };
  };

  const makeBuilding = (
    id: string,
    offsetX: number,
    offsetZ: number,
    worldX: number,
    worldZ: number,
    rotY: number,
    decayState: HutDecayState,
    abandoned: boolean,
    label: string,
    isPrimaryHouse: boolean
  ): BuildingBlueprint => {
    const flattenHeight = sampleBaseDryTerrain(worldX, worldZ, hills, bogLobes, bogBounds);
    const roofStyle: BuildingBlueprint['roofStyle'] =
      decayState === 'roofless' || decayState === 'ruins'
        ? 'collapsed'
        : rng() < 0.52
          ? 'thatch'
          : 'shingle';
    return {
      id,
      offsetX,
      offsetZ,
      w: isPrimaryHouse ? randRange(rng, 8.2, 9.6) : randRange(rng, 6.2, 8.6),
      d: isPrimaryHouse ? randRange(rng, 6.0, 7.0) : randRange(rng, 5.0, 6.6),
      h: isPrimaryHouse ? randRange(rng, 2.9, 3.25) : randRange(rng, 2.55, 3.1),
      rotY,
      hasDoor: decayState !== 'ruins',
      hasChimney: decayState === 'intact' || (decayState === 'sagging' && rng() < 0.6),
      roofStyle,
      abandoned,
      decayState,
      label,
      clearingRadius: isPrimaryHouse ? randRange(rng, 18, 22) : randRange(rng, 14, 19),
      flattenHeight,
    };
  };

  const appendCurvedConnector = (
    startX: number,
    startZ: number,
    midX: number,
    midZ: number,
    endX: number,
    endZ: number,
    kind: RoadKind
  ): void => {
    const span = Math.hypot(endX - startX, endZ - startZ);
    const dx = (endX - startX) / Math.max(1, span);
    const dz = (endZ - startZ) / Math.max(1, span);
    const perpX = -dz;
    const perpZ = dx;
    const waveSign = Math.sin(startX * 0.031 + endZ * 0.027) >= 0 ? 1 : -1;
    const wiggle = kind === 'single_track' ? Math.min(8.5, span * 0.085) : Math.min(5.5, span * 0.045);

    const anchors =
      span > 46
        ? [
            { x: startX, z: startZ },
            {
              x: startX * 0.72 + midX * 0.28 + perpX * wiggle * waveSign,
              z: startZ * 0.72 + midZ * 0.28 + perpZ * wiggle * waveSign,
            },
            { x: midX, z: midZ },
            {
              x: midX * 0.28 + endX * 0.72 - perpX * wiggle * 0.85 * waveSign,
              z: midZ * 0.28 + endZ * 0.72 - perpZ * wiggle * 0.85 * waveSign,
            },
            { x: endX, z: endZ },
          ]
        : [
            { x: startX, z: startZ },
            { x: midX + perpX * wiggle * 0.45 * waveSign, z: midZ + perpZ * wiggle * 0.45 * waveSign },
            { x: endX, z: endZ },
          ];

    const stepsPerSpan = kind === 'single_track' ? 4 : 3;
    const smooth = subdivideCatmullRom(anchors, stepsPerSpan);
    for (let i = 0; i < smooth.length - 1; i++) {
      const a = smooth[i];
      const b = smooth[i + 1];
      const sx = (a.x + b.x) * 0.5;
      const sz = (a.z + b.z) * 0.5;
      if (evaluateRawBogMask(sx, sz, bogLobes, bogBounds) > 0.2) continue;
      if (isInsideAnyLake(sx, sz, lakes, 4)) continue;
      roadSegments.push(makeRoadSegment(a.x, a.z, b.x, b.z, kind));
    }
  };

  const computeRoadFacingYaw = (hx: number, hz: number, fallbackYaw: number): number => {
    const nearestMain = nearestPointOnSegments(hx, hz, mainRoadSegs, true);
    const nearestAny = nearestPointOnSegments(hx, hz, roadSegments, false);
    const target = nearestMain.dist <= 135 ? nearestMain : nearestAny;
    if (!Number.isFinite(target.dist) || target.dist < 0.5) return fallbackYaw;
    return Math.atan2(target.x - hx, target.z - hz);
  };

  const connectHouseTrail = (
    hx: number,
    hz: number,
    w: number,
    d: number,
    rotY: number,
    kind: RoadKind
  ): void => {
    const nearest = nearestPointOnSegments(hx, hz, roadSegments, false);
    if (nearest.dist < 14 || nearest.dist > 260) return;
    const midJitterX = randRange(rng, -10, 10);
    const midJitterZ = randRange(rng, -10, 10);

    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    const rightX = Math.cos(rotY);
    const rightZ = -Math.sin(rotY);
    const frontOffset = d * 0.5 + (kind === 'forest_track' ? 6.5 : 4.8);
    const frontX = hx + fwdX * frontOffset;
    const frontZ = hz + fwdZ * frontOffset;

    const toNearestX = nearest.x - hx;
    const toNearestZ = nearest.z - hz;
    const toNearestLen = Math.hypot(toNearestX, toNearestZ) || 1;
    const frontDot = (toNearestX * fwdX + toNearestZ * fwdZ) / toNearestLen;

    let mx: number;
    let mz: number;
    if (frontDot < -0.1) {
      const sideSign = toNearestX * rightX + toNearestZ * rightZ >= 0 ? 1 : -1;
      const sideClear = w * 0.5 + (kind === 'forest_track' ? 6.8 : 4.8);
      mx = hx + rightX * sideClear * sideSign + fwdX * (d * 0.35);
      mz = hz + rightZ * sideClear * sideSign + fwdZ * (d * 0.35);
    } else {
      mx = (frontX + nearest.x) * 0.5 + midJitterX;
      mz = (frontZ + nearest.z) * 0.5 + midJitterZ;
      const houseClear = Math.hypot(w * 0.5, d * 0.5) + 4.5;
      const md = Math.hypot(mx - hx, mz - hz);
      if (md < houseClear) {
        mx = frontX + fwdX * 4.5;
        mz = frontZ + fwdZ * 4.5;
      }
    }

    if (evaluateRawBogMask(mx, mz, bogLobes, bogBounds) > 0.15) return;
    if (isInsideAnyLake(mx, mz, lakes, 6)) return;
    appendCurvedConnector(nearest.x, nearest.z, mx, mz, frontX, frontZ, kind);
  };

  // Shuffle non-starter village names
  const nameOrder = [VILLAGE_POOL[0]];
  const restNames = VILLAGE_POOL.slice(1);
  for (let i = restNames.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = restNames[i];
    restNames[i] = restNames[j];
    restNames[j] = tmp;
  }
  nameOrder.push(...restNames);

  for (let vIdx = 0; vIdx < villageCount; vIdx++) {
    const meta = nameOrder[vIdx % nameOrder.length];
    const isStarter = vIdx === 0;
    // Guarantee at least 1 abandoned village (vIdx === 2 or last) and rich mix
    const villageAbandoned = isStarter
      ? false
      : vIdx === villageCount - 1
        ? true
        : rng() < 0.45;

    // 1. Place primary house anchor for this village
    let anchorX = 0;
    let anchorZ = 0;
    let foundAnchor = false;

    if (isStarter) {
      // Place Vana-Kase primary homestead right near spawn road (clearly visible on start!)
      for (let attempt = 0; attempt < 60; attempt++) {
        const side = attempt % 2 === 0 ? -1 : 1;
        const dist = 24 + (attempt % 5) * 6;
        const ang = (attempt / 60) * Math.PI * 2;
        const cx =
          attempt < 10
            ? spawnX + side * (22 + attempt * 2.5)
            : spawnX + Math.cos(ang) * (24 + (attempt % 4) * 8);
        const cz =
          attempt < 10
            ? spawnZ - 26 + (attempt % 3) * 8
            : spawnZ + Math.sin(ang) * (24 + (attempt % 4) * 8);
        if (isHouseSpotValid(cx, cz, vIdx, true)) {
          anchorX = cx;
          anchorZ = cz;
          foundAnchor = true;
          break;
        }
      }
      if (!foundAnchor) {
        const nearestMain = nearestPointOnSegments(spawnX - 24, spawnZ - 24, mainRoadSegs, true);
        let fx = clampWorld(spawnX - 24, 70);
        let fz = clampWorld(spawnZ - 24, 70);
        if (nearestMain.dist < 18) {
          const dx = fx - nearestMain.x;
          const dz = fz - nearestMain.z;
          const len = Math.hypot(dx, dz) || 1;
          fx = clampWorld(nearestMain.x + (dx / len) * 20, 70);
          fz = clampWorld(nearestMain.z + (dz / len) * 20, 70);
        }
        anchorX = fx;
        anchorZ = fz;
        foundAnchor = true;
      }
    } else {
      for (let attempt = 0; attempt < 120; attempt++) {
        let cx: number;
        let cz: number;
        if (attempt < 75 && mainRoadSegs.length > 0) {
          // Bias villages within scenic country distance of the gravel road network
          const seg = mainRoadSegs[Math.floor(rng() * mainRoadSegs.length)];
          const t = rng();
          const rx = seg.ax + (seg.bx - seg.ax) * t;
          const rz = seg.az + (seg.bz - seg.az) * t;
          const ang = randRange(rng, 0, Math.PI * 2);
          const off = randRange(rng, 26, 155);
          cx = rx + Math.cos(ang) * off;
          cz = rz + Math.sin(ang) * off;
        } else {
          cx = randRange(rng, -WORLD_HALF + 85, WORLD_HALF - 85);
          cz = randRange(rng, -WORLD_HALF + 85, WORLD_HALF - 85);
        }

        // Keep village anchors well separated from each other
        if (villages.some((v) => Math.hypot(v.x - cx, v.z - cz) < 175)) continue;
        if (!isHouseSpotValid(cx, cz, vIdx, true)) continue;

        anchorX = cx;
        anchorZ = cz;
        foundAnchor = true;
        break;
      }
    }

    if (!foundAnchor) continue;

    const targetHouseCount = 1 + Math.floor(rng() * 5); // 1..5 houses per village
    const buildings: BuildingBlueprint[] = [];

    const h0State = pickDecayState(villageAbandoned, isStarter);
    const randomH0RotY = isStarter ? 0 : randRange(rng, -Math.PI, Math.PI);
    const h0RotY =
      isStarter && seed === 2026
        ? 0
        : computeRoadFacingYaw(anchorX, anchorZ, randomH0RotY);
    const h0Label = isStarter
      ? 'Peamaja (Farmhouse)'
      : h0State.decayState === 'intact'
        ? `${meta.estonianLabel} talu`
        : h0State.decayState === 'sagging'
          ? `${meta.estonianLabel} vana maja`
          : h0State.decayState === 'roofless'
            ? `${meta.estonianLabel} katuseta talu`
            : `${meta.estonianLabel} varemed`;

    const primaryBuilding = makeBuilding(
      `${meta.id}_h0`,
      0,
      0,
      anchorX,
      anchorZ,
      h0RotY,
      h0State.decayState,
      h0State.abandoned,
      h0Label,
      true
    );
    buildings.push(primaryBuilding);
    allHousePositions.push({ x: anchorX, z: anchorZ, villageIdx: vIdx });
    connectHouseTrail(
      anchorX,
      anchorZ,
      primaryBuilding.w,
      primaryBuilding.d,
      primaryBuilding.rotY,
      'forest_track'
    );

    // Additional houses (1..4 more), each strictly >= 100m from every other house in the same village
    const HOUSE_ROLE_LABELS = ['Kõrvaltalu', 'Saunamaja', 'Ait', 'Metsatalu'];
    for (let hIdx = 1; hIdx < targetHouseCount; hIdx++) {
      let hx = 0;
      let hz = 0;
      let placed = false;

      for (let attempt = 0; attempt < 110; attempt++) {
        // Search rings 105..235m around village anchor (Estonian sprawling hajaküla layout)
        const ang = randRange(rng, 0, Math.PI * 2);
        const dist = randRange(rng, MIN_VILLAGE_HOUSE_SEPARATION + 6, 235);
        const cx = anchorX + Math.cos(ang) * dist;
        const cz = anchorZ + Math.sin(ang) * dist;
        if (!isHouseSpotValid(cx, cz, vIdx, true)) continue;
        hx = cx;
        hz = cz;
        placed = true;
        break;
      }

      if (!placed) break;

      const hState = pickDecayState(villageAbandoned, false);
      const role = HOUSE_ROLE_LABELS[(hIdx - 1) % HOUSE_ROLE_LABELS.length];
      const hLabel =
        hState.decayState === 'ruins'
          ? `${meta.estonianLabel} varemed`
          : `${meta.estonianLabel} · ${role}`;

      const randomRotY = randRange(rng, -Math.PI, Math.PI);
      const houseRotY = computeRoadFacingYaw(hx, hz, randomRotY);
      const secondaryBuilding = makeBuilding(
        `${meta.id}_h${hIdx}`,
        hx - anchorX,
        hz - anchorZ,
        hx,
        hz,
        houseRotY,
        hState.decayState,
        hState.abandoned,
        hLabel,
        false
      );
      buildings.push(secondaryBuilding);
      allHousePositions.push({ x: hx, z: hz, villageIdx: vIdx });
      connectHouseTrail(
        hx,
        hz,
        secondaryBuilding.w,
        secondaryBuilding.d,
        secondaryBuilding.rotY,
        'single_track'
      );
    }

    const anchorFlattenH = buildings[0].flattenHeight;
    villages.push({
      id: meta.id,
      name: meta.name,
      estonianLabel: meta.estonianLabel,
      x: anchorX,
      z: anchorZ,
      clearingRadius: buildings[0].clearingRadius,
      abandoned: villageAbandoned,
      hasWell: isStarter || rng() < 0.72,
      wellOffsetX: 10.2,
      wellOffsetZ: 5.5,
      hasCampfire: isStarter || rng() < 0.78,
      campfireOffsetX: -9.5,
      campfireOffsetZ: 7.5,
      campfireLit: isStarter,
      flattenHeight: anchorFlattenH,
      buildings,
    });
  }

  return villages;
}

/**
 * Generates 4-6 random abandoned decrepit huts hidden in dry forest with NO trails leading to them.
 */
function generateAbandonedForestHuts(
  seed: number,
  rng: () => number,
  spawnX: number,
  spawnZ: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  streams: readonly StreamBlueprint[],
  villages: readonly VillageBlueprint[],
  roadSegments: readonly RoadSegmentBlueprint[]
): ForestHutBlueprint[] {
  const targetCount = 4 + Math.floor(rng() * 3); // 4..6 random forest huts
  const huts: ForestHutBlueprint[] = [];
  const decayPool: Array<Exclude<HutDecayState, 'intact'>> = ['sagging', 'roofless', 'ruins'];

  const allVillageHouses: Array<{ x: number; z: number }> = [];
  for (const v of villages) {
    for (const b of v.buildings) {
      allVillageHouses.push({ x: v.x + b.offsetX, z: v.z + b.offsetZ });
    }
  }

  for (let i = 0; i < targetCount; i++) {
    let found = false;
    let hx = 0;
    let hz = 0;

    for (let attempt = 0; attempt < 160; attempt++) {
      const cx = randRange(rng, -WORLD_HALF + 72, WORLD_HALF - 72);
      const cz = randRange(rng, -WORLD_HALF + 72, WORLD_HALF - 72);
      if (seed === 2026 && Math.hypot(cx + 100, cz + 100) < 30) continue;
      if (Math.hypot(cx - spawnX, cz - spawnZ) < 60) continue;

      // Strictly dry forest: no bog, no lakes, no streams, no road/trail access
      if (evaluateRawBogMask(cx, cz, bogLobes, bogBounds) > 0.02) continue;
      if (isInsideAnyLake(cx, cz, lakes, 26)) continue;
      if (minDistToStreams(cx, cz, streams) < 14) continue;
      if (minDistToSegments(cx, cz, roadSegments, false) < 28) continue;

      // Stay hidden away from villages and other forest huts
      if (allVillageHouses.some((vh) => Math.hypot(vh.x - cx, vh.z - cz) < 68)) continue;
      if (huts.some((other) => Math.hypot(other.x - cx, other.z - cz) < 75)) continue;

      const slope = estimateLocalSlope(cx, cz, hills, bogLobes, bogBounds);
      if (slope > 0.34) continue;

      hx = cx;
      hz = cz;
      found = true;
      break;
    }

    if (!found) continue;

    // Ensure rich visual diversity across sagging / roofless / ruins
    const decayState =
      i < 3 ? decayPool[i] : decayPool[Math.floor(rng() * decayPool.length)];
    const flattenHeight = sampleBaseDryTerrain(hx, hz, hills, bogLobes, bogBounds);

    huts.push({
      id: `forest_hut_${huts.length}`,
      name: FOREST_HUT_NAMES[huts.length % FOREST_HUT_NAMES.length],
      x: hx,
      z: hz,
      w: randRange(rng, 4.8, 6.4),
      d: randRange(rng, 4.2, 5.4),
      h: randRange(rng, 2.4, 2.85),
      rotY: randRange(rng, 0, Math.PI * 2),
      roofStyle: decayState === 'sagging' ? (rng() < 0.55 ? 'thatch' : 'shingle') : 'collapsed',
      decayState,
      clearingRadius: randRange(rng, 8.5, 11.5),
      flattenHeight,
    });
  }

  return huts;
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
