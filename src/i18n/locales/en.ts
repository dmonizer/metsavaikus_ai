import { titleScreen } from './titleScreen';
import { packing } from './packing';
import { hud } from './hud';
import { backpack } from './backpack';
import { overlays } from './overlays';
import { messages } from './messages';
import { world } from './world';

export const EN_DICT = {
  ...titleScreen.en,
  ...packing.en,
  ...hud.en,
  ...backpack.en,
  ...overlays.en,
  ...messages.en,
  ...world.en,
} as const;

export type TranslationKey = keyof typeof EN_DICT;
export type TranslationDict = Record<TranslationKey, string>;
