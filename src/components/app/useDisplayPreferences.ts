import { useCallback, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { clampResolutionScale, formatResolutionSummary } from '../../game/gameLogic';
import {
  getQualityProfile,
  parseQualityMode,
  type QualityMode,
  type QualityTier,
  type QualityTierName,
} from '../../game/qualityGovernor';
import type { WorldActions } from '../worldRuntimeContracts';
import {
  clearPersistedResolutionScale,
  getInitialQualityMode,
  getInitialResolutionScale,
  persistQualityMode,
  persistResolutionScale,
} from './appSettings';

export interface ActiveQualityInfo {
  mode: QualityMode;
  tier: QualityTier;
  tierName: QualityTierName;
  maxRenderDist: number;
}

export interface DisplayMetrics {
  autoDpr: number;
  viewportW: number;
  viewportH: number;
}

export interface DisplayPreferences {
  resolutionScale: number | null;
  qualityMode: QualityMode;
  activeQuality: ActiveQualityInfo;
  isManualScale: boolean;
  effectiveResolutionScale: number;
  resolutionSummary: string;
  setActiveQuality: Dispatch<SetStateAction<ActiveQualityInfo>>;
  setDisplayMetrics: Dispatch<SetStateAction<DisplayMetrics>>;
  handleResolutionSliderChange: (nextScale: number) => void;
  handleResolutionAutoReset: () => void;
  handleQualityModeChange: (rawValue: string) => void;
}

export function useDisplayPreferences(
  actionsRef: RefObject<WorldActions | null>
): DisplayPreferences {
  const [resolutionScale, setResolutionScale] = useState<number | null>(getInitialResolutionScale);
  const [qualityMode, setQualityMode] = useState<QualityMode>(getInitialQualityMode);
  const [activeQuality, setActiveQuality] = useState<ActiveQualityInfo>(() => {
    const initialMode = getInitialQualityMode();
    const initialTier: QualityTier = initialMode === 'auto' ? 2 : initialMode;
    const profile = getQualityProfile(initialTier);
    return {
      mode: initialMode,
      tier: initialTier,
      tierName: profile.name,
      maxRenderDist: profile.maxRenderDist,
    };
  });
  const [displayMetrics, setDisplayMetrics] = useState<DisplayMetrics>(() => ({
    autoDpr: 1,
    viewportW: typeof window !== 'undefined' ? window.innerWidth : 1440,
    viewportH: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));

  const handleResolutionSliderChange = useCallback((nextScale: number) => {
    const clamped = clampResolutionScale(nextScale);
    setResolutionScale(clamped);
    persistResolutionScale(clamped);
  }, []);

  const handleResolutionAutoReset = useCallback(() => {
    setResolutionScale(null);
    clearPersistedResolutionScale();
  }, []);

  const handleQualityModeChange = useCallback(
    (rawValue: string) => {
      const nextMode = parseQualityMode(rawValue);
      setQualityMode(nextMode);
      actionsRef.current?.setQualityMode(nextMode);
      persistQualityMode(nextMode);
    },
    [actionsRef]
  );

  const isManualScale = resolutionScale !== null;
  const effectiveResolutionScale =
    resolutionScale !== null ? resolutionScale : clampResolutionScale(displayMetrics.autoDpr);
  const displayResolutionScale =
    resolutionScale !== null ? resolutionScale : displayMetrics.autoDpr;
  const resolutionSummary = formatResolutionSummary(
    displayMetrics.viewportW,
    displayMetrics.viewportH,
    displayResolutionScale,
    resolutionScale === null
  );

  return {
    resolutionScale,
    qualityMode,
    activeQuality,
    isManualScale,
    effectiveResolutionScale,
    resolutionSummary,
    setActiveQuality,
    setDisplayMetrics,
    handleResolutionSliderChange,
    handleResolutionAutoReset,
    handleQualityModeChange,
  };
}
