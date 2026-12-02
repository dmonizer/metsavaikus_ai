import test from 'node:test';
import assert from 'node:assert/strict';
import { TRANSLATIONS } from './i18n';
import { backpack } from './locales/backpack';
import { hud } from './locales/hud';
import { messages } from './locales/messages';
import { overlays } from './locales/overlays';
import { packing } from './locales/packing';
import { titleScreen } from './locales/titleScreen';
import { world } from './locales/world';

const LOCALE_SECTIONS = [titleScreen, packing, hud, backpack, overlays, messages, world];

test('locale sections compose without duplicating or dropping translation keys', () => {
  for (const lang of ['en', 'et'] as const) {
    const sectionKeys = LOCALE_SECTIONS.flatMap((section) => Object.keys(section[lang]));
    const uniqueKeys = new Set(sectionKeys);
    assert.equal(uniqueKeys.size, sectionKeys.length, `duplicate ${lang} key across locale sections`);
    assert.deepEqual([...uniqueKeys].sort(), Object.keys(TRANSLATIONS[lang]).sort());
  }
});
