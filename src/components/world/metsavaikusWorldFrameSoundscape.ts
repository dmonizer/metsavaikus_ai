import type { StructureAcousticsInfo } from '../../world/architectureAndProps';
import { getBiomeInfo } from '../../world/terrainMath';
import { saveSoundscapeSnapshotToStorage } from '../../world/soundscapeAdapter';
import { isWearingRainJacket } from '../../game/itemCatalog';
import { camForward } from './metsavaikusWorldScratch';
import type { WorldAtmosphere } from './metsavaikusWorldFrameAtmosphere';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrame } from './metsavaikusWorldFrameState';

export function stepWorldFrameSoundscape(
  runtime: WorldRuntime,
  frame: WorldFrame,
  atmosphere: WorldAtmosphere
): void {
  if (
    !frame.isSimFrozen &&
    (frame.curPhase === 'playing' || frame.curPhase === 'sleeping' || frame.curPhase === 'collapsing')
  ) {
    const audioStart = frame.captureFrame ? performance.now() : 0;
    const curBiomeId = getBiomeInfo(runtime.player.pos.x, runtime.player.pos.z).id;
    runtime.sound.updateSpatialAmbience(frame.dt, {
      listenerX: runtime.camera.position.x,
      listenerY: runtime.camera.position.y,
      listenerZ: runtime.camera.position.z,
      forwardX: camForward.x,
      forwardY: camForward.y,
      forwardZ: camForward.z,
      biome: curBiomeId,
      weather: runtime.weatherSky.currentWeather,
      hourOfDay: runtime.weatherSky.timeOfDay,
      shelter: atmosphere.effectiveShelter,
    });

    const structAcoustics: StructureAcousticsInfo = runtime.propsCtx
      ? runtime.propsCtx.getStructureAcousticsAt(runtime.player.pos.x, runtime.player.pos.z)
      : {
          id: null,
          quality: 'outdoor',
          profileId: 'outdoor',
          enclosure: 0,
          roofCoverage: 0,
          hasRoof: false,
          roofMaterial: 'none',
          wallMaterial: 'none',
          condition: 'intact',
          portalOpenness: 1,
          abandoned: false,
          floorMaterial: 'forest_floor',
          nearestShelterDistanceM: 999,
        };
    if (runtime.player.seatedTent) {
      structAcoustics.id = runtime.player.seatedTent.id;
      structAcoustics.quality = 'tent';
      structAcoustics.profileId = 'tent';
      structAcoustics.enclosure = 0.72;
      structAcoustics.roofCoverage = 1.0;
      structAcoustics.hasRoof = true;
      structAcoustics.portalOpenness = 0.35;
    }

    const campfirePos = atmosphere.curEnvState?.nearestCampfire
      ? {
          x: atmosphere.curEnvState.nearestCampfire.x,
          y: atmosphere.curEnvState.nearestCampfire.y,
          z: atmosphere.curEnvState.nearestCampfire.z,
        }
      : undefined;

    runtime.soundscape.engine.step(
      frame.dt,
      runtime.soundscape.contextBuilder.build({
        simulationTimeMs: runtime.simClockMs,
        timeOfDayHours: runtime.weatherSky.timeOfDay,
        simulationDay: runtime.simDay,
        timeAcceleration: frame.skyTimeScale,
        sunDirY: runtime.lastSunDirY,
        weather: runtime.weatherSky.currentWeather,
        windStrength: atmosphere.skyInfo.windStrength,
        fogDensity: runtime.lastFogDensity,
        listenerPos: {
          x: runtime.camera.position.x,
          y: runtime.camera.position.y,
          z: runtime.camera.position.z,
        },
        listenerForward: {
          x: camForward.x,
          y: camForward.y,
          z: camForward.z,
        },
        listenerVelocity: {
          x: runtime.player.vel.x,
          y: runtime.player.vel.y,
          z: runtime.player.vel.z,
        },
        isMoving:
          runtime.player.lastIsMoving &&
          runtime.player.playerSpeedMps > 0.05 &&
          frame.curPhase === 'playing' &&
          !runtime.uiModalOpen &&
          !runtime.player.seatedTent,
        wantRun: runtime.player.lastWantRun,
        crouching:
          runtime.player.lastCrouching &&
          frame.curPhase === 'playing' &&
          !runtime.uiModalOpen &&
          !runtime.player.seatedTent,
        isSwimming: runtime.player.lastIsSwimming,
        isSwampWading: runtime.player.lastIsSwampWading,
        onBoardwalk: runtime.player.lastOnBoardwalk,
        waterDepthM: runtime.player.lastWaterDepthM,
        speedMps:
          frame.curPhase === 'playing' && !runtime.uiModalOpen && !runtime.player.seatedTent
            ? runtime.player.playerSpeedMps
            : 0,
        stamina: runtime.survival.energy,
        exertion: runtime.player.playerExertion,
        tiredness: runtime.survival.physicalTiredness,
        wetness: runtime.survival.wetness,
        wearingRainJacket: isWearingRainJacket(runtime.inventory),
        seatedInTent: runtime.player.seatedTent !== null,
        isSleeping: frame.curPhase === 'sleeping',
        groundFootstepsTotal: runtime.player.paceTracker.groundFootstepsTotal,
        distanceMovedTotal: runtime.player.totalDistanceMoved,
        nearLitCampfireFactor: atmosphere.curEnvState?.nearLitCampfireFactor ?? 0,
        nearestCampfirePos: campfirePos,
        structure: structAcoustics,
        muted: runtime.isMuted,
      })
    );
    if (frame.captureFrame) frame.soundscapeMs = performance.now() - audioStart;

    if (runtime.elapsed - runtime.lastSnapshotSaveSec >= 12) {
      const saveStart = frame.captureFrame ? performance.now() : 0;
      runtime.lastSnapshotSaveSec = runtime.elapsed;
      saveSoundscapeSnapshotToStorage(runtime.worldSeed, runtime.soundscape.engine);
      if (frame.captureFrame) frame.soundscapeSaveMs = performance.now() - saveStart;
    }
    void runtime.lastWeatherIntensity;
  } else if (runtime.diagnosticsOpen || frame.isSimFrozen) {
    runtime.soundscape.engine.stepAuditionVoices(frame.dt);
  }
}
