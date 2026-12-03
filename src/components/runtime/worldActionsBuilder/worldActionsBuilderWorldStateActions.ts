import { getNavigationMode, hasFlashlight } from '../../../game/itemCatalog';
import type { QualityMode } from '../../../game/qualityGovernor';
import { t } from '../../../i18n/i18n';
import { saveSoundscapeSnapshotToStorage } from '../../../world/soundscapeAdapter';
import type { WorldActions } from '../../worldRuntimeContracts';
import type { WorldActionsBuilderDeps } from './worldActionsBuilderTypes';

export function buildWorldStateActions(
  deps: WorldActionsBuilderDeps
): Pick<
  WorldActions,
  | 'cycleWeather'
  | 'advanceTime'
  | 'toggleFlashlight'
  | 'toggleMute'
  | 'setResolutionScale'
  | 'setQualityMode'
  | 'setUiModalOpen'
  | 'setDiagnosticsOpen'
  | 'setDebugPanelOpen'
  | 'getSoundscapeDiagnostics'
  | 'triggerSoundscapeEvent'
  | 'auditionSoundscapeSound'
  | 'stopSoundscapeAudition'
  | 'resetSoundscapeQuotas'
  | 'setSoundscapeBusVolume'
  | 'setSoundscapeBusMuted'
  | 'setSoundscapeMusicEnabled'
  | 'setSoundscapeMusicVolume'
  | 'pauseSoundscapeVoice'
  | 'resumeSoundscapeVoice'
  | 'stopSoundscapeVoice'
  | 'reloadSoundscapeConfigJson'
  | 'getSoundscapeConfigJson'
  | 'renderFullMap'
  | 'getDebugSnapshot'
  | 'getDebugActions'
> {
  return {
    cycleWeather: () => {
      const w = deps.weatherSky.cycleWeather();
      deps.onSetObservedWeather(w);
      deps.perfLogger.recordEvent(`keyWeather->${w}`, performance.now());
      deps.debugCtrl.pushDebugEvent('game', 'weather.cycle', `Weather -> ${w}`);
      deps.getCallbacks().onToast(t('toast.weatherChanged', { weather: t(`weather.${w}`) }));
      deps.onPushSurvivalSnapshot();
    },
    advanceTime: () => {
      deps.weatherSky.advanceTime(2);
      deps.perfLogger.recordEvent(
        `keyTime->${deps.weatherSky.timeOfDay.toFixed(1)}h`,
        performance.now()
      );
      deps.getCallbacks().onToast(t('toast.timeAdvanced'));
      deps.onPushSurvivalSnapshot();
    },
    toggleFlashlight: () => {
      if (!deps.getFlashlightOn() && deps.onRejectIfSwimming()) return;
      const inventory = deps.getInventory();
      if (!hasFlashlight(inventory)) {
        deps.getCallbacks().onToast(t('toast.noFlashlight'));
        return;
      }
      if (!deps.getFlashlightOn() && inventory.flashlightBattery <= 0.5) {
        deps.getCallbacks().onToast(t('toast.batteryDead'));
        return;
      }
      const nextOn = !deps.getFlashlightOn();
      deps.setFlashlight(nextOn);
      deps.perfLogger.recordEvent(`flashlight->${nextOn ? 'on' : 'off'}`, performance.now());
      deps.sound.playImpact(0.3);
    },
    toggleMute: () => deps.toggleMuteState(),
    setResolutionScale: (scale: number | null) => {
      deps.qualityCtrl.setResolutionScale(scale, deps.renderer, deps.weatherSky);
    },
    setQualityMode: (mode: QualityMode) => {
      const prevMode = deps.qualityCtrl.governor.getMode();
      const transition = deps.qualityCtrl.governor.setMode(mode);
      const profile = deps.qualityCtrl.governor.getProfile();
      if (transition || prevMode !== mode) {
        deps.qualityCtrl.applyQualityProfileToScene(
          profile,
          deps.renderer,
          deps.weatherSky,
          deps.getRefreshQualitySceneNow(),
          true
        );
        deps.perfLogger.recordEvent(`qualityMode->${mode}(${profile.name})`, performance.now());
      }
    },
    setUiModalOpen: (open: boolean) => {
      const wasOpen = deps.getUiModalOpen();
      deps.setUiModalOpen(open);
      if (open) {
        deps.player.resetIdleMotionFlags();
        deps.setMouseDragging(false);
        if (document.pointerLockElement) document.exitPointerLock?.();
        deps.onPushSurvivalSnapshot();
      } else if (wasOpen) {
        deps.onRestoreGameFocus();
      }
    },
    setDiagnosticsOpen: (open: boolean) => {
      const wasOpen = deps.getDiagnosticsOpen();
      deps.setDiagnosticsOpen(open);
      if (open) {
        if (document.pointerLockElement) document.exitPointerLock?.();
        deps.setMouseDragging(false);
      } else if (wasOpen) {
        deps.onRestoreGameFocus();
      }
    },
    setDebugPanelOpen: (open: boolean) => {
      const wasOpen = deps.getDebugPanelOpen();
      deps.setDebugPanelOpen(open);
      if (open) {
        if (document.pointerLockElement) document.exitPointerLock?.();
        deps.setMouseDragging(false);
      } else if (wasOpen) {
        deps.onRestoreGameFocus();
      }
    },
    getSoundscapeDiagnostics: () => deps.soundscape.engine.getDiagnosticsSnapshot(),
    triggerSoundscapeEvent: (type: string, intensity = 1) => {
      deps.sound.init();
      deps.sound.resume();
      const { player } = deps;
      deps.soundscape.engine.emitEvent({
        type,
        origin: 'player',
        simulationTimestamp: deps.getSimClockMs(),
        position: { x: player.pos.x, y: player.pos.y + 1.2, z: player.pos.z },
        intensity,
        payload: { material: 'wood', source: 'diagnostics' },
      });
    },
    auditionSoundscapeSound: (soundId: string) => {
      deps.sound.init();
      deps.sound.resume();
      return deps.soundscape.engine.auditionSound(soundId);
    },
    stopSoundscapeAudition: () => deps.soundscape.engine.stopAuditionSounds(),
    resetSoundscapeQuotas: () => {
      deps.soundscape.engine.resetQuotasAndCooldowns();
      saveSoundscapeSnapshotToStorage(deps.worldSeed, deps.soundscape.engine);
    },
    setSoundscapeBusVolume: (busId: string, vol: number) => {
      deps.soundscape.engine.setBusVolume(busId, vol);
    },
    setSoundscapeBusMuted: (busId: string, muted: boolean) => {
      deps.soundscape.engine.setBusMuted(busId, muted);
    },
    setSoundscapeMusicEnabled: (enabled: boolean) => {
      deps.soundscape.engine.setMusicEnabled(enabled);
    },
    setSoundscapeMusicVolume: (vol: number) => {
      deps.soundscape.engine.setMusicVolume(vol);
    },
    pauseSoundscapeVoice: (instanceId: string) => deps.soundscape.engine.pauseVoice(instanceId),
    resumeSoundscapeVoice: (instanceId: string) => deps.soundscape.engine.resumeVoice(instanceId),
    stopSoundscapeVoice: (instanceId: string) => deps.soundscape.engine.stopVoice(instanceId),
    reloadSoundscapeConfigJson: (json: string) => deps.soundscape.engine.reloadConfigFromJson(json),
    getSoundscapeConfigJson: () => JSON.stringify(deps.soundscape.engine.getRawConfig(), null, 2),
    renderFullMap: (canvas: HTMLCanvasElement, zoom: number, panX: number, panZ: number) => {
      const minimap = deps.getMinimap();
      if (!minimap) return;
      const propsCtx = deps.getPropsCtx();
      const { player } = deps;
      const navMode = getNavigationMode(deps.getInventory());
      const campfires = propsCtx
        ? propsCtx.getCampfires().map((c) => ({ x: c.x, z: c.z, lit: c.lit }))
        : [];
      const tents = propsCtx ? propsCtx.getTents().map((tt) => ({ x: tt.x, z: tt.z })) : [];
      minimap.drawFullMap(canvas, {
        playerX: player.pos.x,
        playerZ: player.pos.z,
        playerYaw: player.yaw,
        mode: navMode,
        zoom,
        panX,
        panZ,
        campfires,
        tents,
        bogLabel: t('fullMap.bogLabel'),
      });
    },
    getDebugSnapshot: () => deps.debugCtrl.buildDebugSnapshot(),
    getDebugActions: () => deps.debugCtrl.actions,
  };
}
