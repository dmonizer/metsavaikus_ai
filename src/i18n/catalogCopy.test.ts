import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getItemDescription,
  getItemName,
  getItemTranslationRecord,
  getMushroomCopy,
  getMushroomTranslationRecord,
  SUPPORTED_LANGUAGES,
} from './i18n';
import { ITEM_CATALOG, ItemId } from '../game/itemCatalog';
import { MUSHROOM_SPECIES_INFO, MushroomSpecies } from '../game/gameLogic';

test('all 28 catalog items and 7 mushroom species have EN and ET translations', () => {
  const allItemIds = Object.keys(ITEM_CATALOG) as ItemId[];
  assert.equal(allItemIds.length, 28);
  for (const meta of SUPPORTED_LANGUAGES) {
    const itemRecord = getItemTranslationRecord(meta.code);
    for (const itemId of allItemIds) {
      const entry = itemRecord[itemId];
      assert.ok(entry, `Missing item translation ${meta.code}.${itemId}`);
      assert.ok(entry.name.trim().length > 0);
      assert.ok(entry.description.trim().length > 0);
      assert.equal(getItemName(itemId, meta.code), entry.name);
      assert.equal(getItemDescription(itemId, meta.code), entry.description);
    }
  }

  const speciesList = Object.keys(MUSHROOM_SPECIES_INFO) as MushroomSpecies[];
  assert.equal(speciesList.length, 7);
  for (const meta of SUPPORTED_LANGUAGES) {
    const mushRecord = getMushroomTranslationRecord(meta.code);
    for (const sp of speciesList) {
      const entry = mushRecord[sp];
      assert.ok(entry, `Missing mushroom translation ${meta.code}.${sp}`);
      assert.ok(entry.name.trim().length > 0);
      assert.ok(entry.note.trim().length > 0);
      assert.equal(getMushroomCopy(sp, meta.code).name, entry.name);
    }
  }
});
