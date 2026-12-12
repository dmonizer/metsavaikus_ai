# Localization

`i18n.ts` is the localization entry point: the English/Estonian language registry, persisted and query-selected language, `TRANSLATIONS`, `t` with interpolation and English fallback, localized labels, item/mushroom copy getters with their fallback, and React/external subscriptions. UI copy lives in `locales/` (`titleScreen`, `packing`, `hud`, `backpack`, `overlays`, `messages`, `world`), each module exporting an `en` and an `et` section whose `et` record is typed `Record<keyof typeof en, string>`; `locales/en.ts` and `locales/et.ts` compose those sections into the per-language dictionaries along with `TranslationKey`/`TranslationDict`. `itemCopy.ts` and `mushroomCopy.ts` hold the canonical item and mushroom copy records (`ITEM_COPY_EN`/`ITEM_COPY_ET`, `MUSHROOM_COPY_EN`/`MUSHROOM_COPY_ET`). `i18n.test.ts` checks dictionary parity and language switching, `catalogCopy.test.ts` checks item/mushroom copy completeness, and `localeModules.test.ts` checks that every key lives in exactly one locale section.

Add matching translations for every supported language. Put a UI key in exactly one section module, chosen by its key prefix, as an `en` + `et` pair; the `et` section is typed against the `en` section, so TypeScript enforces key parity and rejects duplicates within that section, and `localeModules.test.ts` rejects a key appearing in two sections. Adding a language means adding one record per section module plus a composing `locales/<code>.ts`. Preserve interpolation parameters. Keep gameplay rules and canonical item/species IDs independent of translated text.

The F8 capture controls use localized labels. Keep exported performance log keys stable across languages.

React uses `useLanguage`; the imperative world uses `t` and `subscribeLanguage`. Interactive props expose getter callbacks for current-language names/descriptions. Preserve live switching for prompts, carried-item labels, HUD, and snapshots rather than caching translated strings at construction.

Run the localization tests and type checking. Check language switching during gameplay and inside affected modals when modifying displayed copy or subscription wiring.

The title spinner uses the English and Estonian `title.loading.*` keys selected by the runtime stage.

Controller settings and actions use the English and Estonian `gamepad.*` keys. Button legends come from the standard mapping in `gamepadInput.ts`.

Hearth actions and tent shortcut hints use `overlays.ts`. Campfire recipe and water refill feedback use `messages.ts`. Cooked item names belong in `itemCopy.ts`.

Navigation handedness setup, debug options and stride debrief feedback use `navTraining.*` keys in `overlays.ts`.

Pace beads, assisted counting and calibration instructions use `pace.*` keys in `overlays.ts`, with English and Estonian parity.
