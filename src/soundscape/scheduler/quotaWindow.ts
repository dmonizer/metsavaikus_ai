import { parseDurationMs, resolvePeriodKey, type SeededRng } from '../clocks';
import type { EntityContext } from '../conditionEvaluator';
import type {
  ConditionNode,
  QuotaPeriod,
  QuotaScope,
  SimulationEvent,
  SoundDefinition,
  TimeWindowDef,
  WorldContext,
} from '../types';

export interface WindowCounterState {
  sampledTarget: number | null;
  count: number;
  reserved: number;
  lastTriggeredSimMs: number | null;
}

export interface QuotaWindow {
  key: string;
  groupKey: string;
  scopeId: string;
  period: QuotaPeriod;
  windows: TimeWindowDef[];
  occurrencesPerWindow: [number, number] | undefined;
  maxOccurrences: number | null;
}

function collectTimeWindowsFromNode(node: ConditionNode | undefined, out: TimeWindowDef[]): void {
  if (!node) return;
  const t = node.time;
  if (t) {
    if (t.from && t.to) out.push({ from: t.from, to: t.to });
    if (t.windows) {
      for (const w of t.windows) {
        if (Array.isArray(w)) out.push({ from: w[0], to: w[1] });
        else out.push(w);
      }
    }
  }
  if (node.all) {
    for (const child of node.all) {
      collectTimeWindowsFromNode(child, out);
    }
  }
  if (node.any) {
    for (const child of node.any) {
      collectTimeWindowsFromNode(child, out);
    }
  }
}

export function extractTimeWindows(def: SoundDefinition): TimeWindowDef[] {
  const out: TimeWindowDef[] = [];
  collectTimeWindowsFromNode(def.conditions, out);
  return out;
}

export function resolveQuotaScopeId(
  scope: QuotaScope | undefined,
  world: WorldContext,
  event?: SimulationEvent | null,
  sourceEntity?: EntityContext
): string {
  switch (scope) {
    case 'global':
      return 'global';
    case 'player':
      return world.listener.id || 'player';
    case 'region':
      return world.geography.regionId || 'region_default';
    case 'biome':
      return sourceEntity?.biome ?? world.listener.biome;
    case 'emitter':
      return sourceEntity?.id ?? event?.sourceEntityId ?? 'emitter_default';
    case 'entity':
      return event?.targetEntityId ?? event?.sourceEntityId ?? 'entity_default';
    default:
      return world.listener.id || 'player';
  }
}

export function resolveQuotaGroupKey(sound: SoundDefinition): string {
  return sound.limits?.quotaGroup ?? sound.schedule?.quotaGroup ?? sound.id;
}

export function composeQuotaKey(params: {
  groupKey: string;
  scopeId: string;
  period: QuotaPeriod;
  simTimeMs: number;
  windows: readonly TimeWindowDef[];
  isNight: boolean;
}): string {
  const periodKey = resolvePeriodKey(params.simTimeMs, params.period, params.windows, params.isNight);
  return `${params.groupKey}|${params.scopeId}|${periodKey}`;
}

export function resolveQuotaWindow(params: {
  sound: SoundDefinition;
  world: WorldContext;
  simTimeMs: number;
  event?: SimulationEvent | null;
  sourceEntity?: EntityContext;
}): QuotaWindow {
  const { sound, world, simTimeMs, event, sourceEntity } = params;
  const windows = extractTimeWindows(sound);
  const period: QuotaPeriod =
    sound.limits?.quotaPeriod ??
    sound.schedule?.quotaPeriod ??
    (windows.length > 0 ? 'window' : 'all_time');
  const scope = sound.limits?.scope ?? sound.schedule?.quotaScope ?? 'player';
  const scopeId = resolveQuotaScopeId(scope, world, event, sourceEntity);
  const groupKey = resolveQuotaGroupKey(sound);
  return {
    key: composeQuotaKey({
      groupKey,
      scopeId,
      period,
      simTimeMs,
      windows,
      isNight: world.astronomy.isNight,
    }),
    groupKey,
    scopeId,
    period,
    windows,
    occurrencesPerWindow: sound.schedule?.occurrencesPerWindow,
    maxOccurrences: sound.limits?.maxOccurrences ?? sound.schedule?.maxOccurrences ?? null,
  };
}

export function resolveSoundMinIntervalMs(sound: SoundDefinition): number {
  return Math.max(
    parseDurationMs(sound.limits?.minInterval, 0),
    parseDurationMs(sound.schedule?.minInterval, 0),
    parseDurationMs(sound.limits?.cooldown, 0)
  );
}

export function ensureWindowCounter(
  windowStates: Map<string, WindowCounterState>,
  key: string,
  occurrencesPerWindow: [number, number] | undefined,
  rng: SeededRng
): WindowCounterState {
  let st = windowStates.get(key);
  if (!st) {
    st = {
      sampledTarget: occurrencesPerWindow ? rng.int(occurrencesPerWindow[0], occurrencesPerWindow[1]) : null,
      count: 0,
      reserved: 0,
      lastTriggeredSimMs: null,
    };
    windowStates.set(key, st);
  }
  return st;
}

export function windowCounterUsage(st: WindowCounterState): number {
  return st.count + st.reserved;
}

export function effectiveWindowLimit(
  st: WindowCounterState,
  maxOccurrences: number | null
): number | null {
  return st.sampledTarget !== null && maxOccurrences !== null
    ? Math.min(st.sampledTarget, maxOccurrences)
    : st.sampledTarget ?? maxOccurrences;
}

export function clampWindowCountersAfterBackwardJump(
  windowStates: Map<string, WindowCounterState>,
  nowSimMs: number
): void {
  for (const st of windowStates.values()) {
    if (st.lastTriggeredSimMs !== null && st.lastTriggeredSimMs > nowSimMs) {
      st.lastTriggeredSimMs = nowSimMs;
    }
  }
}
