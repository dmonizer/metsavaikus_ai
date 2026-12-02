import {
  BuildingPadBlueprint,
  createWorldBlueprint,
  SwampIslandBlueprint,
  VillageBlueprint,
  WorldBlueprint,
} from './worldBlueprint';
import { ROAD_STYLES, type RoadKind } from './roadStyles';
import {
  clamp01,
  evaluateBogPoolMask,
  evaluateRawBogMask,
  fbm,
  hash2D,
  MIN_BOG_ISLAND_HUT_RADIUS,
  smoothNoise,
  smoothstep,
  SWAMP_WATER_Y,
  WORLD_HALF,
  WORLD_SIZE,
} from './terrainRelief';
import { pointToSegmentDistance } from './terrainMath/blueprintGrid';
import * as hydrography from './terrainMath/hydrography';
import * as roadQueries from './terrainMath/roadQueries';
import * as sampling from './terrainMath/terrainSampling';
import * as water from './terrainMath/waterQueries';

export { applyBogShoreDropOff } from './terrainMath/hydrography';
export type { LakeSample, StreamSample } from './terrainMath/hydrography';
export type { RoadDistanceInfo } from './terrainMath/roadQueries';
export type { TerrainSurfaceSample } from './terrainMath/terrainSampling';
export type { WaterSurfaceSample } from './terrainMath/waterQueries';
export type { RoadKind };

export {
  clamp01,
  fbm,
  hash2D,
  MIN_BOG_ISLAND_HUT_RADIUS,
  smoothNoise,
  smoothstep,
  SWAMP_WATER_Y,
  WORLD_HALF,
  WORLD_SIZE,
};

export const hash2i = hash2D;

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export const CHUNK_SIZE = 48;
export const ACTIVE_GRID = 11;
export const CHUNK_COUNT = ACTIVE_GRID * ACTIVE_GRID;
export const TOTAL_CHUNK_GRID = Math.ceil(WORLD_SIZE / CHUNK_SIZE);

export function worldToVirtualChunk(x: number, z: number): { vcx: number; vcz: number } {
  return {
    vcx: Math.floor(x / CHUNK_SIZE),
    vcz: Math.floor(z / CHUNK_SIZE),
  };
}

export const DEFAULT_WORLD_SEED = 2026;

let activeBlueprint: WorldBlueprint = createWorldBlueprint(DEFAULT_WORLD_SEED);

export function setActiveWorldSeed(seed: number): WorldBlueprint {
  activeBlueprint = createWorldBlueprint(seed);
  return activeBlueprint;
}

export function getActiveBlueprint(): WorldBlueprint {
  return activeBlueprint;
}

export function roadCenterX(z: number, bp: WorldBlueprint = activeBlueprint): number {
  return roadQueries.roadCenterX(z, bp);
}

export function distToRoadDetail(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): roadQueries.RoadDistanceInfo {
  return roadQueries.distToRoadDetail(x, z, bp);
}

export function distToRoad(x: number, z: number, bp: WorldBlueprint = activeBlueprint): number {
  return roadQueries.distToRoad(x, z, bp);
}

export function getNearestBuildingPad(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): { pad: BuildingPadBlueprint | null; dist: number } {
  return roadQueries.getNearestBuildingPad(x, z, bp);
}

export function getDistanceToNearestVillage(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): { village: VillageBlueprint | null; dist: number; clearingRadius: number } {
  return roadQueries.getDistanceToNearestVillage(x, z, bp);
}

export function getRawBogMask(x: number, z: number, bp: WorldBlueprint = activeBlueprint): number {
  return hydrography.getRawBogMask(x, z, bp);
}

export function isInBogBasin(x: number, z: number, bp: WorldBlueprint = activeBlueprint): boolean {
  return hydrography.isInBogBasin(x, z, bp);
}

export function getNearestSwampIsland(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): { island: SwampIslandBlueprint | null; dist: number; islandMask: number } {
  return hydrography.getNearestSwampIsland(x, z, bp);
}

export function getSwampFactor(x: number, z: number, bp: WorldBlueprint = activeBlueprint): number {
  return hydrography.getSwampFactor(x, z, bp);
}

export function getLakeSampleAt(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): hydrography.LakeSample | null {
  return hydrography.getLakeSampleAt(x, z, bp);
}

export function getStreamSampleAt(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): hydrography.StreamSample | null {
  return hydrography.getStreamSampleAt(x, z, bp);
}

export function getNearestWaterFeatureDistances(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): { waterM: number; streamM: number; lakeM: number; bogPoolM: number } {
  return hydrography.getNearestWaterFeatureDistances(x, z, bp);
}

export function evaluateTerrainFromNoise(
  x: number,
  z: number,
  nBase4: number,
  nDetail2: number,
  nBog: number,
  bp: WorldBlueprint = activeBlueprint
): { y: number; swamp: number; islandMask: number } {
  return sampling.evaluateTerrainFromNoise(x, z, nBase4, nDetail2, nBog, bp);
}

export function sampleTerrainSurface(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): sampling.TerrainSurfaceSample {
  return sampling.sampleTerrainSurface(x, z, bp);
}

export function getTerrainHeight(x: number, z: number, bp: WorldBlueprint = activeBlueprint): number {
  return sampling.getTerrainHeight(x, z, bp);
}

export function canPlaceStoneAt(x: number, z: number, bp: WorldBlueprint = activeBlueprint): boolean {
  return water.canPlaceStoneAt(x, z, bp);
}

export function getWaterSurfaceAt(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint,
  precomputedGroundY?: number
): water.WaterSurfaceSample {
  return water.getWaterSurfaceAt(x, z, bp, precomputedGroundY);
}

export function isDryLandForPlanting(
  x: number,
  z: number,
  minClearance = 0.24,
  sampleRadius = 1.2,
  bp: WorldBlueprint = activeBlueprint
): boolean {
  return water.isDryLandForPlanting(x, z, minClearance, sampleRadius, bp);
}

export function getThicketFactor(x: number, z: number, bp: WorldBlueprint = activeBlueprint): number {
  const n = smoothNoise(x * 0.015 + bp.thicketPhaseX, z * 0.015 + bp.thicketPhaseZ);
  return smoothstep(0.56, 0.82, n);
}

export type BiomeId = 'village' | 'abandoned' | 'swamp' | 'island' | 'road' | 'thicket' | 'forest';

export function getBiomeInfo(
  x: number,
  z: number,
  bp: WorldBlueprint = activeBlueprint
): { id: BiomeId; label: string } {
  // Check nearest village house or forest hut pad first
  const padInfo = getNearestBuildingPad(x, z, bp);
  if (padInfo.pad && padInfo.dist < padInfo.pad.clearingRadius + 10) {
    const p = padInfo.pad;
    if (p.kind === 'forest_hut') {
      return { id: 'abandoned', label: p.label };
    }
    if (p.villageIndex >= 0) {
      const v = bp.villages[p.villageIndex];
      return {
        id: v.abandoned || p.abandoned ? 'abandoned' : 'village',
        label: v.estonianLabel,
      };
    }
    return {
      id: p.abandoned ? 'abandoned' : 'village',
      label: p.label,
    };
  }

  const isl = hydrography.getNearestSwampIsland(x, z, bp);
  if (isl.island && isl.islandMask > 0.42) {
    return { id: 'island', label: isl.island.name };
  }

  const swamp = hydrography.getSwampFactor(x, z, bp);
  if (swamp > 0.42) return { id: 'swamp', label: 'Kõrgesoo raba' };

  const roadInfo = distToRoadDetail(x, z, bp);
  const roadStyle = ROAD_STYLES[roadInfo.kind];
  if (roadInfo.dist < roadStyle.biomeRadius) {
    return { id: 'road', label: roadStyle.biomeLabel };
  }

  const lake = hydrography.getLakeSampleAt(x, z, bp);
  if (lake && lake.normDist < 1.18) {
    return { id: 'forest', label: lake.lake.name };
  }

  const stream = hydrography.getStreamSampleAt(x, z, bp);
  if (stream && stream.dist < stream.halfWidth + 8) {
    return { id: 'forest', label: stream.stream.name };
  }

  if (getThicketFactor(x, z, bp) > 0.52) return { id: 'thicket', label: 'Tihe kuusik' };
  return { id: 'forest', label: 'Metsavaikus' };
}
