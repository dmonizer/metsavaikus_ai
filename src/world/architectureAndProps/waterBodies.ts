import type { FreshwaterSystem } from '../freshwaterMeshes';
import { createFreshwaterSystem } from '../freshwaterMeshes';
import type { HorizonFadeUniforms } from '../horizonClip';
import type { ShelterGeometry } from '../shelterGeometry';
import { SWAMP_WATER_Y } from '../terrainMath';
import type { SharedWaterReflectionController } from '../waterReflection';
import { createSharedWaterReflectionController } from '../waterReflection';
import type { WaterSimSharedUniforms } from '../waterSimulation';
import type { ReflectiveWaterController } from '../waterSurface';
import { createReflectiveBogWater } from '../waterSurface';
import type { WorldBlueprint } from '../worldBlueprint';
import type { WorldResources } from '../worldResources';

export interface BogWaterBounds {
  bogWaterX: number;
  bogWaterZ: number;
  waterRadius: number;
}

export interface BogAndFreshwaterWater {
  waterReflection: SharedWaterReflectionController;
  bogWater: ReflectiveWaterController;
  freshwaterSystem: FreshwaterSystem;
  bogWaterX: number;
  bogWaterZ: number;
  waterRadius: number;
}

export interface BogAndFreshwaterWaterDeps {
  bp: WorldBlueprint;
  resources: WorldResources;
  shelters: ShelterGeometry;
  horizonUniforms: HorizonFadeUniforms;
  waterSimUniforms?: WaterSimSharedUniforms;
  isSoftwareGl: boolean;
  isLowPowerGpu: boolean;
}

export function computeBogWaterBounds(bp: WorldBlueprint): BogWaterBounds {
  let bogWaterX = bp.bogCenterX;
  let bogWaterZ = bp.bogCenterZ;
  let waterRadius = Math.min(230, bp.bogRadius + 24);
  if (bp.bogPools.length > 0) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const pool of bp.bogPools) {
      const pr = Math.max(pool.rx, pool.rz) * 1.15;
      if (pool.x - pr < minX) minX = pool.x - pr;
      if (pool.x + pr > maxX) maxX = pool.x + pr;
      if (pool.z - pr < minZ) minZ = pool.z - pr;
      if (pool.z + pr > maxZ) maxZ = pool.z + pr;
    }
    bogWaterX = (minX + maxX) * 0.5;
    bogWaterZ = (minZ + maxZ) * 0.5;
    let maxExtent = 48;
    for (const pool of bp.bogPools) {
      const pr = Math.max(pool.rx, pool.rz) * 1.15;
      const d = Math.hypot(pool.x - bogWaterX, pool.z - bogWaterZ) + pr;
      if (d > maxExtent) maxExtent = d;
    }
    waterRadius = maxExtent + 24;
  }
  return { bogWaterX, bogWaterZ, waterRadius };
}

export function createBogAndFreshwaterWater(
  deps: BogAndFreshwaterWaterDeps
): BogAndFreshwaterWater {
  const { bp, resources, shelters, horizonUniforms, waterSimUniforms, isSoftwareGl, isLowPowerGpu } =
    deps;
  const { bogWaterX, bogWaterZ, waterRadius } = computeBogWaterBounds(bp);

  const waterReflection = createSharedWaterReflectionController(isSoftwareGl, isLowPowerGpu);
  resources.own(waterReflection);

  const bogWater = createReflectiveBogWater(
    bogWaterX,
    bogWaterZ,
    waterRadius,
    isSoftwareGl,
    isLowPowerGpu,
    {
      shelters,
      waterSimUniforms,
      sharedReflection: waterReflection,
      horizonUniforms,
    }
  );
  const swampWater = bogWater.mesh;
  swampWater.userData.debugLayer = 'water';
  swampWater.userData.debugName = 'Rabajärv (Bog Lake Water)';
  swampWater.userData.debugMeta = { waterY: SWAMP_WATER_Y, radius: waterRadius };
  resources.addComposite(swampWater, bogWater);

  const freshwaterSystem = createFreshwaterSystem(bp.lakes, bp.streams, {
    shelters,
    waterSimUniforms,
    sharedReflection: waterReflection,
    horizonUniforms,
    isSoftwareGl,
  });
  resources.addComposite(freshwaterSystem.group, freshwaterSystem);

  return { waterReflection, bogWater, freshwaterSystem, bogWaterX, bogWaterZ, waterRadius };
}
