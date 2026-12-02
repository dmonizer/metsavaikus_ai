import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import { MockAudioBackend } from './audioBackend';
import { ManualClock, SeededRng } from './clocks';
import type {
  SoundscapeConfig,
  SpatialQueryProvider,
  Vector3,
  WorldContext,
} from './types';
import { SoundscapeEngine } from './soundscapeEngine';

export function makeWorld(overrides?: Partial<{
  simMs: number;
  hour: number;
  day: number;
  timeAccel: number;
  weather: WorldContext['weather']['type'];
  precip: 'none' | 'rain';
  intensity: number;
  windSpeed: number;
  biome: WorldContext['listener']['biome'];
  biomeComp: WorldContext['geography']['biomeComposition'];
  pos: Vector3;
  forward: Vector3;
  waterM: number;
  riverM: number;
  shelterM: number;
  campfireM: number;
  activity: WorldContext['player']['activity'];
  gait: WorldContext['player']['gait'];
  speedMps: number;
  isMoving: boolean;
  surface: WorldContext['player']['surfaceMaterial'];
  distMoved: number;
  exertion: number;
  stamina: number;
  tiredness: number;
  nearCampfire: number;
  structure: Partial<WorldContext['structure']>;
  musicEnabled: boolean;
  muted: boolean;
  useEmbeddedThunder: boolean;
}>): WorldContext {
  const hour = overrides?.hour ?? 10;
  const isNight = hour >= 21.5 || hour < 4.5;
  const biome = overrides?.biome ?? 'forest';
  return {
    simulationTimeMs: overrides?.simMs ?? 0,
    timeOfDayHours: hour,
    simulationDay: overrides?.day ?? 1,
    timeAcceleration: overrides?.timeAccel ?? 1,
    astronomy: {
      sunElevationDeg: isNight ? -18 : 38,
      moonElevationDeg: isNight ? 28 : -15,
      moonAboveHorizon: isNight,
      moonPhase: 0.75,
      isNight,
      sunriseHour: 4.8,
      sunsetHour: 20.8,
    },
    weather: {
      type: overrides?.weather ?? 'clear',
      precipitation: overrides?.precip ?? 'none',
      intensity: overrides?.intensity ?? 0,
      windSpeed: overrides?.windSpeed ?? 0.4,
      windDirectionRad: 0.5,
      fogDensity: 0.005,
    },
    weatherHistory: {
      lastRainEndSimMs: null,
      accumulatedRainMm: 0,
      rainDurationMs: 0,
      timeSinceLastRainMs: Infinity,
    },
    geography: {
      elevationM: 12,
      season: 'autumn',
      temperatureC: isNight ? 7 : 15,
      snowDepthM: 0,
      regionId: `estonia_${biome}`,
      biomeComposition: overrides?.biomeComp ?? { [biome]: 1 },
      featureDistances: {
        riverM: overrides?.riverM ?? 200,
        bogM: 250,
        waterM: overrides?.waterM ?? 200,
        roadM: 60,
        villageM: 400,
        campfireM: overrides?.campfireM ?? 180,
        shelterM: overrides?.shelterM ?? 100,
      },
    },
    listener: {
      id: 'player',
      position: overrides?.pos ?? { x: 0, y: 1.7, z: 0 },
      forward: overrides?.forward ?? { x: 0, y: 0, z: -1 },
      velocity: { x: 0, y: 0, z: 0 },
      biome,
      regionId: `estonia_${biome}`,
      underwater: false,
      waterDepthM: 0,
    },
    player: {
      activity: overrides?.activity ?? 'idle',
      gait: overrides?.gait ?? null,
      isMoving: overrides?.isMoving,
      speedMps: overrides?.speedMps ?? (overrides?.activity && overrides.activity !== 'idle' && overrides.activity !== 'stationary' && overrides.activity !== 'sleeping' ? 4.5 : 0),
      stamina: overrides?.stamina ?? 90,
      exertion: overrides?.exertion ?? 0.05,
      tiredness: overrides?.tiredness ?? 5,
      wetness: 0,
      wearingRainJacket: false,
      seatedInTent: false,
      surfaceMaterial: overrides?.surface ?? 'forest_floor',
      surfaceWetness: 0.1,
      distanceMovedTotal: overrides?.distMoved ?? 0,
      nearLitCampfireFactor: overrides?.nearCampfire ?? 0,
    },
    structure: {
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
      ...overrides?.structure,
    },
    settings: {
      muted: overrides?.muted ?? false,
      masterVolume: 1,
      musicEnabled: overrides?.musicEnabled ?? true,
      musicVolume: 0.25,
      useEmbeddedThunderAmbience: overrides?.useEmbeddedThunder ?? false,
    },
  };
}

export function createTestEngine(opts?: {
  config?: SoundscapeConfig;
  seed?: number;
  spatialQuery?: SpatialQueryProvider;
}) {
  const realClock = new ManualClock(1000);
  const backend = new MockAudioBackend();
  const rng = new SeededRng(opts?.seed ?? 1337);
  const engine = new SoundscapeEngine({
    config: opts?.config ?? DEFAULT_SOUNDSCAPE_CONFIG,
    backend,
    realClock,
    rng,
    spatialQuery: opts?.spatialQuery,
  });
  return { engine, backend, realClock, rng };
}
