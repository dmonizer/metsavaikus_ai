import {
  getNearestWaterFeatureDistances,
  getWaterSurfaceAt,
  isPointNearAnyLakeDisc,
  worldToVirtualChunk,
} from '../../world/terrainMath';
import { computeFogCullDistance } from '../../world/forestFrustumCuller';
import { collectDynamicWaterObstacles } from '../../world/streamBoulderPromotion';
import { BASE_GAME_HOURS_PER_SEC } from '../../world/weatherAndSky';
import { stepSurvivalTick } from '../../game/survivalEngine';
import { formatFpsLabel } from '../../game/gameLogic';
import { getNavigationMode } from '../../game/itemCatalog';
import { formatCompassLabel } from '../../world/minimapMath';
import { t } from '../../i18n/i18n';
import { camForward } from './metsavaikusWorldScratch';
import {
  beginCollapse,
  pushSurvivalSnapshot,
  setFlashlightState,
  syncVitalHudDom,
} from './metsavaikusWorldRuntimeOperations';
import type { WorldAtmosphere } from './metsavaikusWorldFrameAtmosphere';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrame } from './metsavaikusWorldFrameState';

export function stepWorldFrameScene(
  runtime: WorldRuntime,
  frame: WorldFrame,
  atmosphere: WorldAtmosphere
): void {
  if (frame.curPhase === 'playing' && !frame.isSimFrozen && !runtime.uiModalOpen && atmosphere.curEnvState) {
    runtime.lastShelterLabel = runtime.player.seatedTent
      ? t('prop.tentSpotLabel')
      : atmosphere.curEnvState.shelterLabel;
    runtime.lastNearFire = atmosphere.curEnvState.nearLitCampfireFactor;

    stepSurvivalTick(
      runtime.survival,
      runtime.inventory,
      {
        locomotion: runtime.player.lastLocomotion,
        jumpedThisFrame: frame.jumpedThisFrame,
        weather: runtime.weatherSky.currentWeather,
        windStrength: atmosphere.skyInfo.windStrength,
        hourOfDay: runtime.weatherSky.timeOfDay,
        shelter: runtime.player.seatedTent ? 'tent' : atmosphere.curEnvState.shelter,
        nearLitCampfireFactor: atmosphere.curEnvState.nearLitCampfireFactor,
        flashlightActive: runtime.flashlightOn,
        seatedInTent: runtime.player.seatedTent !== null,
        godMode: runtime.debugCtrl.godMode,
        carriedWeightKg: runtime.player.carrying?.mass ?? 0,
        weightThresholds: runtime.debugCtrl.weightThresholds,
      },
      frame.dt,
      frame.dt * BASE_GAME_HOURS_PER_SEC * runtime.debugCtrl.clockSpeedMult,
      runtime.tickEvents
    );

    if (runtime.navigationCourseCtrl.isActive()) {
      runtime.survival.health = Math.max(runtime.survival.health, 100);
      runtime.survival.stomachFullness = Math.max(runtime.survival.stomachFullness, 80);
      runtime.survival.hydration = Math.max(runtime.survival.hydration, 85);
      runtime.survival.bodyTempC = Math.max(runtime.survival.bodyTempC, 36.8);
      runtime.survival.hypothermiaStage = 'normal';
      runtime.survival.deathCause = null;
      runtime.navigationCourseCtrl.recordBreadcrumbIfMoved();
    }

    if (runtime.tickEvents.flashlightDepleted && runtime.flashlightOn) {
      setFlashlightState(runtime, false);
      runtime.callbacksRef.current.onToast(t('toast.batteryDied'));
      runtime.debugCtrl.pushDebugEvent(
        'survival',
        'survival.flashlight_depleted',
        'Flashlight battery reached 0%'
      );
    }
    if (runtime.tickEvents.vomited) {
      runtime.player.vomitLurchTimer = 1.0;
      runtime.sound.playVomitRetch();
      runtime.callbacksRef.current.onToast(
        t('toast.vomited', { source: runtime.tickEvents.vomitSource ?? 'poison' })
      );
      runtime.debugCtrl.pushDebugEvent(
        'survival',
        'survival.vomited',
        `Vomited (${runtime.tickEvents.vomitSource ?? 'poison'})`
      );
      pushSurvivalSnapshot(runtime);
    }
    if (runtime.tickEvents.died && !runtime.debugCtrl.godMode) {
      runtime.debugCtrl.pushDebugEvent(
        'survival',
        'survival.died',
        `Player collapsed (${runtime.survival.deathCause ?? 'unknown'})`
      );
      beginCollapse(runtime);
    }
    syncVitalHudDom(runtime);
  }

  if (
    frame.curPhase === 'playing' &&
    (runtime.debugCtrl.debugOverlayEnabled || runtime.debugPanelOpen) &&
    !runtime.debugCtrl.pickTargetActive &&
    runtime.inspectRaycastTimer >= 0.12
  ) {
    runtime.inspectRaycastTimer = 0;
    runtime.debugCtrl.centerHit = runtime.debugCtrl.inspectAtNdc(0, 0, 'center');
  }

  const maxRenderDist = computeFogCullDistance(
    atmosphere.skyInfo.fogDensity,
    runtime.qualityCtrl.smoothedQuality.minRenderDist,
    runtime.qualityCtrl.smoothedQuality.maxRenderDist
  );
  runtime.qualityCtrl.lastFogCullDist = maxRenderDist;

  if (runtime.weatherSky.currentWeather !== runtime.lastObservedWeather) {
    runtime.lastObservedWeather = runtime.weatherSky.currentWeather;
    runtime.perfLogger.recordEvent(`autoWeather->${runtime.lastObservedWeather}`, frame.skyEndMs);
  }

  if (runtime.terrainMgr && runtime.vegetation) {
    const terrainStart = performance.now();
    const shore = runtime.propsCtx?.getBogShoreDepthInfo(runtime.camera.position.x, runtime.camera.position.z);
    if (shore) runtime.terrainMgr.setBogShoreDepthMap(shore.texture, shore.centerX, shore.centerZ, shore.radius);
    runtime.terrainMgr.setLightingState(
      atmosphere.skyInfo.dayFactor,
      runtime.simElapsed,
      atmosphere.skyInfo.windStrength,
      atmosphere.skyInfo.skyHorizonColor
    );
    runtime.terrainMgr.update(
      runtime.camera,
      runtime.chunkStats,
      maxRenderDist,
      runtime.qualityCtrl.smoothedQuality.terrainLod0Dist,
      runtime.qualityCtrl.smoothedQuality.terrainLod1Dist
    );
    const tp2 = performance.now();
    frame.terrainMs = tp2 - terrainStart;

    runtime.vegQualityOpts.lod0Dist = runtime.qualityCtrl.smoothedQuality.treeLod0Dist;
    runtime.vegQualityOpts.lod1Dist = runtime.qualityCtrl.smoothedQuality.treeLod1Dist;
    runtime.vegQualityOpts.bushDist = runtime.qualityCtrl.smoothedQuality.bushDist;
    runtime.vegQualityOpts.understoryDist = runtime.qualityCtrl.smoothedQuality.understoryDist;
    runtime.vegQualityOpts.boulderDist = runtime.qualityCtrl.smoothedQuality.boulderDist;
    runtime.vegQualityOpts.bogDist = runtime.qualityCtrl.smoothedQuality.bogDist;
    runtime.vegQualityOpts.grassMaxRing = atmosphere.qualityProfile.grassMaxRing;
    runtime.vegQualityOpts.grassRing1Step = atmosphere.qualityProfile.grassRing1Step;
    runtime.vegQualityOpts.grassRing2Step = atmosphere.qualityProfile.grassRing2Step;
    runtime.vegQualityOpts.grassRing3Step = atmosphere.qualityProfile.grassRing3Step;
    runtime.vegQualityOpts.grassRing4Step = atmosphere.qualityProfile.grassRing4Step;

    runtime.vegetation.update(
      runtime.terrainMgr.activeSlots,
      runtime.terrainMgr.chunkLods,
      runtime.terrainMgr.chunkSpheres,
      runtime.camera.position,
      runtime.simElapsed,
      atmosphere.skyInfo.windStrength,
      runtime.vegStats,
      atmosphere.skyInfo.sunDir,
      atmosphere.skyInfo.sunColor,
      runtime.terrainMgr.frustumPlanes,
      camForward,
      maxRenderDist,
      runtime.vegQualityOpts
    );
    const tp3 = performance.now();
    frame.vegMs = tp3 - tp2;

    runtime.propsCtx?.updateDynamicProps(
      runtime.simElapsed,
      runtime.camera.position.x,
      runtime.camera.position.z,
      atmosphere.skyInfo,
      runtime.terrainMgr.frustumPlanes,
      maxRenderDist,
      runtime.weatherSky.currentWeather,
      runtime.qualityCtrl.smoothedQuality.mushroomDist
    );
    const tp4 = performance.now();
    frame.propsMs += tp4 - tp3;
  } else {
    const propsStart = performance.now();
    runtime.propsCtx?.updateDynamicProps(
      runtime.simElapsed,
      runtime.camera.position.x,
      runtime.camera.position.z,
      atmosphere.skyInfo,
      undefined,
      maxRenderDist,
      runtime.weatherSky.currentWeather,
      runtime.qualityCtrl.smoothedQuality.mushroomDist
    );
    frame.propsMs += performance.now() - propsStart;
  }

  const waterSimStart = performance.now();
  if (runtime.waterSim) {
    runtime.waterSim.setQualityTier(atmosphere.qualityProfile.tier);
    const win = runtime.waterSim.previewWindow(runtime.player.pos.x, runtime.player.pos.z);
    const waterReach = win.span * 0.9 + 16;
    const nearWater =
      runtime.waterSim.getTestObstacle() !== null ||
      getNearestWaterFeatureDistances(runtime.player.pos.x, runtime.player.pos.z).waterM <= waterReach ||
      isPointNearAnyLakeDisc(runtime.player.pos.x, runtime.player.pos.z, waterReach);
    runtime.waterSim.setWaterPresent(nearWater);
    if (nearWater && win.enabled && runtime.streamBaseFlow && runtime.propsCtx) {
      const flowRes = runtime.streamBaseFlow.update(
        win.originX,
        win.originZ,
        win.span,
        win.resolution
      );
      runtime.waterSim.setBaseFlowTexture(runtime.streamBaseFlow.getTexture(), flowRes.hasStream);
      runtime.streamObstacleScratch.length = 0;
      if (flowRes.hasStream) {
        runtime.propsCtx
          .getStreamObstacles()
          .queryInWindow(win.originX, win.originZ, win.span, runtime.streamObstacleScratch);
      }
      const playerWaterObs = runtime.player.getWaterObstacle();
      if (playerWaterObs) {
        runtime.streamObstacleScratch.push(playerWaterObs);
      }
      collectDynamicWaterObstacles(
        runtime.propsCtx.dynamicObjects,
        runtime.player.carrying,
        win.originX,
        win.originZ,
        win.span,
        runtime.streamObstacleScratch
      );
      runtime.waterSim.setDynamicObstacles(runtime.streamObstacleScratch);
      const shelters = runtime.propsCtx.shelters;
      runtime.stormDripEmitter.step(
        atmosphere.simStepDt,
        runtime.player.pos.x,
        runtime.player.pos.z,
        runtime.weatherSky.currentWeather,
        (x, z) => getWaterSurfaceAt(x, z),
        (x, y, z) => shelters.blocksRain(x, y, z),
        (impulse) => runtime.waterSim?.pushImpulse(impulse),
        runtime.waterDisturbances
      );
    } else {
      runtime.waterSim.setBaseFlowTexture(null, false);
    }
    runtime.waterSim.step(runtime.player.pos.x, runtime.player.pos.z, atmosphere.simStepDt);
  }
  if (runtime.waterSplashVfx) {
    runtime.waterSplashVfx.setQualityTier(atmosphere.qualityProfile.tier, atmosphere.qualityProfile.waterSplashScale);
    runtime.waterSplashVfx.setLighting({
      skyColor: atmosphere.skyInfo.skyHorizonColor,
      sunColor: atmosphere.skyInfo.sunColor,
      dayFactor: atmosphere.skyInfo.dayFactor,
    });
    runtime.waterDisturbances.drain((event) => {
      runtime.waterSplashVfx?.emitSplash(event);
    });
    if (
      runtime.lastWeatherIntensity > 0.25 &&
      runtime.propsCtx &&
      (getNearestWaterFeatureDistances(runtime.camera.position.x, runtime.camera.position.z).waterM <= 18 ||
        isPointNearAnyLakeDisc(runtime.camera.position.x, runtime.camera.position.z, 18))
    ) {
      const shelters = runtime.propsCtx.shelters;
      runtime.waterSplashVfx.stepRainSplashes(
        atmosphere.simStepDt,
        runtime.camera.position.x + camForward.x * 5.2,
        runtime.camera.position.z + camForward.z * 5.2,
        runtime.lastWeatherIntensity,
        (x, z) => getWaterSurfaceAt(x, z),
        (x, y, z) => shelters.blocksRain(x, y, z)
      );
    }
    runtime.waterSplashVfx.update(atmosphere.simStepDt, runtime.camera.position.x, runtime.camera.position.z);
  } else {
    runtime.waterDisturbances.clear();
  }
  runtime.lastWaterSimMs = performance.now() - waterSimStart;
  frame.propsMs += runtime.lastWaterSimMs;

  if (runtime.propsCtx?.needsLightShadowUpdate()) runtime.renderer.shadowMap.needsUpdate = true;

  if (!runtime.gpu.isSoftwareGl && runtime.weatherSky.isSunCastingShadow) {
    runtime.shadowFrameSkip++;
    const movedSq =
      (runtime.player.pos.x - runtime.lastShadowX) * (runtime.player.pos.x - runtime.lastShadowX) +
      (runtime.player.pos.z - runtime.lastShadowZ) * (runtime.player.pos.z - runtime.lastShadowZ);
    const sunMoved = Math.abs(atmosphere.skyInfo.sunDir.y - runtime.lastShadowSunY) > 0.008;
    if (
      (movedSq > atmosphere.qualityProfile.shadowMoveThreshSq || sunMoved) &&
      runtime.shadowFrameSkip >= atmosphere.qualityProfile.shadowMinSkip
    ) {
      runtime.renderer.shadowMap.needsUpdate = true;
      runtime.shadowUpdatesWindow++;
      runtime.lastShadowX = runtime.player.pos.x;
      runtime.lastShadowZ = runtime.player.pos.z;
      runtime.lastShadowSunY = atmosphere.skyInfo.sunDir.y;
      runtime.shadowFrameSkip = 0;
    }
  }

  runtime.qualityCtrl.updateDrs(
    frame.rawDt,
    frame.now,
    runtime.fpsEma,
    frame.curPhase === 'playing',
    runtime.renderer,
    runtime.weatherSky
  );

  if (runtime.hudTimer >= 0.25) {
    runtime.hudTimer = 0;
    if (runtime.hudRefs.fpsEl.current) {
      runtime.hudRefs.fpsEl.current.textContent = formatFpsLabel(runtime.fpsEma);
    }
    runtime.hudBridge.syncBiomeAndWeatherLabels(
      runtime.player.pos.x,
      runtime.player.pos.z,
      runtime.weatherSky.timeOfDay,
      runtime.weatherSky.currentWeather,
      atmosphere.skyInfo.timeLabel
    );
    runtime.renderer.domElement.dataset.visibleChunks = String(runtime.chunkStats.visibleChunks);
    runtime.renderer.domElement.dataset.treesRendered = String(runtime.vegStats.treesRendered);
    runtime.renderer.domElement.dataset.foliageRendered = String(runtime.vegStats.foliageRendered);
    runtime.renderer.domElement.dataset.culledInstances = String(runtime.vegStats.culledInstances ?? 0);
    runtime.renderer.domElement.dataset.candidateInstances = String(runtime.vegStats.candidateInstances ?? 0);
    runtime.renderer.domElement.dataset.fogCullDist = maxRenderDist.toFixed(1);
    runtime.renderer.domElement.dataset.pixelRatio = runtime.qualityCtrl.currentDpr.toFixed(2);
    runtime.renderer.domElement.dataset.qualityTier = atmosphere.qualityProfile.name;
    runtime.renderer.domElement.dataset.qualityMode = String(runtime.qualityCtrl.governor.getMode());
    runtime.renderer.domElement.dataset.drawCalls = String(runtime.renderer.info.render.calls);
    runtime.renderer.domElement.dataset.triangles = String(runtime.renderer.info.render.triangles);
    runtime.renderer.domElement.dataset.weather = runtime.weatherSky.currentWeather;
    runtime.renderer.domElement.dataset.windStrength = atmosphere.skyInfo.windStrength.toFixed(2);
    runtime.renderer.domElement.dataset.hour = String(Math.floor(runtime.weatherSky.timeOfDay));
    runtime.renderer.domElement.dataset.playerX = runtime.player.pos.x.toFixed(2);
    runtime.renderer.domElement.dataset.playerY = runtime.player.pos.y.toFixed(2);
    runtime.renderer.domElement.dataset.playerZ = runtime.player.pos.z.toFixed(2);
    runtime.renderer.domElement.dataset.heading = formatCompassLabel(runtime.player.yaw);
    runtime.renderer.domElement.dataset.navMode = getNavigationMode(runtime.inventory);

    const vc = worldToVirtualChunk(runtime.player.pos.x, runtime.player.pos.z);
    const cKey = `${vc.vcx},${vc.vcz}`;
    if (runtime.lastObservedChunkKey && cKey !== runtime.lastObservedChunkKey) {
      runtime.perfLogger.recordEvent(`chunk(${cKey})`, frame.now);
      runtime.discovery.markAroundWorldPos(runtime.player.pos.x, runtime.player.pos.z, 1);
    }
    runtime.lastObservedChunkKey = cKey;
  }

  if (frame.curPhase === 'playing') {
    const fdx = runtime.player.pos.x - runtime.lastFogRevealX;
    const fdz = runtime.player.pos.z - runtime.lastFogRevealZ;
    if (fdx * fdx + fdz * fdz >= 9.0) {
      runtime.lastFogRevealX = runtime.player.pos.x;
      runtime.lastFogRevealZ = runtime.player.pos.z;
      runtime.fogOfWar.revealAt(runtime.player.pos.x, runtime.player.pos.z);
    }
  }

  if (
    (frame.curPhase === 'sleeping' && runtime.snapshotTimer >= 0.08) ||
    (frame.curPhase === 'playing' && runtime.snapshotTimer >= 0.5)
  ) {
    runtime.snapshotTimer = 0;
    pushSurvivalSnapshot(runtime);
  }

  runtime.hudBridge.stepCompassInstrument(
    atmosphere.simStepDt,
    runtime.simElapsed,
    runtime.player.playerSpeedMps,
    runtime.player.onGround,
    runtime.player.lastIsSwimming
  );

  const mmRes = runtime.hudBridge.maybeRedrawMinimap(
    runtime.minimap,
    runtime.inventory,
    runtime.fogOfWar,
    runtime.player.pos.x,
    runtime.player.pos.z,
    runtime.player.yaw,
    runtime.minimapTimer
  );
  if (mmRes.redrew) {
    runtime.minimapTimer = 0;
    frame.minimapMs = mmRes.minimapMs;
  }
}
