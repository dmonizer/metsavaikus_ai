import type { TranslationDict } from './en';
import { titleScreen } from './titleScreen';
import { packing } from './packing';
import { hud } from './hud';
import { backpack } from './backpack';
import { overlays } from './overlays';
import { messages } from './messages';
import { world } from './world';

export const ET_DICT: TranslationDict = {
  ...titleScreen.et,
  ...packing.et,
  ...hud.et,
  ...backpack.et,
  ...overlays.et,
  ...messages.et,
  ...world.et,
};
