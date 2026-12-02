import assert from 'node:assert/strict';
import test from 'node:test';
import { ManualClock, SeededRng } from './clocks';
import { ConditionEvaluator } from './conditionEvaluator';
import { DisturbanceManager } from './disturbanceManager';
import { AudioMixer } from './mixer';
import { RuleScheduler } from './scheduler';
import {
  clampPendingReactionTimers,
  createPendingReactionEntry,
  isPendingReactionDue,
  partitionDuePendingReactions,
  restorePendingReactionQueue,
  toPersistedPendingReactions,
} from './scheduler/pendingReactions';
import {
  clampWindowCountersAfterBackwardJump,
  composeQuotaKey,
  effectiveWindowLimit,
  ensureWindowCounter,
  extractTimeWindows,
  resolveQuotaGroupKey,
  resolveQuotaScopeId,
  resolveQuotaWindow,
  resolveSoundMinIntervalMs,
  windowCounterUsage,
  type WindowCounterState,
} from './scheduler/quotaWindow';
import type { EventReactionDefinition, SoundDefinition, SimulationEvent, WorldContext } from './types';

function makeWorld(simMs: number, hour: number, biome: WorldContext['listener']['biome'] = 'forest'): WorldContext {
  const isNight = hour >= 21.5 || hour < 4.5;
  return {
    listener: { id: 'player', position: { x: 0, y: 1.7, z: 0 }, biome },
    geography: { regionId: `estonia_${biome}` },
    astronomy: { isNight },
    weather: { type: 'clear' },
    settings: { useEmbeddedThunderAmbience: false },
    simulationTimeMs: simMs,
    timeOfDayHours: hour,
  } as WorldContext;
}

function makeSound(params: {
  id: string;
  trigger?: SoundDefinition['trigger']['type'];
  schedule?: SoundDefinition['schedule'];
  limits?: SoundDefinition['limits'];
  conditions?: SoundDefinition['conditions'];
}): SoundDefinition {
  return {
    id: params.id,
    bus: 'ambience.weather',
    trigger: { type: params.trigger ?? 'scheduled' },
    assets: [],
    playback: {},
    spatial: { mode: 'non_spatial' },
    schedule: params.schedule,
    limits: params.limits,
    conditions: params.conditions,
  } as SoundDefinition;
}

function makeEvent(params: {
  id: string;
  type: string;
  simMs: number;
  correlationId?: string;
}): SimulationEvent {
  return {
    id: params.id,
    type: params.type,
    origin: 'player',
    simulationTimestamp: params.simMs,
    realTimestamp: params.simMs,
    chainDepth: 0,
    correlationId: params.correlationId,
    payload: {},
  } as SimulationEvent;
}

function makeHarness(seed: number) {
  const scheduler = new RuleScheduler();
  const rng = new SeededRng(seed);
  const evaluator = new ConditionEvaluator();
  const disturbances = new DisturbanceManager([]);
  const mixer = new AudioMixer([]);
  const canTrigger = (sound: SoundDefinition, world: WorldContext, nowSimMs: number, nowRealMs: number) =>
    scheduler.canTriggerSound({ sound, world, evaluator, disturbances, mixer, rng, nowSimMs, nowRealMs });
  return { scheduler, rng, evaluator, disturbances, mixer, canTrigger };
}

test('time windows are collected from nested condition trees in declaration order', () => {
  const sound = makeSound({
    id: 'nested_windows',
    conditions: {
      all: [
        { time: { from: '23:00', to: '04:00' } },
        { any: [{ time: { windows: [['05:00', '08:00']] } }, { time: { windows: [{ from: '16:00', to: '19:00' }] } }] },
      ],
      time: { from: '12:00', to: '13:00' },
    },
  });
  assert.deepEqual(extractTimeWindows(sound), [
    { from: '12:00', to: '13:00' },
    { from: '23:00', to: '04:00' },
    { from: '05:00', to: '08:00' },
    { from: '16:00', to: '19:00' },
  ]);
  assert.deepEqual(extractTimeWindows(makeSound({ id: 'no_windows' })), []);
});

test('quota window identity combines period, scope and group with the active window instance', () => {
  const world = makeWorld(23.2 * 3600_000, 23.2);
  const sound = makeSound({
    id: 'wolf',
    conditions: { time: { from: '23:00', to: '04:00' } },
    schedule: { occurrencesPerWindow: [1, 2] },
    limits: { maxOccurrences: 2, scope: 'global' },
  });
  const window = resolveQuotaWindow({ sound, world, simTimeMs: 23.2 * 3600_000 });
  assert.equal(window.period, 'window');
  assert.equal(window.groupKey, 'wolf');
  assert.equal(window.scopeId, 'global');
  assert.equal(window.key, 'wolf|global|d0:w0');
  assert.deepEqual(window.windows, [{ from: '23:00', to: '04:00' }]);
  assert.equal(window.maxOccurrences, 2);
  assert.deepEqual(window.occurrencesPerWindow, [1, 2]);

  const crossMidnight = resolveQuotaWindow({ sound, world, simTimeMs: 2 * 3600_000 });
  assert.equal(crossMidnight.key, 'wolf|global|d-1:w0');

  const shared = makeSound({ id: 'shared', schedule: { quotaGroup: 'birds', quotaPeriod: 'night' }, limits: { scope: 'biome' } });
  assert.equal(resolveQuotaWindow({ sound: shared, world, simTimeMs: 23.2 * 3600_000 }).key, 'birds|forest|night:0');
  assert.equal(resolveQuotaGroupKey(shared), 'birds');
  assert.equal(
    composeQuotaKey({ groupKey: 'g', scopeId: 's', period: 'day', simTimeMs: 0, windows: [], isNight: false }),
    'g|s|day:0'
  );
  assert.equal(resolveQuotaScopeId(undefined, world), 'player');
});

test('window counters sample a seeded target once per key and expose usage and effective limit', () => {
  const states = new Map<string, WindowCounterState>();
  const first = ensureWindowCounter(states, 'k|w0', [1, 3], new SeededRng(7));
  const repeat = ensureWindowCounter(states, 'k|w0', [1, 3], new SeededRng(999));
  assert.equal(states.size, 1);
  assert.equal(repeat, first);
  assert.equal(first.sampledTarget, ensureWindowCounter(new Map(), 'k|w0', [1, 3], new SeededRng(7)).sampledTarget);
  assert.equal(ensureWindowCounter(new Map(), 'k|w1', undefined, new SeededRng(7)).sampledTarget, null);

  first.count = 1;
  first.reserved = 1;
  assert.equal(windowCounterUsage(first), 2);
  assert.equal(effectiveWindowLimit(first, 5), first.sampledTarget);
  assert.equal(effectiveWindowLimit(first, 1), 1);
  assert.equal(effectiveWindowLimit(ensureWindowCounter(new Map(), 'k|w2', undefined, new SeededRng(1)), 4), 4);
  assert.equal(effectiveWindowLimit(ensureWindowCounter(new Map(), 'k|w3', undefined, new SeededRng(1)), null), null);
});

test('sound interval resolution takes the strictest of minInterval and cooldown', () => {
  assert.equal(resolveSoundMinIntervalMs(makeSound({ id: 'none' })), 0);
  assert.equal(
    resolveSoundMinIntervalMs(makeSound({ id: 'mixed', schedule: { minInterval: '2m' }, limits: { minInterval: '30s', cooldown: '5m' } })),
    5 * 60_000
  );
});

test('backward clock jumps clamp stored window trigger times to the new clock', () => {
  const states = new Map<string, WindowCounterState>([
    ['past', { sampledTarget: 1, count: 1, reserved: 0, lastTriggeredSimMs: 1_000 }],
    ['future', { sampledTarget: 1, count: 1, reserved: 0, lastTriggeredSimMs: 9_000 }],
    ['never', { sampledTarget: 1, count: 0, reserved: 0, lastTriggeredSimMs: null }],
  ]);
  clampWindowCountersAfterBackwardJump(states, 5_000);
  assert.equal(states.get('past')!.lastTriggeredSimMs, 1_000);
  assert.equal(states.get('future')!.lastTriggeredSimMs, 5_000);
  assert.equal(states.get('never')!.lastTriggeredSimMs, null);
});

test('pending reaction entries respect their clock domain and restore reservations', () => {
  const reaction: EventReactionDefinition = { id: 'echo', event: 'test.evt', delayMs: ['1s', '1s'], maxOccurrences: 2 };
  const event = makeEvent({ id: 'evt_1', type: 'test.evt', simMs: 10_000 });
  const simEntry = createPendingReactionEntry({
    id: 'pr_1',
    reaction,
    delayMs: 1_000,
    nowSimMs: 10_000,
    nowRealMs: 500,
    sourceEvent: event,
    reservedQuotaKey: 'echo|player|all_time',
  });
  assert.equal(simEntry.executeAtSimMs, 11_000);
  assert.equal(simEntry.executeAtRealMs, 1_500);
  assert.equal(simEntry.useSimClock, true);
  assert.equal(isPendingReactionDue(simEntry, 10_999, 60_000), false);
  assert.equal(isPendingReactionDue(simEntry, 11_000, 0), true);

  const realEntry = createPendingReactionEntry({
    id: 'pr_2',
    reaction: { ...reaction, clock: 'real' },
    delayMs: 1_000,
    nowSimMs: 10_000,
    nowRealMs: 500,
    sourceEvent: event,
  });
  assert.equal(realEntry.useSimClock, false);
  assert.equal(isPendingReactionDue(realEntry, 90_000, 1_499), false);
  assert.equal(isPendingReactionDue(realEntry, 0, 1_500), true);

  const persisted = toPersistedPendingReactions([simEntry, realEntry]);
  assert.deepEqual(persisted.map((p) => [p.id, p.reactionId, p.executeAtSimMs, p.reservedQuotaKey]), [
    ['pr_1', 'echo', 11_000, 'echo|player|all_time'],
    ['pr_2', 'echo', 11_000, undefined],
  ]);

  const restored = restorePendingReactionQueue({
    saved: persisted,
    reactions: [reaction],
    nowSimMs: 10_500,
    nowRealMs: 8_000,
  });
  assert.deepEqual(restored.map((r) => [r.id, r.executeAtRealMs, r.useSimClock, r.reservedQuotaKey]), [
    ['pr_1', 8_500, true, 'echo|player|all_time'],
    ['pr_2', 8_500, true, undefined],
  ]);

  assert.equal(
    restorePendingReactionQueue({ saved: persisted, reactions: [], nowSimMs: 10_500, nowRealMs: 8_000 }).length,
    0
  );
  assert.equal(
    restorePendingReactionQueue({ saved: persisted, reactions: [reaction], nowSimMs: 20_000, nowRealMs: 8_000 }).length,
    0
  );
});

test('pending reaction partitioning preserves order and clamps simulation timers', () => {
  const reaction: EventReactionDefinition = { id: 'echo', event: 'test.evt' };
  const event = makeEvent({ id: 'evt_1', type: 'test.evt', simMs: 0 });
  const entries = [0, 1, 2, 3].map((index) =>
    createPendingReactionEntry({
      id: `pr_${index}`,
      reaction: index === 2 ? { ...reaction, clock: 'real' } : reaction,
      delayMs: 1_000 * index,
      nowSimMs: 0,
      nowRealMs: 0,
      sourceEvent: event,
    })
  );

  const { due, remaining } = partitionDuePendingReactions(entries, 2_000, 1_500);
  assert.deepEqual(due.map((e) => e.id), ['pr_0', 'pr_1']);
  assert.deepEqual(remaining.map((e) => e.id), ['pr_2', 'pr_3']);

  clampPendingReactionTimers(entries, 500, 2_500);
  assert.deepEqual(entries.map((e) => [e.id, e.executeAtSimMs, e.executeAtRealMs]), [
    ['pr_0', 0, 0],
    ['pr_1', 500, 1_000],
    ['pr_2', 2_000, 2_000],
    ['pr_3', 500, 3_000],
  ]);
});

test('scheduled and stochastic triggers stay deterministic for a fixed seed and scripted steps', () => {
  const sounds = [
    makeSound({
      id: 'owl',
      trigger: 'scheduled',
      conditions: { time: { from: '21:00', to: '05:00' } },
      schedule: { occurrencesPerWindow: [1, 2], clock: 'simulation' },
      limits: { maxOccurrences: 2, minInterval: '20m' },
    }),
    makeSound({
      id: 'crickets',
      trigger: 'stochastic',
      schedule: { ratePerMinute: 30 },
      limits: { quotaPeriod: 'night' },
    }),
    makeSound({
      id: 'wind_gust',
      trigger: 'repeating',
      schedule: { interval: ['60s', '180s'], probabilityPerAttempt: 0.6, clock: 'simulation' },
    }),
  ];

  const run = () => {
    const { scheduler, rng, evaluator, disturbances, mixer } = makeHarness(2024);
    const emitted: string[] = [];
    let simMs = 21.2 * 3600_000;
    let realMs = 1_000;
    for (let step = 0; step < 60; step++) {
      const hour = (simMs / 3600_000) % 24;
      const world = makeWorld(simMs, hour, step % 17 === 0 ? 'meadow' : 'forest');
      scheduler.stepScheduledAndStochastic({
        sounds,
        world,
        dtSimMs: 180_000,
        dtRealMs: 500,
        nowSimMs: simMs,
        nowRealMs: realMs,
        evaluator,
        disturbances,
        mixer,
        rng,
        onTrigger: (req) => emitted.push(`${simMs}:${req.sound.id}`),
      });
      if (step === 40) {
        simMs -= 3_600_000;
        realMs += 500;
        scheduler.reconcileClockJump(simMs, realMs);
      }
      simMs += 180_000;
      realMs += 500;
    }
    return { emitted, state: scheduler.exportState(), rngState: rng.exportState() };
  };

  const first = run();
  const second = run();
  assert.ok(first.emitted.length > 0, 'expected the scripted scenario to emit scheduled rules');
  assert.ok(first.emitted.some((id) => id.endsWith(':owl')));
  assert.deepEqual(first.emitted, second.emitted);
  assert.deepEqual(first.state, second.state);
  assert.equal(first.rngState, second.rngState);
});

test('quota counters block a rule after exhaustion and admit it in the next window', () => {
  const { scheduler, canTrigger } = makeHarness(99);
  const sound = makeSound({
    id: 'wolf',
    trigger: 'scheduled',
    conditions: { time: { from: '23:00', to: '04:00' } },
    schedule: { occurrencesPerWindow: [2, 2] },
    limits: { maxOccurrences: 2, minInterval: '1m' },
  });

  const firstSimMs = 23.05 * 3600_000;
  const firstWorld = makeWorld(firstSimMs, 23.05);
  const firstCheck = canTrigger(sound, firstWorld, firstSimMs, 1_000);
  assert.equal(firstCheck.eligible, true);
  assert.equal(firstCheck.sampledTarget, 2);
  assert.equal(firstCheck.currentUsed, 0);
  scheduler.recordSoundAccepted(sound, firstWorld, new SeededRng(1), firstSimMs);

  const secondSimMs = firstSimMs + 120_000;
  const secondCheck = canTrigger(sound, makeWorld(secondSimMs, 23.1), secondSimMs, 2_000);
  assert.equal(secondCheck.eligible, true);
  scheduler.recordSoundAccepted(sound, makeWorld(secondSimMs, 23.1), new SeededRng(1), secondSimMs);

  const thirdSimMs = secondSimMs + 30_000;
  const thirdCheck = canTrigger(sound, makeWorld(thirdSimMs, 23.15), thirdSimMs, 3_000);
  assert.equal(thirdCheck.eligible, false);
  assert.ok(thirdCheck.reasons.some((reason) => reason.startsWith('quota reached (2/2 in wolf|player|d0:w0)')));
  assert.ok(thirdCheck.reasons.some((reason) => reason.startsWith('cooldown active')));
  assert.ok(thirdCheck.reasons.includes('scoped cooldown active'));
  assert.deepEqual(thirdCheck.quotaKey, 'wolf|player|d0:w0');

  const state = scheduler.exportState();
  assert.deepEqual(state.windowStates, [{ key: 'wolf|player|d0:w0', sampledTarget: 2, count: 2, lastTriggeredSimMs: secondSimMs }]);

  const nextWindowSimMs = 24 * 3600_000 + 23.05 * 3600_000;
  const nextWindowCheck = canTrigger(sound, makeWorld(nextWindowSimMs, 23.05), nextWindowSimMs, 4_000);
  assert.equal(nextWindowCheck.eligible, true);
  assert.equal(nextWindowCheck.quotaKey, 'wolf|player|d1:w0');
  assert.equal(nextWindowCheck.currentUsed, 0);
});

test('delayed reactions hold their quota reservation until execution or release', () => {
  const { scheduler, evaluator, disturbances, mixer } = makeHarness(5);
  const reaction: EventReactionDefinition = {
    id: 'delayed_echo',
    event: 'test.evt',
    probability: 1,
    delayMs: ['1s', '1s'],
    clock: 'simulation',
    maxOccurrences: 1,
    executeConditions: { 'weather.type': { eq: 'storm' } },
  };
  const executed: string[] = [];
  const schedule = (event: SimulationEvent, nowSimMs: number) =>
    scheduler.scheduleReactionsForEvent({
      event,
      reactions: [reaction],
      soundsMap: new Map(),
      world: makeWorld(nowSimMs, 12),
      evaluator,
      disturbances,
      mixer,
      rng: new SeededRng(3),
      nowSimMs,
      nowRealMs: nowSimMs,
      maxChainDepth: 4,
      maxEventsPerChain: 16,
      maxPendingEvents: 8,
      onExecuteReaction: (rx, sourceEvent) => executed.push(`${rx.id}:${sourceEvent.id}`),
    });

  schedule(makeEvent({ id: 'evt_1', type: 'test.evt', simMs: 1_000 }), 1_000);
  assert.deepEqual(scheduler.exportState().pendingReactions, [
    {
      id: 'pr_1',
      reactionId: 'delayed_echo',
      executeAtSimMs: 2_000,
      sourceEvent: makeEvent({ id: 'evt_1', type: 'test.evt', simMs: 1_000 }),
      reservedQuotaKey: 'delayed_echo|player|all_time',
    },
  ]);

  schedule(makeEvent({ id: 'evt_2', type: 'test.evt', simMs: 1_100 }), 1_100);
  assert.equal(scheduler.exportState().pendingReactions.length, 1, 'pending reservation must block the second occurrence');

  scheduler.stepPendingReactions({
    world: makeWorld(2_500, 12),
    evaluator,
    nowSimMs: 2_500,
    nowRealMs: 2_500,
    onExecuteReaction: (rx, sourceEvent) => executed.push(`${rx.id}:${sourceEvent.id}`),
  });
  assert.deepEqual(executed, []);
  assert.deepEqual(scheduler.exportState().pendingReactions, []);

  schedule(makeEvent({ id: 'evt_3', type: 'test.evt', simMs: 3_000 }), 3_000);
  assert.equal(scheduler.exportState().pendingReactions.length, 1, 'release must free the quota reservation');
  assert.equal(scheduler.exportState().pendingReactions[0].id, 'pr_2');
});

test('restored pending reactions re-apply their quota reservation and expire stale entries', () => {
  const reaction: EventReactionDefinition = {
    id: 'delayed_echo',
    event: 'test.evt',
    probability: 1,
    delayMs: ['60s', '60s'],
    clock: 'simulation',
    maxOccurrences: 1,
  };
  const source = makeEvent({ id: 'evt_1', type: 'test.evt', simMs: 1_000 });
  const saved = {
    windowStates: [{ key: 'delayed_echo|player|all_time', sampledTarget: null, count: 0, lastTriggeredSimMs: null }],
    cooldowns: [],
    pendingReactions: [
      { id: 'pr_7', reactionId: 'delayed_echo', executeAtSimMs: 61_000, sourceEvent: source, reservedQuotaKey: 'delayed_echo|player|all_time' },
    ],
  };

  const { scheduler, canTrigger } = makeHarness(2);
  scheduler.importState(saved, [reaction], 2_000, new ManualClock(0));
  assert.equal(scheduler.exportState().pendingReactions.length, 1);

  const blockedSound = makeSound({ id: 'delayed_echo', trigger: 'event', limits: { maxOccurrences: 1 } });
  const blocked = canTrigger(blockedSound, makeWorld(5_000, 12), 5_000, 5_000);
  assert.equal(blocked.currentUsed, 1);
  assert.ok(blocked.reasons.some((reason) => reason.startsWith('quota reached (1/1')));

  const fresh = makeHarness(2);
  fresh.scheduler.importState(saved, [reaction], 90_000, new ManualClock(0));
  assert.deepEqual(fresh.scheduler.exportState().pendingReactions, []);
});
