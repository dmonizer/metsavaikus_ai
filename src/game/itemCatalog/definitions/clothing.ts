import type { ItemDefinition, ItemId } from '../types';

export const CLOTHING_ITEMS = {
  rain_jacket: {
    id: 'rain_jacket',
    name: 'Waterproof Rain Jacket',
    estonian: 'Vihmajope',
    category: 'clothing',
    weightKg: 0.48,
    packable: true,
    defaultPackQty: 0,
    maxPackQty: 1,
    description:
      'Hooded Baltic hardshell shell jacket. Put on [J] or from Pack in rain to block 88% of soaking and windchill; take off when sunny.',
    clothing: { warmthBonusC: 1.4, rainResistance: 0.88 },
  },
} satisfies Partial<Record<ItemId, ItemDefinition>>;
