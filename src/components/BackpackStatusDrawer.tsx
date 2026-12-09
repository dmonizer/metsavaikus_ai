import React, { useMemo } from 'react';
import { X } from 'lucide-react';
import { InventoryState, ItemId } from '../game/itemCatalog';
import { PlayerSurvivalState } from '../game/survivalEngine';
import { getLoadTierLabel, useLanguage } from '../i18n/i18n';
import { HoldActionButton } from './HoldActionButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { BackpackItemDetails } from './backpack/BackpackItemDetails';
import { BackpackVitals } from './backpack/BackpackVitals';
import { BackpackWheel } from './backpack/BackpackWheel';
import { buildWheelSlots } from './backpack/backpackWheelModel';
import { useWheelSelection } from './backpack/useWheelSelection';

interface BackpackStatusDrawerProps {
  survival: PlayerSurvivalState;
  controllerActionButton: string | null;
  inventory: InventoryState;
  discoveredPercent: number;
  shelterLabel: string | null;
  nearLitFire: boolean;
  onClose: () => void;
  onDrinkBottle: (uid: string) => void;
  onEatItem: (itemId: ItemId) => void;
  onLoadBattery: () => void;
  onPlaceCampfire: () => void;
  onPitchTent: () => void;
  onSleepInBag: () => void;
  onToggleWearItem: (itemId: ItemId) => void;
  onOpenFullMap: () => void;
  onDropItem: (itemId: ItemId) => void;
  onDropBottle: (uid: string) => void;
  onDropBallast?: () => void;
}

export const BackpackStatusDrawer: React.FC<BackpackStatusDrawerProps> = ({
  survival,
  controllerActionButton,
  inventory,
  discoveredPercent,
  shelterLabel,
  nearLitFire,
  onClose,
  onDrinkBottle,
  onEatItem,
  onLoadBattery,
  onPlaceCampfire,
  onPitchTent,
  onSleepInBag,
  onToggleWearItem,
  onOpenFullMap,
  onDropItem,
  onDropBottle,
  onDropBallast,
}) => {
  const { lang, t } = useLanguage();
  const slots = useMemo(() => buildWheelSlots(inventory, t), [inventory, t]);
  const selection = useWheelSelection(slots);

  return (
    <div
      data-testid="backpack-drawer"
      data-gamepad-action-wheel
      role="dialog"
      aria-modal="true"
      aria-label={t('backpack.ariaLabel')}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070b09]/76 p-4 md:p-6"
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col bg-[#0e1511] border border-white/12 rounded-lg overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-[#ecf3e8] tracking-wide">
              {t('backpack.title')}
            </h2>
            <div className="text-[11px] font-mono tabular-nums text-[#95aa94] mt-0.5">
              {t('backpack.summary', {
                kg: survival.backpackWeightKg.toFixed(2),
                tier: getLoadTierLabel(survival.loadTier, lang),
                tiring: survival.tiringMultiplier.toFixed(2),
                cal: survival.stomachDrainMultiplier.toFixed(2),
                pct: discoveredPercent,
              })}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <HoldActionButton
              holdMs={0}
              data-testid="backpack-close-btn"
              onAction={onClose}
              kbShortcut="Esc"
              gamepadAction="menuBack"
              aria-label={t('backpack.closeAria')}
              className="h-8 px-2 flex items-center justify-center gap-1.5 rounded bg-[#16211a] hover:bg-[#223227] border border-white/10 text-[#d0ddd0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </HoldActionButton>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/10">
          <BackpackVitals
            survival={survival}
            inventory={inventory}
            nearLitFire={nearLitFire}
            shelterLabel={shelterLabel}
            lang={lang}
            t={t}
          />

          <BackpackWheel
            slots={slots}
            {...selection}
            controllerActionButton={controllerActionButton}
            lang={lang}
            t={t}
          >
            <BackpackItemDetails
              slot={selection.activeSlot}
              inventory={inventory}
              lang={lang}
              t={t}
              onDrinkBottle={onDrinkBottle}
              onDropBottle={onDropBottle}
              onEatItem={onEatItem}
              onLoadBattery={onLoadBattery}
              onPlaceCampfire={onPlaceCampfire}
              onPitchTent={onPitchTent}
              onSleepInBag={onSleepInBag}
              onToggleWearItem={onToggleWearItem}
              onOpenFullMap={onOpenFullMap}
              onDropItem={onDropItem}
              onDropBallast={onDropBallast}
            />
          </BackpackWheel>
        </div>
      </div>
    </div>
  );
};
