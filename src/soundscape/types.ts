import type { SpatialMode } from './types/authoredDefinitions';

import type {
  BiomeId,
  FeatureType,
  GaitType,
  PlayerActivity,
  StructuralCondition,
  SurfaceMaterial,
  WeatherType,
} from './types/domain';

import type { BusId, Vector3 } from './types/primitives';

import type { TriggerType } from './types/triggers';

export type {
  AcousticCategoryTransmission,
  AcousticProfile,
  AssetDefinition,
  BiomeLayerRef,
  BiomeProfile,
  BusDefinition,
  ConcurrencyPolicy,
  ConditionLossPolicy,
  DisturbanceEffectDef,
  DisturbanceProfile,
  DuckingRule,
  EngineBudgetsConfig,
  EventReactionDefinition,
  MaterialActionRef,
  MaterialProfile,
  MaterialReactionRule,
  MusicProfile,
  OverlapPolicy,
  PlaybackAssetRef,
  PlaybackConfig,
  SelectionMode,
  SoundDefinition,
  SoundscapeConfig,
  SpatialConfig,
  SpatialMode,
} from './types/authoredDefinitions';

export type {
  ComparisonOp,
  ConditionNode,
  ConditionObject,
  DistanceToFeatureCondition,
  TimeConditionDef,
} from './types/conditions';

export type {
  BiomeId,
  FeatureType,
  GaitType,
  PlayerActivity,
  StructuralCondition,
  SurfaceMaterial,
  WeatherType,
} from './types/domain';

export type {
  BusId,
  ClockDomain,
  DistanceInput,
  DurationInput,
  RangeInput,
  TimeWindowDef,
  Vector3,
} from './types/primitives';

export type {
  LimitsDef,
  QuotaPeriod,
  QuotaScope,
  ScheduleDef,
  TriggerDef,
  TriggerType,
} from './types/triggers';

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

export interface ValidationIssue {
  file: string;
  definition: string;
  property: string;
  message: string;
  severity: 'error' | 'warning';
}

export type InstanceLifecycleState =
  | 'scheduled'
  | 'starting'
  | 'playing'
  | 'paused'
  | 'virtualised'
  | 'stopping'
  | 'stopped'
  | 'completed';

export interface ActiveVoiceSnapshot {
  instanceId: string;
  soundId: string;
  assetId: string;
  bus: BusId;
  state: InstanceLifecycleState;
  spatialMode: SpatialMode;
  position: Vector3 | null;
  distanceM: number | null;
  effectiveGain: number;
  lowpassHz: number;
  pitch: number;
  loopCountTarget: number | 'infinite';
  loopsCompleted: number;
  elapsedSec: number;
  durationSec: number;
  reason: string;
  isAudition?: boolean;
  userPaused?: boolean;
  stoppedAtRealMs?: number;
}

export interface RuleDiagnosticsRow {
  soundId: string;
  triggerType: TriggerType;
  bus: BusId;
  eligible: boolean;
  reasons: string[];
  quotaUsed: number;
  quotaTarget: number | null;
  quotaMax: number | null;
  cooldownRemainingSimSec: number;
  nextScheduledSimSec: number | null;
}

export interface ActiveDisturbanceSnapshot {
  instanceId: string;
  profileId: string;
  origin: Vector3;
  radiusM: number;
  distanceFromListenerM: number;
  attenuationAtListener: number;
  effects: Array<{
    target: string;
    currentGainMult: number;
    blockingNewEvents: boolean;
    remainingRecoveryDelaySimSec: number;
    remainingRecoveryFadeSimSec: number;
  }>;
}

export interface DiagnosticsSnapshot {
  simulationTimeMs: number;
  timeOfDayHours: number;
  realTimeMs: number;
  timeAcceleration: number;
  backendKind: string;
  unsupportedBackendFeatures: string[];
  acoustics: {
    profileId: string;
    enclosure: number;
    roofCoverage: number;
    portalOpenness: number;
    exteriorGain: number;
    exteriorLowpassHz: number;
    roomReverb: number;
    underwater: boolean;
  };
  biomeMix: Array<{ biome: BiomeId; weight: number }>;
  voices: ActiveVoiceSnapshot[];
  stoppedVoices?: ActiveVoiceSnapshot[];
  virtualCount: number;
  activeCount: number;
  queuedCount: number;
  rules: RuleDiagnosticsRow[];
  disturbances: ActiveDisturbanceSnapshot[];
  recentEvents: Array<{
    id: string;
    type: string;
    origin: EventOrigin;
    timestampSimMs: number;
    correlationId?: string;
    causationId?: string;
    chainDepth: number;
  }>;
  music: {
    enabled: boolean;
    volume: number;
    activeProfileId: string | null;
    activeTrackId: string | null;
    state: InstanceLifecycleState | 'silent';
  };
  buses: Array<{
    id: BusId;
    parent: BusId | null;
    volume: number;
    muted: boolean;
    effectiveGain: number;
    activeVoices: number;
  }>;
  assetStatus: {
    loaded: number;
    pending: number;
    failed: string[];
    procedural: number;
  };
  validationIssues: ValidationIssue[];
}

export interface PersistedSoundscapeState {
  version: number;
  simulationTimeMs: number;
  rngState: number;
  weatherHistory: WeatherHistoryState;
  windowStates: Array<{
    key: string;
    sampledTarget: number | null;
    count: number;
    lastTriggeredSimMs: number | null;
  }>;
  cooldowns: Array<{
    key: string;
    untilSimMs: number;
  }>;
  pendingReactions: Array<{
    id: string;
    reactionId: string;
    executeAtSimMs: number;
    sourceEvent: SimulationEvent;
    reservedQuotaKey?: string;
  }>;
  disturbances: Array<{
    instanceId: string;
    profileId: string;
    origin: Vector3;
    createdAtSimMs: number;
    radiusM: number;
    intensity: number;
    targets: Array<{
      target: string;
      recoveryDelayEndSimMs: number;
      recoveryFadeEndSimMs: number;
    }>;
  }>;
  preferences: {
    muted: boolean;
    masterVolume: number;
    musicEnabled: boolean;
    musicVolume: number;
    busVolumes: Record<string, number>;
    busMuted: Record<string, boolean>;
  };
  music: {
    activeProfileId: string | null;
    shuffleBagIndices: Record<string, number[]>;
    nextAllowedPlayRealMs: number;
  };
}
