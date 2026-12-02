import { CAMP_ITEMS } from './definitions/camp';
import { CLOTHING_ITEMS } from './definitions/clothing';
import { FOOD_ITEMS } from './definitions/food';
import { GEAR_ITEMS } from './definitions/gear';
import { MUSHROOM_ITEMS } from './definitions/mushrooms';
import { NAVIGATION_ITEMS } from './definitions/navigation';
import { WATER_ITEMS } from './definitions/water';
import type { ItemDefinition, ItemId } from './types';

export const ITEM_CATALOG: Record<ItemId, ItemDefinition> = {
  ...NAVIGATION_ITEMS,
  ...WATER_ITEMS,
  ...FOOD_ITEMS,
  ...GEAR_ITEMS,
  ...CAMP_ITEMS,
  ...CLOTHING_ITEMS,
  ...MUSHROOM_ITEMS,
};

export const PACKABLE_ITEMS: ItemDefinition[] = Object.values(ITEM_CATALOG).filter(
  (item) => item.packable
);
