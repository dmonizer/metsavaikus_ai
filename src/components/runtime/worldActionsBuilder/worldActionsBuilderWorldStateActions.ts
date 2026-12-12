import { getNavigationMode, hasFlashlight } from '../../../game/itemCatalog';
import type { NavigationDifficulty } from '../../../game/navigationCourse';
import type { NavigationCourseConfig } from '../../../game/navigationCourseConfig';
import type { QualityMode } from '../../../game/qualityGovernor';
import { t } from '../../../i18n/i18n';
import { saveSoundscapeSnapshotToStorage } from '../../../world/soundscapeAdapter';
import type { MapPinsState, WorldActions } from '../../worldRuntimeContracts';
import {
  addMapPinToState,
  deleteMapPinFromState,
  renameMapPinInState,
  saveMapPinsState,
  selectActiveMapPinInState,
} from '../mapPinStore';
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
  | 'setCompassBezelBearing'
  | 'paceAction'
  | 'adjustCompassBezelBearing'
  | 'startNavigationCourse'
  | 'stopNavigationCourse'
  | 'setNavigationDifficulty'
  | 'advanceNavigationCourseLeg'
  | 'retryNavigationCourseLeg'
  | 'jumpToNavigationCourseLeg'
  | 'openNavigationDebriefCheck'
  | 'dismissNavigationDebrief'
  | 'getMapPinsState'
  | 'addMapPin'
  | 'renameMapPin'
  | 'deleteMapPin'
  | 'selectMapPin'
  | 'getDebugSnapshot'
  | 'getDebugActions'
> {
  const commitMapPins = (nextState: MapPinsState): MapPinsState => {
    deps.setMapPinsState(nextState);
    saveMapPinsState(deps.worldSeed, nextState);
    deps.hudBridge.setMapPinsState(nextState);
    deps.hudBridge.drawMinimapImmediate(
      deps.getMinimap(),
      deps.getInventory(),
      deps.fogOfWar,
      deps.player.pos.x,
      deps.player.pos.z,
      deps.player.yaw,
      true
    );
    return nextState;
  };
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
    renderFullMap: (
      canvas: HTMLCanvasElement,
      zoom: number,
      panX: number,
      panZ: number,
      extraOpts?: import('../../worldRuntimeContracts').RenderFullMapExtraOptions
    ) => {
      const minimap = deps.getMinimap();
      if (!minimap) return;
      const propsCtx = deps.getPropsCtx();
      const { player } = deps;
      const navMode = getNavigationMode(deps.getInventory());
      const campfires = propsCtx
        ? propsCtx.getCampfires().map((c) => ({ x: c.x, z: c.z, lit: c.lit }))
        : [];
      const tents = propsCtx ? propsCtx.getTents().map((tt) => ({ x: tt.x, z: tt.z })) : [];
      const pinsState = deps.getMapPinsState();
      minimap.drawFullMap(canvas, {
        playerX: player.pos.x,
        playerZ: player.pos.z,
        playerYaw: player.yaw,
        mode: navMode,
        uiStyle: deps.hudBridge.getNavigationUiStyle(),
        declinationDeg: deps.hudBridge.getActiveCompassDeclinationDeg(),
        zoom,
        panX,
        panZ,
        rotationRad: extraOpts?.rotationRad,
        pencilMarks: extraOpts?.pencilMarks,
        pencilLines: extraOpts?.pencilLines,
        pencilDraftLine: extraOpts?.pencilDraftLine,
        courseOverlay: deps.navigationCourseCtrl.getMapOverlay(),
        campfires,
        tents,
        pins: pinsState.pins,
        activePinId: pinsState.activePinId,
        bogLabel: t('fullMap.bogLabel'),
      });
    },
    setCompassBezelBearing: (deg: number) => {
      deps.hudBridge.setCompassBezelBearing(deg);
      deps.hudBridge.drawMinimapImmediate(
        deps.getMinimap(),
        deps.getInventory(),
        deps.fogOfWar,
        deps.player.pos.x,
        deps.player.pos.z,
        deps.player.yaw,
        true
      );
      deps.onPushSurvivalSnapshot();
    },
    paceAction: (action) => {
      deps.player.paceTracker.act(action);
      deps.onPushSurvivalSnapshot();
    },
    adjustCompassBezelBearing: (deltaDeg: number) => {
      deps.hudBridge.adjustCompassBezelBearing(deltaDeg);
      deps.hudBridge.drawMinimapImmediate(
        deps.getMinimap(),
        deps.getInventory(),
        deps.fogOfWar,
        deps.player.pos.x,
        deps.player.pos.z,
        deps.player.yaw,
        true
      );
      deps.onPushSurvivalSnapshot();
    },
    startNavigationCourse: (
      difficulty: NavigationDifficulty,
      config?: Partial<NavigationCourseConfig>
    ) => {
      deps.navigationCourseCtrl.startCourse(difficulty, config);
    },
    stopNavigationCourse: () => {
      deps.navigationCourseCtrl.stopCourse();
    },
    setNavigationDifficulty: (difficulty: NavigationDifficulty) => {
      deps.navigationCourseCtrl.setDifficulty(difficulty);
    },
    advanceNavigationCourseLeg: () => {
      deps.navigationCourseCtrl.advanceLeg();
    },
    retryNavigationCourseLeg: () => {
      deps.navigationCourseCtrl.retryLeg();
    },
    jumpToNavigationCourseLeg: (legIndex: number) => {
      deps.navigationCourseCtrl.jumpToLeg(legIndex);
    },
    openNavigationDebriefCheck: () => {
      deps.navigationCourseCtrl.openDebriefCheck();
    },
    dismissNavigationDebrief: () => {
      deps.navigationCourseCtrl.dismissDebrief();
    },
    getMapPinsState: () => deps.getMapPinsState(),
    addMapPin: (x: number, z: number, label: string, selectForNav = true) =>
      commitMapPins(addMapPinToState(deps.getMapPinsState(), x, z, label, selectForNav)),
    renameMapPin: (id: string, label: string) =>
      commitMapPins(renameMapPinInState(deps.getMapPinsState(), id, label)),
    deleteMapPin: (id: string) =>
      commitMapPins(deleteMapPinFromState(deps.getMapPinsState(), id)),
    selectMapPin: (id: string | null) =>
      commitMapPins(selectActiveMapPinInState(deps.getMapPinsState(), id)),
    getDebugSnapshot: () => deps.debugCtrl.buildDebugSnapshot(),
    getDebugActions: () => deps.debugCtrl.actions,
  };
}
