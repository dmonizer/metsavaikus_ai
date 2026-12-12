import type {
  BiomeId,
  FeatureType,
  GaitType,
  PlayerActivity,
  StructuralCondition,
  SurfaceMaterial,
  WeatherType,
} from './domain';
import type { Vector3 } from './primitives';

export type EventOrigin = 'player' | 'environment' | 'stochastic';

export interface SimulationEvent<T = Record<string, unknown>> {
  id: string;
  type: string;
  origin: EventOrigin;
  simulationTimestamp: number;
  position?: Vector3;
  sourceEntityId?: string;
  targetEntityId?: string;
  intensity?: number;
  correlationId?: string;
  causationId?: string;
  chainDepth: number;
  dedupeKey?: string;
  dedupeWindowMs?: number;
  payload: T;
}

export interface StructureContext {
  id: string | null;
  quality: 'outdoor' | 'tent' | 'drafty_hut' | 'warm_house';
  profileId: string;
  enclosure: number; // 0..1
  roofCoverage: number; // 0..1
  hasRoof: boolean;
  roofMaterial: string;
  wallMaterial: string;
  condition: StructuralCondition;
  portalOpenness: number; // 0..1 (doors/openings openness)
  abandoned: boolean;
  roofDrainagePoint?: Vector3;
}

export interface FeatureDistanceSummary {
  riverM: number;
  bogM: number;
  waterM: number;
  roadM: number;
  villageM: number;
  campfireM: number;
  shelterM: number;
}

export interface WeatherHistoryState {
  lastRainEndSimMs: number | null;
  accumulatedRainMm: number;
  rainDurationMs: number;
  timeSinceLastRainMs: number;
}

export interface WorldContext {
  simulationTimeMs: number;
  timeOfDayHours: number; // 0..24
  simulationDay: number;
  timeAcceleration: number;
  astronomy: {
    sunElevationDeg: number;
    moonElevationDeg: number;
    moonAboveHorizon: boolean;
    moonPhase: number; // 0..1
    isNight: boolean;
    sunriseHour: number;
    sunsetHour: number;
  };
  weather: {
    type: WeatherType;
    precipitation: 'none' | 'rain' | 'snow';
    intensity: number; // 0..1
    windSpeed: number; // 0..1+
    windDirectionRad: number;
    fogDensity: number;
  };
  weatherHistory: WeatherHistoryState;
  geography: {
    elevationM: number;
    season: 'spring' | 'summer' | 'autumn' | 'winter';
    temperatureC: number;
    snowDepthM: number;
    regionId: string;
    biomeComposition: Partial<Record<BiomeId, number>>;
    featureDistances: FeatureDistanceSummary;
  };
  listener: {
    id: string;
    position: Vector3;
    forward: Vector3;
    velocity: Vector3;
    biome: BiomeId;
    regionId: string;
    underwater: boolean;
    waterDepthM: number;
  };
  player: {
    activity: PlayerActivity;
    gait: GaitType | null;
    crouching?: boolean;
    isMoving?: boolean;
    speedMps: number;
    stamina: number; // 0..100
    exertion: number; // 0..1
    tiredness: number; // 0..100
    wetness: number; // 0..100
    wearingRainJacket: boolean;
    seatedInTent: boolean;
    surfaceMaterial: SurfaceMaterial;
    surfaceWetness: number; // 0..1
    distanceMovedTotal: number;
    groundFootstepsTotal?: number;
    nearLitCampfireFactor: number; // 0..1
    nearestCampfirePos?: Vector3;
  };
  structure: StructureContext;
  settings: {
    muted: boolean;
    masterVolume: number;
    musicEnabled: boolean;
    musicVolume: number;
    useEmbeddedThunderAmbience: boolean;
  };
}

export interface SpatialQueryResult {
  position: Vector3;
  featureFound: boolean;
}

export interface SpatialQueryProvider {
  findPointOnFeature(
    feature: FeatureType,
    listenerPos: Vector3,
    minDistM: number,
    maxDistM: number,
    rngNext: () => number
  ): SpatialQueryResult | null;
  computeOcclusionFactor?(listenerPos: Vector3, sourcePos: Vector3): number;
}
