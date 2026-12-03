import type { RoadKind } from '../roadStyles';
import type { BogLobeBlueprint, BogPoolBlueprint, HillMassifBlueprint, WorldBounds2D } from '../terrainRelief';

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
  /** Fraction of the world covered by peat bog (guaranteed >= 1/3). */
  bogAreaFraction: number;
  hillMassifs: HillMassifBlueprint[];
  hillGrid: UniformSpatialGrid;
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
