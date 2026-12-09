import React, { useState } from 'react';
import { Moon, X, AlertTriangle, Tent } from 'lucide-react';
import type { InventoryState } from '../game/itemCatalog';
import { GAMEPAD_BUTTONS, TENT_SIT_BUTTON, TENT_SLEEP_BUTTON } from '../game/gamepadInput';
import {
  formatGameHour,
  PlayerSurvivalState,
  previewSleepOutcome,
} from '../game/survivalEngine';
import type { SleepSpotInfo } from '../world/architectureAndProps';
import { useLanguage } from '../i18n/i18n';
import { HoldActionButton } from './HoldActionButton';
import { LanguageSwitcher } from './LanguageSwitcher';

interface SleepModalProps {
  spot: SleepSpotInfo;
  controllerConnected: boolean;
  survival: PlayerSurvivalState;
  inventory: InventoryState;
  hourOfDay: number;
  weather: 'clear' | 'mist' | 'rain' | 'storm';
  windStrength: number;
  nearLitCampfireFactor: number;
  onConfirmSleep: (hours: number) => void;
  onSitInTent?: (spot: SleepSpotInfo) => void;
  onClose: () => void;
}

export const SleepModal: React.FC<SleepModalProps> = ({
  spot,
  controllerConnected,
  survival,
  inventory,
  hourOfDay,
  weather,
  windStrength,
  nearLitCampfireFactor,
  onConfirmSleep,
  onSitInTent,
  onClose,
}) => {
  const { t } = useLanguage();
  const isTent = spot.kind === 'tent';
  const [hours, setHours] = useState<number>(6);
  const preview = previewSleepOutcome(
    survival,
    inventory,
    hours,
    hourOfDay,
    weather,
    windStrength,
    spot.shelter,
    nearLitCampfireFactor
  );

  const hourLabel =
    hours === 1
      ? t('sleepModal.hourSingular', { n: hours })
      : t('sleepModal.hourPlural', { n: hours });

  return (
    <div
      data-testid="sleep-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('sleepModal.ariaLabel')}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#070b09]/78 p-5"
    >
      <div className="w-full max-w-md bg-[#0f1612] border border-white/12 rounded-lg p-6 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-[#9eb59c]">
              <Moon className="w-3.5 h-3.5 text-[#d9c48c]" />
              {spot.kind === 'bed'
                ? t('sleepModal.shelteredBed')
                : spot.kind === 'tent'
                  ? t('sleepModal.tentShelter')
                  : spot.kind === 'sleeping_bag'
                    ? t('sleepModal.sleepingBagRest')
                    : t('sleepModal.campfireRest')}
            </div>
            <h2 className="font-display text-2xl text-[#ecf3e8] mt-0.5">{spot.label}</h2>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <HoldActionButton
              holdMs={0}
              onAction={onClose}
              kbShortcut="Esc"
              gamepadAction="menuBack"
              aria-label={t('sleepModal.closeAria')}
              className="h-8 px-2 flex items-center justify-center gap-1.5 rounded bg-[#17221b] hover:bg-[#223127] border border-white/10 text-[#c9d7c8] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </HoldActionButton>
          </div>
        </div>

        {/* Hours Slider */}
        <div className="mt-5 rounded border border-white/10 bg-[#0b110d] p-4">
          <div className="flex items-baseline justify-between mb-2">
            <label
              htmlFor="sleep-hours-slider"
              className="text-xs uppercase tracking-wider text-[#a5b9a4]"
            >
              {t('sleepModal.duration')}
            </label>
            <span
              data-testid="sleep-hours-readout"
              className="font-mono tabular-nums text-sm font-semibold text-[#f1e4c4]"
            >
              {hourLabel} ({formatGameHour(preview.startHour)} → {formatGameHour(preview.wakeHour)})
            </span>
          </div>
          <input
            id="sleep-hours-slider"
            data-testid="sleep-hours-slider"
            data-gamepad-duration={isTent || undefined}
            type="range"
            min={1}
            max={10}
            step={1}
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="w-full h-1.5 rounded-lg appearance-none bg-[#233328] accent-[#8fc092] cursor-pointer"
          />
          {isTent && controllerConnected && (
            <p className="mt-2 text-[11px] text-[#a5b9a4]">{t('sleepModal.controllerDuration')}</p>
          )}
          <div className="mt-1.5 flex justify-between text-[10px] font-mono tabular-nums text-[#859a84]">
            <span>{t('sleepModal.nap')}</span>
            <span>{t('sleepModal.rest')}</span>
            <span>{t('sleepModal.fullNight')}</span>
          </div>
        </div>

        {/* Projected Outcome */}
        <div className="mt-4 space-y-1.5 text-xs font-mono tabular-nums">
          <div className="flex justify-between gap-2">
            <span className="text-[#98ad97] font-sans">{t('sleepModal.projectedEnergy')}</span>
            <span className="text-[#eaf2e8] text-right">
              {preview.startEnergy}% → <strong>{preview.projectedEnergy}%</strong>
              {preview.energyCap < 100 && (
                <span className="text-[#dfb46e]">
                  {' '}
                  {t('sleepModal.cappedAt', { cap: preview.energyCap })}
                </span>
              )}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#98ad97] font-sans">{t('sleepModal.stomachHydration')}</span>
            <span className="text-[#d6e2d4] text-right">
              {t('sleepModal.fillHyd', {
                fill: preview.projectedFullness,
                hyd: preview.projectedHydration,
              })}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#98ad97] font-sans">{t('sleepModal.conditions')}</span>
            <span className="text-[#d6e2d4] text-right">
              {t('sleepModal.feelsCore', {
                feels: preview.avgFeelsLikeC.toFixed(1),
                core: preview.projectedBodyTempC.toFixed(1),
              })}
            </span>
          </div>
          {spot.shelter === 'tent' && (
            <div
              data-testid="sleep-tent-waterproof-note"
              className="text-[11px] font-sans text-[#9bc79e] pt-1"
            >
              {t('sleepModal.tentWaterproofNote')}
            </div>
          )}
          {preview.hasSleepingBag && (
            <div
              data-testid="sleep-bag-active-note"
              className="text-[11px] font-sans text-[#dfb889] pt-0.5"
            >
              {t('sleepModal.sleepingBagActive', {
                temp: preview.sleepGearWarmthBonusC.toFixed(1),
              })}
            </div>
          )}
        </div>

        {preview.warnings.length > 0 && (
          <div className="mt-4 rounded border border-[#b88642]/45 bg-[#211a10] p-3 space-y-1">
            {preview.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2 text-xs text-[#ebd1a0]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#e0a853]" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
          <HoldActionButton
            holdMs={0}
            onAction={onClose}
            kbShortcut="Esc"
            gamepadAction="menuBack"
            className="px-4 py-2 text-xs font-medium uppercase tracking-wider rounded bg-transparent hover:bg-white/5 text-[#a9baa8] border border-white/12 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {t('sleepModal.cancel')}
          </HoldActionButton>
          {isTent && onSitInTent && (
            <HoldActionButton
              holdMs={0}
              data-testid="sit-in-tent-btn"
              data-gamepad-shortcut={TENT_SIT_BUTTON}
              gamepadShortcut={GAMEPAD_BUTTONS[TENT_SIT_BUTTON]}
              onAction={() => onSitInTent(spot)}
              className="px-4 py-2 text-xs font-semibold uppercase tracking-wider rounded bg-[#233a40] hover:bg-[#2d4c54] text-[#e8f5f7] border border-[#6ca3b0]/55 flex items-center gap-1.5 cursor-pointer"
            >
              <Tent className="w-3.5 h-3.5" />
              {t('sleepModal.sitInsideBtn')}
            </HoldActionButton>
          )}
          <HoldActionButton
            holdMs={0}
            data-testid="confirm-sleep-btn"
            data-gamepad-shortcut={isTent ? TENT_SLEEP_BUTTON : undefined}
            gamepadShortcut={isTent ? GAMEPAD_BUTTONS[TENT_SLEEP_BUTTON] : undefined}
            onAction={() => onConfirmSleep(hours)}
            className="px-5 py-2 text-xs font-semibold uppercase tracking-wider rounded bg-[#3b5a42] hover:bg-[#4b7254] text-[#f4f7f2] border border-[#72997a] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {t('sleepModal.sleepBtn', { hours })}
          </HoldActionButton>
        </div>
      </div>
    </div>
  );
};
