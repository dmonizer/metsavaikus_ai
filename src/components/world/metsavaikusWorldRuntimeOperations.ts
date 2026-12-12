import { formatGameHour, refreshInventoryBurden } from '../../game/survivalEngine';
import { subscribeLanguage, t } from '../../i18n/i18n';
import { getEntryName } from '../runtime/interactionController';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import { COLLAPSE_DURATION_SEC } from './metsavaikusWorldRuntime';

export function setFlashlightState(runtime: WorldRuntime, on: boolean): void {
  runtime.flashlightOn = on;
  runtime.flashlight.intensity = on ? 3.5 : 0;
}

export function syncVitalHudDom(runtime: WorldRuntime): void {
  runtime.hudBridge.syncVitalHudDom(
    runtime.survival,
    runtime.inventory,
    runtime.lastNearFire,
    runtime.player.lastIsSwimming
  );
}

export function pushSurvivalSnapshot(runtime: WorldRuntime): void {
  runtime.callbacksRef.current.onSurvivalSnapshot(
    runtime.hudBridge.buildSurvivalSnapshot({
      survival: runtime.survival,
      inventory: runtime.inventory,
      fogOfWar: runtime.fogOfWar,
      playerX: runtime.player.pos.x,
      playerZ: runtime.player.pos.z,
      playerYaw: runtime.player.yaw,
      pace: runtime.player.paceTracker.getSnapshot(),
      hourOfDay: runtime.weatherSky.timeOfDay,
      weather: runtime.weatherSky.currentWeather,
      windStrength: runtime.lastWindStrength,
      shelterLabel: runtime.lastShelterLabel,
      nearLitCampfireFactor: runtime.lastNearFire,
      seatedInTent: runtime.player.seatedTent !== null,
      isSwimming: runtime.player.lastIsSwimming,
      waterDepthM: runtime.player.lastWaterDepthM,
      sleepProgress: runtime.sleepSession
        ? {
            elapsedHours: runtime.sleepSession.elapsedHours,
            totalHours: runtime.sleepSession.totalHours,
            spotLabel: runtime.sleepSession.spot.label,
          }
        : null,
      collapseProgress: Math.min(1, runtime.collapseTimer / COLLAPSE_DURATION_SEC),
    })
  );
}

export function syncHudAndSnapshot(runtime: WorldRuntime): void {
  syncVitalHudDom(runtime);
  pushSurvivalSnapshot(runtime);
}

export function finishInventoryChange(runtime: WorldRuntime, beforePublish?: () => void): void {
  refreshInventoryBurden(
    runtime.survival,
    runtime.inventory,
    runtime.debugCtrl.weightThresholds
  );
  beforePublish?.();
  syncVitalHudDom(runtime);
  pushSurvivalSnapshot(runtime);
}

export function rejectIfSwimming(runtime: WorldRuntime): boolean {
  if (!runtime.player.lastIsSwimming) return false;
  runtime.callbacksRef.current.onToast(t('toast.cannotUsePackSwimming'));
  return true;
}

export function restoreGameFocus(runtime: WorldRuntime): void {
  if (
    runtime.phaseRef.current === 'playing' &&
    !runtime.uiModalOpen &&
    !runtime.diagnosticsOpen &&
    !runtime.debugPanelOpen
  ) {
    runtime.renderer.domElement.focus({ preventScroll: true });
  }
}

export function beginCollapse(runtime: WorldRuntime): void {
  if (runtime.debugCtrl.godMode) {
    runtime.survival.deathCause = null;
    runtime.survival.deathFactors = [];
    return;
  }
  if (runtime.phaseRef.current === 'collapsing' || runtime.phaseRef.current === 'collapsed') {
    return;
  }
  if (document.pointerLockElement) document.exitPointerLock?.();
  runtime.player.resetForRestart(true);
  runtime.uiModalOpen = false;
  runtime.sleepSession = null;
  runtime.collapseTimer = 0;
  runtime.collapseStartMs = performance.now();
  runtime.collapseStartPitch = runtime.player.pitch;
  runtime.collapseStartEye = runtime.player.currentEye;
  if (runtime.flashlightOn) {
    setFlashlightState(runtime, false);
  }
  runtime.phaseRef.current = 'collapsing';
  runtime.callbacksRef.current.onPhaseChange('collapsing');
  pushSurvivalSnapshot(runtime);
}

export function finishSleep(runtime: WorldRuntime, early: boolean): void {
  if (!runtime.sleepSession) return;
  const doneHrs = runtime.sleepSession.elapsedHours;
  runtime.sleepSession = null;
  runtime.callbacksRef.current.onPhaseChange('playing');
  const wakeStr = formatGameHour(runtime.weatherSky.timeOfDay);
  runtime.callbacksRef.current.onToast(
    early
      ? t('toast.wokeEarly', {
          time: wakeStr,
          hours: doneHrs.toFixed(1),
          energy: Math.round(runtime.survival.energy),
        })
      : t('toast.wokeNormal', {
          time: wakeStr,
          hours: doneHrs.toFixed(0),
          energy: Math.round(runtime.survival.energy),
        })
  );
  syncHudAndSnapshot(runtime);
}

export function subscribeWorldLanguageChanges(runtime: WorldRuntime): () => void {
  return subscribeLanguage(() => {
    if (runtime.disposed || runtime.cleanedUp) return;
    runtime.interaction.lastPromptKey = '';
    runtime.hudBridge.invalidateConditions();
    runtime.hudTimer = 1;
    runtime.hudBridge.syncBiomeAndWeatherLabels(
      runtime.player.pos.x,
      runtime.player.pos.z,
      runtime.weatherSky.timeOfDay,
      runtime.weatherSky.currentWeather
    );
    syncVitalHudDom(runtime);
    runtime.interaction.updateInteractionHover();
    if (runtime.player.carrying) {
      runtime.callbacksRef.current.onCarryChange(
        t('hud.carrying', { name: getEntryName(runtime.player.carrying) })
      );
    }
    pushSurvivalSnapshot(runtime);
  });
}
