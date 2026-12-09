import type { WorldPropModels } from './authoredModel';
import { MushroomSpecies } from '../../game/gameLogic';
import { ItemId, MUSHROOM_TO_ITEM_ID } from '../../game/itemCatalog';
import { getActiveBlueprint, getTerrainHeight } from '../terrainMath';
import {
  computeHouseLanternPlacement,
  createHouseLanternProps,
} from './dynamicPropsBuilder/houseLanterns';
import { createLooseProps } from './dynamicPropsBuilder/looseProps';
import type { PlacedPropRecord } from './dynamicPropsBuilder/spawnRecords';
import { createWoodProps } from './dynamicPropsBuilder/woodProps';
import { InteractiveEntry, PropBuildContext, SpawnCrateOptions, SpawnPickupOptions } from './propTypes';

export { computeHouseLanternPlacement };
export type { HouseLanternAnchor } from './dynamicPropsBuilder/houseLanterns';

export interface DynamicPropsSystem {
  spawnFirewoodLog: (x: number, z: number, yOverride?: number) => InteractiveEntry;
  shatterWoodAt: (x: number, y: number, z: number, yaw: number, pieceCount?: number) => number;
  collectPickupItem: (entry: InteractiveEntry) => ItemId | null;
  readonly breakableStumps: readonly PlacedPropRecord[];
  getBreakableStumps: () => Array<{ x: number; z: number; entry: InteractiveEntry }>;
  getPickupItems: () => Array<{ x: number; z: number; entry: InteractiveEntry }>;
  spawnPickupItemAt: (
    x: number,
    z: number,
    itemId: ItemId,
    opts?: SpawnPickupOptions
  ) => { x: number; y: number; z: number; itemId: ItemId; entry?: InteractiveEntry };
  spawnCrateAt: (x: number, z: number, opts?: SpawnCrateOptions) => InteractiveEntry;
}

export function createDynamicPropsSystem(
  ctx: PropBuildContext,
  spawnMushroom: (x: number, z: number, species: MushroomSpecies) => void,
  models?: WorldPropModels
): DynamicPropsSystem {
  const bp = getActiveBlueprint();

  const pickupItems: PlacedPropRecord[] = [];
  const houseLanterns = createHouseLanternProps(ctx, models?.lamp);
  const woodProps = createWoodProps(ctx, pickupItems);
  const looseProps = createLooseProps(
    ctx,
    pickupItems,
    woodProps.woodHitProxyGeo,
    woodProps.woodHitProxyMat,
    models?.barrel
  );
  const {
    placeVillageHouseLantern,
    placeSwampIslandHutLantern,
    placeForestHutLantern,
  } = houseLanterns;
  const { spawnCrate, spawnBarrel, spawnScatteredStones, spawnCatalogItemPickup } = looseProps;
  const { spawnFirewoodLog, spawnLyingStump, spawnScatteredStumps, shatterWoodAt } = woodProps;

  for (let vi = 0; vi < bp.villages.length; vi++) {
    const v = bp.villages[vi];
    placeVillageHouseLantern(v, vi);
    spawnCrate(v.x - 1.2, v.z + 5.2);
    spawnCrate(v.x - 2.0, v.z + 5.6, 0.58);
    spawnBarrel(v.x - 6.2, v.z + 4.8);
    for (let k = 0; k < 3; k++) {
      spawnFirewoodLog(v.x + 3.2 + (ctx.rand() - 0.5) * 1.4, v.z + 7.2 + (ctx.rand() - 0.5) * 1.4);
    }
    spawnLyingStump(v.x - 9.5, v.z + 15.0);
    spawnLyingStump(v.x + 11.5, v.z + 13.5);
  }

  const spawnFwdX = -Math.sin(bp.spawnYaw);
  const spawnFwdZ = -Math.cos(bp.spawnYaw);
  const spawnRightX = Math.cos(bp.spawnYaw);
  const spawnRightZ = -Math.sin(bp.spawnYaw);
  spawnLyingStump(
    bp.spawnX + spawnFwdX * 6.5 - spawnRightX * 4.5,
    bp.spawnZ + spawnFwdZ * 6.5 - spawnRightZ * 4.5
  );
  spawnLyingStump(
    bp.spawnX + spawnFwdX * 14.5 + spawnRightX * 4.8,
    bp.spawnZ + spawnFwdZ * 14.5 + spawnRightZ * 4.8
  );

  for (let islIdx = 0; islIdx < bp.swampIslands.length; islIdx++) {
    const isl = bp.swampIslands[islIdx];
    if (isl.hut) {
      spawnCrate(isl.x + 3.4, isl.z + 1.8, 0.58);
      placeSwampIslandHutLantern(isl, islIdx);
      spawnLyingStump(isl.x - 3.6, isl.z - 2.8);
    }
  }
  for (let fhIdx = 0; fhIdx < bp.forestHuts.length; fhIdx++) {
    const fh = bp.forestHuts[fhIdx];
    spawnCrate(fh.x + 3.2, fh.z + 1.6, 0.62);
    placeForestHutLantern(fh, fhIdx);
    spawnLyingStump(fh.x - 4.2, fh.z - 3.2);
  }
  spawnScatteredStumps(bp);
  spawnScatteredStones(bp);

  return {
    spawnFirewoodLog,
    shatterWoodAt,
    collectPickupItem: (entry) => {
      if (!entry.pickupItemId || entry.gathered) return null;
      entry.gathered = true;
      ctx.interactiveIndex.delete(entry);
      ctx.markLightShadowsDirty();
      entry.resting = true;
      entry.mesh.visible = false;
      ctx.sound.playImpact(0.42);
      return entry.pickupItemId;
    },
    breakableStumps: woodProps.breakableStumps,
    getBreakableStumps: woodProps.getBreakableStumps,
    getPickupItems: () =>
      pickupItems
        .filter((p) => !p.entry.gathered)
        .map((p) => ({ x: p.entry.mesh.position.x, z: p.entry.mesh.position.z, entry: p.entry })),
    spawnPickupItemAt: (x, z, itemId, opts) => {
      if (!opts) {
        for (const [sp, mItemId] of Object.entries(MUSHROOM_TO_ITEM_ID) as Array<[MushroomSpecies, ItemId]>) {
          if (mItemId === itemId) {
            spawnMushroom(x, z, sp);
            return { x, y: getTerrainHeight(x, z), z, itemId };
          }
        }
      }
      if (itemId === 'firewood') {
        const log = spawnFirewoodLog(x, z, opts?.yOverride, opts);
        return { x, y: log.mesh.position.y, z, itemId, entry: log };
      }
      return spawnCatalogItemPickup(x, z, itemId, opts);
    },
    spawnCrateAt: (x, z, opts) => spawnCrate(x, z, opts),
  };
}
