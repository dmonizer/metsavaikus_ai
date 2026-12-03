import type { MushroomSpecies } from '../../../game/gameLogic';
import { ROAD_STYLES } from '../../roadStyles';
import {
  SWAMP_WATER_Y,
  WORLD_HALF,
  distToRoadDetail,
  getDistanceToNearestVillage,
  getNearestSwampIsland,
  getSwampFactor,
  getTerrainHeight,
  getWaterSurfaceAt,
  isDryLandForPlanting,
} from '../../terrainMath';
import type { WorldBlueprint } from '../../worldBlueprint';
import type { PropBuildContext } from '../propTypes';

export interface MushroomPlacementResult {
  heroMushroomPos: { x: number; z: number } | null;
}

export function placeMushrooms(
  ctx: PropBuildContext,
  bp: WorldBlueprint,
  spawnMushroom: (x: number, z: number, species: MushroomSpecies) => void
): MushroomPlacementResult {
  const allSpecies: MushroomSpecies[] = [
    'kukeseen',
    'kivipuravik',
    'kasepuravik',
    'kuuseriisikas',
    'sapipuravik',
    'punakarbseseen',
    'valgekarbseseen',
  ];

  const pickWeightedSpecies = (): MushroomSpecies => {
    const r = ctx.rand();
    if (r < 0.24) return 'kukeseen';
    if (r < 0.42) return 'kivipuravik';
    if (r < 0.57) return 'kasepuravik';
    if (r < 0.72) return 'kuuseriisikas';
    if (r < 0.83) return 'sapipuravik';
    if (r < 0.93) return 'punakarbseseen';
    return 'valgekarbseseen';
  };

  for (const isl of bp.swampIslands) {
    for (let k = 0; k < 3; k++) {
      const a = ctx.rand() * Math.PI * 2;
      const rad = 4.2 + ctx.rand() * Math.max(2, isl.radius - 5.5);
      const mx = isl.x + Math.cos(a) * rad;
      const mz = isl.z + Math.sin(a) * rad;
      if (getTerrainHeight(mx, mz) > SWAMP_WATER_Y + 0.18 && !getWaterSurfaceAt(mx, mz, bp).hasWater) {
        spawnMushroom(mx, mz, pickWeightedSpecies());
      }
    }
  }

  let heroMushroomPos: { x: number; z: number } | null = null;
  const fwdX = -Math.sin(bp.spawnYaw);
  const fwdZ = -Math.cos(bp.spawnYaw);
  const rightX = Math.cos(bp.spawnYaw);
  const rightZ = -Math.sin(bp.spawnYaw);
  const gladeBaseX = bp.spawnX - fwdX * 18.5 - rightX * 11.5;
  const gladeBaseZ = bp.spawnZ - fwdZ * 18.5 - rightZ * 11.5;
  const starterOffsets: Array<[number, number, MushroomSpecies]> = [
    [gladeBaseX, gladeBaseZ, 'punakarbseseen'],
    [gladeBaseX + 0.68, gladeBaseZ - 0.35, 'valgekarbseseen'],
    [gladeBaseX - 0.72, gladeBaseZ - 0.48, 'kivipuravik'],
    [gladeBaseX + 0.25, gladeBaseZ - 0.95, 'kukeseen'],
    [gladeBaseX - 1.35, gladeBaseZ + 0.4, 'kuuseriisikas'],
  ];
  for (const [ox, oz, sp] of starterOffsets) {
    const starterRoad = distToRoadDetail(ox, oz, bp);
    if (
      getDistanceToNearestVillage(ox, oz).dist >= 22 &&
      starterRoad.dist > ROAD_STYLES[starterRoad.kind].propClearance &&
      isDryLandForPlanting(ox, oz, 0.25, 0.5, bp)
    ) {
      spawnMushroom(ox, oz, sp);
      if (sp === 'punakarbseseen') {
        heroMushroomPos = { x: ox, z: oz };
      }
    }
  }

  let placed = 0;
  let attempts = 0;
  while (placed < 240 && attempts < 1800) {
    attempts++;
    const mx = (ctx.rand() - 0.5) * (WORLD_HALF * 1.9);
    const mz = (ctx.rand() - 0.5) * (WORLD_HALF * 1.9);
    const nearV = getDistanceToNearestVillage(mx, mz);
    if (nearV.dist < 36 && ctx.rand() < 0.96) continue;
    const isl = getNearestSwampIsland(mx, mz);
    if (getSwampFactor(mx, mz) > 0.28 && isl.islandMask < 0.4) continue;
    const mushroomRoad = distToRoadDetail(mx, mz, bp);
    if (mushroomRoad.dist < ROAD_STYLES[mushroomRoad.kind].propClearance) continue;
    if (getTerrainHeight(mx, mz) < SWAMP_WATER_Y + 0.16) continue;
    if (getWaterSurfaceAt(mx, mz, bp).hasWater) continue;

    spawnMushroom(mx, mz, placed < 7 ? allSpecies[placed] : pickWeightedSpecies());
    placed++;
  }

  return { heroMushroomPos };
}
