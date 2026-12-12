import type { DominantHand } from '../../game/strideVeer';
import { clampResolutionScale } from '../../game/gameLogic';
import { parseQualityMode, type QualityMode } from '../../game/qualityGovernor';
import type { GamePhase } from '../worldRuntimeContracts';

export const RESOLUTION_STORAGE_KEY = 'metsavaikus_resolution_scale';
export const QUALITY_STORAGE_KEY = 'metsavaikus_quality_mode';

function readStoredValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storeValue(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function removeStoredValue(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    return;
  }
}

export function getInitialPhase(): GamePhase {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return 'playing';
  }
  return 'title';
}

export function pickRandomWorldSeed(): number {
  return 1000 + Math.floor(Math.random() * 89000);
}

export function getInitialSeed(): number {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('seed');
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed !== 0) return Math.floor(parsed);
    }
  }
  return pickRandomWorldSeed();
}

export function getInitialResolutionScale(): number | null {
  if (typeof window === 'undefined') return null;
  const raw = readStoredValue(RESOLUTION_STORAGE_KEY);
  if (!raw || raw === 'auto') return null;
  const parsed = Number(raw);
  if (Number.isFinite(parsed)) return clampResolutionScale(parsed);
  return null;
}

export function getInitialQualityMode(): QualityMode {
  if (typeof window === 'undefined') return 'auto';
  const params = new URLSearchParams(window.location.search);
  const paramQuality = params.get('quality');
  if (paramQuality !== null) return parseQualityMode(paramQuality);
  return parseQualityMode(readStoredValue(QUALITY_STORAGE_KEY));
}

export function persistResolutionScale(scale: number): void {
  storeValue(RESOLUTION_STORAGE_KEY, scale.toFixed(2));
}

export function clearPersistedResolutionScale(): void {
  removeStoredValue(RESOLUTION_STORAGE_KEY);
}

export function persistQualityMode(mode: QualityMode): void {
  storeValue(QUALITY_STORAGE_KEY, mode === 'auto' ? 'auto' : String(mode));
}

export function getStoredDominantHand(): DominantHand {
  const value = readStoredValue('metsavaikus_dominant_hand');
  return value === 'left' || value === 'off' ? value : 'right';
}

export function storeDominantHand(hand: DominantHand): void {
  storeValue('metsavaikus_dominant_hand', hand);
}
