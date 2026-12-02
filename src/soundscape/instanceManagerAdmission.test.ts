import test from 'node:test';
import assert from 'node:assert/strict';
import { planAdmission, planSpawnVirtualisation } from './instanceManager/admission';
import type { ActiveSoundInstance } from './instanceManager/voiceInstance';
import type {
  ConcurrencyPolicy,
  PlaybackConfig,
  SoundDefinition,
  SpatialConfig,
  Vector3,
} from './types';

function makeSound(options: {
  id?: string;
  bus?: string;
  playback?: PlaybackConfig;
  spatial?: Partial<SpatialConfig>;
} = {}): SoundDefinition {
  return {
    id: options.id ?? 'test_sound',
    bus: options.bus ?? 'ambient',
    trigger: { type: 'event' },
    assets: [],
    playback: options.playback ?? {},
    spatial: { mode: 'world', ...options.spatial },
  };
}

function makeVoice(options: {
  sound?: SoundDefinition;
  state?: ActiveSoundInstance['state'];
  priority?: number;
  startedAtRealMs?: number;
  envelopeGain?: number;
  baseVolume?: number;
  loopCountTarget?: number | 'infinite';
  isAudition?: boolean;
  position?: Vector3 | null;
}): ActiveSoundInstance {
  return {
    instanceId: `voice_${options.startedAtRealMs ?? 0}_${options.priority ?? 50}`,
    sound: options.sound ?? makeSound(),
    asset: { id: 'asset', file: 'asset.mp3' },
    emitterId: 'emitter',
    state: options.state ?? 'playing',
    backendHandle: null,
    position: options.position ?? null,
    sourceStructureId: null,
    sourceInsideSameStructure: false,
    baseVolume: options.baseVolume ?? 1,
    pitch: 1,
    priority: options.priority ?? 50,
    fadeInSec: 0,
    fadeOutSec: 0.2,
    currentEnvelopeGain: options.envelopeGain ?? 1,
    targetEnvelopeGain: 1,
    startedAtRealMs: options.startedAtRealMs ?? 0,
    stoppingStartedAtRealMs: null,
    loopCountTarget: options.loopCountTarget ?? 1,
    loopsCompleted: 0,
    elapsedSec: 0,
    durationSec: 2,
    pendingWaitSec: 0,
    pauseBetweenLoopsUntilRealMs: null,
    resumeOffsetSec: 0,
    reason: 'test',
    exemptFromDisturbance: false,
    isAudition: options.isAudition ?? false,
    userPaused: false,
  };
}

function planFor(
  policy: ConcurrencyPolicy,
  instances: readonly ActiveSoundInstance[],
  extra: { maxInstances?: number; busMaxInstances?: number; maxGlobalActiveVoices?: number; isAudition?: boolean; sound?: SoundDefinition } = {}
) {
  const sound = extra.sound ?? makeSound({
    playback: { maxInstances: extra.maxInstances, concurrencyPolicy: policy, priority: 50 },
  });
  return planAdmission({
    instances,
    sound,
    isAudition: extra.isAudition ?? false,
    maxGlobalActiveVoices: extra.maxGlobalActiveVoices ?? 24,
    busMaxInstances: extra.busMaxInstances,
  });
}

test('admission rejects or queues a new voice when a definition limit is reached', async (t) => {
  const busy = makeSound({ id: 'busy', playback: { maxInstances: 1 } });
  const active = [makeVoice({ sound: busy })];

  await t.test('reject_new', () => {
    const plan = planFor('reject_new', active, { maxInstances: 1, sound: makeSound({ id: 'busy', playback: { maxInstances: 1, concurrencyPolicy: 'reject_new' } }) });
    assert.deepEqual(plan, { action: 'reject', reason: 'concurrency reject_new' });
  });

  await t.test('queue', () => {
    const plan = planFor('queue', active, { maxInstances: 1, sound: makeSound({ id: 'busy', playback: { maxInstances: 1, concurrencyPolicy: 'queue' } }) });
    assert.deepEqual(plan, { action: 'queue', rejectReason: 'queued' });
  });

  await t.test('priority conflict', () => {
    const plan = planFor('replace_lowest_priority', [makeVoice({ sound: busy, priority: 90 })], {
      maxInstances: 1,
      sound: makeSound({ id: 'busy', playback: { maxInstances: 1, concurrencyPolicy: 'replace_lowest_priority', priority: 50 } }),
    });
    assert.deepEqual(plan, { action: 'reject', reason: 'no lower priority voice' });
  });
});

test('admission evicts the candidate each replacement policy selects', async (t) => {
  const sound = makeSound({ id: 'busy', bus: 'ambient', playback: { maxInstances: 2 } });

  await t.test('restart takes the first candidate', () => {
    const first = makeVoice({ sound, startedAtRealMs: 20 });
    const plan = planFor('restart', [makeVoice({ sound, startedAtRealMs: 10 }), first], {
      maxInstances: 2,
      sound: makeSound({ id: 'busy', playback: { maxInstances: 2, concurrencyPolicy: 'restart' } }),
    });
    assert.equal(plan.action, 'accept');
    assert.deepEqual(plan.action === 'accept' ? plan.evictions.map((e) => e.target.startedAtRealMs) : [], [10]);
    assert.equal(plan.action === 'accept' ? plan.evictions[0].release : null, 'dispose');
  });

  await t.test('replace_oldest takes the earliest start, keeping array order on ties', () => {
    const older = makeVoice({ sound, startedAtRealMs: 5 });
    const plan = planFor('replace_oldest', [older, makeVoice({ sound, startedAtRealMs: 5 })], {
      maxInstances: 2,
      sound: makeSound({ id: 'busy', playback: { maxInstances: 2, concurrencyPolicy: 'replace_oldest' } }),
    });
    assert.equal(plan.action === 'accept' ? plan.evictions[0].target : undefined, older);
  });

  await t.test('replace_quietest takes the lowest effective level', () => {
    const quiet = makeVoice({ sound, envelopeGain: 0.2, baseVolume: 1 });
    const plan = planFor('replace_quietest', [makeVoice({ sound, envelopeGain: 0.5 }), quiet], {
      maxInstances: 2,
      sound: makeSound({ id: 'busy', playback: { maxInstances: 2, concurrencyPolicy: 'replace_quietest' } }),
    });
    assert.equal(plan.action === 'accept' ? plan.evictions[0].target : undefined, quiet);
  });

  await t.test('replace_quietest respects a louder existing priority', () => {
    const plan = planFor('replace_quietest', [makeVoice({ sound, priority: 80, envelopeGain: 0.1 })], {
      maxInstances: 1,
      sound: makeSound({ id: 'busy', playback: { maxInstances: 1, concurrencyPolicy: 'replace_quietest', priority: 50 } }),
    });
    assert.deepEqual(plan, { action: 'reject', reason: 'existing priority higher' });
  });

  await t.test('replace_lowest_priority skips equal priorities', () => {
    const plan = planFor('replace_lowest_priority', [makeVoice({ sound, priority: 50 })], {
      maxInstances: 1,
      sound: makeSound({ id: 'busy', playback: { maxInstances: 1, concurrencyPolicy: 'replace_lowest_priority', priority: 50 } }),
    });
    assert.deepEqual(plan, { action: 'reject', reason: 'no lower priority voice' });
  });
});

test('admission preempts the global voice budget by priority', async (t) => {
  const other = makeSound({ id: 'other', bus: 'ambient' });
  const newSound = makeSound({ id: 'new', bus: 'ambient', playback: { priority: 70 } });

  await t.test('infinite loops are virtualised instead of disposed', () => {
    const plan = planAdmission({
      instances: [makeVoice({ sound: other, priority: 10, loopCountTarget: 'infinite' })],
      sound: newSound,
      isAudition: false,
      maxGlobalActiveVoices: 1,
      busMaxInstances: undefined,
    });
    assert.equal(plan.action, 'accept');
    assert.deepEqual(plan.action === 'accept' ? plan.evictions.map((e) => e.release) : [], ['virtualise']);
  });

  await t.test('finite voices are disposed', () => {
    const plan = planAdmission({
      instances: [makeVoice({ sound: other, priority: 10, loopCountTarget: 2 })],
      sound: newSound,
      isAudition: false,
      maxGlobalActiveVoices: 1,
      busMaxInstances: undefined,
    });
    assert.deepEqual(plan.action === 'accept' ? plan.evictions.map((e) => e.release) : [], ['dispose']);
  });

  await t.test('queueing reports the global budget reason', () => {
    const plan = planAdmission({
      instances: [makeVoice({ sound: other, priority: 90 })],
      sound: makeSound({ id: 'new', bus: 'ambient', playback: { priority: 70, concurrencyPolicy: 'queue' } }),
      isAudition: false,
      maxGlobalActiveVoices: 1,
      busMaxInstances: undefined,
    });
    assert.deepEqual(plan, { action: 'queue', rejectReason: 'queued_global_budget' });
  });

  await t.test('a full budget without preemption is rejected', () => {
    const plan = planAdmission({
      instances: [makeVoice({ sound: other, priority: 90 })],
      sound: newSound,
      isAudition: false,
      maxGlobalActiveVoices: 1,
      busMaxInstances: undefined,
    });
    assert.deepEqual(plan, { action: 'reject', reason: 'global_voice_budget_full' });
  });

  await t.test('the virtualise policy accepts beyond the budget', () => {
    const plan = planAdmission({
      instances: [makeVoice({ sound: other, priority: 10 })],
      sound: makeSound({ id: 'new', bus: 'ambient', playback: { concurrencyPolicy: 'virtualise' } }),
      isAudition: false,
      maxGlobalActiveVoices: 1,
      busMaxInstances: undefined,
    });
    assert.deepEqual(plan, { action: 'accept', evictions: [] });
  });
});

test('audition voices hold their own concurrency budget', () => {
  const sound = makeSound({ id: 'preview', playback: { maxInstances: 1 } });
  const preview = [makeVoice({ sound, isAudition: true })];
  const plan = planAdmission({
    instances: preview,
    sound,
    isAudition: false,
    maxGlobalActiveVoices: 24,
    busMaxInstances: 1,
  });
  assert.deepEqual(plan, { action: 'accept', evictions: [] });
});

test('spawn virtualisation follows distance and budget only for the virtualise policy', async (t) => {
  const sound = makeSound({ playback: { concurrencyPolicy: 'virtualise' }, spatial: { maximumDistanceM: 100 } });
  const listenerPosition = { x: 0, y: 0, z: 0 };

  await t.test('beyond maximum distance', () => {
    assert.equal(
      planSpawnVirtualisation({
        instances: [],
        sound,
        isAudition: false,
        position: { x: 150, y: 0, z: 0 },
        listenerPosition,
        maxGlobalActiveVoices: 24,
        evictedCount: 0,
      }),
      true
    );
  });

  await t.test('within maximum distance', () => {
    assert.equal(
      planSpawnVirtualisation({
        instances: [],
        sound,
        isAudition: false,
        position: { x: 50, y: 0, z: 0 },
        listenerPosition,
        maxGlobalActiveVoices: 24,
        evictedCount: 0,
      }),
      false
    );
  });

  await t.test('saturated budget after evictions', () => {
    assert.equal(
      planSpawnVirtualisation({
        instances: [makeVoice({ sound: makeSound({ id: 'other' }) })],
        sound,
        isAudition: false,
        position: null,
        listenerPosition,
        maxGlobalActiveVoices: 1,
        evictedCount: 0,
      }),
      true
    );
    assert.equal(
      planSpawnVirtualisation({
        instances: [makeVoice({ sound: makeSound({ id: 'other' }) })],
        sound,
        isAudition: false,
        position: null,
        listenerPosition,
        maxGlobalActiveVoices: 1,
        evictedCount: 1,
      }),
      false
    );
  });

  await t.test('audition previews never virtualise', () => {
    assert.equal(
      planSpawnVirtualisation({
        instances: [],
        sound,
        isAudition: true,
        position: { x: 500, y: 0, z: 0 },
        listenerPosition,
        maxGlobalActiveVoices: 24,
        evictedCount: 0,
      }),
      false
    );
  });
});
