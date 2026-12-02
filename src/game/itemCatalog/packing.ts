import { ITEM_CATALOG, PACKABLE_ITEMS } from './catalog';
import type {
  InventoryState,
  ItemDefinition,
  ItemId,
  PackingSelection,
  WaterBottleInstance,
} from './types';

export function createDefaultPackingSelection(): PackingSelection {
  const sel: PackingSelection = {};
  for (const item of PACKABLE_ITEMS) {
    sel[item.id] = item.defaultPackQty;
  }
  return sel;
}

export function getBottleWeightKg(bottle: WaterBottleInstance): number {
  const def = ITEM_CATALOG[bottle.itemId];
  return def.weightKg + Math.max(0, bottle.waterLiters);
}

export function getPackedItemUnitWeightKg(def: ItemDefinition): number {
  if (def.waterContainer) {
    return def.weightKg + def.waterContainer.capacityLiters;
  }
  return def.weightKg;
}

export function computePackingWeightKg(selection: PackingSelection): number {
  let total = 0;
  for (const item of PACKABLE_ITEMS) {
    const qty = Math.max(0, Math.min(item.maxPackQty, Math.floor(selection[item.id] ?? 0)));
    total += qty * getPackedItemUnitWeightKg(item);
  }
  return Math.round(total * 100) / 100;
}

export function createInventoryFromPacking(selection: PackingSelection): InventoryState {
  const inv: InventoryState = {
    stacks: {},
    bottles: [],
    wornItems: {},
    flashlightBattery: 0,
    lighterUses: 0,
    matchStrikes: 0,
    nextBottleUid: 1,
  };

  for (const item of PACKABLE_ITEMS) {
    const qty = Math.max(0, Math.min(item.maxPackQty, Math.floor(selection[item.id] ?? 0)));
    if (qty <= 0) continue;

    if (item.waterContainer) {
      for (let i = 0; i < qty; i++) {
        inv.bottles.push({
          uid: `b${inv.nextBottleUid++}`,
          itemId: item.id as 'bottle_05l' | 'bottle_1l' | 'bottle_2l',
          capacityLiters: item.waterContainer.capacityLiters,
          waterLiters: item.waterContainer.capacityLiters,
          waterQuality: 'clean',
          waterTempC: 12,
        });
      }
    } else {
      inv.stacks[item.id] = qty;
      if (item.lightSource) {
        inv.flashlightBattery = item.lightSource.maxBattery;
      }
      if (item.fireStarter) {
        if (item.fireStarter.kind === 'lighter') {
          inv.lighterUses += qty * item.fireStarter.usesPerItem;
        } else {
          inv.matchStrikes += qty * item.fireStarter.usesPerItem;
        }
      }
    }
  }

  return inv;
}

export function computeInventoryWeightKg(inv: InventoryState): number {
  let total = 0;
  for (const [id, qty] of Object.entries(inv.stacks)) {
    if (!qty || qty <= 0) continue;
    const def = ITEM_CATALOG[id as ItemId];
    if (def) total += def.weightKg * qty;
  }
  for (let i = 0; i < inv.bottles.length; i++) {
    total += getBottleWeightKg(inv.bottles[i]);
  }
  total += inv.debugBallastKg ?? 0;
  return Math.max(0, Math.round(total * 100) / 100);
}
