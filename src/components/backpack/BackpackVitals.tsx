import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { computeClothingBonuses, getNavigationMode, InventoryState } from '../../game/itemCatalog';
import { PlayerSurvivalState } from '../../game/survivalEngine';
import {
  getHypothermiaLabel,
  getNavigationModeLabel,
  getPoisonLabel,
  LanguageCode,
} from '../../i18n/i18n';
import type { TranslationFunction } from './backpackWheelModel';

interface BackpackVitalsProps {
  survival: PlayerSurvivalState;
  inventory: InventoryState;
  nearLitFire: boolean;
  shelterLabel: string | null;
  lang: LanguageCode;
  t: TranslationFunction;
}

function VitalRow({
  label,
  value,
  max = 100,
  displayText,
  barColor,
  subText,
}: {
  label: string;
  value: number;
  max?: number;
  displayText: string;
  barColor: string;
  subText?: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-xs">
        <span className="text-[#c5d4c4]">{label}</span>
        <span className="font-mono tabular-nums text-[#edf3ea]">{displayText}</span>
      </div>
      <div className="w-full h-1.5 bg-black/55 border border-white/10 rounded-sm overflow-hidden">
        <div
          className="h-full origin-left transition-transform duration-150"
          style={{
            transform: `scaleX(${(pct / 100).toFixed(3)})`,
            backgroundColor: barColor,
          }}
        />
      </div>
      {subText && <div className="text-[11px] text-[#8fa48e]">{subText}</div>}
    </div>
  );
}

export const BackpackVitals: React.FC<BackpackVitalsProps> = ({
  survival,
  inventory,
  nearLitFire,
  shelterLabel,
  lang,
  t,
}) => {
  const navMode = getNavigationMode(inventory);
  const hypoLabel = getHypothermiaLabel(survival.hypothermiaStage, lang);
  const burnDesc =
    survival.digestionBurnRate > 1.35
      ? t('backpack.burnFast')
      : survival.digestionBurnRate < 0.78
        ? t('backpack.burnSlow')
        : t('backpack.burnSteady');
  const rainResistance = computeClothingBonuses(inventory).rainResistance;

  return (
    <div className="lg:col-span-4 p-5 space-y-3 bg-[#0b110d]">
      <div className="text-[11px] uppercase tracking-[0.18em] text-[#8ea48d] font-semibold">
        {t('backpack.physiology')}
      </div>

      <VitalRow
        label={t('backpack.health')}
        value={survival.health}
        displayText={`${Math.round(survival.health)}%`}
        barColor={survival.health < 35 ? '#d96b59' : '#7fb382'}
      />
      <VitalRow
        label={t('backpack.energy')}
        value={survival.energy}
        displayText={`${Math.round(survival.energy)}%`}
        barColor={survival.energy < 25 ? '#d6a45b' : '#94be8b'}
        subText={t('backpack.energySub', { hours: survival.awakeHours.toFixed(1) })}
      />
      <VitalRow
        label={t('backpack.hydration')}
        value={survival.hydration}
        displayText={`${Math.round(survival.hydration)}%`}
        barColor={survival.hydration < 25 ? '#d97c59' : '#69a7c2'}
        subText={
          survival.waterStomachLoadL > 0.45
            ? t('backpack.hydrationHeavy', {
                kg: (survival.waterStomachLoadL * 1.45).toFixed(1),
              })
            : t('backpack.hydrationSub')
        }
      />
      <VitalRow
        label={t('backpack.stomachFullness')}
        value={survival.stomachFullness}
        displayText={`${Math.round(survival.stomachFullness)}%`}
        barColor={survival.stomachFullness < 22 ? '#d68356' : '#c7a467'}
        subText={`${burnDesc} (${survival.digestionBurnRate.toFixed(2)}×)`}
      />
      <VitalRow
        label={t('backpack.physicalTiredness')}
        value={survival.physicalTiredness}
        displayText={`${Math.round(survival.physicalTiredness)}%`}
        barColor={survival.physicalTiredness > 75 ? '#d98a5b' : '#a49b76'}
        subText={
          survival.physicalTiredness > 70 ? t('backpack.tiredHigh') : t('backpack.tiredSub')
        }
      />

      <div className="pt-2 border-t border-white/10 space-y-1.5 text-xs">
        <div className="flex justify-between gap-2">
          <span className="text-[#9bb09a]">{t('backpack.coreTemp')}</span>
          <span
            data-testid="drawer-body-temp"
            className={`font-mono tabular-nums font-medium text-right ${
              survival.bodyTempC < 35.0
                ? 'text-[#7ac5e0]'
                : survival.bodyTempC < 35.8
                  ? 'text-[#a5d2e3]'
                  : 'text-[#e8efe5]'
            }`}
          >
            {survival.bodyTempC.toFixed(1)}°C · {hypoLabel}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#9bb09a]">{t('backpack.feelsLike')}</span>
          <span className="font-mono tabular-nums text-[#d6e2d4]">
            {survival.feelsLikeC.toFixed(1)}°C
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#9bb09a]">{t('backpack.wetness')}</span>
          <span className="font-mono tabular-nums text-[#d6e2d4]">
            {Math.round(survival.wetness)}%
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#9bb09a]">{t('backpack.shelter')}</span>
          <span className="text-[#d6e2d4] text-right">
            {nearLitFire
              ? t('backpack.shelterFire')
              : shelterLabel
                ? t('backpack.shelterInside', { label: shelterLabel })
                : t('backpack.shelterOutdoor')}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#9bb09a]">{t('backpack.rainGear')}</span>
          <span
            data-testid="drawer-rain-gear"
            className={rainResistance > 0 ? 'text-[#ecc572] font-medium' : 'text-[#8ea48d]'}
          >
            {rainResistance > 0
              ? t('backpack.rainGearWorn', { pct: Math.round(rainResistance * 100) })
              : t('backpack.rainGearNone')}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-[#9bb09a]">{t('backpack.navigationAid')}</span>
          <span className="text-[#d6e2d4]">{getNavigationModeLabel(navMode, lang)}</span>
        </div>
      </div>

      {survival.poisons.length > 0 && (
        <div className="rounded border border-[#b34c3c]/55 bg-[#26120f] p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f09b8c]">
            <AlertTriangle className="w-3.5 h-3.5" />
            {t('backpack.activePoison')}
          </div>
          {survival.poisons.map((p, idx) => (
            <div key={`${p.kind}-${idx}`} className="text-[11px] text-[#e8c1b8]">
              {t('backpack.poisonRemaining', {
                label: getPoisonLabel(p.kind, lang),
                hours: p.remainingHours.toFixed(1),
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
