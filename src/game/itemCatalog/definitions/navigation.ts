import type { ItemDefinition, ItemId } from '../types';

export const NAVIGATION_ITEMS = {
  compass: {
    id: 'compass',
    name: 'Magnetic Compass',
    estonian: 'Kompass',
    category: 'navigation',
    weightKg: 0.07,
    packable: true,
    defaultPackQty: 1,
    maxPackQty: 1,
    description: 'Shows magnetic North and live bearing. No terrain map.',
    navigation: { kind: 'compass' },
  },
  paper_map: {
    id: 'paper_map',
    name: 'Paper Topographic Map',
    estonian: 'Kaart',
    category: 'navigation',
    weightKg: 0.08,
    packable: true,
    defaultPackQty: 1,
    maxPackQty: 1,
    description: 'Fixed North-up countryside map. Does not rotate or show GPS position.',
    navigation: { kind: 'map' },
  },
} satisfies Partial<Record<ItemId, ItemDefinition>>;
