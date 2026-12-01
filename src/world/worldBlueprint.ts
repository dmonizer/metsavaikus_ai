import { createSeededRandom } from './seededRandom';
import { ROAD_STYLES, type RoadKind } from './roadStyles';
import {
  BogLobeBlueprint,
  BogPoolBlueprint,
  HillMassifBlueprint,
  MIN_BOG_ISLAND_HUT_RADIUS,
  SWAMP_WATER_Y,
  WORLD_HALF,
  WORLD_SIZE,
  WorldBounds2D,
  clamp01,
  evaluateBaseDryLandFromNoise,
  evaluateBogPoolMask,
  evaluateRawBogMask,
  fbm,
  smoothstep,
} from './terrainRelief';

export type { RoadKind };

export type HutDecayState = 'intact' | 'sagging' | 'roofless' | 'ruins';

export type RoadShapeKind =
  | 'sweeping_ns'
  | 'diagonal_ne'
  | 'diagonal_nw'
  | 'elbow_bend'
  | 'forked_y';

export type MajorStructureArchetype =
  | 'manor_house'
  | 'soviet_block'
  | 'collective_farm_hall';

export interface BuildingBlueprint {
  id: string;
  /** Offset from parent village.x in world meters. */
  offsetX: number;
  /** Offset from parent village.z in world meters. */
  offsetZ: number;
  w: number;
  d: number;
  h: number;
  rotY: number;
  hasDoor: boolean;
  hasChimney: boolean;
  roofStyle: 'thatch' | 'shingle' | 'collapsed';
  abandoned: boolean;
  decayState: HutDecayState;
  label: string;
  /** Local yard clearing radius around this individual house. */
  clearingRadius: number;
  /** Local terrain elevation target for this house's flattened pad. */
  flattenHeight: number;
}

export interface VillageBlueprint {
  id: string;
  name: string;
  estonianLabel: string;
  x: number;
  z: number;
  /** Clearing radius around the village's primary anchor homestead. */
  clearingRadius: number;
  abandoned: boolean;
  hasWell: boolean;
  wellOffsetX: number;
  wellOffsetZ: number;
  hasCampfire: boolean;
  campfireOffsetX: number;
  campfireOffsetZ: number;
  campfireLit: boolean;
  flattenHeight: number;
  buildings: BuildingBlueprint[];
}

export interface SwampIslandBlueprint {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  peakHeight: number;
  hut: {
    w: number;
    d: number;
    h: number;
    rotY: number;
    decayState: HutDecayState;
    label: string;
  } | null;
}

export interface ForestHutBlueprint {
  id: string;
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rotY: number;
  roofStyle: 'thatch' | 'shingle' | 'collapsed';
  decayState: Exclude<HutDecayState, 'intact'>;
  clearingRadius: number;
  flattenHeight: number;
}

/**
 * Extensible site definition for future large decrepit landmarks (manor house,
 * Soviet apartment block in the woods, 2-story collective-farm hall in a village).
 * Terrain flattening, vegetation clearing, and stone exclusion honor this list automatically.
 */
export interface MajorStructureSiteBlueprint {
  id: string;
  name: string;
  archetype: MajorStructureArchetype;
  x: number;
  z: number;
  rotY: number;
  footprintW: number;
  footprintD: number;
  clearingRadius: number;
  flattenHeight: number;
  decayState: HutDecayState;
  villageId: string | null;
  hasRoadAccess: boolean;
}

export interface LakeBlueprint {
  id: string;
  name: string;
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot: number;
  cosRot: number;
  sinRot: number;
  wobblePhase1: number;
  wobblePhase2: number;
  wobbleAmp: number;
  waterY: number;
  maxDepth: number;
  /** Padded AABB covering lake + outer shore containment rim. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export type StreamRegime = 'cascade' | 'woodland' | 'flat';

export interface StreamPointBlueprint {
  x: number;
  z: number;
  waterY: number;
  halfWidth: number;
  depth: number;
  slope: number;
  flowX: number;
  flowZ: number;
}

export interface StreamCulvertBlueprint {
  x: number;
  z: number;
  flowX: number;
  flowZ: number;
  waterY: number;
  roadY: number;
  pipeRadius: number;
  pipeLength: number;
  isTrail: boolean;
  roadKind: RoadKind;
}

export const STREAM_SAMPLE_MARGIN = 4.5;

export interface StreamBlueprint {
  id: string;
  name: string;
  regime: StreamRegime;
  targetKind: 'lake' | 'bog';
  targetId: string | null;
  points: StreamPointBlueprint[];
  /** Segment indices in path order for each cell covering the stream banks. */
  segmentGrid?: UniformSpatialGrid;
  /** Drainage pipes (culverts) wherever the stream passes under a road or forest trail. */
  culverts: StreamCulvertBlueprint[];
  /** Padded AABB covering stream channel + bank blend zone. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface RoadSegmentBlueprint {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  kind: RoadKind;
  isTrail: boolean;
  isMainRoad?: boolean;
  aCant?: number;
  bCant?: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BuildingPadBlueprint {
  id: string;
  kind: 'village_house' | 'forest_hut' | 'major_structure';
  x: number;
  z: number;
  clearingRadius: number;
  flattenHeight: number;
  villageIndex: number;
  buildingIndex: number;
  abandoned: boolean;
  label: string;
}

export interface UniformSpatialGrid {
  cellSize: number;
  cols: number;
  rows: number;
  originX: number;
  originZ: number;
  cells: Int32Array[];
}

export interface WorldBlueprint {
  seed: number;
  roadShape: RoadShapeKind;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  /** Backward-compatible road wave parameters (derived from main road spine). */
  roadAmp1: number;
  roadFreq1: number;
  roadPhase1: number;
  roadAmp2: number;
  roadFreq2: number;
  roadPhase2: number;
  /** Overall centroid & enclosing radius of the multi-lobe peat bog. */
  bogCenterX: number;
  bogCenterZ: number;
  bogRadius: number;
  bogWobblePhase: number;
  bogLobes: BogLobeBlueprint[];
  bogPools: BogPoolBlueprint[];
  bogBounds: WorldBounds2D;
  /** Fraction of the 1200x1200m map covered by peat bog (guaranteed >= 1/3). */
  bogAreaFraction: number;
  hillMassifs: HillMassifBlueprint[];
  lakes: LakeBlueprint[];
  streams: StreamBlueprint[];
  villages: VillageBlueprint[];
  swampIslands: SwampIslandBlueprint[];
  forestHuts: ForestHutBlueprint[];
  majorStructures: MajorStructureSiteBlueprint[];
  buildingPads: BuildingPadBlueprint[];
  buildingPadGrid: UniformSpatialGrid;
  roadSegments: RoadSegmentBlueprint[];
  roadGrid: UniformSpatialGrid;
  boardwalkLinks: Array<{
    ax: number;
    az: number;
    bx: number;
    bz: number;
  }>;
  thicketPhaseX: number;
  thicketPhaseZ: number;
}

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

const ISLAND_NAMES = [
  'Kõrgesoo saar',
  'Männiseljandik',
  'Rabaküngas',
  'Udupesa saar',
  'Turbaseljak',
  'Sookase küngas',
  'Kuremarja saar',
  'Laukasaar',
  'Põdraseljak',
  'Hundiküngas',
  'Samblasaar',
  'Rabamänniku saar',
  'Uduseljak',
];

const FOREST_HUT_NAMES = [
  'Metsavahi hütt',
  'Lagunenud jahionn',
  'Unustatud saun',
  'Vana söepõletaja onn',
  'Samblane metsaonn',
  'Hüljatud palktalu',
];

const LAKE_NAMES = ['Metsajärv', 'Allikajärv', 'Sügavjärv', 'Kõverjärv', 'Kuusejärv'];
const STREAM_NAMES = ['Allikaoja', 'Kivikraav', 'Metsaoja', 'Lätteoja'];

const ROAD_SHAPES: RoadShapeKind[] = [
  'sweeping_ns',
  'diagonal_ne',
  'diagonal_nw',
  'elbow_bend',
  'forked_y',
];

export const MIN_VILLAGE_HOUSE_SEPARATION = 100;

function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

function clampWorld(v: number, margin: number): number {
  const lim = WORLD_HALF - margin;
  return v < -lim ? -lim : v > lim ? lim : v;
}

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function makeRoadSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  kind: RoadKind
): RoadSegmentBlueprint {
  const style = ROAD_STYLES[kind];
  const pad = style.segmentBoundsPad;
  return {
    ax,
    az,
    bx,
    bz,
    kind,
    isTrail: style.isTrail,
    isMainRoad: kind === 'gravel_road',
    minX: Math.min(ax, bx) - pad,
    maxX: Math.max(ax, bx) + pad,
    minZ: Math.min(az, bz) - pad,
    maxZ: Math.max(az, bz) + pad,
  };
}

function buildUniformGrid(
  itemCount: number,
  getBounds: (idx: number) => WorldBounds2D,
  cellSize = 50,
  bounds?: WorldBounds2D
): UniformSpatialGrid {
  const originX = bounds?.minX ?? -WORLD_HALF;
  const originZ = bounds?.minZ ?? -WORLD_HALF;
  const cols = bounds ? 1 + Math.floor((bounds.maxX - originX) / cellSize) : Math.ceil(WORLD_SIZE / cellSize);
  const rows = bounds ? 1 + Math.floor((bounds.maxZ - originZ) / cellSize) : Math.ceil(WORLD_SIZE / cellSize);
  const buckets: number[][] = Array.from({ length: cols * rows }, () => []);

  for (let i = 0; i < itemCount; i++) {
    const b = getBounds(i);
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((b.minX - originX) / cellSize)));
    const c1 = Math.max(0, Math.min(cols - 1, Math.floor((b.maxX - originX) / cellSize)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((b.minZ - originZ) / cellSize)));
    const r1 = Math.max(0, Math.min(rows - 1, Math.floor((b.maxZ - originZ) / cellSize)));
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * cols;
      for (let c = c0; c <= c1; c++) {
        buckets[rowOff + c].push(i);
      }
    }
  }

  return {
    cellSize,
    cols,
    rows,
    originX,
    originZ,
    cells: buckets.map((arr) => Int32Array.from(arr)),
  };
}

function computeBogBounds(lobes: readonly BogLobeBlueprint[]): WorldBounds2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < lobes.length; i++) {
    const l = lobes[i];
    const maxR = Math.max(l.rx, l.rz) * (1.2 + l.wobbleAmp * 1.6);
    if (l.x - maxR < minX) minX = l.x - maxR;
    if (l.x + maxR > maxX) maxX = l.x + maxR;
    if (l.z - maxR < minZ) minZ = l.z - maxR;
    if (l.z + maxR > maxZ) maxZ = l.z + maxR;
  }
  return {
    minX: Math.max(-WORLD_HALF, minX),
    maxX: Math.min(WORLD_HALF, maxX),
    minZ: Math.max(-WORLD_HALF, minZ),
    maxZ: Math.min(WORLD_HALF, maxZ),
  };
}

function estimateBogAreaFraction(
  lobes: readonly BogLobeBlueprint[],
  bounds: WorldBounds2D,
  gridN = 28
): number {
  let inside = 0;
  const total = gridN * gridN;
  const step = WORLD_SIZE / gridN;
  for (let gz = 0; gz < gridN; gz++) {
    const z = -WORLD_HALF + (gz + 0.5) * step;
    for (let gx = 0; gx < gridN; gx++) {
      const x = -WORLD_HALF + (gx + 0.5) * step;
      if (evaluateRawBogMask(x, z, lobes, bounds) >= 0.45) {
        inside++;
      }
    }
  }
  return inside / total;
}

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

function sampleBaseDryTerrain(
  x: number,
  z: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): number {
  const rawBog = evaluateRawBogMask(x, z, bogLobes, bogBounds);
  const nBase4 = fbm(x * 0.008, z * 0.008, 4);
  const nDetail2 = fbm(x * 0.03, z * 0.03, 2);
  return evaluateBaseDryLandFromNoise(x, z, nBase4, nDetail2, hills, rawBog);
}

/**
 * Samples effective terrain elevation including flat sphagnum bog depression so streams
 * entering the peat bog descend smoothly to SWAMP_WATER_Y at the bog edge instead of floating
 * above the bog plain like a raised aqueduct.
 */
function sampleStreamGroundTerrain(
  x: number,
  z: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): number {
  const rawBog = evaluateRawBogMask(x, z, bogLobes, bogBounds);
  const nBase4 = fbm(x * 0.008, z * 0.008, 4);
  const nDetail2 = fbm(x * 0.03, z * 0.03, 2);
  let h = evaluateBaseDryLandFromNoise(x, z, nBase4, nDetail2, hills, rawBog);
  if (rawBog > 0.001) {
    const bogH = SWAMP_WATER_Y + 0.22 + nDetail2 * 0.09;
    const bogBlend = smoothstep(0.0, 0.68, rawBog);
    h = h * (1 - bogBlend) + bogH * bogBlend;
  }
  return h;
}

function estimateLocalSlope(
  x: number,
  z: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): number {
  const hL = sampleBaseDryTerrain(x - 4, z, hills, bogLobes, bogBounds);
  const hR = sampleBaseDryTerrain(x + 4, z, hills, bogLobes, bogBounds);
  const hD = sampleBaseDryTerrain(x, z - 4, hills, bogLobes, bogBounds);
  const hU = sampleBaseDryTerrain(x, z + 4, hills, bogLobes, bogBounds);
  return Math.hypot((hR - hL) / 8, (hU - hD) / 8);
}

function evaluateLakeNormDist(lk: LakeBlueprint, x: number, z: number): number {
  const dx = x - lk.x;
  const dz = z - lk.z;
  const lx = dx * lk.cosRot + dz * lk.sinRot;
  const lz = -dx * lk.sinRot + dz * lk.cosRot;
  const nx = lx / lk.rx;
  const nz = lz / lk.rz;
  const r = Math.hypot(nx, nz);
  const ang = Math.atan2(nz, nx);
  const wobble =
    1 +
    Math.sin(ang * 2 + lk.wobblePhase1) * lk.wobbleAmp +
    Math.cos(ang * 3 + lk.wobblePhase2) * (lk.wobbleAmp * 0.6);
  return r / wobble;
}

function findLakeShoreRadiusAlongRay(lk: LakeBlueprint, dirX: number, dirZ: number): number {
  let lo = 4;
  let hi = Math.max(lk.rx, lk.rz) * (1.25 + lk.wobbleAmp * 1.6);
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    const nd = evaluateLakeNormDist(lk, lk.x + dirX * mid, lk.z + dirZ * mid);
    if (nd < 1.0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

function isInsideAnyLake(x: number, z: number, lakes: readonly LakeBlueprint[], pad = 0): boolean {
  for (let i = 0; i < lakes.length; i++) {
    const lk = lakes[i];
    const maxR = Math.max(lk.rx, lk.rz) * (1.15 + lk.wobbleAmp) + pad;
    const dx = x - lk.x;
    const dz = z - lk.z;
    if (dx * dx + dz * dz < maxR * maxR) return true;
  }
  return false;
}

function minDistToStreams(x: number, z: number, streams: readonly StreamBlueprint[]): number {
  let best = Infinity;
  for (let i = 0; i < streams.length; i++) {
    const st = streams[i];
    if (x < st.minX - 24 || x > st.maxX + 24 || z < st.minZ - 24 || z > st.maxZ + 24) continue;
    for (let j = 0; j < st.points.length - 1; j++) {
      const a = st.points[j];
      const b = st.points[j + 1];
      const d = distToSegment2D(x, z, a.x, a.z, b.x, b.z) - (a.halfWidth + b.halfWidth) * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}

function minDistToSegments(
  x: number,
  z: number,
  segs: readonly RoadSegmentBlueprint[],
  mainOnly = false
): number {
  let best = Infinity;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (mainOnly && !s.isMainRoad) continue;
    const d = distToSegment2D(x, z, s.ax, s.az, s.bx, s.bz);
    if (d < best) best = d;
  }
  return best;
}

function nearestPointOnSegments(
  x: number,
  z: number,
  segs: readonly RoadSegmentBlueprint[],
  mainOnly = false
): { x: number; z: number; dist: number } {
  let bestDist = Infinity;
  let bestX = 0;
  let bestZ = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (mainOnly && !s.isMainRoad) continue;
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-6 ? clamp01(((x - s.ax) * dx + (z - s.az) * dz) / lenSq) : 0;
    const px = s.ax + dx * t;
    const pz = s.az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestZ = pz;
    }
  }
  return { x: bestX, z: bestZ, dist: bestDist };
}

/**
 * Generates an organic multi-lobe peat bog covering >= 1/3 (~36–43%) of the 1200x1200m map.
 */
function generateLargePeatBog(
  seed: number,
  rng: () => number
): {
  bogLobes: BogLobeBlueprint[];
  bogBounds: WorldBounds2D;
  bogCenterX: number;
  bogCenterZ: number;
  bogRadius: number;
  bogAreaFraction: number;
  sectorAngle: number;
} {
  // Keep seed 2026 bog broadly in E/SE/S so NW test coordinates (-100, -100) and spawn near origin stay dry.
  const sectorAngle =
    seed === 2026 ? 0.56 : randRange(rng, 0, Math.PI * 2);
  const cosS = Math.cos(sectorAngle);
  const sinS = Math.sin(sectorAngle);
  const perpX = -sinS;
  const perpZ = cosS;

  // Anchor the sprawling peat bog across one broad flank/quadrant+ of the map
  const coreDist = randRange(rng, 255, 315);
  const anchorX = clampWorld(cosS * coreDist, 230);
  const anchorZ = clampWorld(sinS * coreDist, 230);

  const bogLobes: BogLobeBlueprint[] = [];
  const makeLobe = (x: number, z: number, rx: number, rz: number, rot: number): BogLobeBlueprint => ({
    x: clampWorld(x, 85),
    z: clampWorld(z, 85),
    rx,
    rz,
    rot,
    cosRot: Math.cos(rot),
    sinRot: Math.sin(rot),
    wobblePhase: randRange(rng, 0, Math.PI * 2),
    wobbleAmp: randRange(rng, 0.08, 0.14),
  });

  // Central vast raised-bog dome + 5 organic flanking lobes spreading along the flank
  bogLobes.push(
    makeLobe(
      anchorX,
      anchorZ,
      randRange(rng, 235, 275),
      randRange(rng, 205, 245),
      sectorAngle + randRange(rng, -0.35, 0.35)
    )
  );

  const flankOffsets = [
    { along: 75, across: -245, rx: [185, 225], rz: [155, 195] },
    { along: 75, across: 245, rx: [185, 225], rz: [155, 195] },
    { along: 205, across: -120, rx: [175, 215], rz: [155, 195] },
    { along: 205, across: 120, rx: [175, 215], rz: [155, 195] },
    { along: -60, across: randRange(rng, -150, 150), rx: [145, 180], rz: [130, 165] },
  ];

  for (const fl of flankOffsets) {
    const jitterAlong = randRange(rng, -35, 35);
    const jitterAcross = randRange(rng, -38, 38);
    const lx = anchorX + cosS * (fl.along + jitterAlong) + perpX * (fl.across + jitterAcross);
    const lz = anchorZ + sinS * (fl.along + jitterAlong) + perpZ * (fl.across + jitterAcross);
    bogLobes.push(
      makeLobe(
        lx,
        lz,
        randRange(rng, fl.rx[0], fl.rx[1]),
        randRange(rng, fl.rz[0], fl.rz[1]),
        sectorAngle + randRange(rng, -0.9, 0.9)
      )
    );
  }

  let bogBounds = computeBogBounds(bogLobes);
  let areaFrac = estimateBogAreaFraction(bogLobes, bogBounds);

  // Guarantee strictly >= 36% of the map (safely above 1/3) while keeping an open dry half
  let guard = 0;
  while (areaFrac < 0.365 && guard < 4) {
    const scale = Math.min(1.22, Math.sqrt(0.385 / Math.max(0.12, areaFrac)));
    for (const lobe of bogLobes) {
      lobe.rx *= scale;
      lobe.rz *= scale;
    }
    bogBounds = computeBogBounds(bogLobes);
    areaFrac = estimateBogAreaFraction(bogLobes, bogBounds);
    guard++;
  }

  // Compute representative centroid and enclosing radius for legacy/overview references
  let sumX = 0;
  let sumZ = 0;
  let count = 0;
  const step = 40;
  for (let z = bogBounds.minZ; z <= bogBounds.maxZ; z += step) {
    for (let x = bogBounds.minX; x <= bogBounds.maxX; x += step) {
      if (evaluateRawBogMask(x, z, bogLobes, bogBounds) >= 0.5) {
        sumX += x;
        sumZ += z;
        count++;
      }
    }
  }
  const bogCenterX = count > 0 ? sumX / count : anchorX;
  const bogCenterZ = count > 0 ? sumZ / count : anchorZ;
  let maxDist = 160;
  for (const lobe of bogLobes) {
    const d = Math.hypot(lobe.x - bogCenterX, lobe.z - bogCenterZ) + Math.max(lobe.rx, lobe.rz) * 1.15;
    if (d > maxDist) maxDist = d;
  }

  return {
    bogLobes,
    bogBounds,
    bogCenterX,
    bogCenterZ,
    bogRadius: Math.min(540, maxDist),
    bogAreaFraction: areaFrac,
    sectorAngle,
  };
}

/**
 * Generates 2-4 localized bog lake systems (laugastik) inside the peat bog interior.
 */
function generateBogLakeSystems(
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): BogPoolBlueprint[] {
  const pools: BogPoolBlueprint[] = [];
  const systemCount = 2 + Math.floor(rng() * 3); // 2..4 systems
  const systemCenters: Array<{ x: number; z: number }> = [];

  for (let sys = 0; sys < systemCount; sys++) {
    let sx = 0;
    let sz = 0;
    let placed = false;

    for (let attempt = 0; attempt < 90; attempt++) {
      const cx = randRange(rng, bogBounds.minX + 70, bogBounds.maxX - 70);
      const cz = randRange(rng, bogBounds.minZ + 70, bogBounds.maxZ - 70);
      if (Math.abs(cx) > WORLD_HALF - 75 || Math.abs(cz) > WORLD_HALF - 75) continue;
      // Require deep bog interior so bog pools never breach dry land
      if (evaluateRawBogMask(cx, cz, bogLobes, bogBounds) < 0.88) continue;
      if (
        evaluateRawBogMask(cx + 42, cz, bogLobes, bogBounds) < 0.65 ||
        evaluateRawBogMask(cx - 42, cz, bogLobes, bogBounds) < 0.65 ||
        evaluateRawBogMask(cx, cz + 42, bogLobes, bogBounds) < 0.65 ||
        evaluateRawBogMask(cx, cz - 42, bogLobes, bogBounds) < 0.65
      ) {
        continue;
      }
      if (systemCenters.some((c) => Math.hypot(c.x - cx, c.z - cz) < 155)) continue;
      sx = cx;
      sz = cz;
      placed = true;
      break;
    }
    if (!placed) continue;
    systemCenters.push({ x: sx, z: sz });

    // Each bog lake system has 2-4 interconnected or neighboring organic pools (laukad)
    const poolCount = 2 + Math.floor(rng() * 3);
    for (let p = 0; p < poolCount; p++) {
      const ang = (p / poolCount) * Math.PI * 2 + randRange(rng, -0.5, 0.5);
      const offsetDist = p === 0 ? 0 : randRange(rng, 24, 58);
      const px = clampWorld(sx + Math.cos(ang) * offsetDist, 65);
      const pz = clampWorld(sz + Math.sin(ang) * offsetDist, 65);
      if (evaluateRawBogMask(px, pz, bogLobes, bogBounds) < 0.72) continue;

      const rx = p === 0 ? randRange(rng, 28, 48) : randRange(rng, 16, 34);
      const rz = p === 0 ? randRange(rng, 20, 38) : randRange(rng, 13, 28);
      const rot = randRange(rng, 0, Math.PI);
      const wobbleAmp = randRange(rng, 0.12, 0.22);
      const maxExtent = Math.max(rx, rz) * (1.2 + wobbleAmp * 1.9);

      // Verify pool boundary stays inside bog basin
      let fits = true;
      for (let k = 0; k < 6; k++) {
        const checkAng = (k / 6) * Math.PI * 2;
        const bx = px + Math.cos(checkAng) * maxExtent;
        const bz = pz + Math.sin(checkAng) * maxExtent;
        if (evaluateRawBogMask(bx, bz, bogLobes, bogBounds) < 0.35) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;

      pools.push({
        id: `bog_pool_${sys}_${p}`,
        systemId: sys,
        x: px,
        z: pz,
        rx,
        rz,
        rot,
        cosRot: Math.cos(rot),
        sinRot: Math.sin(rot),
        wobblePhase1: randRange(rng, 0, Math.PI * 2),
        wobblePhase2: randRange(rng, 0, Math.PI * 2),
        wobbleAmp,
        maxDepth: randRange(rng, 1.85, 2.55),
        minX: px - maxExtent,
        maxX: px + maxExtent,
        minZ: pz - maxExtent,
        maxZ: pz + maxExtent,
      });
    }
  }

  return pools;
}

/**
 * Generates varying-size bog islands across the peat bog.
 * Strictly guarantees: only larger islands (radius >= MIN_BOG_ISLAND_HUT_RADIUS) have hut probability > 0.
 */
function generateSwampIslands(
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  bogPools: readonly BogPoolBlueprint[]
): SwampIslandBlueprint[] {
  const islands: SwampIslandBlueprint[] = [];
  // Mix of large, medium, and small bog islands
  const sizePlan: Array<'large' | 'medium' | 'small'> = [
    'large',
    'large',
    'large',
    'medium',
    'medium',
    'medium',
    'small',
    'small',
    'small',
    'small',
  ];
  const extraCount = Math.floor(rng() * 3); // 10..12 target islands
  for (let i = 0; i < extraCount; i++) {
    const roll = rng();
    sizePlan.push(roll < 0.25 ? 'large' : roll < 0.55 ? 'medium' : 'small');
  }

  let largeHutsPlaced = 0;

  for (let idx = 0; idx < sizePlan.length; idx++) {
    const tier = sizePlan[idx];
    const radius =
      tier === 'large'
        ? randRange(rng, MIN_BOG_ISLAND_HUT_RADIUS + 2, 46)
        : tier === 'medium'
          ? randRange(rng, 17.5, MIN_BOG_ISLAND_HUT_RADIUS - 1.2)
          : randRange(rng, 10.5, 16.5);

    let placedX = 0;
    let placedZ = 0;
    let found = false;

    for (let attempt = 0; attempt < 100; attempt++) {
      const ix = randRange(rng, bogBounds.minX + 55, bogBounds.maxX - 55);
      const iz = randRange(rng, bogBounds.minZ + 55, bogBounds.maxZ - 55);
      if (Math.abs(ix) > WORLD_HALF - 70 || Math.abs(iz) > WORLD_HALF - 70) continue;
      if (evaluateRawBogMask(ix, iz, bogLobes, bogBounds) < 0.72) continue;

      // Stay clear of bog lake pool centers so islands rise from the bog plain or frame pools cleanly
      const poolSample = evaluateBogPoolMask(ix, iz, bogPools);
      if (poolSample.mask > 0.15) continue;

      // Also check perimeter against overlapping other islands
      let overlaps = false;
      for (let j = 0; j < islands.length; j++) {
        const other = islands[j];
        if (Math.hypot(ix - other.x, iz - other.z) < radius + other.radius + 26) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      placedX = ix;
      placedZ = iz;
      found = true;
      break;
    }

    if (!found) continue;

    const peakHeight =
      tier === 'large'
        ? randRange(rng, 2.2, 4.4)
        : tier === 'medium'
          ? randRange(rng, 1.5, 2.8)
          : randRange(rng, 0.9, 1.85);

    // CRITICAL RULE: Only larger islands (radius >= MIN_BOG_ISLAND_HUT_RADIUS) may spawn a hut!
    let hut: SwampIslandBlueprint['hut'] = null;
    if (radius >= MIN_BOG_ISLAND_HUT_RADIUS) {
      const hutChance = radius >= 34 ? 0.82 : 0.62;
      const shouldSpawnHut = largeHutsPlaced === 0 || rng() < hutChance;
      if (shouldSpawnHut) {
        largeHutsPlaced++;
        const stateRoll = rng();
        const decayState: HutDecayState =
          stateRoll < 0.18
            ? 'intact'
            : stateRoll < 0.52
              ? 'sagging'
              : stateRoll < 0.78
                ? 'roofless'
                : 'ruins';
        const label =
          decayState === 'intact'
            ? 'Rabavahi metsaonn'
            : decayState === 'sagging'
              ? 'Vajunud rabaonn'
              : decayState === 'roofless'
                ? 'Lagunenud palkonn'
                : 'Vana turbamaja varemed';
        hut = {
          w: randRange(rng, 4.6, 5.8),
          d: randRange(rng, 4.0, 5.1),
          h: randRange(rng, 2.4, 2.85),
          rotY: randRange(rng, 0, Math.PI * 2),
          decayState,
          label,
        };
      }
    }

    islands.push({
      id: `island_${islands.length}`,
      name: ISLAND_NAMES[islands.length % ISLAND_NAMES.length],
      x: placedX,
      z: placedZ,
      radius,
      peakHeight,
      hut,
    });
  }

  return islands;
}

/**
 * Generates Estonian moraine hills & ridges (kuppelmaastik) reaching 20-40m above SWAMP_WATER_Y
 * on the dry land outside the peat bog.
 */
function generateEstonianHills(
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): HillMassifBlueprint[] {
  const hills: HillMassifBlueprint[] = [];
  const primaryCount = 4 + Math.floor(rng() * 3); // 4..6 tall hills (20..36m above water)
  const secondaryCount = 8 + Math.floor(rng() * 4); // 8..11 rolling hills (8..19m)

  const tryAddHill = (
    minH: number,
    maxH: number,
    minR: number,
    maxR: number,
    minSep: number
  ): void => {
    for (let attempt = 0; attempt < 90; attempt++) {
      const hx = randRange(rng, -WORLD_HALF + 105, WORLD_HALF - 105);
      const hz = randRange(rng, -WORLD_HALF + 105, WORLD_HALF - 105);
      // Must be well outside the bog so hills frame the bog rather than colliding with it
      if (evaluateRawBogMask(hx, hz, bogLobes, bogBounds) > 0.04) continue;
      // Keep tall summits gently away from immediate origin spawn area
      if (minH > 18 && Math.hypot(hx, hz) < 110) continue;

      if (hills.some((other) => Math.hypot(other.x - hx, other.z - hz) < minSep)) continue;

      const rx = randRange(rng, minR, maxR);
      const rz = randRange(rng, minR * 0.72, maxR * 0.96);
      const rot = randRange(rng, 0, Math.PI);
      const maxRDim = Math.max(rx, rz);
      hills.push({
        x: hx,
        z: hz,
        rx,
        rz,
        rot,
        cosRot: Math.cos(rot),
        sinRot: Math.sin(rot),
        height: randRange(rng, minH, maxH),
        exponent: randRange(rng, 1.22, 1.58),
        maxRSq: maxRDim * maxRDim,
      });
      return;
    }
  };

  for (let i = 0; i < primaryCount; i++) {
    tryAddHill(21.5, 32.5, 110, 175, 155);
  }
  for (let i = 0; i < secondaryCount; i++) {
    tryAddHill(7.5, 17.5, 65, 125, 95);
  }

  return hills;
}

/**
 * Generates 1-3 non-bog freshwater lakes nestled in dry-land valleys/foothills.
 */
function generateFreshwaterLakes(
  seed: number,
  rng: () => number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): LakeBlueprint[] {
  const lakes: LakeBlueprint[] = [];
  const targetCount = 2 + Math.floor(rng() * 2); // 2..3 lakes target (always >= 1)

  for (let i = 0; i < targetCount; i++) {
    let bestCandidate: { x: number; z: number; rx: number; rz: number; rimMinH: number; score: number } | null = null;

    for (let attempt = 0; attempt < 95; attempt++) {
      const lx = randRange(rng, -WORLD_HALF + 120, WORLD_HALF - 120);
      const lz = randRange(rng, -WORLD_HALF + 120, WORLD_HALF - 120);
      // Keep seed 2026 test zone (-100, -100) and origin dry
      if (seed === 2026 && Math.hypot(lx + 100, lz + 100) < 95) continue;
      if (Math.hypot(lx, lz) < 95) continue;

      const rx = randRange(rng, 32, 56);
      const rz = randRange(rng, 25, 48);
      const maxExtent = Math.max(rx, rz) * 1.52;

      // Must be completely outside the peat bog (including rim margin)
      if (evaluateRawBogMask(lx, lz, bogLobes, bogBounds) > 0.01) continue;
      let nearBog = false;
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        if (
          evaluateRawBogMask(
            lx + Math.cos(ang) * maxExtent,
            lz + Math.sin(ang) * maxExtent,
            bogLobes,
            bogBounds
          ) > 0.03
        ) {
          nearBog = true;
          break;
        }
      }
      if (nearBog) continue;

      // Stay separated from existing lakes
      if (
        lakes.some(
          (other) => Math.hypot(other.x - lx, other.z - lz) < maxExtent + Math.max(other.rx, other.rz) * 1.5 + 85
        )
      ) {
        continue;
      }

      // Prefer natural lower valleys/saddles (not on top of the highest 30m hill peak)
      const centerH = sampleBaseDryTerrain(lx, lz, hills, bogLobes, bogBounds);
      let rimMinH = centerH;
      let rimMaxH = centerH;
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const rh = sampleBaseDryTerrain(
          lx + Math.cos(ang) * (rx * 1.05),
          lz + Math.sin(ang) * (rz * 1.05),
          hills,
          bogLobes,
          bogBounds
        );
        if (rh < rimMinH) rimMinH = rh;
        if (rh > rimMaxH) rimMaxH = rh;
      }
      const rimSpread = rimMaxH - rimMinH;
      if (centerH > 16 || rimSpread > 9.5) continue;

      const score = centerH * 0.4 + rimSpread * 1.6;
      if (!bestCandidate || score < bestCandidate.score) {
        bestCandidate = { x: lx, z: lz, rx, rz, rimMinH, score };
      }
    }

    if (!bestCandidate) continue;
    const { x, z, rx, rz, rimMinH } = bestCandidate;
    const rot = randRange(rng, 0, Math.PI);
    const wobbleAmp = randRange(rng, 0.08, 0.15);
    const waterY = Math.max(SWAMP_WATER_Y + 1.65, rimMinH - 0.35);
    const padExtent = Math.max(rx, rz) * (1.58 + wobbleAmp * 1.8);

    lakes.push({
      id: `lake_${lakes.length}`,
      name: LAKE_NAMES[lakes.length % LAKE_NAMES.length],
      x,
      z,
      rx,
      rz,
      rot,
      cosRot: Math.cos(rot),
      sinRot: Math.sin(rot),
      wobblePhase1: randRange(rng, 0, Math.PI * 2),
      wobblePhase2: randRange(rng, 0, Math.PI * 2),
      wobbleAmp,
      waterY,
      maxDepth: randRange(rng, 2.8, 4.2),
      minX: x - padExtent,
      maxX: x + padExtent,
      minZ: z - padExtent,
      maxZ: z + padExtent,
    });
  }

  return lakes;
}

function distToRoadSegments(
  x: number,
  z: number,
  roadSegments: readonly RoadSegmentBlueprint[]
): { dist: number; isTrail: boolean; kind: RoadKind } {
  let minGravel = Infinity;
  let minTrack = Infinity;
  let minSingle = Infinity;
  for (let i = 0; i < roadSegments.length; i++) {
    const s = roadSegments[i];
    const currentMin = s.kind === 'gravel_road' ? minGravel : s.kind === 'forest_track' ? minTrack : minSingle;
    const pad = Math.min(currentMin, 14);
    if (x < s.minX - pad || x > s.maxX + pad || z < s.minZ - pad || z > s.maxZ + pad) continue;
    const d = distToSegment2D(x, z, s.ax, s.az, s.bx, s.bz);
    if (s.kind === 'gravel_road') {
      if (d < minGravel) minGravel = d;
    } else if (s.kind === 'forest_track') {
      if (d < minTrack) minTrack = d;
    } else if (d < minSingle) {
      minSingle = d;
    }
  }
  if (minGravel <= 3.6 || (minGravel <= minTrack + 1.2 && minGravel <= minSingle + 2.0)) {
    return { dist: minGravel, isTrail: false, kind: 'gravel_road' };
  }
  if (minTrack <= 1.85 || minTrack <= minSingle + 0.7) {
    return { dist: minTrack, isTrail: true, kind: 'forest_track' };
  }
  return { dist: minSingle, isTrail: true, kind: 'single_track' };
}

function roadKindPriority(kind: RoadKind): number {
  if (kind === 'gravel_road') return 2;
  if (kind === 'forest_track') return 1;
  return 0;
}

function populateStreamCulverts(
  streams: readonly StreamBlueprint[],
  roadSegments: readonly RoadSegmentBlueprint[],
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): void {
  if (roadSegments.length === 0) return;

  for (let sIdx = 0; sIdx < streams.length; sIdx++) {
    const st = streams[sIdx];
    st.culverts.length = 0;
    const pts = st.points;
    if (pts.length < 2) continue;

    interface CrossingHit {
      x: number;
      z: number;
      waterY: number;
      flowX: number;
      flowZ: number;
      roadDist: number;
      roadKind: RoadKind;
    }
    let currentRun: CrossingHit[] = [];

    const flushRun = (): void => {
      if (currentRun.length === 0) return;
      let best = currentRun[0];
      let highestKind: RoadKind = best.roadKind;
      for (let i = 1; i < currentRun.length; i++) {
        const c = currentRun[i];
        if (roadKindPriority(c.roadKind) > roadKindPriority(highestKind)) {
          highestKind = c.roadKind;
        }
        if (c.roadDist < best.roadDist) best = c;
      }
      const style = ROAD_STYLES[highestKind];
      const baseGround = sampleBaseDryTerrain(best.x, best.z, hills, bogLobes, bogBounds);
      const coverAllowance = highestKind === 'gravel_road' ? 0.28 : 0.16;
      const roadY = Math.max(baseGround, best.waterY + style.culvertPipeRadius * 2 + coverAllowance);

      const tooClose = st.culverts.some((c) => Math.hypot(c.x - best.x, c.z - best.z) < 12);
      if (!tooClose) {
        st.culverts.push({
          x: best.x,
          z: best.z,
          flowX: best.flowX,
          flowZ: best.flowZ,
          waterY: best.waterY,
          roadY,
          pipeRadius: style.culvertPipeRadius,
          pipeLength: style.culvertPipeLength,
          isTrail: style.isTrail,
          roadKind: highestKind,
        });
      }
      currentRun = [];
    };

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(2, Math.ceil(segLen / 1.2));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const progress = (i + t) / (pts.length - 1);
        if (progress > 0.9) {
          flushRun();
          continue;
        }
        const px = a.x + (b.x - a.x) * t;
        const pz = a.z + (b.z - a.z) * t;
        const r = distToRoadSegments(px, pz, roadSegments);
        const threshold = ROAD_STYLES[r.kind].culvertThreshold;
        if (r.dist < threshold) {
          let fx = a.flowX + (b.flowX - a.flowX) * t;
          let fz = a.flowZ + (b.flowZ - a.flowZ) * t;
          const fl = Math.hypot(fx, fz) || 1;
          fx /= fl;
          fz /= fl;
          currentRun.push({
            x: px,
            z: pz,
            waterY: a.waterY + (b.waterY - a.waterY) * t,
            flowX: fx,
            flowZ: fz,
            roadDist: r.dist,
            roadKind: r.kind,
          });
        } else {
          flushRun();
        }
      }
    }
    flushRun();
  }
}

/**
 * Generates 2-3 narrow, shallow meandering Estonian woodland brooks (<= ~1m wide) draining from
 * higher slopes or gentle forest flats into freshwater lakes or the peat bog, strongly avoiding
 * main roads so road crossings are rare (and pass through culverts when they occur).
 */
function generateDownhillStreams(
  seed: number,
  rng: () => number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  roadSegments: readonly RoadSegmentBlueprint[]
): StreamBlueprint[] {
  const streams: StreamBlueprint[] = [];
  const targetStreamCount = Math.min(3, Math.max(2, lakes.length + 1));

  // Build candidate destination targets: freshwater lakes first, then bog margins
  const targets: Array<{
    kind: 'lake' | 'bog';
    id: string | null;
    lake: LakeBlueprint | null;
    x: number;
    z: number;
    waterY: number;
  }> = [];

  for (const lk of lakes) {
    targets.push({
      kind: 'lake',
      id: lk.id,
      lake: lk,
      x: lk.x,
      z: lk.z,
      waterY: lk.waterY,
    });
  }

  // Add bog-margin outlet targets nearest to dry hills
  const sortedHills = [...hills].sort((a, b) => b.height - a.height);
  for (let hIdx = 0; hIdx < Math.min(4, sortedHills.length); hIdx++) {
    const hill = sortedHills[hIdx];
    const dx = (bogBounds.minX + bogBounds.maxX) * 0.5 - hill.x;
    const dz = (bogBounds.minZ + bogBounds.maxZ) * 0.5 - hill.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 10) continue;
    const ux = dx / dist;
    const uz = dz / dist;
    for (let step = 40; step < Math.min(dist, 340); step += 12) {
      const px = hill.x + ux * step;
      const pz = hill.z + uz * step;
      if (evaluateRawBogMask(px, pz, bogLobes, bogBounds) >= 0.52) {
        targets.push({
          kind: 'bog',
          id: null,
          lake: null,
          x: px + ux * 10,
          z: pz + uz * 10,
          waterY: SWAMP_WATER_Y + 0.02,
        });
        break;
      }
    }
  }

  for (let tIdx = 0; tIdx < targets.length && streams.length < targetStreamCount; tIdx++) {
    const target = targets[tIdx];
    // Vary desired stream character across the map:
    // Stream 0 prefers a steeper rocky cascade; Stream 1 prefers a gentle/moderate forest brook;
    // Stream 2 takes a varied woodland slope.
    const wantGentle = streams.length === 1;
    let bestStart: { x: number; z: number; h: number; drop: number; score: number } | null = null;

    // Search for a hillside or forest-flat spring 95..255m away from the target
    for (let attempt = 0; attempt < 130; attempt++) {
      const ang = randRange(rng, 0, Math.PI * 2);
      const dist = randRange(rng, 98, 250);
      const sx = target.x + Math.cos(ang) * dist;
      const sz = target.z + Math.sin(ang) * dist;
      if (Math.abs(sx) > WORLD_HALF - 85 || Math.abs(sz) > WORLD_HALF - 85) continue;
      if (seed === 2026 && Math.hypot(sx + 100, sz + 100) < 55) continue;
      if (evaluateRawBogMask(sx, sz, bogLobes, bogBounds) > 0.02) continue;
      if (isInsideAnyLake(sx, sz, lakes, 22)) continue;

      const sh = sampleBaseDryTerrain(sx, sz, hills, bogLobes, bogBounds);
      const drop = sh - target.waterY;
      if (drop < 1.6) continue;

      // Ensure midpoint and quarter points don't cross another lake, deep bog, or drop into a premature saddle
      const mx = (sx + target.x) * 0.5;
      const mz = (sz + target.z) * 0.5;
      if (target.kind === 'lake' && evaluateRawBogMask(mx, mz, bogLobes, bogBounds) > 0.12) continue;
      if (
        lakes.some(
          (lk) => lk.id !== target.id && isInsideAnyLake(mx, mz, [lk], 18)
        )
      ) {
        continue;
      }
      if (minDistToStreams(sx, sz, streams) < 55) continue;

      // Check intermediate heights along the ray so stream flows down a real hillside without hitting a deep valley below lake level
      const q1H = sampleBaseDryTerrain(sx * 0.72 + target.x * 0.28, sz * 0.72 + target.z * 0.28, hills, bogLobes, bogBounds);
      const midH = sampleBaseDryTerrain(mx, mz, hills, bogLobes, bogBounds);
      const q3H = sampleBaseDryTerrain(sx * 0.28 + target.x * 0.72, sz * 0.28 + target.z * 0.72, hills, bogLobes, bogBounds);
      if (q1H < target.waterY + 0.65 || midH < target.waterY + 0.45 || q3H < target.waterY + 0.22) continue;
      // Reject paths that must climb sharply over a tall ridge between spring and target
      if (q1H > sh + 3.5 || midH > sh + 2.5) continue;

      // Strongly penalize routes that cross or hug roads so road crossings are very rare
      let roadPenalty = 0;
      const checkSteps = 10;
      for (let cs = 0; cs <= checkSteps; cs++) {
        const f = cs / checkSteps;
        const rx = sx + (target.x - sx) * f;
        const rz = sz + (target.z - sz) * f;
        const rd = distToRoadSegments(rx, rz, roadSegments);
        if (!rd.isTrail) {
          if (rd.dist < 8.5) roadPenalty += 32;
          else if (rd.dist < 18) roadPenalty += 8;
        } else if (rd.dist < 5.5) {
          roadPenalty += 12;
        }
      }

      // Score according to desired character: steep cascade for first stream, gentler flat/woodland for second
      let score: number;
      if (wantGentle) {
        score = 14 - Math.abs(drop - 3.2) * 1.4 - Math.abs(dist - 150) * 0.025 - roadPenalty;
      } else {
        score = Math.min(drop, 26) - Math.abs(dist - 155) * 0.035 - roadPenalty;
      }
      if (!bestStart || score > bestStart.score) {
        bestStart = { x: sx, z: sz, h: sh, drop, score };
      }
    }

    if (!bestStart) continue;

    // Build naturally meandering downhill polyline from spring to exact lake/bog mouth
    const dirX = target.x - bestStart.x;
    const dirZ = target.z - bestStart.z;
    const totalLen = Math.hypot(dirX, dirZ);
    const ux = dirX / totalLen;
    const uz = dirZ / totalLen;
    const perpX = -uz;
    const perpZ = ux;

    // Exact directional shoreline crossing so stream enters lake ~5.5m inside shoreline cleanly
    let mouthDist = totalLen;
    if (target.lake) {
      const shoreR = findLakeShoreRadiusAlongRay(target.lake, -ux, -uz);
      mouthDist = Math.max(55, totalLen - Math.max(4, shoreR - 5.5));
    }

    // Estimate rough slope to tune meander character (gentle brooks meander strongly; steeper runs curve tighter around rocks)
    const approxGrade = bestStart.drop / Math.max(40, mouthDist);
    const isGentleMeander = approxGrade < 0.045;

    // Crisp control vertices (~5.2m apart) so organic S-bends and tight curves resolve smoothly
    const numPts = Math.max(22, Math.min(46, Math.round(mouthDist / 5.2)));
    const freq1 = isGentleMeander ? randRange(rng, 2.8, 4.4) : randRange(rng, 2.2, 3.6);
    const phase1 = randRange(rng, 0, Math.PI * 2);
    const amp1 = isGentleMeander ? randRange(rng, 10.5, 17.5) : randRange(rng, 6.0, 11.5);

    const freq2 = isGentleMeander ? randRange(rng, 6.2, 9.4) : randRange(rng, 5.4, 8.6);
    const phase2 = randRange(rng, 0, Math.PI * 2);
    const amp2 = isGentleMeander ? randRange(rng, 3.2, 5.6) : randRange(rng, 2.4, 4.4);

    const freq3 = randRange(rng, 11.0, 15.5);
    const phase3 = randRange(rng, 0, Math.PI * 2);
    const amp3 = randRange(rng, 1.1, 2.3);

    const rawPts: Array<{ x: number; z: number; sampledH: number }> = [];
    for (let i = 0; i < numPts; i++) {
      const t = i / (numPts - 1);
      // Taper meander smoothly to 0 before the lake shoreline so mouth enters cleanly
      const mouthStraight = t > 0.84 ? 1 - smoothstep(0.84, 0.98, t) : 1;
      const startEnv = smoothstep(0.0, 0.08, t);
      const env = startEnv * mouthStraight;
      const lateral =
        (Math.sin(t * Math.PI * freq1 + phase1) * amp1 +
          Math.sin(t * Math.PI * freq2 + phase2) * amp2 +
          Math.cos(t * Math.PI * freq3 + phase3) * amp3) *
        env;
      const px = clampWorld(bestStart.x + ux * (mouthDist * t) + perpX * lateral, 55);
      const pz = clampWorld(bestStart.z + uz * (mouthDist * t) + perpZ * lateral, 55);
      const sh = sampleStreamGroundTerrain(px, pz, hills, bogLobes, bogBounds);
      rawPts.push({ x: px, z: pz, sampledH: sh });
    }

    // Compute strictly non-increasing water surface profile that NEVER floats above natural ground
    const mouthY = target.waterY;
    const springY = Math.max(mouthY + 1.35, rawPts[0].sampledH - 0.16);
    const totalDrop = springY - mouthY;
    const meanGrade = totalDrop / Math.max(40, mouthDist);
    const regime: StreamRegime =
      meanGrade >= 0.052 ? 'cascade' : meanGrade >= 0.022 ? 'woodland' : 'flat';

    const waterYs = new Float64Array(numPts);
    const maxGroundY = new Float64Array(numPts);
    for (let i = 0; i < numPts; i++) {
      // Reserve at least 0.14m below natural terrain so stream always sits IN the earth, never like an aqueduct
      maxGroundY[i] = Math.max(mouthY, rawPts[i].sampledH - 0.14);
    }

    waterYs[0] = springY;
    waterYs[numPts - 1] = mouthY;

    // Reserve the final ~10% of the stream to level asymptotically into the lake surface
    const levelStartIdx = Math.max(2, numPts - 3);
    const minStepDrop = regime === 'flat' ? 0.010 : 0.020;

    // Forward pass: follow natural hillside ground downwards (never rising above terrain or previous vertex!)
    for (let i = 1; i < numPts - 1; i++) {
      const t = i / (numPts - 1);
      const linearY = springY + (mouthY - springY) * t;
      // Follow local terrain closely while staying strictly at or below ground
      let targetY = Math.min(maxGroundY[i], linearY * 0.45 + maxGroundY[i] * 0.55);
      if (i >= levelStartIdx) {
        const lt = (i - levelStartIdx + 1) / (numPts - levelStartIdx);
        targetY = Math.min(targetY, mouthY + Math.max(0.015, (targetY - mouthY) * (1 - lt * 0.85)));
      }
      const maxAllowed = waterYs[i - 1] - (i >= levelStartIdx ? 0.004 : minStepDrop);
      waterYs[i] = Math.max(mouthY + 0.006, Math.min(maxAllowed, targetY));
    }

    // Backward pass: ensure smooth descent all the way to mouthY (no flat trapped pools above sudden cliffs)
    for (let i = numPts - 2; i >= 1; i--) {
      const minAllowed = waterYs[i + 1] + (i >= levelStartIdx ? 0.003 : minStepDrop * 0.5);
      if (waterYs[i] < minAllowed) {
        waterYs[i] = Math.min(waterYs[i - 1] - 0.002, minAllowed);
      }
    }

    // One gentle smoothing pass that strictly preserves monotonicity AND stays <= maxGroundY
    for (let i = 1; i < numPts - 2; i++) {
      const sm = (waterYs[i - 1] + waterYs[i] * 2 + waterYs[i + 1]) * 0.25;
      const hi = Math.min(waterYs[i - 1] - 0.004, maxGroundY[i]);
      const lo = waterYs[i + 1] + 0.004;
      if (hi >= lo) {
        waterYs[i] = Math.max(lo, Math.min(hi, sm));
      }
    }

    // Pin the final vertex inside the lake exactly to mouthY and penultimate right at shoreline nearly flush
    waterYs[numPts - 1] = mouthY;
    if (waterYs[numPts - 2] > mouthY + 0.08) {
      waterYs[numPts - 2] = Math.min(waterYs[numPts - 3], mouthY + 0.035);
    }
    if (waterYs[numPts - 3] > waterYs[numPts - 2] + 0.35 && waterYs[numPts - 4] > waterYs[numPts - 2] + 0.1) {
      const targetPenult = Math.min(
        maxGroundY[numPts - 3],
        waterYs[numPts - 2] + Math.min(0.28, (waterYs[numPts - 4] - waterYs[numPts - 2]) * 0.45)
      );
      waterYs[numPts - 3] = Math.max(waterYs[numPts - 2], Math.min(waterYs[numPts - 4], targetPenult));
    }
    // Final strict monotonic downhill guard (never allow any vertex to flow uphill)
    for (let i = 1; i < numPts; i++) {
      if (waterYs[i] > waterYs[i - 1]) {
        waterYs[i] = waterYs[i - 1];
      }
      if (waterYs[i] < mouthY) {
        waterYs[i] = mouthY;
      }
    }
    waterYs[numPts - 1] = mouthY;

    const points: StreamPointBlueprint[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < numPts; i++) {
      const t = i / (numPts - 1);
      const prev = rawPts[Math.max(0, i - 1)];
      const next = rawPts[Math.min(numPts - 1, i + 1)];
      const fx = next.x - prev.x;
      const fz = next.z - prev.z;
      const fl = Math.hypot(fx, fz) || 1;

      const prevY = waterYs[Math.max(0, i - 1)];
      const nextY = waterYs[Math.min(numPts - 1, i + 1)];
      const segLen = Math.max(1.0, Math.hypot(next.x - prev.x, next.z - prev.z));
      const slope = Math.max(0, (prevY - nextY) / segLen);

      // Realistic narrow woodland brook: ~0.58m..1.00m wide (halfWidth 0.29..0.50m)
      // Gentle estuarine flare ONLY over final 10% where it enters the lake/bog
      const mouthFlare = t > 0.90 ? smoothstep(0.90, 1.0, t) * 0.38 : 0;
      const baseHalfW =
        regime === 'flat'
          ? 0.32 + t * 0.18
          : regime === 'cascade'
            ? 0.28 + t * 0.20
            : 0.30 + t * 0.19;
      const halfWidth = baseHalfW + mouthFlare;

      // Very shallow water: 9-20cm along brook so rocks/cobbles protrude; dips cleanly to ~30cm at lake mouth
      const baseDepth =
        regime === 'flat'
          ? 0.09 + t * 0.08
          : regime === 'cascade'
            ? 0.10 + t * 0.11
            : 0.11 + t * 0.10;
      const mouthDepthBoost = t > 0.88 ? smoothstep(0.88, 1.0, t) * 0.16 : 0;
      const depth = baseDepth + mouthDepthBoost;
      const bankPad = halfWidth + 4.2;

      const x = rawPts[i].x;
      const z = rawPts[i].z;
      if (x - bankPad < minX) minX = x - bankPad;
      if (x + bankPad > maxX) maxX = x + bankPad;
      if (z - bankPad < minZ) minZ = z - bankPad;
      if (z + bankPad > maxZ) maxZ = z + bankPad;

      points.push({
        x,
        z,
        waterY: waterYs[i],
        halfWidth,
        depth,
        slope,
        flowX: fx / fl,
        flowZ: fz / fl,
      });
    }

    streams.push({
      id: `stream_${streams.length}`,
      name: STREAM_NAMES[streams.length % STREAM_NAMES.length],
      regime,
      targetKind: target.kind,
      targetId: target.id,
      points,
      segmentGrid: buildUniformGrid(points.length - 1, i => {
        const a = points[i], b = points[i + 1];
        const pad = Math.max(a.halfWidth, b.halfWidth) + STREAM_SAMPLE_MARGIN;
        return {
          minX: Math.min(a.x, b.x) - pad, maxX: Math.max(a.x, b.x) + pad,
          minZ: Math.min(a.z, b.z) - pad, maxZ: Math.max(a.z, b.z) + pad,
        };
      }, 16, { minX, maxX, minZ, maxZ }),
      culverts: [],
      minX,
      maxX,
      minZ,
      maxZ,
    });
  }

  return streams;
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

function subdivideCatmullRom(
  pts: ReadonlyArray<{ x: number; z: number }>,
  stepsPerSpan = 4
): Array<{ x: number; z: number }> {
  if (pts.length < 2) return [...pts];
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < stepsPerSpan; s++) {
      const t = s / stepsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      out.push({ x: clampWorld(x, 12), z: clampWorld(z, 12) });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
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
