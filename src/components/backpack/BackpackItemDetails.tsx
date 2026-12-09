import React from 'react';
import {
  BatteryCharging,
  CloudRain,
  Droplets,
  Flame,
  Map as MapIcon,
  Moon,
  Scale,
  Tent,
  Trash2,
  Utensils,
} from 'lucide-react';
import {
  CAMPFIRE_WOOD_COST,
  getBottleWeightKg,
  InventoryState,
  isWearingItem,
  ITEM_CATALOG,
  ItemId,
} from '../../game/itemCatalog';
import {
  getItemDescription,
  getItemName,
  getItemSecondaryName,
  getStayingPowerLabel,
  LanguageCode,
} from '../../i18n/i18n';
import { HoldActionButton } from '../HoldActionButton';
import { ItemArtwork } from '../ItemArtwork';
import type { TranslationFunction, WheelSlot } from './backpackWheelModel';

interface BackpackItemDetailsProps {
  slot: WheelSlot | null;
  inventory: InventoryState;
  lang: LanguageCode;
  t: TranslationFunction;
  onDrinkBottle: (uid: string) => void;
  onDropBottle: (uid: string) => void;
  onEatItem: (itemId: ItemId) => void;
  onLoadBattery: () => void;
  onPlaceCampfire: () => void;
  onPitchTent: () => void;
  onSleepInBag: () => void;
  onToggleWearItem: (itemId: ItemId) => void;
  onOpenFullMap: () => void;
  onDropItem: (itemId: ItemId) => void;
  onDropBallast?: () => void;
}

export const BackpackItemDetails: React.FC<BackpackItemDetailsProps> = ({
  slot: activeSlot,
  inventory,
  lang,
  t,
  onDrinkBottle,
  onDropBottle,
  onEatItem,
  onLoadBattery,
  onPlaceCampfire,
  onPitchTent,
  onSleepInBag,
  onToggleWearItem,
  onOpenFullMap,
  onDropItem,
  onDropBallast,
}) => {
  if (!activeSlot) {
    return (
      <div className="flex flex-col items-center justify-center text-center px-4">
        <div className="text-sm font-medium text-[#b5c4b4]">{t('backpack.wheelEmpty')}</div>
        <div className="mt-1 text-[11px] text-[#7f947e]">{t('backpack.noFood')}</div>
      </div>
    );
  }

  if (activeSlot.kind === 'ballast') {
    const kg = activeSlot.ballastKg;
    const sign = kg >= 0 ? '+' : '';
    return (
      <div className="flex flex-col items-center text-center px-3 w-full">
        <Scale className="w-10 h-10 text-[#d8c182] shrink-0" />
        <div className="mt-1 text-sm font-semibold text-[#eef4ec] leading-tight">
          Debug Ballast
        </div>
        <div className="mt-0.5 font-mono tabular-nums text-[11px] text-[#e3cb8c]">
          {sign}
          {kg.toFixed(2)} kg
        </div>
        <div className="mt-1 text-[10.5px] text-[#98ac97] leading-snug line-clamp-2">
          {kg < 0
            ? 'Anti-gravity debug weight offsetting total pack burden.'
            : 'Calibration ballast weight added to backpack load.'}
        </div>
        {onDropBallast && (
          <div className="mt-2.5 flex items-center gap-1.5">
            <HoldActionButton
              key="drop-ballast"
              data-testid="drop-btn-ballast"
              onAction={onDropBallast}
              className="px-3 py-1.5 text-xs rounded bg-[#18221c] hover:bg-[#2a1c19] border border-white/10 text-[#b4c4b3] hover:text-[#ebb1a4] flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove Ballast
            </HoldActionButton>
          </div>
        )}
      </div>
    );
  }

  const def = ITEM_CATALOG[activeSlot.itemId];
  const itemName = getItemName(activeSlot.itemId, lang);
  const secondary = getItemSecondaryName(activeSlot.itemId, lang);
  const itemDesc = getItemDescription(activeSlot.itemId, lang);

  if (activeSlot.kind === 'bottle') {
    const b = activeSlot.bottle;
    const wt = getBottleWeightKg(b);
    const empty = b.waterLiters <= 0.001;
    const qualityText = empty
      ? t('backpack.bottleEmpty')
      : b.waterQuality === 'clean'
        ? t('backpack.bottleClean', { temp: Math.round(b.waterTempC) })
        : b.waterQuality === 'stale'
          ? t('backpack.bottleStale', { temp: Math.round(b.waterTempC) })
          : t('backpack.bottleBog', { temp: Math.round(b.waterTempC) });

    return (
      <div className="flex flex-col items-center text-center px-3 w-full">
        <ItemArtwork
          itemId={b.itemId}
          waterFillRatio={b.waterLiters / Math.max(0.1, b.capacityLiters)}
          waterQuality={b.waterQuality}
          className="w-12 h-12 shrink-0"
        />
        <div className="mt-1 text-sm font-semibold text-[#eef4ec] leading-tight line-clamp-1">
          {itemName}
        </div>
        <div className="mt-0.5 font-mono tabular-nums text-[11px] text-[#9ac2d1]">
          {b.waterLiters.toFixed(2)} / {b.capacityLiters.toFixed(1)} L · {wt.toFixed(2)} kg
        </div>
        <div
          className={`mt-1 text-[11px] leading-snug line-clamp-2 ${
            b.waterQuality === 'stale' && !empty
              ? 'text-[#eb8b7a] font-medium'
              : b.waterQuality === 'bog' && !empty
                ? 'text-[#deb772]'
                : 'text-[#9cb19b]'
          }`}
        >
          {qualityText}
        </div>

        <div className="mt-2.5 flex items-center gap-1.5">
          <HoldActionButton
            key={`drink-${b.uid}`}
            data-gamepad-primary={activeSlot.key}
            data-testid={`drink-btn-${b.uid}`}
            disabled={empty}
            gamepadAction="wheelPrimary"
            onAction={() => onDrinkBottle(b.uid)}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#274857] hover:bg-[#325d70] disabled:opacity-35 text-[#edf6fa] border border-[#6ca6bf]/45 flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            <Droplets className="w-3.5 h-3.5" />
            {t('backpack.drinkSip')}
          </HoldActionButton>
          <HoldActionButton
            key={`drop-bottle-${b.uid}`}
            data-testid={`drop-btn-${b.uid}`}
            onAction={() => onDropBottle(b.uid)}
            aria-label={t('backpack.dropAria', { name: itemName })}
            title={t('backpack.drop')}
            className="p-1.5 rounded bg-[#18221c] hover:bg-[#2a1c19] border border-white/10 text-[#98aa97] hover:text-[#ebb1a4] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </HoldActionButton>
        </div>
      </div>
    );
  }

  if (activeSlot.kind === 'food') {
    const food = def.food!;
    const isPoison = !!food.poison;
    const poisonTag =
      food.poison?.kind === 'destroying_angel'
        ? t('backpack.poisonLethal')
        : food.poison?.kind === 'fly_agaric'
          ? t('backpack.poisonVomiting')
          : t('backpack.poisonBitter');

    return (
      <div className="flex flex-col items-center text-center px-3 w-full">
        <ItemArtwork itemId={activeSlot.itemId} className="w-12 h-12 shrink-0" />
        <div className="mt-1 text-sm font-semibold text-[#eef4ec] leading-tight line-clamp-1">
          {itemName}{' '}
          <span className="font-mono text-xs text-[#d6c294]">×{activeSlot.qty}</span>
        </div>
        {secondary && (
          <div className="text-[10px] italic text-[#8da38c] leading-none mt-0.5">
            {secondary}
          </div>
        )}
        <div className="mt-1 font-mono tabular-nums text-[10px] text-[#a7bca6]">
          {t('packing.fill', { pct: food.fullness })} ·{' '}
          {t('backpack.stay', { power: getStayingPowerLabel(food.stayingPower, lang) })} ·{' '}
          {(def.weightKg * activeSlot.qty).toFixed(2)} kg
        </div>
        {isPoison ? (
          <div className="mt-1 text-[11px] font-semibold text-[#eb8b7a]">{poisonTag}</div>
        ) : (
          <div className="mt-1 text-[10.5px] text-[#98ac97] leading-snug line-clamp-2">
            {itemDesc}
          </div>
        )}

        <div className="mt-2.5 flex items-center gap-1.5">
          <HoldActionButton
            key={`eat-${activeSlot.key}`}
            data-gamepad-primary={activeSlot.key}
            data-testid={`eat-btn-${activeSlot.itemId}`}
            gamepadAction="wheelPrimary"
            onAction={() => onEatItem(activeSlot.itemId)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 cursor-pointer ${
              isPoison
                ? 'bg-[#4f261f] hover:bg-[#663128] text-[#fdebe7] border-[#b86657]/55'
                : 'bg-[#35523b] hover:bg-[#44684c] text-[#f2f7f1] border-[#6d9674]/55'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            {t('backpack.eat')}
          </HoldActionButton>
          <HoldActionButton
            key={`drop-${activeSlot.key}`}
            data-testid={`drop-btn-${activeSlot.itemId}`}
            onAction={() => onDropItem(activeSlot.itemId)}
            aria-label={t('backpack.dropAria', { name: itemName })}
            title={t('backpack.drop')}
            className="p-1.5 rounded bg-[#18221c] hover:bg-[#2a1c19] border border-white/10 text-[#98aa97] hover:text-[#ebb1a4] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </HoldActionButton>
        </div>
      </div>
    );
  }

  const isWorn = !!(def.clothing && isWearingItem(inventory, activeSlot.itemId));
  let extra = '';
  if (activeSlot.itemId === 'flashlight') {
    extra = t('backpack.battery', { pct: Math.round(inventory.flashlightBattery) });
  } else if (activeSlot.itemId === 'lighter') {
    extra = t('backpack.lighterLeft', { count: inventory.lighterUses });
  } else if (activeSlot.itemId === 'matches') {
    extra = t('backpack.matchesLeft', { count: inventory.matchStrikes });
  } else if (def.sleepGear) {
    extra = t('backpack.sleepWarmthBonus', {
      temp: def.sleepGear.outdoorWarmthBonusC.toFixed(1),
    });
  } else if (def.clothing) {
    extra = isWorn ? t('backpack.statusWorn') : t('backpack.statusInPack');
  }

  return (
    <div className="flex flex-col items-center text-center px-3 w-full">
      <ItemArtwork itemId={activeSlot.itemId} className="w-12 h-12 shrink-0" />
      <div className="mt-1 text-sm font-semibold text-[#eef4ec] leading-tight line-clamp-1">
        {itemName}{' '}
        <span className="font-mono text-xs text-[#a8bba7]">×{activeSlot.qty}</span>
      </div>
      <div className="mt-0.5 font-mono tabular-nums text-[10.5px] text-[#9eb29d]">
        {(def.weightKg * activeSlot.qty).toFixed(2)} kg{extra ? ` · ${extra}` : ''}
      </div>
      <div className="mt-1 text-[10.5px] text-[#98ac97] leading-snug line-clamp-2">
        {itemDesc}
      </div>

      <div className="mt-2.5 flex items-center gap-1.5">
        {activeSlot.itemId === 'firewood' && (
          <HoldActionButton
            key={`primary-${activeSlot.key}`}
            data-gamepad-primary={activeSlot.key}
            data-testid="place-campfire-btn"
            disabled={activeSlot.qty < CAMPFIRE_WOOD_COST}
            kbShortcut="G"
            gamepadAction="wheelPrimary"
            onAction={onPlaceCampfire}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#5c3d22] hover:bg-[#734d2c] disabled:opacity-40 text-[#fcecd9] border border-[#b57d47]/55 flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            <Flame className="w-3.5 h-3.5" />
            {t('backpack.placeCampfire', { cost: CAMPFIRE_WOOD_COST })}
          </HoldActionButton>
        )}
        {activeSlot.itemId === 'tent' && (
          <HoldActionButton
            key={`primary-${activeSlot.key}`}
            data-gamepad-primary={activeSlot.key}
            data-testid="pitch-tent-btn"
            kbShortcut="H"
            gamepadAction="wheelPrimary"
            onAction={onPitchTent}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#2d4a34] hover:bg-[#3a6043] text-[#eef5ec] border border-[#729e7a]/55 flex items-center gap-1.5 cursor-pointer"
          >
            <Tent className="w-3.5 h-3.5" />
            {t('backpack.pitchTent')}
          </HoldActionButton>
        )}
        {activeSlot.itemId === 'sleeping_bag' && (
          <HoldActionButton
            key={`primary-${activeSlot.key}`}
            data-gamepad-primary={activeSlot.key}
            data-testid="sleep-in-bag-btn"
            gamepadAction="wheelPrimary"
            onAction={onSleepInBag}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#522e26] hover:bg-[#693b31] text-[#f9ece7] border border-[#b86d5c]/55 flex items-center gap-1.5 cursor-pointer"
          >
            <Moon className="w-3.5 h-3.5" />
            {t('backpack.sleepInBag')}
          </HoldActionButton>
        )}
        {def.clothing && (
          <HoldActionButton
            key={`primary-${activeSlot.key}`}
            data-gamepad-primary={activeSlot.key}
            data-testid="toggle-rain-jacket-btn"
            kbShortcut="J"
            gamepadAction="wheelPrimary"
            onAction={() => onToggleWearItem(activeSlot.itemId)}
            className={`px-3 py-1.5 text-xs font-medium rounded border flex items-center gap-1.5 cursor-pointer ${
              isWorn
                ? 'bg-[#4f3d1d] hover:bg-[#664f25] text-[#f9eed6] border-[#d9aa4e]/60'
                : 'bg-[#2a4a3a] hover:bg-[#365f4b] text-[#eef6f1] border-[#6ca889]/55'
            }`}
          >
            <CloudRain className="w-3.5 h-3.5" />
            {isWorn ? t('backpack.takeOffItem') : t('backpack.wearItem')}
          </HoldActionButton>
        )}
        {activeSlot.itemId === 'paper_map' && (
          <HoldActionButton
            key={`primary-${activeSlot.key}`}
            data-gamepad-primary={activeSlot.key}
            data-testid="open-full-map-from-pack-btn"
            kbShortcut="M"
            gamepadAction="wheelPrimary"
            onAction={onOpenFullMap}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#274031] hover:bg-[#335340] text-[#eef5ec] border border-[#729c7a]/55 flex items-center gap-1.5 cursor-pointer"
          >
            <MapIcon className="w-3.5 h-3.5" />
            {t('backpack.openFullMap')}
          </HoldActionButton>
        )}
        {activeSlot.itemId === 'extra_battery' && (inventory.stacks.flashlight ?? 0) > 0 && (
          <HoldActionButton
            key={`primary-${activeSlot.key}`}
            data-gamepad-primary={activeSlot.key}
            gamepadAction="wheelPrimary"
            onAction={onLoadBattery}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#364d3b] hover:bg-[#46634c] text-[#eef5ec] border border-[#6e9476]/50 flex items-center gap-1.5 cursor-pointer"
          >
            <BatteryCharging className="w-3.5 h-3.5" />
            {t('backpack.loadBattery')}
          </HoldActionButton>
        )}
        <HoldActionButton
          key={`drop-${activeSlot.key}`}
          data-testid={`drop-btn-${activeSlot.itemId}`}
          onAction={() => onDropItem(activeSlot.itemId)}
          aria-label={t('backpack.dropAria', { name: itemName })}
          title={t('backpack.drop')}
          className="px-2.5 py-1.5 text-xs rounded bg-[#18221c] hover:bg-[#2a1c19] border border-white/10 text-[#b4c4b3] hover:text-[#ebb1a4] flex items-center gap-1 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          {t('backpack.drop')}
        </HoldActionButton>
      </div>
    </div>
  );
};
