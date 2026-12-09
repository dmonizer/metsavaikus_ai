import { useMemo } from 'react';
import { Flame, X } from 'lucide-react';
import { countEdibleMushrooms, type InventoryState } from '../game/itemCatalog';
import { CAMPFIRE_MUSHROOM_COUNT, type CampfireRecipe } from '../game/survivalEngine';
import { getItemName, getWaterQualityShort, useLanguage } from '../i18n/i18n';
import type { CampfireInfo } from '../world/architectureAndProps';
import { BackpackWheel } from './backpack/BackpackWheel';
import { buildCampfireSlots } from './backpack/campfireWheelModel';
import { useWheelSelection } from './backpack/useWheelSelection';
import { HoldActionButton } from './HoldActionButton';
import { LanguageSwitcher } from './LanguageSwitcher';

interface CampfireHearthModalProps {
  campfire: CampfireInfo;
  inventory: InventoryState;
  controllerActionButton: string | null;
  onThrowLog: () => void;
  onCook: (recipe: CampfireRecipe) => boolean;
  onEat: (recipe: CampfireRecipe) => void;
  onBoilBottle: (uid: string) => void;
  onOpenRest: () => void;
  onClose: () => void;
}

const actionClass = 'inline-flex items-center justify-center gap-1.5 rounded border border-[#72997a] bg-[#3b5a42] px-3 py-1.5 text-xs font-semibold text-[#f4f7f2] hover:bg-[#4b7254] disabled:opacity-40 enabled:cursor-pointer';
const cookLabel = {
  seared_steak: 'hearth.searSteak',
  roasted_mushrooms: 'hearth.roastMushrooms',
  toasted_rye_bread: 'hearth.toastBread',
} as const;

export function CampfireHearthModal({
  campfire,
  inventory,
  controllerActionButton,
  onThrowLog,
  onCook,
  onEat,
  onBoilBottle,
  onOpenRest,
  onClose,
}: CampfireHearthModalProps) {
  const { lang, t } = useLanguage();
  const campfireSlots = useMemo(() => buildCampfireSlots(inventory, t), [inventory, t]);
  const slots = useMemo(() => campfireSlots.map(({ slot }) => slot), [campfireSlots]);
  const selection = useWheelSelection(slots);
  const selected = campfireSlots[selection.activeIndex];

  const firewoodCount = inventory.stacks.firewood ?? 0;
  const hearthLabel = campfire.label === 'Wilderness' ? t('prop.campfireWilderness') : campfire.label;

  let details = null;
  if (selected) {
    const { slot, action, recipe } = selected;
    if (action === 'heat' && slot.kind === 'bottle') {
      const { uid, waterQuality, waterTempC } = slot.bottle;
      details = (
        <>
          <span>{getItemName(slot.itemId, lang)}</span>
          <span className="text-[11px] text-[#96b9c8]">
            {getWaterQualityShort(waterQuality, lang)} · {Math.round(waterTempC)}°C
          </span>
          <HoldActionButton key={slot.key} className={actionClass} data-gamepad-primary={slot.key}
            gamepadAction="wheelPrimary" disabled={!campfire.lit} onAction={() => onBoilBottle(uid)}>
            {t(waterQuality === 'clean' ? 'hearth.warmWater' : 'hearth.boilPurify')}
          </HoldActionButton>
        </>
      );
    } else if (recipe) {
      const cooking = action === 'cook';
      const needsMushrooms = cooking && recipe === 'roasted_mushrooms' &&
        countEdibleMushrooms(inventory) < CAMPFIRE_MUSHROOM_COUNT;
      details = (
        <>
          <span>{getItemName(recipe, lang)}</span>
          {needsMushrooms && <span className="text-[11px] text-[#dfb46e]">{t('surv.needEdibleMushrooms')}</span>}
          <HoldActionButton key={`${slot.key}-${action}`} className={actionClass} data-gamepad-primary={slot.key}
            gamepadAction="wheelPrimary" disabled={cooking && (!campfire.lit || needsMushrooms)}
            onAction={() => {
              if (cooking) {
                if (onCook(recipe)) selection.onSelectSlot(`stack:${recipe}`);
              } else {
                onEat(recipe);
              }
            }}>
            {t(cooking ? cookLabel[recipe] : 'backpack.eat')}
          </HoldActionButton>
        </>
      );
    }
  }

  return (
    <div data-testid="campfire-modal" data-gamepad-action-wheel role="dialog" aria-modal="true"
      aria-label={t('hearth.ariaLabel')}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070b09]/78 p-4">
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-lg border border-white/12 bg-[#0f1612] shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
          <h2 className="font-display text-xl text-[#ecf3e8] flex items-center gap-2">
            <Flame className="h-4 w-4 text-[#d6a26d]" />
            {t('hearth.title', { label: hearthLabel })}
          </h2>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <HoldActionButton holdMs={0} onAction={onClose} kbShortcut="Esc" gamepadAction="menuBack"
              aria-label={t('hearth.closeAria')}
              className="flex h-8 px-2 items-center justify-center gap-1.5 rounded border border-white/10 bg-[#17221b] text-[#c9d7c8] hover:bg-[#223127] cursor-pointer">
              <X className="h-4 w-4" />
            </HoldActionButton>
          </div>
        </header>

        <BackpackWheel slots={slots} {...selection} controllerActionButton={controllerActionButton} lang={lang} t={t}>
          <div className="flex max-w-[86%] flex-col items-center gap-2 text-center text-xs text-[#edf3ea]">
            {details ?? t('hearth.noIngredients')}
          </div>
        </BackpackWheel>

        <footer className="flex items-center justify-between gap-3 border-t border-white/10 px-4 py-3">
          <HoldActionButton className={actionClass} onAction={onOpenRest} disabled={!campfire.lit}>
            {t('hearth.restByFire')}
          </HoldActionButton>
          <HoldActionButton className={actionClass} disabled={!firewoodCount} onAction={onThrowLog}>
            {t('hearth.throwLog', { count: firewoodCount })}
          </HoldActionButton>
        </footer>
      </div>
    </div>
  );
}
