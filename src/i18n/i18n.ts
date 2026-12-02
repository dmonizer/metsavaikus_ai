import { useSyncExternalStore } from 'react';
import type { MushroomSpecies } from '../game/gameLogic';
import type { ItemId, NavigationMode, PoisonKind, WaterQuality } from '../game/itemCatalog';
import type { HypothermiaStage, LoadTier } from '../game/survivalEngine';
import type { WeatherId } from '../world/weatherAndSky';

import { ITEM_COPY_EN, ITEM_COPY_ET, type LocalizedItemCopy } from './itemCopy';
import { EN_DICT, type TranslationDict, type TranslationKey } from './locales/en';
import { ET_DICT } from './locales/et';
import { MUSHROOM_COPY_EN, MUSHROOM_COPY_ET, type LocalizedMushroomCopy } from './mushroomCopy';

export type { LocalizedMushroomCopy };
export type { TranslationDict, TranslationKey };

export type LanguageCode = 'en' | 'et';

export interface LanguageMeta {
  code: LanguageCode;
  shortLabel: string;
  nativeName: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageMeta[] = [
  { code: 'en', shortLabel: 'EN', nativeName: 'English' },
  { code: 'et', shortLabel: 'ET', nativeName: 'Eesti' },
] as const;

const STORAGE_KEY = 'metsavaikus_lang';

function isValidLanguage(val: unknown): val is LanguageCode {
  return SUPPORTED_LANGUAGES.some((l) => l.code === val);
}

function readInitialLanguage(): LanguageCode {
  if (typeof window === 'undefined') return 'en';
  const fromQuery = readLanguageFromQuery();
  if (fromQuery) return fromQuery;
  const stored = readStoredLanguage();
  if (stored) return stored;
  return 'en';
}

function readLanguageFromQuery(): LanguageCode | null {
  try {
    const paramLang = new URLSearchParams(window.location.search).get('lang');
    return isValidLanguage(paramLang) ? paramLang : null;
  } catch {
    return null;
  }
}

function readStoredLanguage(): LanguageCode | null {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isValidLanguage(saved) ? saved : null;
  } catch {
    return null;
  }
}

function persistLanguage(code: LanguageCode): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, code);
  } catch {
    return;
  }
}

let activeLanguage: LanguageCode = readInitialLanguage();
const listeners = new Set<() => void>();

function syncDocumentLang(code: LanguageCode): void {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = code;
  }
}
syncDocumentLang(activeLanguage);

export function getLanguage(): LanguageCode {
  return activeLanguage;
}

export function setLanguage(code: LanguageCode): void {
  if (!isValidLanguage(code) || code === activeLanguage) return;
  activeLanguage = code;
  syncDocumentLang(code);
  if (typeof window !== 'undefined') {
    persistLanguage(code);
  }
  listeners.forEach((cb) => cb());
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLanguage(): {
  lang: LanguageCode;
  setLang: (code: LanguageCode) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
} {
  const lang = useSyncExternalStore(subscribeLanguage, getLanguage, () => 'en' as LanguageCode);
  return {
    lang,
    setLang: setLanguage,
    t: (key, params) => t(key, params, lang),
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  en: EN_DICT,
  et: ET_DICT,
};

export function t(
  key: TranslationKey,
  params?: Record<string, string | number>,
  lang: LanguageCode = activeLanguage
): string {
  const dict = TRANSLATIONS[lang] ?? EN_DICT;
  let text = dict[key] ?? EN_DICT[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}

const ITEM_TRANSLATIONS: Record<LanguageCode, Record<ItemId, LocalizedItemCopy>> = {
  en: ITEM_COPY_EN,
  et: ITEM_COPY_ET,
};

const MUSHROOM_TRANSLATIONS: Record<LanguageCode, Record<MushroomSpecies, LocalizedMushroomCopy>> = {
  en: MUSHROOM_COPY_EN,
  et: MUSHROOM_COPY_ET,
};

export function getItemName(id: ItemId, lang: LanguageCode = activeLanguage): string {
  return ITEM_TRANSLATIONS[lang]?.[id]?.name ?? ITEM_TRANSLATIONS.en[id].name;
}

export function getItemSecondaryName(
  id: ItemId,
  lang: LanguageCode = activeLanguage
): string | undefined {
  return ITEM_TRANSLATIONS[lang]?.[id]?.secondary;
}

export function getItemDescription(id: ItemId, lang: LanguageCode = activeLanguage): string {
  return ITEM_TRANSLATIONS[lang]?.[id]?.description ?? ITEM_TRANSLATIONS.en[id].description;
}

export function getMushroomCopy(
  species: MushroomSpecies,
  lang: LanguageCode = activeLanguage
): LocalizedMushroomCopy {
  return MUSHROOM_TRANSLATIONS[lang]?.[species] ?? MUSHROOM_TRANSLATIONS.en[species];
}

export function getWeatherLabel(weather: WeatherId, lang: LanguageCode = activeLanguage): string {
  const key = `weather.${weather}` as TranslationKey;
  return t(key, undefined, lang);
}

export function getLocalizedBiomeLabel(
  biomeId: 'village' | 'abandoned' | 'island' | 'swamp' | 'road' | 'thicket' | 'forest',
  rawLabel: string,
  lang: LanguageCode = activeLanguage
): string {
  if (biomeId === 'swamp') return t('biome.swamp', undefined, lang);
  if (biomeId === 'thicket') return t('biome.thicket', undefined, lang);
  if (biomeId === 'forest') return t('biome.forest', undefined, lang);
  if (biomeId === 'road') {
    if (rawLabel.includes('Metsatee') || rawLabel.includes('Forest Track')) {
      return t('biome.track', undefined, lang);
    }
    return rawLabel.includes('Metsarada') || rawLabel.includes('Trail')
      ? t('biome.trail', undefined, lang)
      : t('biome.road', undefined, lang);
  }
  return rawLabel;
}

export function getLoadTierLabel(tier: LoadTier, lang: LanguageCode = activeLanguage): string {
  return t(`loadTier.${tier}` as TranslationKey, undefined, lang);
}

export function getHypothermiaLabel(
  stage: HypothermiaStage,
  lang: LanguageCode = activeLanguage
): string {
  return t(`hypo.${stage}` as TranslationKey, undefined, lang);
}

export function getNavigationModeLabel(
  mode: NavigationMode,
  lang: LanguageCode = activeLanguage
): string {
  return t(`navMode.${mode}` as TranslationKey, undefined, lang);
}

export function getStayingPowerLabel(
  power: 'Short' | 'Moderate' | 'Long',
  lang: LanguageCode = activeLanguage
): string {
  return t(`staying.${power}` as TranslationKey, undefined, lang);
}

export function getWaterQualityShort(
  q: WaterQuality,
  lang: LanguageCode = activeLanguage
): string {
  return t(`waterQuality.${q}` as TranslationKey, undefined, lang);
}

export function getPoisonLabel(kind: PoisonKind, lang: LanguageCode = activeLanguage): string {
  return t(`poison.${kind}` as TranslationKey, undefined, lang);
}

export function getItemTranslationRecord(lang: LanguageCode): Record<ItemId, LocalizedItemCopy> {
  return ITEM_TRANSLATIONS[lang];
}

export function getMushroomTranslationRecord(
  lang: LanguageCode
): Record<MushroomSpecies, LocalizedMushroomCopy> {
  return MUSHROOM_TRANSLATIONS[lang];
}
