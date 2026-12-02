import { ITEM_CATALOG, PACKABLE_ITEMS } from './itemCatalog/catalog';
import type { InventoryState, ItemDefinition, ItemId, NavigationMode } from './itemCatalog/types';

export type {
  BatteryTrait,
  ClothingTrait,
  FireStarterTrait,
  FoodTrait,
  FuelTrait,
  InventoryState,
  ItemCategory,
  ItemDefinition,
  ItemId,
  LightSourceTrait,
  NavigationMode,
  NavigationTrait,
  PackingSelection,
  PoisonKind,
  SleepGearTrait,
  ToolTrait,
  WaterBottleInstance,
  WaterContainerTrait,
  WaterQuality,
  WeaponTrait,
} from './itemCatalog/types';

export { ITEM_CATALOG, PACKABLE_ITEMS } from './itemCatalog/catalog';
export { MUSHROOM_TO_ITEM_ID } from './itemCatalog/definitions/mushrooms';
export {
  computeInventoryWeightKg,
  computePackingWeightKg,
  createDefaultPackingSelection,
  createInventoryFromPacking,
  getBottleWeightKg,
  getPackedItemUnitWeightKg,
} from './itemCatalog/packing';

export const CAMPFIRE_WOOD_COST = 3;

export function cloneInventory(inv: InventoryState): InventoryState {
  return {
    stacks: { ...inv.stacks },
    bottles: inv.bottles.map((b) => ({ ...b })),
    wornItems: { ...(inv.wornItems ?? {}) },
    flashlightBattery: inv.flashlightBattery,
    lighterUses: inv.lighterUses,
    matchStrikes: inv.matchStrikes,
    nextBottleUid: inv.nextBottleUid,
    debugBallastKg: inv.debugBallastKg,
  };
}

export function addItemToInventory(inv: InventoryState, itemId: ItemId, qty = 1): void {
  if (qty <= 0) return;
  const def = ITEM_CATALOG[itemId];
  if (def.waterContainer) {
    for (let i = 0; i < qty; i++) {
      inv.bottles.push({
        uid: `b${inv.nextBottleUid++}`,
        itemId: itemId as 'bottle_05l' | 'bottle_1l' | 'bottle_2l',
        capacityLiters: def.waterContainer.capacityLiters,
        waterLiters: def.waterContainer.capacityLiters,
        waterQuality: 'clean',
        waterTempC: 11,
      });
    }
    return;
  }

  inv.stacks[itemId] = (inv.stacks[itemId] ?? 0) + qty;
  if (def.lightSource && inv.flashlightBattery <= 0) {
    inv.flashlightBattery = def.lightSource.maxBattery;
  }
  if (def.fireStarter) {
    if (def.fireStarter.kind === 'lighter') {
      inv.lighterUses += qty * def.fireStarter.usesPerItem;
    } else {
      inv.matchStrikes += qty * def.fireStarter.usesPerItem;
    }
  }
}

export function removeStackItem(inv: InventoryState, itemId: ItemId, qty = 1): boolean {
  const cur = inv.stacks[itemId] ?? 0;
  if (cur < qty) return false;
  const next = cur - qty;
  if (next <= 0) {
    delete inv.stacks[itemId];
    if (inv.wornItems?.[itemId]) {
      delete inv.wornItems[itemId];
    }
  } else {
    inv.stacks[itemId] = next;
  }

  const def = ITEM_CATALOG[itemId];
  if (def.lightSource && next <= 0) {
    inv.flashlightBattery = 0;
  }
  if (def.fireStarter) {
    const maxAllowed = next * def.fireStarter.usesPerItem;
    if (def.fireStarter.kind === 'lighter') {
      inv.lighterUses = Math.min(inv.lighterUses, maxAllowed);
    } else {
      inv.matchStrikes = Math.min(inv.matchStrikes, maxAllowed);
    }
  }
  return true;
}

export function dropBottle(inv: InventoryState, uid: string): boolean {
  const idx = inv.bottles.findIndex((b) => b.uid === uid);
  if (idx < 0) return false;
  inv.bottles.splice(idx, 1);
  return true;
}

export function getNavigationMode(inv: InventoryState): NavigationMode {
  const hasCompass = (inv.stacks.compass ?? 0) > 0;
  const hasMap = (inv.stacks.paper_map ?? 0) > 0;
  if (hasCompass && hasMap) return 'both';
  if (hasCompass) return 'compass';
  if (hasMap) return 'map';
  return 'none';
}

export function hasFlashlight(inv: InventoryState): boolean {
  return (inv.stacks.flashlight ?? 0) > 0;
}

export function countEdibleMushrooms(inv: InventoryState): number {
  let total = 0;
  for (const [id, qty] of Object.entries(inv.stacks)) {
    if (!qty || qty <= 0) continue;
    const def = ITEM_CATALOG[id as ItemId];
    if (def?.food?.edibleForCooking) total += qty;
  }
  return total;
}

export function consumeEdibleMushrooms(inv: InventoryState, count: number): boolean {
  if (countEdibleMushrooms(inv) < count) return false;
  let remaining = count;
  const order: ItemId[] = [
    'mushroom_kukeseen',
    'mushroom_kuuseriisikas',
    'mushroom_kasepuravik',
    'mushroom_kivipuravik',
  ];
  for (const id of order) {
    const have = inv.stacks[id] ?? 0;
    if (have <= 0) continue;
    const take = Math.min(have, remaining);
    removeStackItem(inv, id, take);
    remaining -= take;
    if (remaining <= 0) break;
  }
  return remaining === 0;
}

export function isWearingItem(inv: InventoryState, itemId: ItemId): boolean {
  return (inv.stacks[itemId] ?? 0) > 0 && Boolean(inv.wornItems?.[itemId]);
}

export function hasRainJacket(inv: InventoryState): boolean {
  return (inv.stacks.rain_jacket ?? 0) > 0;
}

export function isWearingRainJacket(inv: InventoryState): boolean {
  return isWearingItem(inv, 'rain_jacket');
}

export function toggleWearClothing(inv: InventoryState, itemId: ItemId): boolean | null {
  const def = ITEM_CATALOG[itemId];
  if (!def?.clothing || (inv.stacks[itemId] ?? 0) <= 0) return null;
  if (!inv.wornItems) inv.wornItems = {};
  const next = !inv.wornItems[itemId];
  if (next) {
    inv.wornItems[itemId] = true;
  } else {
    delete inv.wornItems[itemId];
  }
  return next;
}

export function computeClothingBonuses(inv: InventoryState): {
  warmthBonusC: number;
  rainResistance: number;
} {
  let warmthBonusC = 0;
  let rainResistance = 0;
  for (const [id, qty] of Object.entries(inv.stacks)) {
    if (!qty || qty <= 0) continue;
    const itemId = id as ItemId;
    if (!inv.wornItems?.[itemId]) continue;
    const c = ITEM_CATALOG[itemId]?.clothing;
    if (c) {
      warmthBonusC += c.warmthBonusC;
      rainResistance = Math.min(0.92, rainResistance + c.rainResistance);
    }
  }
  return { warmthBonusC, rainResistance };
}

export function hasTent(inv: InventoryState): boolean {
  return (inv.stacks.tent ?? 0) > 0;
}

export function hasSleepingBag(inv: InventoryState): boolean {
  return (inv.stacks.sleeping_bag ?? 0) > 0;
}

export function computeSleepGearBonuses(inv: InventoryState): {
  warmthBonusC: number;
  energyCapBonus: number;
  hasSleepingBag: boolean;
} {
  let warmthBonusC = 0;
  let energyCapBonus = 0;
  for (const [id, qty] of Object.entries(inv.stacks)) {
    if (!qty || qty <= 0) continue;
    const sg = ITEM_CATALOG[id as ItemId]?.sleepGear;
    if (sg) {
      warmthBonusC += sg.outdoorWarmthBonusC;
      energyCapBonus += sg.energyCapBonus;
    }
  }
  return {
    warmthBonusC,
    energyCapBonus,
    hasSleepingBag: hasSleepingBag(inv),
  };
}
