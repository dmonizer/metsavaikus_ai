import type { ItemDefinition, ItemId } from '../types';

export const WATER_ITEMS = {
  bottle_05l: {
    id: 'bottle_05l',
    name: '0.5 L Trail Flask',
    category: 'water',
    weightKg: 0.09,
    packable: true,
    defaultPackQty: 0,
    maxPackQty: 4,
    description: 'Compact 0.5 L flask (0.09 kg empty, 0.59 kg full).',
    waterContainer: { capacityLiters: 0.5, sipLiters: 0.25 },
  },
  bottle_1l: {
    id: 'bottle_1l',
    name: '1.0 L Field Canteen',
    category: 'water',
    weightKg: 0.15,
    packable: true,
    defaultPackQty: 1,
    maxPackQty: 3,
    description: 'Balanced 1.0 L canteen (0.15 kg empty, 1.15 kg full).',
    waterContainer: { capacityLiters: 1.0, sipLiters: 0.25 },
  },
  bottle_2l: {
    id: 'bottle_2l',
    name: '2.0 L Expedition Bottle',
    category: 'water',
    weightKg: 0.24,
    packable: true,
    defaultPackQty: 0,
    maxPackQty: 2,
    description: 'Large 2.0 L water jug (0.24 kg empty, 2.24 kg full). Heavy when filled.',
    waterContainer: { capacityLiters: 2.0, sipLiters: 0.25 },
  },
} satisfies Partial<Record<ItemId, ItemDefinition>>;
