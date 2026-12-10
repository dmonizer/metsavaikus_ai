import {
  BuildingPadBlueprint,
  createWorldBlueprint,
  SwampIslandBlueprint,
  VillageBlueprint,
  WorldBlueprint,
} from './worldBlueprint';
import type { RoadKind } from './roadStyles';
import {
  clamp01,
  fbm,
  hash2D,
  MIN_BOG_ISLAND_HUT_RADIUS,
  smoothNoise,
  smoothstep,
  SWAMP_WATER_Y,
  WORLD_HALF,
  WORLD_SIZE,
} from './terrainRelief';
import * as biome from './terrainMath/biomeQueries';
import * as hydrography from './terrainMath/hydrography';
import * as roadQueries from './terrainMath/roadQueries';
import * as sampling from './terrainMath/terrainSampling';
import * as water from './terrainMath/waterQueries';

export type { BiomeId } from './terrainMath/biomeQueries';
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

let activeBlueprint: WorldBlueprint | undefined;

export function setActiveWorldSeed(seed: number): WorldBlueprint {
  activeBlueprint = createWorldBlueprint(seed);
  return activeBlueprint;
}

export function getActiveBlueprint(): WorldBlueprint {
  return activeBlueprint ?? setActiveWorldSeed(DEFAULT_WORLD_SEED);
}

export function roadCenterX(z: number, bp: WorldBlueprint = getActiveBlueprint()): number {
  return roadQueries.roadCenterX(z, bp);
}

export function distToRoadDetail(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): roadQueries.RoadDistanceInfo {
  return roadQueries.distToRoadDetail(x, z, bp);
}

export function distToRoad(x: number, z: number, bp: WorldBlueprint = getActiveBlueprint()): number {
  return roadQueries.distToRoad(x, z, bp);
}

export function getNearestBuildingPad(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): { pad: BuildingPadBlueprint | null; dist: number } {
  return roadQueries.getNearestBuildingPad(x, z, bp);
}

export function getDistanceToNearestVillage(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): { village: VillageBlueprint | null; dist: number; clearingRadius: number } {
  return roadQueries.getDistanceToNearestVillage(x, z, bp);
}

export function getRawBogMask(x: number, z: number, bp: WorldBlueprint = getActiveBlueprint()): number {
  return hydrography.getRawBogMask(x, z, bp);
}

export function isInBogBasin(x: number, z: number, bp: WorldBlueprint = getActiveBlueprint()): boolean {
  return hydrography.isInBogBasin(x, z, bp);
}

export function getNearestSwampIsland(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): { island: SwampIslandBlueprint | null; dist: number; islandMask: number } {
  return hydrography.getNearestSwampIsland(x, z, bp);
}

export function getSwampFactor(x: number, z: number, bp: WorldBlueprint = getActiveBlueprint()): number {
  return hydrography.getSwampFactor(x, z, bp);
}

export function getLakeSampleAt(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): hydrography.LakeSample | null {
  return hydrography.getLakeSampleAt(x, z, bp);
}

export function getStreamSampleAt(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): hydrography.StreamSample | null {
  return hydrography.getStreamSampleAt(x, z, bp);
}

export function getNearestWaterFeatureDistances(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): { waterM: number; streamM: number; lakeM: number; bogPoolM: number } {
  return hydrography.getNearestWaterFeatureDistances(x, z, bp);
}

export function isPointNearAnyLakeDisc(
  x: number,
  z: number,
  marginM: number,
  bp: WorldBlueprint = getActiveBlueprint()
): boolean {
  return hydrography.isPointNearAnyLakeDisc(x, z, marginM, bp);
}

export function evaluateTerrainFromNoise(
  x: number,
  z: number,
  nBase4: number,
  nDetail2: number,
  nBog: number,
  bp: WorldBlueprint = getActiveBlueprint()
): sampling.TerrainSurfaceSample {
  return sampling.evaluateTerrainFromNoise(x, z, nBase4, nDetail2, nBog, bp);
}

export function sampleTerrainSurface(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): sampling.TerrainSurfaceSample {
  return sampling.sampleTerrainSurface(x, z, bp);
}

export function getTerrainHeight(x: number, z: number, bp: WorldBlueprint = getActiveBlueprint()): number {
  return sampling.getTerrainHeight(x, z, bp);
}

export function canPlaceStoneAt(x: number, z: number, bp: WorldBlueprint = getActiveBlueprint()): boolean {
  return water.canPlaceStoneAt(x, z, bp);
}

export function getWaterSurfaceAt(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint(),
  precomputedGroundY?: number
): water.WaterSurfaceSample {
  return water.getWaterSurfaceAt(x, z, bp, precomputedGroundY);
}

export function isDryLandForPlanting(
  x: number,
  z: number,
  minClearance = 0.24,
  sampleRadius = 1.2,
  bp: WorldBlueprint = getActiveBlueprint()
): boolean {
  return water.isDryLandForPlanting(x, z, minClearance, sampleRadius, bp);
}

export function getThicketFactor(x: number, z: number, bp: WorldBlueprint = getActiveBlueprint()): number {
  return biome.getThicketFactor(x, z, bp);
}

export function getBiomeInfo(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): { id: biome.BiomeId; label: string } {
  return biome.getBiomeInfo(x, z, bp);
}

