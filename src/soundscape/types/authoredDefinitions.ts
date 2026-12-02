import type { ConditionNode } from './conditions';
import type {
  BiomeId,
  FeatureType,
  GaitType,
  StructuralCondition,
  SurfaceMaterial,
} from './domain';
import type {
  BusId,
  ClockDomain,
  DistanceInput,
  DurationInput,
  RangeInput,
} from './primitives';
import type {
  LimitsDef,
  QuotaPeriod,
  QuotaScope,
  ScheduleDef,
  TriggerDef,
} from './triggers';

export interface DuckingRule {
  targetBus: BusId;
  gain: number;
  attackMs?: DurationInput;
  releaseMs?: DurationInput;
}

export interface BusDefinition {
  id: BusId;
  parent?: BusId | null;
  volume?: number;
  muted?: boolean;
  maxConcurrency?: number;
  priority?: number;
  bypassEnvironmentalAttenuation?: boolean;
  ducking?: DuckingRule[];
}

export interface AssetDefinition {
  id: string;
  file: string;
  weight?: number;
  preload?: boolean;
  streaming?: boolean;
  procedural?: boolean;
  proceduralKind?: string;
  embeddedThunder?: boolean;
  placeholder?: boolean;
  durationSec?: number;
  gainScale?: number;
  loopable?: boolean;
  tags?: string[];
}

export type ConcurrencyPolicy =
  | 'allow'
  | 'reject_new'
  | 'restart'
  | 'replace_oldest'
  | 'replace_quietest'
  | 'replace_lowest_priority'
  | 'queue'
  | 'virtualise';

export type ConditionLossPolicy =
  | 'finish'
  | 'fade_out'
  | 'crossfade'
  | 'pause'
  | 'stop_immediately';

export type SelectionMode = 'weighted' | 'random' | 'sequential' | 'shuffle_bag';

export interface PlaybackAssetRef {
  assetId: string;
  weight?: number;
}

export interface PlaybackConfig {
  volume?: RangeInput;
  pitch?: RangeInput;
  speed?: RangeInput;
  loop?: {
    count?: number | 'infinite';
    pause?: [DurationInput, DurationInput];
    preserveOffsetOnResume?: boolean;
  };
  fadeInMs?: DurationInput;
  fadeOutMs?: DurationInput;
  crossfadeMs?: DurationInput;
  onConditionLost?: ConditionLossPolicy;
  priority?: number;
  maxInstances?: number;
  concurrencyPolicy?: ConcurrencyPolicy;
  selection?: SelectionMode;
  avoidConsecutiveRepetition?: boolean;
  maxQueueAgeMs?: DurationInput;
  isLongGaitLoop?: boolean;
}

export type SpatialMode =
  | 'non_spatial'
  | 'world'
  | 'listener_relative'
  | 'player_attached'
  | 'moving_entity'
  | 'linear_feature'
  | 'area'
  | 'volume'
  | 'generated_point';

export interface SpatialConfig {
  mode: SpatialMode;
  attenuation?: 'none' | 'inverse_distance' | 'linear';
  referenceDistanceM?: DistanceInput;
  maximumDistanceM?: DistanceInput;
  rolloffFactor?: number;
  occlusion?: boolean;
  environmentalAcoustics?: boolean;
  doppler?: boolean;
  spawnDistanceM?: [DistanceInput, DistanceInput];
  elevationOffsetM?: RangeInput;
  onFeature?: FeatureType;
  attachTo?: string;
}

export interface SoundDefinition {
  id: string;
  extends?: string;
  $remove?: string[];
  bus: BusId;
  trigger: TriggerDef;
  assets: PlaybackAssetRef[];
  playback: PlaybackConfig;
  spatial: SpatialConfig;
  conditions?: ConditionNode;
  schedule?: ScheduleDef;
  limits?: LimitsDef;
  tags?: string[];
  gaitRole?: {
    surface?: SurfaceMaterial;
    gait?: GaitType;
  };
  embeddedThunderSuppressed?: boolean;
}

export interface MaterialActionRef {
  sound: string;
  volumeScale?: number;
  pitchScale?: number;
}

export interface MaterialReactionRule {
  event: string;
  probability?: number;
  sound: string;
  delayMs?: [DurationInput, DurationInput];
  minIntensity?: number;
}

export interface MaterialProfile {
  id: string;
  extends?: string;
  $remove?: string[];
  footsteps?: Partial<Record<GaitType, string | MaterialActionRef>>;
  impact?: MaterialActionRef;
  hollowImpact?: MaterialActionRef;
  break?: MaterialActionRef;
  scrape?: MaterialActionRef;
  creak?: MaterialActionRef;
  slide?: MaterialActionRef;
  splash?: MaterialActionRef;
  fall?: MaterialActionRef;
  fallHeavy?: MaterialActionRef;
  doorOpen?: MaterialActionRef;
  doorClose?: MaterialActionRef;
  additionalReactions?: MaterialReactionRule[];
}

export interface AcousticCategoryTransmission {
  gain: number;
  lowpassHz: number;
}

export interface AcousticProfile {
  id: string;
  extends?: string;
  $remove?: string[];
  wallMaterial?: string;
  roofMaterial?: string;
  enclosure: number; // 0 (outdoors) .. 1 (solidly enclosed)
  roofCoverage: number; // 0 (roofless) .. 1 (full intact roof)
  condition: StructuralCondition;
  exteriorGainDefault: number;
  lowpassHz: number;
  reverbLevel: number;
  portalBleedFactor?: number;
  categoryTransmission?: Record<string, AcousticCategoryTransmission>;
  roomToneSound?: string;
}

export interface BiomeLayerRef {
  sound: string;
  weight?: number;
  tags?: string[];
}

export interface BiomeProfile {
  id: BiomeId;
  extends?: string;
  $remove?: string[];
  layers: BiomeLayerRef[];
}

export interface EventReactionDefinition {
  id: string;
  event: string;
  probability?: number;
  delayMs?: [DurationInput, DurationInput];
  clock?: ClockDomain;
  scheduleConditions?: ConditionNode;
  executeConditions?: ConditionNode;
  emitEvent?: {
    type: string;
    origin?: 'player' | 'environment' | 'stochastic';
    intensity?: number;
    payload?: Record<string, unknown>;
  };
  playSound?: string;
  activateDisturbance?: string;
  cooldownMs?: DurationInput;
  maxOccurrences?: number;
  quotaPeriod?: QuotaPeriod;
  quotaGroup?: string;
  scope?: QuotaScope;
  exemptFromDisturbance?: boolean;
  sourcePositionMode?: 'event' | 'listener_offset';
  spawnDistanceM?: [DistanceInput, DistanceInput];
  triggerDistanceMaxM?: DistanceInput;
}

export type OverlapPolicy =
  | 'strongest_and_longest'
  | 'reset'
  | 'extend'
  | 'accumulate'
  | 'independent';

export interface DisturbanceEffectDef {
  target: string; // BusId, soundId, or tag:<name>
  gain: number;
  blockNewEvents: boolean;
  fadeOutMs: DurationInput;
  recoveryDelayMs: [DurationInput, DurationInput];
  recoveryFadeMs: DurationInput;
}

export interface DisturbanceProfile {
  id: string;
  trigger: {
    event: string;
    minIntensity?: number;
  };
  spatial: {
    origin: 'event.position' | 'listener';
    radiusM: DistanceInput;
    attenuation: 'linear' | 'none';
  };
  overlapPolicy: OverlapPolicy;
  activationDelayMs?: DurationInput;
  effects: DisturbanceEffectDef[];
  exceptions?: {
    buses?: BusId[];
    sounds?: string[];
    tags?: string[];
  };
  tags?: string[];
}

export interface MusicProfile {
  id: string;
  bus: BusId;
  conditions?: ConditionNode;
  assets: PlaybackAssetRef[];
  playback: PlaybackConfig;
}

export interface EngineBudgetsConfig {
  maxActiveVoices: number;
  maxVirtualSources: number;
  maxPendingEvents: number;
  maxReactionChainDepth: number;
  maxEventsPerChain: number;
  occlusionQueryRateHz: number;
  maxOcclusionDistanceM: number;
  masterLimiterEnabled: boolean;
  useEmbeddedThunderAmbience: boolean;
  suppressStochasticThunderWhenEmbedded: boolean;
}

export interface SoundscapeConfig {
  version: number;
  engine: EngineBudgetsConfig;
  buses: BusDefinition[];
  assets: AssetDefinition[];
  materials: MaterialProfile[];
  acoustics: AcousticProfile[];
  biomes: BiomeProfile[];
  sounds: SoundDefinition[];
  reactions: EventReactionDefinition[];
  disturbances: DisturbanceProfile[];
  music: MusicProfile[];
}
