import test from 'node:test';
import assert from 'node:assert/strict';
import { MUSHROOM_SPECIES_INFO, MushroomSpecies } from './gameLogic';
import {
  ITEM_CATALOG,
  ItemId,
  MUSHROOM_TO_ITEM_ID,
  PACKABLE_ITEMS,
  computePackingWeightKg,
  createDefaultPackingSelection,
} from './itemCatalog';

const CANONICAL_ITEM_ORDER: ItemId[] = [
  'compass',
  'paper_map',
  'bottle_05l',
  'bottle_1l',
  'bottle_2l',
  'raw_steak',
  'seared_steak',
  'smoked_sausage',
  'rye_bread',
  'toasted_rye_bread',
  'chocolate_bar',
  'dried_berries',
  'roasted_mushrooms',
  'flashlight',
  'extra_battery',
  'lighter',
  'matches',
  'firewood',
  'tent',
  'sleeping_bag',
  'rain_jacket',
  'mushroom_kukeseen',
  'mushroom_kivipuravik',
  'mushroom_kasepuravik',
  'mushroom_kuuseriisikas',
  'mushroom_sapipuravik',
  'mushroom_punakarbseseen',
  'mushroom_valgekarbseseen',
];

test('item catalog assembles every item once in the canonical category order', () => {
  assert.deepEqual(Object.keys(ITEM_CATALOG), CANONICAL_ITEM_ORDER);
  assert.deepEqual(
    Object.values(ITEM_CATALOG).map((def) => def.id),
    CANONICAL_ITEM_ORDER
  );
});

test('packable items follow catalog order with their default pack quantities', () => {
  const packableIds = PACKABLE_ITEMS.map((def) => def.id);
  assert.deepEqual(
    packableIds,
    CANONICAL_ITEM_ORDER.filter((id) => ITEM_CATALOG[id].packable)
  );

  const selection = createDefaultPackingSelection();
  assert.deepEqual(Object.keys(selection), packableIds);
  for (const id of packableIds) assert.equal(selection[id], ITEM_CATALOG[id].defaultPackQty);
});

test('packing weight charges full water capacity for every packed container', () => {
  assert.equal(computePackingWeightKg({}), 0);
  assert.equal(computePackingWeightKg({ bottle_05l: 2 }), 1.18);
  assert.equal(computePackingWeightKg({ bottle_1l: 1 }), 1.15);
  assert.equal(computePackingWeightKg({ bottle_2l: 1 }), 2.24);
  assert.equal(computePackingWeightKg({ bottle_05l: 2, bottle_1l: 1, bottle_2l: 1 }), 4.57);
});

test('every mushroom species maps to its own edible or poisonous mushroom item', () => {
  const species = Object.keys(MUSHROOM_SPECIES_INFO) as MushroomSpecies[];
  assert.equal(species.length, 7);
  for (const kind of species) {
    const def = ITEM_CATALOG[MUSHROOM_TO_ITEM_ID[kind]];
    assert.equal(def.category, 'mushroom');
    assert.equal(def.food?.mushroomSpecies, kind);
    assert.equal(def.packable, false);
  }
});

test('equipment traits stay attached to their catalog items', () => {
  assert.deepEqual(ITEM_CATALOG.compass.navigation, { kind: 'compass' });
  assert.deepEqual(ITEM_CATALOG.paper_map.navigation, { kind: 'map' });
  assert.deepEqual(ITEM_CATALOG.rain_jacket.clothing, { warmthBonusC: 1.4, rainResistance: 0.88 });
  assert.deepEqual(ITEM_CATALOG.sleeping_bag.sleepGear, {
    outdoorWarmthBonusC: 8.5,
    energyCapBonus: 10,
  });
  assert.equal(ITEM_CATALOG.flashlight.lightSource?.maxBattery, 100);
  assert.equal(ITEM_CATALOG.lighter.fireStarter?.kind, 'lighter');
  assert.equal(ITEM_CATALOG.matches.fireStarter?.kind, 'matches');
  assert.equal(ITEM_CATALOG.firewood.fuel?.burnValue, 1);
});
