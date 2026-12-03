import React, { useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { InventoryState, ItemId } from '../game/itemCatalog';
import { PlayerSurvivalState } from '../game/survivalEngine';
import { getLoadTierLabel, useLanguage } from '../i18n/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';
import { BackpackItemDetails } from './backpack/BackpackItemDetails';
import { BackpackVitals } from './backpack/BackpackVitals';
import { BackpackWheel } from './backpack/BackpackWheel';
import {
  buildWheelSlots,
  WHEEL_HUB_RADIUS,
  WHEEL_SIZE,
  WheelSlot,
} from './backpack/backpackWheelModel';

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
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const slots = useMemo<WheelSlot[]>(() => buildWheelSlots(inventory, t), [inventory, t]);

  const activeIndex = useMemo(() => {
    if (slots.length === 0) return -1;
    if (selectedKey) {
      const found = slots.findIndex((s) => s.key === selectedKey);
      if (found >= 0) return found;
    }
    return 0;
  }, [slots, selectedKey]);

  const activeSlot = activeIndex >= 0 ? slots[activeIndex] : null;

  const handleWheelMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (slots.length <= 1 || !wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const dist = Math.hypot(dx, dy);
    const scaledHubR = (WHEEL_HUB_RADIUS / WHEEL_SIZE) * rect.width;
    if (dist < scaledHubR * 0.94) return;

    let theta = Math.atan2(dy, dx) + Math.PI / 2;
    if (theta < 0) theta += Math.PI * 2;
    const step = (Math.PI * 2) / slots.length;
    const idx = Math.floor((theta + step / 2) / step) % slots.length;
    const nextSlot = slots[idx];
    if (nextSlot && nextSlot.key !== selectedKey) {
      setSelectedKey(nextSlot.key);
    }
  };

  return (
    <div
      data-testid="backpack-drawer"
      data-gamepad-backpack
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
            <button
              type="button"
              data-testid="backpack-close-btn"
              onClick={onClose}
              aria-label={t('backpack.closeAria')}
              className="w-8 h-8 flex items-center justify-center rounded bg-[#16211a] hover:bg-[#223227] border border-white/10 text-[#d0ddd0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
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
            activeSlot={activeSlot}
            activeIndex={activeIndex}
            wheelRef={wheelRef}
            onWheelMouseMove={handleWheelMouseMove}
            onSelectSlot={setSelectedKey}
            controllerActionButton={controllerActionButton}
            lang={lang}
            t={t}
          >
            <BackpackItemDetails
              slot={activeSlot}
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
