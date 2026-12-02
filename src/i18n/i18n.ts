import { useSyncExternalStore } from 'react';
import type { MushroomSpecies } from '../game/gameLogic';
import type { ItemId, NavigationMode, PoisonKind, WaterQuality } from '../game/itemCatalog';
import type { HypothermiaStage, LoadTier } from '../game/survivalEngine';
import type { WeatherId } from '../world/weatherAndSky';

import { EN_DICT, type TranslationDict, type TranslationKey } from './locales/en';
import { ET_DICT } from './locales/et';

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
  try {
    const params = new URLSearchParams(window.location.search);
    const paramLang = params.get('lang');
    if (isValidLanguage(paramLang)) return paramLang;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isValidLanguage(saved)) return saved;
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'en';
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
    try {
      window.localStorage.setItem(STORAGE_KEY, code);
    } catch {
      // Ignore storage write failures
    }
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

export type { TranslationDict, TranslationKey };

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

interface LocalizedItemCopy {
  name: string;
  secondary?: string;
  description: string;
}

const ITEM_TRANSLATIONS: Record<LanguageCode, Record<ItemId, LocalizedItemCopy>> = {
  en: {
    compass: {
      name: 'Magnetic Compass',
      secondary: 'Kompass',
      description: 'Shows magnetic North and live bearing. No terrain map.',
    },
    paper_map: {
      name: 'Paper Topographic Map',
      secondary: 'Kaart',
      description: 'Fixed North-up countryside map. Combine with Compass for live positioning.',
    },
    bottle_05l: {
      name: '0.5 L Trail Flask',
      description: 'Compact 0.5 L flask (0.09 kg empty, 0.59 kg full).',
    },
    bottle_1l: {
      name: '1.0 L Field Canteen',
      description: 'Balanced 1.0 L canteen (0.15 kg empty, 1.15 kg full).',
    },
    bottle_2l: {
      name: '2.0 L Expedition Bottle',
      description: 'Large 2.0 L water jug (0.24 kg empty, 2.24 kg full). Heavy when filled.',
    },
    raw_steak: {
      name: 'Raw Venison Steak',
      secondary: 'Toores liha',
      description: 'Cook over a lit campfire for a hearty, slow-burning meal.',
    },
    seared_steak: {
      name: 'Seared Venison Steak',
      secondary: 'Praetud liha',
      description: 'Rich campfire-seared steak. High calories that keep you full for hours.',
    },
    smoked_sausage: {
      name: 'Smoked Country Sausage',
      secondary: 'Suitsuvorst',
      description: 'Ready-to-eat cured Baltic sausage. Dense calories, long staying power.',
    },
    rye_bread: {
      name: 'Dark Rye Bread',
      secondary: 'Must leib',
      description: 'Dense Estonian sourdough rye loaf. Steady, dependable energy.',
    },
    chocolate_bar: {
      name: 'Dark Chocolate Bar',
      secondary: 'Šokolaad',
      description: 'Light & calorie-dense quick boost, but burns off much faster than a meal.',
    },
    dried_berries: {
      name: 'Dried Forest Berries',
      secondary: 'Kuivatatud marjad',
      description: 'Lingonberries and bilberries. Light trail snack with a touch of moisture.',
    },
    roasted_mushrooms: {
      name: 'Roasted Mushroom Skewer',
      secondary: 'Röstitud seened',
      description: 'Campfire-roasted wild mushrooms. Warm and far more filling than raw.',
    },
    flashlight: {
      name: 'Field Flashlight',
      secondary: 'Taskulamp',
      description: 'Enables [L] night beam. Runs on replaceable AA battery packs.',
    },
    extra_battery: {
      name: 'Extra Batteries',
      secondary: 'Patareid',
      description: 'Restores 100% flashlight charge from your backpack.',
    },
    lighter: {
      name: 'Windproof Lighter',
      secondary: 'Välgumihkel',
      description: 'Reliable campfire ignition even in damp wind (35 strikes).',
    },
    matches: {
      name: 'Safety Matchbox',
      secondary: 'Tikud',
      description: 'Featherweight 12-match box. Can fizzle in heavy rain or storm wind.',
    },
    firewood: {
      name: 'Split Firewood',
      secondary: 'Küttepuu',
      description:
        'Dry split timber kicked from fallen treestumps. Heavy to carry; stack 3 pieces [G] or from Pack to build a campfire.',
    },
    tent: {
      name: 'Waterproof Field Tent',
      secondary: 'Matkatelk',
      description:
        'Compact waterproof A-frame trekking tent. Pitch on dry ground [H] or from Pack to sleep dry in rain & wind.',
    },
    sleeping_bag: {
      name: 'Insulated Sleeping Bag',
      secondary: 'Magamiskott',
      description:
        'Warm three-season down bag (+8.5°C sleep warmth). Lets you sleep anywhere dry and stay warm on cold nights.',
    },
    rain_jacket: {
      name: 'Waterproof Rain Jacket',
      secondary: 'Vihmajope',
      description:
        'Hooded Baltic storm shell. Wear [J] or from Pack to block 88% of rain soaking and cut cold wind.',
    },
    mushroom_kukeseen: {
      name: 'Golden Chanterelle',
      secondary: 'Harilik kukeseen',
      description: 'Edible choice: funnel-shaped apricot-gold ridges under mossy spruce & birch.',
    },
    mushroom_kivipuravik: {
      name: 'Penny Bun (Porcini)',
      secondary: 'Harilik kivipuravik',
      description: 'Edible choice: chestnut bun cap with plump cream net-veined stem.',
    },
    mushroom_kasepuravik: {
      name: 'Birch Bolete',
      secondary: 'Kasepuravik',
      description: 'Edible: charcoal-flecked slender stem growing beside silver birches.',
    },
    mushroom_kuuseriisikas: {
      name: 'Saffron Milk Cap',
      secondary: 'Kuuseriisikas',
      description: 'Edible choice: concentric zoned carrot-orange cap thriving in spruce shade.',
    },
    mushroom_sapipuravik: {
      name: 'Bitter Bolete',
      secondary: 'Sapipuravik',
      description: 'Inedible! Porcini lookalike with pale rosy-pink pores and fiercely bitter flesh.',
    },
    mushroom_punakarbseseen: {
      name: 'Fly Agaric',
      secondary: 'Punane kärbseseen',
      description: 'POISONOUS! Iconic scarlet cap dotted with white warts, skirt ring, and volva.',
    },
    mushroom_valgekarbseseen: {
      name: 'Destroying Angel',
      secondary: 'Valge kärbseseen',
      description: 'DEADLY POISONOUS! Pure snowy-white cap, white gills, hanging ring, and basal cup.',
    },
  },
  et: {
    compass: {
      name: 'Magnetkompass',
      description: 'Näitab põhjasuunda ja täpset kurssi. Maastikukaardita.',
    },
    paper_map: {
      name: 'Topograafiline paberkaart',
      description: 'Põhjasuunaline maastikukaart. Koos kompassiga näitab asukohta ja liikumissuunda.',
    },
    bottle_05l: {
      name: '0,5 L matkapudel',
      description: 'Kompaktne 0,5 L pudel (tühjalt 0,09 kg, täis 0,59 kg).',
    },
    bottle_1l: {
      name: '1,0 L välipudel',
      description: 'Tasakaalus 1,0 L pudel (tühjalt 0,15 kg, täis 1,15 kg).',
    },
    bottle_2l: {
      name: '2,0 L matkakanister',
      description: 'Suur 2,0 L veepudel (tühjalt 0,24 kg, täis 2,24 kg). Täis peast raske.',
    },
    raw_steak: {
      name: 'Toores metsloomaliha',
      description: 'Küpseta lõkkel toekaks ja kauakestvaks eineks.',
    },
    seared_steak: {
      name: 'Praetud metsloomaliha',
      description: 'Lõkkel pruunistatud steik. Palju kaloreid, mis hoiavad kõhu tunde täis.',
    },
    smoked_sausage: {
      name: 'Suitsuvorst',
      description: 'Söömiseks valmis maasuitsuvorst. Toekad ja kauapüsivad kalorid.',
    },
    rye_bread: {
      name: 'Must leib',
      description: 'Tihe Eesti juuretisega rukkileib. Ühtlane ja kindel jõuallikas.',
    },
    chocolate_bar: {
      name: 'Tume šokolaad',
      description: 'Kerge ja kiire energialaeng, kuid põleb kõhus märksa kiiremini ära.',
    },
    dried_berries: {
      name: 'Kuivatatud metsamarjad',
      description: 'Pohlad ja mustikad. Kerge matkasnäkk vähese niiskusega.',
    },
    roasted_mushrooms: {
      name: 'Röstitud seenevarras',
      description: 'Lõkkel röstitud metsaseened. Soojad ja märksa toitvam kui toorelt.',
    },
    flashlight: {
      name: 'Taskulamp',
      description: 'Võimaldab [L] öist valgusvihku. Töötab vahetatavate AA-patareidega.',
    },
    extra_battery: {
      name: 'Varupatareid',
      description: 'Taastab seljakotist taskulambi laetuse 100%-ni.',
    },
    lighter: {
      name: 'Tormikindel välgumihkel',
      description: 'Kindel lõkkesüütaja ka niiskes tuules (35 süütamist).',
    },
    matches: {
      name: 'Tikutoos',
      description: 'Ülikerge 12 tikuga toos. Võib tugevas vihmas või tormituules kustuda.',
    },
    firewood: {
      name: 'Küttepuu',
      description:
        'Kuiv lõhutud puit lamavatest kändudest. Raske kanda; lao 3 halgu [G] või kotist lõkke tegemiseks.',
    },
    tent: {
      name: 'Veekindel matkatelk',
      description:
        'Kompaktne veekindel matkatelk. Püstita kuivale maale [H] või kotist, et magada kuivalt vihmas ja tuules.',
    },
    sleeping_bag: {
      name: 'Soojustatud magamiskott',
      description:
        'Soe kolme hooaja magamiskott (+8,5°C une soojust). Lubab magada kuival maal ja hoiab öösel sooja.',
    },
    rain_jacket: {
      name: 'Veekindel vihmajope',
      description:
        'Kapuutsiga tormijope. Pane selga [J] või seljakotist, et tõrjuda 88% vihmast ja külma tuult.',
    },
    mushroom_kukeseen: {
      name: 'Harilik kukeseen',
      description: 'Hea söögiseen: lehtrikujuline kuldkollane kübar samblases kuusikus ja kaasikus.',
    },
    mushroom_kivipuravik: {
      name: 'Harilik kivipuravik',
      description: 'Väärt söögiseen: kastanpruun kübar ja jässakas võrguline hele jalg.',
    },
    mushroom_kasepuravik: {
      name: 'Kasepuravik',
      description: 'Söödav: tumedate soomustega sale jalg kaskede läheduses.',
    },
    mushroom_kuuseriisikas: {
      name: 'Kuuseriisikas',
      description: 'Hea söögiseen: kontsentriliste ringidega porgandioranž kübar kuuskede all.',
    },
    mushroom_sapipuravik: {
      name: 'Sapipuravik',
      description: 'Mittesöödav! Kivipuraviku teisik kahvaturoosade torukeste ja kibeda viljalihaga.',
    },
    mushroom_punakarbseseen: {
      name: 'Punane kärbseseen',
      description: 'MÜRGINE! Ere sarlakpunane kübar valgete täppide, rõnga ja tupega.',
    },
    mushroom_valgekarbseseen: {
      name: 'Valge kärbseseen',
      description: 'ELUOHTLIKULT MÜRGINE! Lumivalge kübar, valged eoslehed, rõngas ja tupp.',
    },
  },
};

export interface LocalizedMushroomCopy {
  name: string;
  displayLabel: string;
  note: string;
}

const MUSHROOM_TRANSLATIONS: Record<LanguageCode, Record<MushroomSpecies, LocalizedMushroomCopy>> = {
  en: {
    kukeseen: {
      name: 'Golden Chanterelle',
      displayLabel: 'Golden Chanterelle (Harilik kukeseen)',
      note: 'Edible choice: funnel-shaped apricot-gold ridges under mossy spruce & birch.',
    },
    kivipuravik: {
      name: 'Penny Bun (Porcini)',
      displayLabel: 'Penny Bun (Harilik kivipuravik)',
      note: 'Edible choice: chestnut bun cap with plump cream net-veined stem.',
    },
    kasepuravik: {
      name: 'Birch Bolete',
      displayLabel: 'Birch Bolete (Kasepuravik)',
      note: 'Edible: charcoal-flecked slender stem growing beside silver birches.',
    },
    kuuseriisikas: {
      name: 'Saffron Milk Cap',
      displayLabel: 'Saffron Milk Cap (Kuuseriisikas)',
      note: 'Edible choice: concentric zoned carrot-orange cap thriving in spruce shade.',
    },
    sapipuravik: {
      name: 'Bitter Bolete',
      displayLabel: 'Bitter Bolete (Sapipuravik)',
      note: 'Inedible! Porcini lookalike with pale rosy-pink pores and fiercely bitter flesh.',
    },
    punakarbseseen: {
      name: 'Fly Agaric',
      displayLabel: 'Fly Agaric (Punane kärbseseen)',
      note: 'POISONOUS! Iconic scarlet cap dotted with white warts, skirt ring, and volva.',
    },
    valgekarbseseen: {
      name: 'Destroying Angel',
      displayLabel: 'Destroying Angel (Valge kärbseseen)',
      note: 'DEADLY POISONOUS! Pure snowy-white cap, white gills, hanging ring, and basal cup.',
    },
  },
  et: {
    kukeseen: {
      name: 'Harilik kukeseen',
      displayLabel: 'Harilik kukeseen',
      note: 'Hea söögiseen: lehtrikujuline kuldkollane kübar samblases kuusikus ja kaasikus.',
    },
    kivipuravik: {
      name: 'Harilik kivipuravik',
      displayLabel: 'Harilik kivipuravik',
      note: 'Väärt söögiseen: kastanpruun kübar ja jässakas võrguline hele jalg.',
    },
    kasepuravik: {
      name: 'Kasepuravik',
      displayLabel: 'Kasepuravik',
      note: 'Söödav: tumedate soomustega sale jalg kaskede läheduses.',
    },
    kuuseriisikas: {
      name: 'Kuuseriisikas',
      displayLabel: 'Kuuseriisikas',
      note: 'Hea söögiseen: kontsentriliste ringidega porgandioranž kübar kuuskede all.',
    },
    sapipuravik: {
      name: 'Sapipuravik',
      displayLabel: 'Sapipuravik',
      note: 'Mittesöödav! Kivipuraviku teisik kahvaturoosade torukeste ja kibeda viljalihaga.',
    },
    punakarbseseen: {
      name: 'Punane kärbseseen',
      displayLabel: 'Punane kärbseseen',
      note: 'MÜRGINE! Ere sarlakpunane kübar valgete täppide, rõnga ja tupega.',
    },
    valgekarbseseen: {
      name: 'Valge kärbseseen',
      displayLabel: 'Valge kärbseseen',
      note: 'ELUOHTLIKULT MÜRGINE! Lumivalge kübar, valged eoslehed, rõngas ja tupp.',
    },
  },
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
