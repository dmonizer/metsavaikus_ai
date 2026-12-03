import { countEdibleMushrooms, ITEM_CATALOG, type InventoryState } from '../../game/itemCatalog';
import { getCampfireIngredient, type CampfireRecipe } from '../../game/survivalEngine';
import { buildWheelSlots, type TranslationFunction, type WheelSlot } from './backpackWheelModel';

const recipes: readonly CampfireRecipe[] = ['seared_steak', 'roasted_mushrooms', 'toasted_rye_bread'];

type CampfireSlot = {
  slot: WheelSlot;
  action: 'cook' | 'eat' | 'heat';
  recipe?: CampfireRecipe;
};

export function buildCampfireSlots(inventory: InventoryState, t: TranslationFunction): CampfireSlot[] {
  const slots = buildWheelSlots(inventory, t);
  const campfireSlots: CampfireSlot[] = [];
  for (const recipe of recipes) {
    const ingredient = getCampfireIngredient(recipe);
    const raw = slots.find((slot) => slot.kind === 'food' &&
      (ingredient ? slot.itemId === ingredient : ITEM_CATALOG[slot.itemId].food?.edibleForCooking));
    const cooked = slots.find((slot) => slot.kind === 'food' && slot.itemId === recipe);
    if (raw && raw.kind === 'food') {
      const slot = ingredient ? raw : {
        ...raw,
        key: 'recipe:mushrooms',
        label: t('hearth.edibleMushrooms'),
        badge: `×${countEdibleMushrooms(inventory)}`,
      };
      campfireSlots.push({ slot, action: 'cook', recipe });
    }
    if (cooked) campfireSlots.push({ slot: cooked, action: 'eat', recipe });
  }
  for (const slot of slots) {
    if (slot.kind === 'bottle' && slot.bottle.waterLiters > 0.001) {
      campfireSlots.push({ slot, action: 'heat' });
    }
  }
  return campfireSlots;
}
