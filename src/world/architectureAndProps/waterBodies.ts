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
import type { BogPoolBlueprint } from '../terrainRelief';
import type { WorldBlueprint } from '../worldBlueprint';
import type { WorldResources } from '../worldResources';

export interface BogWaterBounds {
  bogWaterX: number;
  bogWaterZ: number;
  waterRadius: number;
}

export interface BogAndFreshwaterWater {
  waterReflection: SharedWaterReflectionController;
  bogWaters: ReflectiveWaterController[];
  freshwaterSystem: FreshwaterSystem;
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

function computeBogWaterBounds(pools: readonly BogPoolBlueprint[]): BogWaterBounds {
  const minX = Math.min(...pools.map((pool) => pool.minX));
  const maxX = Math.max(...pools.map((pool) => pool.maxX));
  const minZ = Math.min(...pools.map((pool) => pool.minZ));
  const maxZ = Math.max(...pools.map((pool) => pool.maxZ));
  const bogWaterX = (minX + maxX) * 0.5;
  const bogWaterZ = (minZ + maxZ) * 0.5;
  const waterRadius = Math.max(...pools.map((pool) =>
    Math.hypot(pool.x - bogWaterX, pool.z - bogWaterZ) + Math.max(pool.rx, pool.rz) * 1.65 + 12
  ));
  return { bogWaterX, bogWaterZ, waterRadius };
}

function groupBogWaterBounds(pools: readonly BogPoolBlueprint[]): BogWaterBounds[] {
  const bySystem = new Map<number, BogPoolBlueprint[]>();
  for (const pool of pools) {
    const system = bySystem.get(pool.systemId);
    if (system) system.push(pool);
    else bySystem.set(pool.systemId, [pool]);
  }
  const regions = [...bySystem.values()].map((members) => ({ members, bounds: computeBogWaterBounds(members) }));
  for (let i = 0; i < regions.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = regions[i].bounds;
      const b = regions[j].bounds;
      if (Math.hypot(a.bogWaterX - b.bogWaterX, a.bogWaterZ - b.bogWaterZ) >= a.waterRadius + b.waterRadius) continue;
      const members = [...regions[j].members, ...regions[i].members];
      regions[j] = { members, bounds: computeBogWaterBounds(members) };
      regions.splice(i, 1);
      i = j - 1;
      break;
    }
  }
  return regions.map((region) => region.bounds);
}

export function createBogAndFreshwaterWater(
  deps: BogAndFreshwaterWaterDeps
): BogAndFreshwaterWater {
  const { bp, resources, shelters, horizonUniforms, waterSimUniforms, isSoftwareGl, isLowPowerGpu } =
    deps;

  const waterReflection = createSharedWaterReflectionController(isSoftwareGl, isLowPowerGpu);
  resources.own(waterReflection);

  const bogWaters = groupBogWaterBounds(bp.bogPools).map(({ bogWaterX, bogWaterZ, waterRadius }, index) => {
    const water = createReflectiveBogWater(bogWaterX, bogWaterZ, waterRadius, isSoftwareGl, isLowPowerGpu, {
      targetId: `bog_water_${index}`,
      metersPerTexel: isSoftwareGl ? 1.35 : 0.85,
      shelters,
      waterSimUniforms,
      sharedReflection: waterReflection,
      horizonUniforms,
    });
    const mesh = water.mesh;
    mesh.userData.debugLayer = 'water';
    mesh.userData.debugName = 'Rabajärv (Bog Lake Water)';
    mesh.userData.debugMeta = { waterY: SWAMP_WATER_Y, radius: waterRadius };
    resources.addComposite(mesh, water);
    return water;
  });

  const freshwaterSystem = createFreshwaterSystem(bp.lakes, bp.streams, {
    shelters,
    waterSimUniforms,
    sharedReflection: waterReflection,
    horizonUniforms,
    isSoftwareGl,
  });
  resources.addComposite(freshwaterSystem.group, freshwaterSystem);

  return { waterReflection, bogWaters, freshwaterSystem };
}
