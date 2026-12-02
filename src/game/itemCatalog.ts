import { ITEM_CATALOG } from './itemCatalog/catalog';
import { removeStackItem } from './itemCatalog/mutations';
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
export {
  addItemToInventory,
  cloneInventory,
  dropBottle,
  removeStackItem,
} from './itemCatalog/mutations';

export const CAMPFIRE_WOOD_COST = 3;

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
