import type { FeatureType } from './domain';
import type { DistanceInput, DurationInput, TimeWindowDef } from './primitives';

export type ComparisonOp = {
  eq?: unknown;
  ne?: unknown;
  gt?: number;
  gte?: number;
  lt?: number;
  lte?: number;
  in?: unknown[];
  not_in?: unknown[];
  between?: [number, number];
  within?: DurationInput;
};

export interface DistanceToFeatureCondition {
  type: FeatureType;
  gt?: DistanceInput;
  gte?: DistanceInput;
  lt?: DistanceInput;
  lte?: DistanceInput;
}

export interface TimeConditionDef {
  from?: string;
  to?: string;
  windows?: Array<[string, string] | TimeWindowDef>;
}

export interface ConditionObject {
  all?: ConditionNode[];
  any?: ConditionNode[];
  not?: ConditionNode;
  time?: TimeConditionDef;
  custom?: { name: string; params?: Record<string, unknown> };
  durationMs?: DurationInput;
  hysteresisMs?: DurationInput;
  // Arbitrary context path lookups (e.g. "weather.type", "listener.biome", "source.structure.has_roof")
  [path: string]: unknown;
}

export type ConditionNode = ConditionObject;
