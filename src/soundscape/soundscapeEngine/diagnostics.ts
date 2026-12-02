import { parseDurationMs, type Clock, type SeededRng } from '../clocks';
import type { AcousticEnvironmentManager } from '../acoustics';
import type { AudioBackend } from '../audioBackend';
import type { ConditionEvaluator } from '../conditionEvaluator';
import type { NormalizedSoundscapeConfig } from '../configSchema';
import type { DisturbanceManager } from '../disturbanceManager';
import type { SimulationEventBus } from '../eventBus';
import type { InstanceManager } from '../instanceManager';
import type { AudioMixer } from '../mixer';
import type { RuleScheduler } from '../scheduler';
import type {
  BiomeId,
  DiagnosticsSnapshot,
  RuleDiagnosticsRow,
  SoundDefinition,
  ValidationIssue,
  WorldContext,
} from '../types';

export interface RuleEligibilityContext {
  config(): NormalizedSoundscapeConfig;
  scheduler: RuleScheduler;
  evaluator: ConditionEvaluator;
  disturbances: DisturbanceManager;
  mixer: AudioMixer;
  rng: SeededRng;
}

export interface DiagnosticsMusicState {
  enabled: boolean;
  volume: number;
  activeProfileId: string | null;
  activeSoundDef: SoundDefinition | null;
}

export interface DiagnosticsParts {
  world: WorldContext | null;
  realClock: Clock;
  backend: AudioBackend;
  instances: InstanceManager;
  mixer: AudioMixer;
  acoustics: AcousticEnvironmentManager;
  disturbances: DisturbanceManager;
  eventBus: SimulationEventBus;
  rules: RuleDiagnosticsRow[];
  validationIssues: ValidationIssue[];
  music: DiagnosticsMusicState;
}

export function refreshRuleDiagnosticsRows(
  ctx: RuleEligibilityContext,
  rows: readonly RuleDiagnosticsRow[],
  world: WorldContext,
  nowSimMs: number,
  nowRealMs: number
): RuleDiagnosticsRow[] {
  if (rows.length === 0) return [...rows];
  return rows.map((row) => {
    const sound = ctx.config().soundMap.get(row.soundId);
    if (!sound || sound.trigger.type === 'continuous' || sound.trigger.type === 'state_driven') {
      return row;
    }
    const elig = ctx.scheduler.canTriggerSound({
      sound,
      world,
      evaluator: ctx.evaluator,
      disturbances: ctx.disturbances,
      mixer: ctx.mixer,
      rng: ctx.rng,
      nowSimMs,
      nowRealMs,
    });
    const minIntMs = Math.max(
      parseDurationMs(sound.limits?.minInterval, 0),
      parseDurationMs(sound.schedule?.minInterval, 0),
      parseDurationMs(sound.limits?.cooldown, 0)
    );
    const cdMatch = elig.reasons.find((r) => r.startsWith('cooldown active ('));
    let cdSec = 0;
    if (cdMatch) {
      const parsed = Number.parseFloat(cdMatch.replace(/[^0-9.]/g, ''));
      if (Number.isFinite(parsed)) cdSec = parsed;
    } else if (minIntMs > 0 && elig.reasons.some((r) => r.includes('cooldown'))) {
      cdSec = Math.round(minIntMs / 1000);
    }
    return {
      ...row,
      eligible: elig.eligible,
      reasons: elig.reasons,
      quotaUsed: elig.currentUsed,
      quotaTarget: elig.sampledTarget,
      quotaMax: elig.maxAllowed,
      cooldownRemainingSimSec: cdSec,
    };
  });
}

export function resetRuleRowsAfterQuotaReset(
  ctx: RuleEligibilityContext,
  rows: readonly RuleDiagnosticsRow[],
  world: WorldContext,
  nowRealMs: number
): RuleDiagnosticsRow[] {
  const nowSimMs = world.simulationTimeMs;
  return rows.map((row) => {
    const sound = ctx.config().soundMap.get(row.soundId);
    if (!sound) {
      return {
        ...row,
        quotaUsed: 0,
        cooldownRemainingSimSec: 0,
        nextScheduledSimSec: null,
      };
    }
    if (sound.trigger.type === 'continuous' || sound.trigger.type === 'state_driven') {
      return {
        ...row,
        cooldownRemainingSimSec: 0,
        nextScheduledSimSec: null,
      };
    }
    const elig = ctx.scheduler.canTriggerSound({
      sound,
      world,
      evaluator: ctx.evaluator,
      disturbances: ctx.disturbances,
      mixer: ctx.mixer,
      rng: ctx.rng,
      nowSimMs,
      nowRealMs,
    });
    return {
      ...row,
      eligible: elig.eligible,
      reasons: elig.reasons,
      quotaUsed: elig.currentUsed,
      quotaTarget: elig.sampledTarget,
      quotaMax: elig.maxAllowed,
      cooldownRemainingSimSec: 0,
      nextScheduledSimSec: null,
    };
  });
}

export function buildDiagnosticsSnapshot(parts: DiagnosticsParts): DiagnosticsSnapshot {
  const world = parts.world;
  const listenerPos = world?.listener.position ?? { x: 0, y: 0, z: 0 };
  const nowSimMs = world?.simulationTimeMs ?? 0;

  const nowRealMs = parts.realClock.nowMs();
  const voices = parts.instances.getSnapshots(
    listenerPos,
    parts.mixer,
    parts.acoustics,
    parts.disturbances,
    nowSimMs
  );
  const stoppedVoices = parts.instances.getStoppedSnapshots(nowRealMs);
  const virtualCount = voices.filter((v) => v.state === 'virtualised').length;
  const activeCount = voices.filter(
    (v) => v.state === 'starting' || v.state === 'playing' || v.state === 'stopping'
  ).length;

  const biomeMix = world
    ? (Object.entries(world.geography.biomeComposition) as Array<[BiomeId, number]>)
        .filter(([, w]) => w > 0.01)
        .map(([biome, weight]) => ({ biome, weight: Math.round(weight * 100) / 100 }))
    : [];

  const activeMusic = parts.music.activeSoundDef
    ? parts.instances.findActiveForSound(parts.music.activeSoundDef.id)
    : undefined;

  return {
    simulationTimeMs: nowSimMs,
    timeOfDayHours: world?.timeOfDayHours ?? 0,
    realTimeMs: nowRealMs,
    timeAcceleration: world?.timeAcceleration ?? 1,
    backendKind: parts.backend.kind,
    unsupportedBackendFeatures: [...parts.backend.unsupportedFeatures],
    acoustics: parts.acoustics.getEvaluation(),
    biomeMix,
    voices,
    stoppedVoices,
    virtualCount,
    activeCount,
    queuedCount: parts.instances.getQueuedCount(),
    rules: parts.rules,
    disturbances: parts.disturbances.getDiagnostics(listenerPos, nowSimMs),
    recentEvents: parts.eventBus.getTraceHistory().slice(-20).map((e) => ({
      id: e.id,
      type: e.type,
      origin: e.origin,
      timestampSimMs: e.simulationTimestamp,
      correlationId: e.correlationId,
      causationId: e.causationId,
      chainDepth: e.chainDepth,
    })),
    music: {
      enabled: parts.music.enabled,
      volume: parts.music.volume,
      activeProfileId: parts.music.activeProfileId,
      activeTrackId: activeMusic?.asset.id ?? null,
      state: activeMusic?.state ?? 'silent',
    },
    buses: parts.mixer.getDiagnostics(),
    assetStatus: parts.backend.getAssetStatus(),
    validationIssues: parts.validationIssues,
  };
}
