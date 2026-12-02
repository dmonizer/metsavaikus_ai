import type { ItemDefinition, ItemId } from '../types';

export const CAMP_ITEMS = {
  tent: {
    id: 'tent',
    name: 'Waterproof Field Tent',
    estonian: 'Matkatelk',
    category: 'camp',
    weightKg: 1.85,
    packable: true,
    defaultPackQty: 0,
    maxPackQty: 1,
    description:
      'Compact waterproof A-frame trekking tent. Pitch on dry ground to sleep completely dry in rain and wind.',
  },
  sleeping_bag: {
    id: 'sleeping_bag',
    name: 'Insulated Sleeping Bag',
    estonian: 'Magamiskott',
    category: 'camp',
    weightKg: 1.15,
    packable: true,
    defaultPackQty: 0,
    maxPackQty: 1,
    description:
      'Warm three-season down bag (+8.5°C sleep warmth). Lets you sleep anywhere dry and keeps you warm through cold nights.',
    sleepGear: { outdoorWarmthBonusC: 8.5, energyCapBonus: 10 },
  },
} satisfies Partial<Record<ItemId, ItemDefinition>>;
