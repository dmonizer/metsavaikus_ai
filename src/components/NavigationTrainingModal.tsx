import { getStoredDominantHand, storeDominantHand } from './app/appSettings';
import type { DominantHand } from '../game/strideVeer';
import React, { useEffect, useState } from 'react';
import { Compass, Flag, Map as MapIcon, X } from 'lucide-react';
import type { NavigationDifficulty } from '../game/navigationCourse';
import {
  COURSE_MAX_DISTANCE_BOUNDS,
  COURSE_POINT_COUNT_BOUNDS,
  DEFAULT_NAVIGATION_COURSE_CONFIG,
  NAVIGATION_COURSE_PRESETS,
  normalizeCourseConfig,
  type NavigationCourseConfig,
} from '../game/navigationCourseConfig';
import { useLanguage } from '../i18n/i18n';
import { HoldActionButton } from './HoldActionButton';

interface NavigationTrainingModalProps {
  loadingDisabled: boolean;
  onStart: (difficulty: NavigationDifficulty, config: NavigationCourseConfig) => void;
  onClose: () => void;
}

const DIFFICULTIES: ReadonlyArray<{
  id: NavigationDifficulty;
  titleKey: 'title.navTraining.diffEasy' | 'title.navTraining.diffEasyPlus' | 'title.navTraining.diffManual';
  descKey:
    | 'title.navTraining.diffEasyDesc'
    | 'title.navTraining.diffEasyPlusDesc'
    | 'title.navTraining.diffManualDesc';
}> = [
  {
    id: 'easy',
    titleKey: 'title.navTraining.diffEasy',
    descKey: 'title.navTraining.diffEasyDesc',
  },
  {
    id: 'easy_plus',
    titleKey: 'title.navTraining.diffEasyPlus',
    descKey: 'title.navTraining.diffEasyPlusDesc',
  },
  {
    id: 'manual',
    titleKey: 'title.navTraining.diffManual',
    descKey: 'title.navTraining.diffManualDesc',
  },
];

function formatDistanceValue(meters: number): string {
  if (meters >= 1000) {
    const km = meters / 1000;
    return Number.isInteger(km) ? `${km} km` : `${km.toFixed(2)} km`;
  }
  return `${meters} m`;
}

export const NavigationTrainingModal: React.FC<NavigationTrainingModalProps> = ({
  loadingDisabled,
  onStart,
  onClose,
}) => {
  const { t } = useLanguage();
  const [hand, setHand] = useState<DominantHand>(() => getStoredDominantHand() === 'left' ? 'left' : 'right');
  const [difficulty, setDifficulty] = useState<NavigationDifficulty>('easy');
  const [config, setConfig] = useState<NavigationCourseConfig>(() => ({
    ...DEFAULT_NAVIGATION_COURSE_CONFIG,
  }));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const applyPreset = (preset: NavigationCourseConfig): void => {
    setConfig({ ...preset });
  };

  const patchCustomConfig = (patch: Partial<NavigationCourseConfig>): void => {
    setConfig((prev) =>
      normalizeCourseConfig({
        ...prev,
        ...patch,
        presetId: 'custom',
      })
    );
  };

  return (
    <div
      data-testid="nav-training-modal"
      role="dialog"
      aria-modal="true"
      aria-label={t('navSetup.title')}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060a08]/78 px-4 py-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-[#0d1510]/96 border border-[#7ea885]/35 shadow-[0_24px_70px_rgba(0,0,0,0.72)] p-6 text-[#e8f0e6] space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Compass className="w-5 h-5 text-[#ea68b6]" />
              <h2 className="text-lg font-semibold tracking-tight text-[#f2f7f0]">
                {t('navSetup.title')}
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#9eb29d] leading-relaxed">
              {t('navSetup.subtitle')}
            </p>
          </div>
          <button
            type="button"
            data-testid="nav-setup-close-btn"
            onClick={onClose}
            aria-label={t('navSetup.back')}
            className="p-1.5 rounded-md bg-[#16201a] hover:bg-[#223027] border border-white/10 text-[#c9d8c8] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="flex justify-between gap-3 text-sm">
          {t('navTraining.handQuestion')}
          <select data-testid="nav-training-hand" value={hand} className="bg-[#16201a] rounded p-1"
            onChange={(e) => {
              const next = e.target.value as DominantHand;
              setHand(next);
              storeDominantHand(next);
            }}>
            {(['right', 'left'] as const).map((value) =>
              <option key={value} value={value}>{t(`navTraining.hand.${value}`)}</option>)}
          </select>
        </label>
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#9ec79f] flex items-center gap-1.5">
            <MapIcon className="w-3.5 h-3.5" />
            <span>{t('navSetup.difficultyLabel')}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {DIFFICULTIES.map((diff) => {
              const selected = difficulty === diff.id;
              return (
                <button
                  key={diff.id}
                  type="button"
                  data-testid={`nav-setup-diff-${diff.id}`}
                  onClick={() => setDifficulty(diff.id)}
                  className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#213829] border-[#78b083]/75 text-[#f2f8f1]'
                      : 'bg-[#111a14] hover:bg-[#17231b] border-white/10 text-[#c5d5c4]'
                  }`}
                >
                  <div className="font-semibold text-xs text-[#f4eed8]">
                    {t(diff.titleKey)}
                  </div>
                  <div className="mt-1 text-[11px] text-[#9eb39d] leading-snug">
                    {t(diff.descKey)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-[#b8cbb7]">{t('pace.calibrationBrief')}</p>
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#f2a6d4] flex items-center gap-1.5">
              <Flag className="w-3.5 h-3.5" />
              <span>{t('navSetup.guidelinesLabel')}</span>
            </div>
            {config.presetId === 'custom' && (
              <span className="px-2 py-0.5 rounded bg-[#233229] border border-[#729e7a]/40 text-[10px] font-mono text-[#cfe5cf]">
                {t('navSetup.customBadge')}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {NAVIGATION_COURSE_PRESETS.map((preset) => {
              const selected = config.presetId === preset.presetId;
              return (
                <button
                  key={preset.presetId}
                  type="button"
                  data-testid={`nav-setup-preset-${preset.presetId}`}
                  onClick={() => applyPreset(preset)}
                  className={`text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#361d2d] border-[#ea68b6]/70 text-[#fbeff6]'
                      : 'bg-[#111a14] hover:bg-[#17231b] border-white/10 text-[#c5d5c4]'
                  }`}
                >
                  <div className="font-semibold text-xs text-[#ffe2f3]">
                    {t(preset.labelKey)}
                  </div>
                  <div className="mt-1 text-[11px] text-[#a7b9a7] leading-snug">
                    {t(preset.descKey)}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="rounded-lg bg-[#101813] border border-white/10 p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#b8cbb7]">{t('navSetup.pointsCountLabel')}</span>
                  <span
                    data-testid="nav-setup-points-value"
                    className="font-mono font-semibold text-[#f3ebd1]"
                  >
                    {config.pointCount}
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="nav-setup-points-slider"
                  min={COURSE_POINT_COUNT_BOUNDS.min}
                  max={COURSE_POINT_COUNT_BOUNDS.max}
                  step={1}
                  value={config.pointCount}
                  onChange={(e) => patchCustomConfig({ pointCount: Number(e.target.value) })}
                  className="w-full accent-[#72a87d] cursor-pointer"
                />
              </label>

              <label className="block space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#b8cbb7]">{t('navSetup.maxDistLabel')}</span>
                  <span
                    data-testid="nav-setup-distance-value"
                    className="font-mono font-semibold text-[#f3ebd1]"
                  >
                    {formatDistanceValue(config.maxLegDistanceM)}
                  </span>
                </div>
                <input
                  type="range"
                  data-testid="nav-setup-distance-slider"
                  min={COURSE_MAX_DISTANCE_BOUNDS.min}
                  max={COURSE_MAX_DISTANCE_BOUNDS.max}
                  step={COURSE_MAX_DISTANCE_BOUNDS.step}
                  value={config.maxLegDistanceM}
                  onChange={(e) => patchCustomConfig({ maxLegDistanceM: Number(e.target.value) })}
                  className="w-full accent-[#ea68b6] cursor-pointer"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-white/8 text-[11.5px] text-[#bed0bd]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="nav-setup-decoys-toggle"
                  checked={config.includeDecoys}
                  onChange={(e) => patchCustomConfig({ includeDecoys: e.target.checked })}
                  className="accent-[#ea68b6] cursor-pointer"
                />
                <span>{t('navSetup.includeDecoys')}</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="nav-setup-resection-toggle"
                  checked={config.includeResectionFinish}
                  onChange={(e) =>
                    patchCustomConfig({ includeResectionFinish: e.target.checked })
                  }
                  className="accent-[#6cb8ce] cursor-pointer"
                />
                <span>{t('navSetup.includeResection')}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
          <div className="text-[11px] text-[#94a893]">{t('navSetup.kitNote')}</div>
          <div className="flex items-center gap-2.5">
            <HoldActionButton
              holdMs={0}
              data-testid="nav-setup-back-btn"
              onAction={onClose}
              className="px-4 py-2 rounded-md border border-white/18 bg-[#18231c] hover:bg-[#233228] text-xs font-medium text-[#d4e0d3] cursor-pointer"
            >
              {t('navSetup.back')}
            </HoldActionButton>
            <HoldActionButton
              holdMs={0}
              data-testid="start-nav-training-btn"
              disabled={loadingDisabled}
              onAction={() => { storeDominantHand(hand); onStart(difficulty, config); }}
              className="px-5 py-2 rounded-md bg-[#2f5238] hover:bg-[#3b6646] disabled:opacity-50 disabled:cursor-wait border border-[#78a882]/65 text-xs font-semibold tracking-wide uppercase text-[#f3faf2] cursor-pointer"
            >
              {t('navSetup.start')}
            </HoldActionButton>
          </div>
        </div>
      </div>
    </div>
  );
};
