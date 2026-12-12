import { createWaterSimulation } from '../../world/waterSimulation';
import { createWaterSimulationDebugOverlay } from '../../world/waterSimulationDebug';
import { StreamBaseFlowField } from '../../world/waterFlow';
import { DebugController, type MetsavaikusDebugApi } from '../runtime/debugController';
import { InteractionController } from '../runtime/interactionController';
import { loadMapPinsState } from '../runtime/mapPinStore';
import { NavigationCourseController } from '../runtime/navigationCourseController';
import { PlayerController } from '../runtime/playerController';
import { buildWorldActions } from '../runtime/worldActionsBuilder';
import {
  beginCollapse,
  finishInventoryChange,
  finishSleep,
  pushSurvivalSnapshot,
  rejectIfSwimming,
  restoreGameFocus,
  setFlashlightState,
  syncHudAndSnapshot,
} from './metsavaikusWorldRuntimeOperations';
import type { WorldRuntime } from './metsavaikusWorldRuntime';

export function attachWorldControllers(runtime: WorldRuntime): void {
  runtime.player = new PlayerController({
    camera: runtime.camera,
    sound: runtime.sound,
    soundscape: runtime.soundscape,
    keysHeld: runtime.keysHeld,
    keysJustPressed: runtime.keysJustPressed,
    getPropsCtx: () => runtime.propsCtx,
    getVegetation: () => runtime.vegetation,
    getPropCircleColliders: () => runtime.propCircleColliders,
    getSurvival: () => runtime.survival,
    getWeightThresholds: () => runtime.debugCtrl.weightThresholds,
    getElapsed: () => runtime.elapsed,
    getSimClockMs: () => runtime.simClockMs,
    getStrideHand: () => runtime.hudBridge.getNavigationUiStyle() === 'realistic'
      ? runtime.hudBridge.dominantHand : 'off',
    getUiModalOpen: () => runtime.uiModalOpen,
    setUiModalOpen: (open) => {
      runtime.uiModalOpen = open;
    },
    onCloseModals: () => runtime.callbacksRef.current.onCloseModals(),
    onToast: (msg) => runtime.callbacksRef.current.onToast(msg),
    onCarryChange: (label) => runtime.callbacksRef.current.onCarryChange(label),
    onSyncHudAndSnapshot: () => syncHudAndSnapshot(runtime),
    onClearHoverPrompt: () => {
      runtime.interaction.clearPrompt();
    },
    onWaterImpulse: (impulse) => {
      runtime.waterSim?.pushImpulse(impulse);
      runtime.propsCtx?.rigidBodyWorld?.pushWaterImpulse(impulse, runtime.elapsed);
    },
    waterDisturbances: runtime.waterDisturbances,
  });

  runtime.discovery.markAroundWorldPos(runtime.player.pos.x, runtime.player.pos.z, 1);
  runtime.fogOfWar.revealAt(runtime.player.pos.x, runtime.player.pos.z);
  runtime.lastFogRevealX = runtime.player.pos.x;
  runtime.lastFogRevealZ = runtime.player.pos.z;

  runtime.interaction = new InteractionController({
    camera: runtime.camera,
    player: runtime.player,
    sound: runtime.sound,
    soundscape: runtime.soundscape,
    getPhase: () => runtime.phaseRef.current,
    getUiModalOpen: () => runtime.uiModalOpen,
    getPropsCtx: () => runtime.propsCtx,
    getVegetation: () => runtime.vegetation,
    getInventory: () => runtime.inventory,
    getSurvival: () => runtime.survival,
    getElapsed: () => runtime.elapsed,
    getSimClockMs: () => runtime.simClockMs,
    getWindStrength: () => runtime.lastWindStrength,
    getWaterSwellStrength: () => runtime.lastWaterSwellStrength,
    onPromptChange: (prompt) => runtime.callbacksRef.current.onPromptChange(prompt),
    onCarryChange: (label) => runtime.callbacksRef.current.onCarryChange(label),
    onToast: (msg) => runtime.callbacksRef.current.onToast(msg),
    onGatherMushroom: (species) => runtime.callbacksRef.current.onGatherMushroom(species),
    onFinishInventoryChange: (beforePublish) => finishInventoryChange(runtime, beforePublish),
    onSyncHudAndSnapshot: () => syncHudAndSnapshot(runtime),
    onWaterImpulse: (impulse) => {
      runtime.waterSim?.pushImpulse(impulse);
      runtime.propsCtx?.rigidBodyWorld?.pushWaterImpulse(impulse, runtime.elapsed);
    },
    waterDisturbances: runtime.waterDisturbances,
  });

  runtime.navigationCourseCtrl = new NavigationCourseController({
    player: runtime.player,
    weatherSky: runtime.weatherSky,
    sound: runtime.sound,
    hudBridge: runtime.hudBridge,
    getPropsCtx: () => runtime.propsCtx,
    getInventory: () => runtime.inventory,
    getSimElapsed: () => runtime.simElapsed,
    getCallbacks: () => runtime.callbacksRef.current,
    onFinishInventoryChange: () => finishInventoryChange(runtime),
    onSyncHudAndSnapshot: () => syncHudAndSnapshot(runtime),
    onSetObservedWeather: (w) => {
      runtime.lastObservedWeather = w;
    },
  });

  runtime.waterSim = createWaterSimulation({
    renderer: runtime.renderer,
    initialTier: runtime.qualityCtrl.governor.getProfile().tier,
    isSoftwareGl: runtime.gpu.isSoftwareGl,
    isLowPowerGpu: runtime.gpu.isLowPowerGpu,
  });
  runtime.waterSimDebug = createWaterSimulationDebugOverlay(runtime.waterSim.uniforms);
  runtime.streamBaseFlow = new StreamBaseFlowField();
  runtime.waterSplashVfx = null;

  runtime.debugCtrl = new DebugController({
    scene: runtime.scene,
    worldSeed: runtime.worldSeed,
    renderer: runtime.renderer,
    camera: runtime.camera,
    weatherSky: runtime.weatherSky,
    sound: runtime.sound,
    soundscape: runtime.soundscape,
    player: runtime.player,
    interaction: runtime.interaction,
    hudBridge: runtime.hudBridge,
    discovery: runtime.discovery,
    fogOfWar: runtime.fogOfWar,
    perfLogger: runtime.perfLogger,
    perfSample: runtime.perfSample,
    getHasLivePerfSample: () => runtime.hasLivePerfSample,
    getPhase: () => runtime.phaseRef.current,
    setUiModalOpen: (open) => {
      runtime.uiModalOpen = open;
    },
    getSimDay: () => runtime.simDay,
    getSimClockMs: () => runtime.simClockMs,
    setSimClockAndPrevHour: (nextClockMs, prevHour) => {
      runtime.simClockMs = nextClockMs;
      runtime.prevSkyHour = prevHour;
    },
    getLastWindStrength: () => runtime.lastWindStrength,
    getLastFogCullDist: () => runtime.qualityCtrl.lastFogCullDist,
    getCurrentDpr: () => runtime.qualityCtrl.currentDpr,
    getSurvival: () => runtime.survival,
    getInventory: () => runtime.inventory,
    getPropsCtx: () => runtime.propsCtx,
    getTerrainMgr: () => runtime.terrainMgr,
    getVegetation: () => runtime.vegetation,
    getMinimap: () => runtime.minimap,
    getWaterSim: () => runtime.waterSim,
    getWaterSimMs: () => runtime.lastWaterSimMs,
    getWaterSplashParticles: () => runtime.waterSplashVfx?.activeParticleCount ?? 0,
    getNavigationCourseCtrl: () => runtime.navigationCourseCtrl,
    onUpdatePropCircleColliders: (colliders) => {
      runtime.propCircleColliders = colliders;
    },
    onFinishInventoryChange: (beforePublish) => finishInventoryChange(runtime, beforePublish),
    onSyncHudAndSnapshot: () => syncHudAndSnapshot(runtime),
    onPushSurvivalSnapshot: () => pushSurvivalSnapshot(runtime),
    onSetObservedWeather: (w) => {
      runtime.lastObservedWeather = w;
    },
    onSetLastFogReveal: (x, z) => {
      runtime.lastFogRevealX = x;
      runtime.lastFogRevealZ = z;
    },
    onTurnOffFlashlight: () => {
      if (runtime.flashlightOn) setFlashlightState(runtime, false);
    },
    onBeginCollapse: () => beginCollapse(runtime),
    getCallbacks: () => runtime.callbacksRef.current,
    getActions: () => runtime.actionsRef.current,
  });
  runtime.perfCapture = runtime.debugCtrl.perfCapture;
  runtime.captureOnPlay = new URLSearchParams(window.location.search).get('perfCapture') === '1';

  runtime.unsubscribeSoundEvents = runtime.soundscape.engine.subscribeEvents((ev) => {
    const p = (ev.payload ?? {}) as Record<string, unknown>;
    const details: string[] = [];
    if (p.material) details.push(`mat=${String(p.material)}`);
    if (p.surface && p.surface !== p.material) details.push(`surf=${String(p.surface)}`);
    if (typeof p.distanceM === 'number') details.push(`dist=${p.distanceM.toFixed(2)}m`);
    if (p.gait) details.push(`gait=${String(p.gait)}`);
    if (p.species) details.push(`sp=${String(p.species)}`);
    if (p.broken !== undefined) details.push(`broken=${String(p.broken)}`);
    if (ev.intensity !== undefined) details.push(`int=${ev.intensity.toFixed(2)}`);
    runtime.debugCtrl.pushDebugEvent(
      'soundscape',
      ev.type,
      details.length > 0 ? details.join(' · ') : `origin=${ev.origin}`,
      p
    );
  });

  runtime.dumpPerfFn = () => {
    const dump = runtime.perfLogger.dumpText(runtime.hasLivePerfSample ? runtime.perfSample : undefined);
    console.log(dump);
    return dump;
  };
  (window as unknown as { dumpMetsavaikusPerf?: () => string }).dumpMetsavaikusPerf = runtime.dumpPerfFn;

  runtime.instanceDebugApi = runtime.debugCtrl.createInstanceDebugApi();
  (window as unknown as { __metsavaikusDebug?: MetsavaikusDebugApi }).__metsavaikusDebug =
    runtime.instanceDebugApi;

  runtime.mapPinsState = loadMapPinsState(runtime.worldSeed);
  runtime.hudBridge.setMapPinsState(runtime.mapPinsState);

  runtime.instanceActions = buildWorldActions({
    worldSeed: runtime.worldSeed,
    renderer: runtime.renderer,
    camera: runtime.camera,
    sound: runtime.sound,
    soundscape: runtime.soundscape,
    weatherSky: runtime.weatherSky,
    qualityCtrl: runtime.qualityCtrl,
    perfLogger: runtime.perfLogger,
    player: runtime.player,
    hudBridge: runtime.hudBridge,
    navigationCourseCtrl: runtime.navigationCourseCtrl,
    debugCtrl: runtime.debugCtrl,
    discovery: runtime.discovery,
    fogOfWar: runtime.fogOfWar,
    getCallbacks: () => runtime.callbacksRef.current,
    getInitialPacking: () => runtime.initialPackingRef.current,
    getPropsCtx: () => runtime.propsCtx,
    getMinimap: () => runtime.minimap,
    getInventory: () => runtime.inventory,
    setInventory: (inv) => {
      runtime.inventory = inv;
    },
    getSurvival: () => runtime.survival,
    setSurvival: (s) => {
      runtime.survival = s;
    },
    getMapPinsState: () => runtime.mapPinsState,
    setMapPinsState: (next) => {
      runtime.mapPinsState = next;
    },
    getElapsed: () => runtime.elapsed,
    getSimClockMs: () => runtime.simClockMs,
    getUiModalOpen: () => runtime.uiModalOpen,
    setUiModalOpen: (open) => {
      runtime.uiModalOpen = open;
    },
    getDiagnosticsOpen: () => runtime.diagnosticsOpen,
    setDiagnosticsOpen: (open) => {
      runtime.diagnosticsOpen = open;
    },
    getDebugPanelOpen: () => runtime.debugPanelOpen,
    setDebugPanelOpen: (open) => {
      runtime.debugPanelOpen = open;
    },
    setMouseDragging: (dragging) => {
      runtime.mouseDragging = dragging;
    },
    setFlashlight: (on) => setFlashlightState(runtime, on),
    getFlashlightOn: () => runtime.flashlightOn,
    toggleMuteState: () => {
      runtime.isMuted = !runtime.isMuted;
      runtime.sound.setMuted(runtime.isMuted);
      return runtime.isMuted;
    },
    getRefreshQualitySceneNow: () => runtime.refreshQualitySceneNow,
    setSleepSession: (session) => {
      runtime.sleepSession = session;
    },
    setCollapseTimer: (val) => {
      runtime.collapseTimer = val;
    },
    onFinishSleep: (early) => finishSleep(runtime, early),
    onFinishInventoryChange: (beforePublish) => finishInventoryChange(runtime, beforePublish),
    onSyncHudAndSnapshot: () => syncHudAndSnapshot(runtime),
    onPushSurvivalSnapshot: () => pushSurvivalSnapshot(runtime),
    onRestoreGameFocus: () => restoreGameFocus(runtime),
    onRejectIfSwimming: () => rejectIfSwimming(runtime),
    onSetObservedWeather: (w) => {
      runtime.lastObservedWeather = w;
    },
    onSetLastFogReveal: (x, z) => {
      runtime.lastFogRevealX = x;
      runtime.lastFogRevealZ = z;
    },
    onClearHoverPrompt: () => {
      runtime.interaction.clearPrompt();
    },
    isDisposedOrCleaned: () => runtime.disposed || runtime.cleanedUp,
  });
  runtime.actionsRef.current = runtime.instanceActions;
}
