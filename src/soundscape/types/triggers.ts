import type { ClockDomain, DurationInput } from './primitives';

export type TriggerType =
  | 'event'
  | 'scheduled'
  | 'stochastic'
  | 'continuous'
  | 'repeating'
  | 'state_driven';

export interface TriggerDef {
  type: TriggerType;
  event?: string;
  events?: string[];
}

export type QuotaScope = 'global' | 'player' | 'region' | 'biome' | 'emitter' | 'entity';
export type QuotaPeriod = 'day' | 'night' | 'window' | 'rolling' | 'all_time';

export interface ScheduleDef {
  occurrencesPerWindow?: [number, number];
  interval?: [DurationInput, DurationInput];
  ratePerMinute?: number;
  probabilityPerAttempt?: number;
  initialDelay?: DurationInput;
  clock?: ClockDomain;
  quotaScope?: QuotaScope;
  quotaPeriod?: QuotaPeriod;
  quotaGroup?: string;
  minInterval?: DurationInput;
  maxOccurrences?: number;
  missedOccurrence?: 'skip' | 'play_latest';
  windowProbability?: number;
}

export interface LimitsDef {
  quotaPeriod?: QuotaPeriod;
  quotaGroup?: string;
  maxOccurrences?: number;
  minInterval?: DurationInput;
  cooldown?: DurationInput;
  scope?: QuotaScope;
  clock?: ClockDomain;
}
