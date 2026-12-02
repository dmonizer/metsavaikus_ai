export const CAMPFIRE_WOOD_COST = 3;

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
  addItemToInventory,
  cloneInventory,
  dropBottle,
  removeStackItem,
} from './itemCatalog/mutations';

export {
  computeInventoryWeightKg,
  computePackingWeightKg,
  createDefaultPackingSelection,
  createInventoryFromPacking,
  getBottleWeightKg,
  getPackedItemUnitWeightKg,
} from './itemCatalog/packing';

export {
  computeClothingBonuses,
  computeSleepGearBonuses,
  consumeEdibleMushrooms,
  countEdibleMushrooms,
  getNavigationMode,
  hasFlashlight,
  hasRainJacket,
  hasSleepingBag,
  hasTent,
  isWearingItem,
  isWearingRainJacket,
  toggleWearClothing,
} from './itemCatalog/queries';
