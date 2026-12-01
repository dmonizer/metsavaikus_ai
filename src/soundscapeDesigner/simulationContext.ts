import { parseDistanceM, parseTimeToMinutes } from '../soundscape/clocks';
import type {
  AcousticProfile,
  BiomeId,
  ConditionNode,
  DistanceToFeatureCondition,
  FeatureType,
  GaitType,
  PlayerActivity,
  SoundDefinition,
  SoundscapeConfig,
  SpatialQueryProvider,
  SurfaceMaterial,
  WeatherType,
  WorldContext,
} from '../soundscape/types';

export const ALL_BIOME_IDS: readonly BiomeId[] = [
  'forest',
  'thicket',
  'meadow',
  'road',
  'village',
  'abandoned',
  'marsh',
  'swamp',
  'island',
];

export const ALL_WEATHER_TYPES: readonly WeatherType[] = [
  'clear',
  'cloudy',
  'mist',
  'light_rain',
  'rain',
  'storm',
];

export const ALL_PLAYER_ACTIVITIES: readonly PlayerActivity[] = [
  'idle',
  'stationary',
  'walking',
  'running',
  'sprinting',
  'crouching',
  'wading',
  'swimming',
  'sleeping',
];

export const ALL_SURFACE_MATERIALS: readonly SurfaceMaterial[] = [
  'forest_floor',
  'grass',
  'gravel',
  'soil',
  'mud',
  'wood',
  'wooden_boardwalk',
  'wooden_floor',
  'decrepit_wooden_floor',
  'stone',
  'concrete',
  'metal',
  'glass',
  'snow',
  'ice',
  'water',
];

export const ALL_FEATURE_TYPES: readonly FeatureType[] = [
  'river',
  'bog',
  'water',
  'road',
  'village',
  'campfire',
  'shelter',
];

export interface DesignerSimulationState {
  biome: BiomeId;
  secondaryBiome: BiomeId | null;
  secondaryBiomeWeight: number;
  timeOfDayHours: number;
  timeScale: number;
  weather: WeatherType;
  weatherIntensity: number;
  windSpeed: number;
  fogDensity: number;
  recentRainMinutesAgo: number | null;
  accumulatedRainMm: number;
  structureProfileId: string;
  portalOpenness: number;
  abandonedStructure: boolean;
  playerActivity: PlayerActivity;
  surfaceMaterial: SurfaceMaterial;
  surfaceWetness: number;
  stamina: number;
  exertion: number;
  tiredness: number;
  wetness: number;
  wearingRainJacket: boolean;
  seatedInTent: boolean;
  underwater: boolean;
  waterDepthM: number;
  featureDistances: Record<FeatureType, number>;
  nearLitCampfireFactor: number;
  season: 'spring' | 'summer' | 'autumn' | 'winter';
  temperatureC: number;
  snowDepthM: number;
  elevationM: number;
  masterVolume: number;
  muted: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  useEmbeddedThunderAmbience: boolean;
}

export function createDefaultSimulationState(): DesignerSimulationState {
  return {
    biome: 'meadow',
    secondaryBiome: null,
    secondaryBiomeWeight: 0,
    timeOfDayHours: 10.5,
    timeScale: 1,
    weather: 'clear',
    weatherIntensity: 0,
    windSpeed: 0.45,
    fogDensity: 0.05,
    recentRainMinutesAgo: null,
    accumulatedRainMm: 0,
    structureProfileId: 'outdoor',
    portalOpenness: 0.2,
    abandonedStructure: false,
    playerActivity: 'idle',
    surfaceMaterial: 'grass',
    surfaceWetness: 0.1,
    stamina: 95,
    exertion: 0.08,
    tiredness: 12,
    wetness: 0,
    wearingRainJacket: false,
    seatedInTent: false,
    underwater: false,
    waterDepthM: 0,
    featureDistances: {
      river: 120,
      bog: 150,
      water: 90,
      road: 80,
      village: 180,
      campfire: 100,
      shelter: 80,
    },
    nearLitCampfireFactor: 0,
    season: 'autumn',
    temperatureC: 14,
    snowDepthM: 0,
    elevationM: 12,
    masterVolume: 0.85,
    muted: false,
    musicEnabled: false,
    musicVolume: 0.25,
    useEmbeddedThunderAmbience: false,
  };
}

export function getDefaultSurfaceForBiome(biome: BiomeId): SurfaceMaterial {
  if (biome === 'meadow') return 'grass';
  if (biome === 'road') return 'gravel';
  if (biome === 'swamp' || biome === 'marsh') return 'mud';
  if (biome === 'village') return 'soil';
  return 'forest_floor';
}

export function getWeatherDefaults(weather: WeatherType): Pick<
  DesignerSimulationState,
  'weather' | 'weatherIntensity' | 'windSpeed' | 'fogDensity' | 'surfaceWetness'
> {
  switch (weather) {
    case 'clear':
      return { weather, weatherIntensity: 0, windSpeed: 0.38, fogDensity: 0.03, surfaceWetness: 0.05 };
    case 'cloudy':
      return { weather, weatherIntensity: 0.1, windSpeed: 0.52, fogDensity: 0.12, surfaceWetness: 0.15 };
    case 'mist':
      return { weather, weatherIntensity: 0.18, windSpeed: 0.22, fogDensity: 0.72, surfaceWetness: 0.35 };
    case 'light_rain':
      return { weather, weatherIntensity: 0.35, windSpeed: 0.45, fogDensity: 0.28, surfaceWetness: 0.6 };
    case 'rain':
      return { weather, weatherIntensity: 0.72, windSpeed: 0.65, fogDensity: 0.38, surfaceWetness: 0.9 };
    case 'storm':
      return { weather, weatherIntensity: 1.0, windSpeed: 1.15, fogDensity: 0.48, surfaceWetness: 1.0 };
  }
}

function inferStructureQuality(profile: AcousticProfile | undefined): WorldContext['structure']['quality'] {
  if (!profile || profile.id === 'outdoor' || profile.enclosure <= 0.05) return 'outdoor';
  if (profile.id === 'tent' || profile.wallMaterial === 'canvas') return 'tent';
  if (profile.enclosure >= 0.85 && profile.condition === 'intact') return 'warm_house';
  return 'drafty_hut';
}

function computeSpeedForActivity(activity: PlayerActivity): number {
  switch (activity) {
    case 'walking':
      return 3.4;
    case 'running':
      return 5.4;
    case 'sprinting':
      return 6.8;
    case 'crouching':
      return 1.7;
    case 'wading':
      return 2.1;
    case 'swimming':
      return 2.3;
    default:
      return 0;
  }
}

function computeGaitForActivity(activity: PlayerActivity): GaitType | null {
  switch (activity) {
    case 'walking':
      return 'walk';
    case 'running':
    case 'sprinting':
      return 'run';
    case 'crouching':
      return 'crouch';
    case 'wading':
      return 'wade';
    case 'swimming':
      return 'swim';
    default:
      return null;
  }
}

export function buildDesignerWorldContext(
  sim: DesignerSimulationState,
  acoustics: readonly AcousticProfile[],
  simulationTimeMs: number,
  distanceMovedTotal: number
): WorldContext {
  const hour = ((sim.timeOfDayHours % 24) + 24) % 24;
  const sunriseHour = 4.8;
  const sunsetHour = 20.8;
  const dayFraction = Math.sin(((hour - sunriseHour) / (sunsetHour - sunriseHour)) * Math.PI);
  const sunElevationDeg = hour >= sunriseHour && hour <= sunsetHour ? Math.max(0.5, dayFraction * 52) : -18;
  const isNight = hour < sunriseHour || hour > sunsetHour;
  const moonAboveHorizon = isNight || hour >= 20.5 || hour <= 5.2;
  const moonElevationDeg = moonAboveHorizon ? 26 : -20;

  const precipitation: WorldContext['weather']['precipitation'] =
    sim.weather === 'rain' || sim.weather === 'light_rain' || sim.weather === 'storm'
      ? 'rain'
      : 'none';

  const profile = acoustics.find((a) => a.id === sim.structureProfileId) ?? acoustics[0];
  const quality = inferStructureQuality(profile);

  const biomeComposition: Partial<Record<BiomeId, number>> = {};
  if (sim.secondaryBiome && sim.secondaryBiome !== sim.biome && sim.secondaryBiomeWeight > 0.01) {
    const second = Math.max(0, Math.min(0.95, sim.secondaryBiomeWeight));
    biomeComposition[sim.biome] = Number((1 - second).toFixed(2));
    biomeComposition[sim.secondaryBiome] = Number(second.toFixed(2));
  } else {
    biomeComposition[sim.biome] = 1;
  }

  const speedMps = computeSpeedForActivity(sim.playerActivity);
  const isMoving = speedMps > 0.05;
  const gait = computeGaitForActivity(sim.playerActivity);
  const campfirePos =
    sim.nearLitCampfireFactor > 0.05 || sim.featureDistances.campfire < 25
      ? { x: Math.max(1.5, Math.min(18, sim.featureDistances.campfire)), y: 0.4, z: 1.2 }
      : undefined;

  const isRaining = precipitation === 'rain';
  const timeSinceLastRainMs = isRaining
    ? 0
    : sim.recentRainMinutesAgo !== null
      ? sim.recentRainMinutesAgo * 60_000
      : Infinity;
  const lastRainEndSimMs =
    !isRaining && sim.recentRainMinutesAgo !== null
      ? Math.max(0, simulationTimeMs - sim.recentRainMinutesAgo * 60_000)
      : null;

  return {
    simulationTimeMs,
    timeOfDayHours: hour,
    simulationDay: 1 + Math.floor(simulationTimeMs / 86_400_000),
    timeAcceleration: Math.max(0.01, sim.timeScale || 1),
    astronomy: {
      sunElevationDeg,
      moonElevationDeg,
      moonAboveHorizon,
      moonPhase: 0.72,
      isNight,
      sunriseHour,
      sunsetHour,
    },
    weather: {
      type: sim.weather,
      precipitation,
      intensity: sim.weatherIntensity,
      windSpeed: sim.windSpeed,
      windDirectionRad: 0.65,
      fogDensity: sim.fogDensity,
    },
    weatherHistory: {
      lastRainEndSimMs,
      accumulatedRainMm: isRaining ? Math.max(3, sim.accumulatedRainMm) : sim.accumulatedRainMm,
      rainDurationMs: isRaining ? 600_000 : sim.recentRainMinutesAgo !== null ? 900_000 : 0,
      timeSinceLastRainMs,
    },
    geography: {
      elevationM: sim.elevationM,
      season: sim.season,
      temperatureC: sim.temperatureC,
      snowDepthM: sim.snowDepthM,
      regionId: `estonia_baltic_${sim.biome}`,
      biomeComposition,
      featureDistances: {
        riverM: sim.featureDistances.river,
        bogM: sim.featureDistances.bog,
        waterM: sim.featureDistances.water,
        roadM: sim.featureDistances.road,
        villageM: sim.featureDistances.village,
        campfireM: sim.featureDistances.campfire,
        shelterM: sim.featureDistances.shelter,
      },
    },
    listener: {
      id: 'designer_listener',
      position: { x: 0, y: 1.7, z: 0 },
      forward: { x: 0, y: 0, z: -1 },
      velocity: { x: 0, y: 0, z: -speedMps },
      biome: sim.biome,
      regionId: `estonia_baltic_${sim.biome}`,
      underwater: sim.underwater,
      waterDepthM: sim.underwater ? Math.max(1.8, sim.waterDepthM) : sim.waterDepthM,
    },
    player: {
      activity: sim.playerActivity,
      gait,
      crouching: sim.playerActivity === 'crouching',
      isMoving,
      speedMps,
      stamina: sim.stamina,
      exertion: sim.exertion,
      tiredness: sim.tiredness,
      wetness: sim.wetness,
      wearingRainJacket: sim.wearingRainJacket,
      seatedInTent: sim.seatedInTent,
      surfaceMaterial: sim.surfaceMaterial,
      surfaceWetness: sim.surfaceWetness,
      distanceMovedTotal,
      nearLitCampfireFactor: sim.nearLitCampfireFactor,
      nearestCampfirePos: campfirePos,
    },
    structure: {
      id: quality === 'outdoor' ? null : `designer_${profile?.id ?? 'structure'}`,
      quality,
      profileId: profile?.id ?? 'outdoor',
      enclosure: profile?.enclosure ?? 0,
      roofCoverage: profile?.roofCoverage ?? 0,
      hasRoof: (profile?.roofCoverage ?? 0) > 0.25,
      roofMaterial: profile?.roofMaterial ?? 'none',
      wallMaterial: profile?.wallMaterial ?? 'none',
      condition: profile?.condition ?? 'intact',
      portalOpenness: sim.portalOpenness,
      abandoned: sim.abandonedStructure,
      roofDrainagePoint: { x: 2.2, y: 2.6, z: -1.4 },
    },
    settings: {
      muted: sim.muted,
      masterVolume: sim.masterVolume,
      musicEnabled: sim.musicEnabled,
      musicVolume: sim.musicVolume,
      useEmbeddedThunderAmbience: sim.useEmbeddedThunderAmbience,
    },
  };
}

export function createDesignerSpatialQueryProvider(
  getSimState: () => DesignerSimulationState
): SpatialQueryProvider {
  return {
    findPointOnFeature(feature, listenerPos, minDistM, maxDistM, rngNext) {
      const sim = getSimState();
      const configuredDist = sim.featureDistances[feature];
      if (!Number.isFinite(configuredDist) || configuredDist > Math.max(maxDistM * 2, 160)) {
        return null;
      }
      const dist = Math.max(minDistM, Math.min(maxDistM, Math.max(2, configuredDist)));
      const angle = rngNext() * Math.PI * 2;
      return {
        position: {
          x: listenerPos.x + Math.cos(angle) * dist,
          y: 0.2,
          z: listenerPos.z + Math.sin(angle) * dist,
        },
        featureFound: true,
      };
    },
    computeOcclusionFactor() {
      return 0;
    },
  };
}

export interface ContextSensitivitySummary {
  hasTime: boolean;
  timeWindows: Array<{ from: string; to: string }>;
  expectsNight: boolean | null;
  hasWeather: boolean;
  weatherTypes: WeatherType[];
  needsWind: boolean;
  needsPostRain: boolean;
  hasBiome: boolean;
  biomes: BiomeId[];
  hasStructure: boolean;
  needsRoof: boolean | null;
  hasFeature: boolean;
  features: Array<{ type: FeatureType; maxM?: number; minM?: number }>;
  hasPlayer: boolean;
  hasMusicSettings: boolean;
  triggerEvents: string[];
}

function collectConditionSensitivities(
  node: ConditionNode | undefined,
  summary: ContextSensitivitySummary,
  negated = false
): void {
  if (!node || typeof node !== 'object') return;

  if (Array.isArray(node.all)) {
    for (const child of node.all) collectConditionSensitivities(child, summary, negated);
  }
  if (Array.isArray(node.any)) {
    for (const child of node.any) collectConditionSensitivities(child, summary, negated);
  }
  if (node.not) {
    collectConditionSensitivities(node.not, summary, !negated);
  }
  if (node.time) {
    summary.hasTime = true;
    if (node.time.from && node.time.to) {
      summary.timeWindows.push({ from: node.time.from, to: node.time.to });
    }
    if (Array.isArray(node.time.windows)) {
      for (const w of node.time.windows) {
        if (Array.isArray(w)) summary.timeWindows.push({ from: w[0], to: w[1] });
        else if (w.from && w.to) summary.timeWindows.push({ from: w.from, to: w.to });
      }
    }
  }

  for (const [key, val] of Object.entries(node)) {
    if (key === 'all' || key === 'any' || key === 'not' || key === 'time' || key === 'custom' || key === 'durationMs' || key === 'hysteresisMs') {
      continue;
    }

    if (key === 'astronomy.is_night' || key === 'astronomy.moon_above_horizon' || key === 'astronomy.sun_elevation_deg') {
      summary.hasTime = true;
      if (key === 'astronomy.is_night' && typeof val === 'boolean') {
        summary.expectsNight = negated ? !val : val;
      }
    }

    if (key.startsWith('weather.')) {
      summary.hasWeather = true;
      if (key === 'weather.type') {
        if (typeof val === 'string' && ALL_WEATHER_TYPES.includes(val as WeatherType)) {
          if (!negated) summary.weatherTypes.push(val as WeatherType);
        } else if (val && typeof val === 'object') {
          const op = val as { eq?: unknown; in?: unknown[]; not_in?: unknown[] };
          if (typeof op.eq === 'string' && ALL_WEATHER_TYPES.includes(op.eq as WeatherType)) {
            summary.weatherTypes.push(op.eq as WeatherType);
          }
          if (Array.isArray(op.in)) {
            for (const item of op.in) {
              if (typeof item === 'string' && ALL_WEATHER_TYPES.includes(item as WeatherType)) {
                summary.weatherTypes.push(item as WeatherType);
              }
            }
          }
          if (Array.isArray(op.not_in)) {
            for (const wt of ALL_WEATHER_TYPES) {
              if (!op.not_in.includes(wt)) summary.weatherTypes.push(wt);
            }
          }
        }
      }
      if (key === 'weather.windSpeed' || key === 'weather.wind_speed') {
        summary.needsWind = true;
      }
    }

    if (key.startsWith('weather_history.')) {
      summary.hasWeather = true;
      summary.needsPostRain = true;
    }

    if (key === 'listener.biome' || key === 'source.biome') {
      summary.hasBiome = true;
      if (typeof val === 'string' && ALL_BIOME_IDS.includes(val as BiomeId)) {
        summary.biomes.push(val as BiomeId);
      } else if (val && typeof val === 'object') {
        const op = val as { eq?: unknown; in?: unknown[] };
        if (typeof op.eq === 'string' && ALL_BIOME_IDS.includes(op.eq as BiomeId)) {
          summary.biomes.push(op.eq as BiomeId);
        }
        if (Array.isArray(op.in)) {
          for (const item of op.in) {
            if (typeof item === 'string' && ALL_BIOME_IDS.includes(item as BiomeId)) {
              summary.biomes.push(item as BiomeId);
            }
          }
        }
      }
    }

    if (key.startsWith('structure.') || key.startsWith('source.structure.')) {
      summary.hasStructure = true;
      if (key.endsWith('has_roof') && typeof val === 'boolean') {
        summary.needsRoof = negated ? !val : val;
      }
    }

    if (key === 'listener.distance_to_feature' || key === 'source.distance_to_feature') {
      summary.hasFeature = true;
      const spec = val as DistanceToFeatureCondition;
      if (spec && typeof spec === 'object' && spec.type) {
        const maxVal = spec.lte ?? spec.lt;
        const minVal = spec.gte ?? spec.gt;
        summary.features.push({
          type: spec.type,
          maxM: maxVal !== undefined ? parseDistanceM(maxVal) : undefined,
          minM: minVal !== undefined ? parseDistanceM(minVal) : undefined,
        });
      }
    }

    if (key.startsWith('player.') || key === 'listener.underwater' || key === 'listener.water_depth') {
      summary.hasPlayer = true;
    }

    if (key.startsWith('settings.music')) {
      summary.hasMusicSettings = true;
    }
  }
}

export function createEmptySensitivitySummary(): ContextSensitivitySummary {
  return {
    hasTime: false,
    timeWindows: [],
    expectsNight: null,
    hasWeather: false,
    weatherTypes: [],
    needsWind: false,
    needsPostRain: false,
    hasBiome: false,
    biomes: [],
    hasStructure: false,
    needsRoof: null,
    hasFeature: false,
    features: [],
    hasPlayer: false,
    hasMusicSettings: false,
    triggerEvents: [],
  };
}

function dedupeSummary(summary: ContextSensitivitySummary): ContextSensitivitySummary {
  const uniqueFeatures = new Map<FeatureType, { type: FeatureType; maxM?: number; minM?: number }>();
  for (const f of summary.features) {
    const prev = uniqueFeatures.get(f.type);
    if (!prev) {
      uniqueFeatures.set(f.type, { ...f });
    } else {
      uniqueFeatures.set(f.type, {
        type: f.type,
        maxM:
          prev.maxM !== undefined && f.maxM !== undefined
            ? Math.min(prev.maxM, f.maxM)
            : prev.maxM ?? f.maxM,
        minM:
          prev.minM !== undefined && f.minM !== undefined
            ? Math.max(prev.minM, f.minM)
            : prev.minM ?? f.minM,
      });
    }
  }
  return {
    ...summary,
    weatherTypes: Array.from(new Set(summary.weatherTypes)),
    biomes: Array.from(new Set(summary.biomes)),
    features: Array.from(uniqueFeatures.values()),
    triggerEvents: Array.from(new Set(summary.triggerEvents)),
  };
}

export function extractSensitivitiesForSound(sound: SoundDefinition): ContextSensitivitySummary {
  const summary = createEmptySensitivitySummary();
  collectConditionSensitivities(sound.conditions, summary);
  if (sound.trigger.type === 'event') {
    if (sound.trigger.event) summary.triggerEvents.push(sound.trigger.event);
    if (sound.trigger.events) summary.triggerEvents.push(...sound.trigger.events);
  }
  if (sound.spatial.onFeature) {
    summary.hasFeature = true;
    summary.features.push({ type: sound.spatial.onFeature, maxM: 25 });
  }
  if (sound.gaitRole) {
    summary.hasPlayer = true;
  }
  return dedupeSummary(summary);
}

export function extractSensitivitiesForBiome(
  biomeId: BiomeId,
  config: SoundscapeConfig
): ContextSensitivitySummary {
  const summary = createEmptySensitivitySummary();
  summary.hasBiome = true;
  summary.biomes.push(biomeId);

  const biome = config.biomes.find((b) => b.id === biomeId);
  const soundMap = new Map(config.sounds.map((s) => [s.id, s]));

  if (biome) {
    for (const layer of biome.layers) {
      const sound = soundMap.get(layer.sound);
      if (sound) collectConditionSensitivities(sound.conditions, summary);
    }
  }

  for (const sound of config.sounds) {
    const sSummary = extractSensitivitiesForSound(sound);
    if (sSummary.biomes.includes(biomeId)) {
      collectConditionSensitivities(sound.conditions, summary);
      if (sound.spatial.onFeature) {
        summary.hasFeature = true;
        summary.features.push({ type: sound.spatial.onFeature, maxM: 25 });
      }
    }
  }

  const deduped = dedupeSummary(summary);
  return {
    ...deduped,
    biomes: [biomeId],
  };
}

export function extractSensitivitiesForCondition(
  condition: ConditionNode | undefined,
  events: string[] = []
): ContextSensitivitySummary {
  const summary = createEmptySensitivitySummary();
  collectConditionSensitivities(condition, summary);
  summary.triggerEvents.push(...events);
  return dedupeSummary(summary);
}

export function computeMidpointHour(from: string, to: string): number {
  const fromM = parseTimeToMinutes(from);
  const toM = parseTimeToMinutes(to);
  if (!Number.isFinite(fromM) || !Number.isFinite(toM)) return 12;
  if (fromM <= toM) {
    return ((fromM + toM) / 2) / 60;
  }
  const span = 1440 - fromM + toM;
  return (((fromM + span / 2) % 1440) / 60);
}

export function buildContextPatchFromSensitivity(
  summary: ContextSensitivitySummary,
  current: DesignerSimulationState
): Partial<DesignerSimulationState> {
  const patch: Partial<DesignerSimulationState> = {};

  if (summary.biomes.length > 0 && !summary.biomes.includes(current.biome)) {
    patch.biome = summary.biomes[0];
    patch.secondaryBiome = null;
    patch.secondaryBiomeWeight = 0;
    patch.surfaceMaterial = getDefaultSurfaceForBiome(summary.biomes[0]);
  }

  if (summary.timeWindows.length > 0) {
    patch.timeOfDayHours = computeMidpointHour(
      summary.timeWindows[0].from,
      summary.timeWindows[0].to
    );
  } else if (summary.expectsNight === true) {
    patch.timeOfDayHours = 23.0;
  } else if (summary.expectsNight === false) {
    patch.timeOfDayHours = 11.5;
  }

  if (summary.weatherTypes.length > 0) {
    const wt = summary.weatherTypes[0];
    Object.assign(patch, getWeatherDefaults(wt));
  }
  if (summary.needsWind) {
    patch.windSpeed = Math.max(current.windSpeed, 0.85);
  }
  if (summary.needsPostRain) {
    patch.weather = 'clear';
    patch.weatherIntensity = 0;
    patch.recentRainMinutesAgo = 3;
    patch.accumulatedRainMm = 4.5;
  }

  if (summary.needsRoof === true) {
    patch.structureProfileId = 'wooden_house';
  } else if (summary.needsRoof === false) {
    patch.structureProfileId = 'outdoor';
  }

  if (summary.features.length > 0) {
    const nextFeatures = { ...current.featureDistances };
    for (const f of summary.features) {
      if (f.maxM !== undefined) {
        nextFeatures[f.type] = Math.max(2, Math.min(nextFeatures[f.type], Math.floor(f.maxM * 0.5)));
      } else if (f.minM !== undefined) {
        nextFeatures[f.type] = Math.max(nextFeatures[f.type], Math.ceil(f.minM + 20));
      }
    }
    patch.featureDistances = nextFeatures;
    if (summary.features.some((f) => f.type === 'campfire' && (f.maxM ?? 100) < 30)) {
      patch.nearLitCampfireFactor = 0.85;
    }
  }

  if (summary.hasMusicSettings) {
    patch.musicEnabled = true;
    patch.musicVolume = Math.max(current.musicVolume, 0.35);
  }

  return patch;
}

export function formatHourHHMM(hours: number): string {
  const norm = ((hours % 24) + 24) % 24;
  const h = Math.floor(norm);
  const m = Math.floor((norm - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
