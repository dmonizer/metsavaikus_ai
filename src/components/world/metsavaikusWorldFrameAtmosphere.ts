import type { QualityProfile } from '../../game/qualityGovernor';
import type { WorldPropsContext } from '../../world/architectureAndProps';
import type { AmbientShelter } from '../../world/soundEngine';
import { camForward } from './metsavaikusWorldScratch';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrame } from './metsavaikusWorldFrameState';

export interface WorldAtmosphere {
  skyInfo: ReturnType<WorldRuntime['weatherSky']['update']>;
  curEnvState: ReturnType<WorldPropsContext['getEnvironmentStateAt']> | null;
  effectiveShelter: AmbientShelter;
  simStepDt: number;
  qualityProfile: QualityProfile;
}

export function stepWorldFrameAtmosphere(
  runtime: WorldRuntime,
  frame: WorldFrame
): WorldAtmosphere {
  runtime.camera.getWorldDirection(camForward);

  const curEnvState =
    frame.curPhase === 'playing'
      ? (runtime.propsCtx?.getEnvironmentStateAt(runtime.player.pos.x, runtime.player.pos.z) ?? {
          shelter: 'outdoor' as const,
          shelterLabel: null,
          nearLitCampfireFactor: 0,
          nearestCampfire: null,
        })
      : null;
  const effectiveShelter: AmbientShelter =
    frame.curPhase === 'sleeping' && runtime.sleepSession
      ? runtime.sleepSession.spot.shelter
      : runtime.player.seatedTent
        ? 'tent'
        : curEnvState?.shelter ?? 'outdoor';

  if (
    runtime.debugCtrl.weatherOverride !== null &&
    runtime.weatherSky.currentWeather !== runtime.debugCtrl.weatherOverride
  ) {
    runtime.weatherSky.setWeather(runtime.debugCtrl.weatherOverride, false);
  }

  const simStepDt = frame.isSimFrozen ? 0 : frame.dt;
  const qualityProfile = runtime.qualityCtrl.slewDistances(simStepDt);
  const tp0 = performance.now();
  const skyInfo = runtime.weatherSky.update(
    simStepDt,
    runtime.player.pos,
    runtime.scene,
    runtime.sound,
    runtime.hudRefs.flashEl.current,
    camForward,
    frame.skyTimeScale,
    effectiveShelter,
    runtime.qualityCtrl.smoothedQuality.fogDensityScale
  );
  const tp1 = performance.now();
  frame.skyMs = tp1 - tp0;
  frame.skyEndMs = tp1;
  frame.skyTimeLabel = skyInfo.timeLabel;
  frame.skyWindStrength = skyInfo.windStrength;
  runtime.lastWindStrength = skyInfo.windStrength;
  runtime.lastWaterSwellStrength = skyInfo.waterSwellStrength ?? 0;
  runtime.lastWeatherIntensity =
    runtime.weatherSky.currentWeather === 'storm'
      ? 1.0
      : runtime.weatherSky.currentWeather === 'rain'
        ? 0.68
        : runtime.weatherSky.currentWeather === 'mist'
          ? 0.2
          : 0;
  runtime.lastFogDensity = skyInfo.fogDensity;
  runtime.lastSunDirY = skyInfo.sunDir.y;

  const curHour = runtime.weatherSky.timeOfDay;
  const rawDelta = curHour - runtime.prevSkyHour;
  if (rawDelta < -12) {
    runtime.simDay += 1;
  }
  runtime.prevSkyHour = curHour;
  runtime.simClockMs = ((runtime.simDay - 1) * 24 + curHour) * 3_600_000;
  return { skyInfo, curEnvState, effectiveShelter, simStepDt, qualityProfile };
}
