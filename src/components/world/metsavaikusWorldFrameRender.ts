import * as THREE from 'three';
import { renderMainView } from '../runtime/renderMainView';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrame } from './metsavaikusWorldFrameState';

export function renderWorldFrame(runtime: WorldRuntime, frame: WorldFrame): void {
  if (frame.curPhase === 'paused' || frame.curPhase === 'collapsed') runtime.vegetation?.refreshGrassView(runtime.camera);
  frame.probe?.beginRender(frame.now);
  frame.shadowUpdateRequested = frame.captureFrame && runtime.renderer.shadowMap.needsUpdate;
  frame.tr0 = performance.now();
  frame.reflected = runtime.propsCtx?.renderWaterReflection(
    runtime.renderer,
    runtime.scene,
    runtime.camera,
    runtime.debugCtrl.perfReflectionsEnabled,
    runtime.vegetation ? (scope) => runtime.vegetation!.beginReflectionPass(scope.edgeDist) : undefined
  ) ?? false;
  frame.reflectionEnd = frame.captureFrame ? performance.now() : 0;
  frame.probe?.beginMainRender(frame.reflected);
  frame.mainRenderStart = frame.probe ? performance.now() : frame.reflectionEnd;
  renderMainView(runtime.renderer, runtime.scene, runtime.camera, frame.reflected);
  frame.tr1 = performance.now();
  frame.probe?.endRender();
  if (runtime.waterSimDebug && runtime.debugCtrl.waterDebugMode !== 'off') {
    runtime.waterSimDebug.render(runtime.renderer, runtime.debugCtrl.waterDebugMode);
  }
  runtime.renderer.domElement.dataset.ready = 'true';
  runtime.renderer.domElement.dataset.drawCalls = String(runtime.renderer.info.render.calls);
  runtime.renderer.domElement.dataset.triangles = String(runtime.renderer.info.render.triangles);
  frame.renderMs = frame.tr1 - frame.tr0;
  frame.tickCpuMs = frame.tr1 - frame.now;
  frame.externalWaitMs = Math.max(0, frame.rawDtMs - runtime.prevTickCpuMs);
  runtime.prevTickCpuMs = frame.tickCpuMs;

  if (frame.captureFrame) {
    runtime.perfCapture.record(frame.now, {
      tick: frame.tickCpuMs,
      mainRender: frame.tr1 - frame.mainRenderStart,
      reflection: frame.reflectionEnd - frame.tr0,
      terrain: frame.terrainMs,
      vegetation: frame.vegMs,
      player: frame.playerMs, sky: frame.skyMs, props: frame.propsMs, minimap: frame.minimapMs,
      soundscape: frame.soundscapeMs,
      soundscapeSave: frame.soundscapeSaveMs,
    }, frame.reflected, {
      backbufferPx: [runtime.renderer.domElement.width, runtime.renderer.domElement.height],
      viewportPx: [window.innerWidth, window.innerHeight],
      requestedScale: runtime.resolutionScaleRef.current,
      pixelRatio: runtime.qualityCtrl.currentDpr,
      quality: runtime.qualityCtrl.governor.getProfile().name,
      position: [runtime.player.pos.x, runtime.player.pos.y, runtime.player.pos.z],
      yawDeg: THREE.MathUtils.radToDeg(runtime.player.yaw),
      pitchDeg: THREE.MathUtils.radToDeg(runtime.player.pitch),
      weather: runtime.weatherSky.currentWeather,
      hour: runtime.weatherSky.timeOfDay,
      reflectionsEnabled: runtime.debugCtrl.perfReflectionsEnabled,
      waterVisible: runtime.propsCtx?.isWaterVisible() ?? false,
      sunShadow: runtime.weatherSky.isSunCastingShadow,
      audioContext: runtime.sound.getAudioContext()?.state ?? 'uninitialized',
      calls: runtime.renderer.info.render.calls,
      triangles: runtime.renderer.info.render.triangles,
      trees: runtime.vegStats.treesRendered,
      grass: runtime.vegetation?.grassCount ?? 0,
    });
    if (!runtime.perfCapture.active) runtime.debugCtrl.finishInteractiveCapture();
  }

  const qualityTransition = runtime.qualityCtrl.governor.observe({
    nowMs: frame.tr1,
    rawDtMs: frame.rawDtMs,
    fpsEma: runtime.fpsEma,
    fpsInstant: 1000 / Math.max(1, frame.rawDtMs),
    frameCpuMs: frame.tickCpuMs,
    isPlaying: frame.curPhase === 'playing' && !runtime.uiModalOpen,
    isHidden: document.hidden,
  });
  if (qualityTransition) {
    const nextProfile = runtime.qualityCtrl.governor.getProfile();
    runtime.qualityCtrl.applyQualityProfileToScene(
      nextProfile,
      runtime.renderer,
      runtime.weatherSky,
      runtime.refreshQualitySceneNow,
      false
    );
    runtime.perfLogger.recordEvent(
      `quality->${nextProfile.name}(${qualityTransition.reason})`,
      frame.tr1
    );
  }
}
