import type { SpatialMode } from './types/authoredDefinitions';

import type { BiomeId } from './types/domain';

import type { BusId, Vector3 } from './types/primitives';

import type { TriggerType } from './types/triggers';

import type { EventOrigin, SimulationEvent, WeatherHistoryState } from './types/worldContext';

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

export type {
  EventOrigin,
  FeatureDistanceSummary,
  SimulationEvent,
  SpatialQueryProvider,
  SpatialQueryResult,
  StructureContext,
  WeatherHistoryState,
  WorldContext,
} from './types/worldContext';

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
