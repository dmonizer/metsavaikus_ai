import test from 'node:test';
import assert from 'node:assert/strict';
import type { SoundEngineBuffers } from './soundEngine/audioBuffers';
import { SpatialVoiceScheduler } from './soundEngine/spatialScheduler';
import {
  playFireLogCatchVoice,
  playFootstepVoice,
  playThunderVoice,
} from './soundEngine/oneShotVoices';
import type { SpatialAmbienceInput } from './soundEngine/types';

class TrackedParam {
  #value: number;

  constructor(
    readonly log: string[],
    readonly label: string,
    value = 0
  ) {
    this.#value = value;
  }

  get value(): number {
    return this.#value;
  }

  set value(next: number) {
    this.#value = next;
    this.log.push(`${this.label}=${next}`);
  }

  setValueAtTime(value: number, time: number): void {
    this.#value = value;
    this.log.push(`${this.label}.setValueAtTime(${value})@${time}`);
  }

  linearRampToValueAtTime(value: number, time: number): void {
    this.#value = value;
    this.log.push(`${this.label}.linearRampToValueAtTime(${value})@${time}`);
  }

  exponentialRampToValueAtTime(value: number, time: number): void {
    this.#value = value;
    this.log.push(`${this.label}.exponentialRampToValueAtTime(${value})@${time}`);
  }

  setTargetAtTime(value: number, time: number, timeConstant: number): void {
    this.#value = value;
    this.log.push(`${this.label}.setTargetAtTime(${value})@${time}~${timeConstant}`);
  }

  cancelScheduledValues(time: number): void {
    this.log.push(`${this.label}.cancelScheduledValues@${time}`);
  }

  cancelAndHoldAtTime(time: number): void {
    this.log.push(`${this.label}.cancelAndHoldAtTime@${time}`);
  }
}

class TrackedNode {
  constructor(
    readonly log: string[],
    readonly id: string
  ) {}

  connect(target: TrackedNode | TrackedParam): unknown {
    this.log.push(
      `connect ${this.id} -> ${target instanceof TrackedParam ? target.label : target.id}`
    );
    return target;
  }

  disconnect(): void {
    this.log.push(`disconnect ${this.id}`);
  }
}

class TrackedBuffer {
  constructor(readonly id: string) {}
  getChannelData(): Float32Array {
    return new Float32Array(1);
  }
}

class TrackedSource extends TrackedNode {
  onended: (() => void) | null = null;
  #buffer: TrackedBuffer | null = null;

  get buffer(): TrackedBuffer | null {
    return this.#buffer;
  }

  set buffer(next: TrackedBuffer | null) {
    this.#buffer = next;
    this.log.push(`${this.id}.buffer=${next?.id ?? 'null'}`);
  }

  start(when?: number): void {
    this.log.push(`start ${this.id}@${when}`);
  }

  stop(when?: number): void {
    this.log.push(`stop ${this.id}@${when}`);
  }
}

class TrackedOscillator extends TrackedSource {
  readonly frequency: TrackedParam;
  #type = 'sine';

  constructor(log: string[], id: string) {
    super(log, id);
    this.frequency = new TrackedParam(log, `${id}.frequency`, 440);
  }

  get type(): string {
    return this.#type;
  }

  set type(next: string) {
    this.#type = next;
    this.log.push(`${this.id}.type=${next}`);
  }
}

class TrackedGain extends TrackedNode {
  readonly gain: TrackedParam;

  constructor(log: string[], id: string) {
    super(log, id);
    this.gain = new TrackedParam(log, `${id}.gain`, 1);
  }
}

class TrackedFilter extends TrackedNode {
  readonly frequency: TrackedParam;
  readonly Q: TrackedParam;
  #type = 'lowpass';

  constructor(log: string[], id: string) {
    super(log, id);
    this.frequency = new TrackedParam(log, `${id}.frequency`, 350);
    this.Q = new TrackedParam(log, `${id}.Q`, 1);
  }

  get type(): string {
    return this.#type;
  }

  set type(next: string) {
    this.#type = next;
    this.log.push(`${this.id}.type=${next}`);
  }
}

class TrackedPanner extends TrackedNode {
  panningModel = 'equalpower';
  distanceModel = 'inverse';
  refDistance = 1;
  maxDistance = 10000;
  rolloffFactor = 1;
  readonly positionX: TrackedParam;
  readonly positionY: TrackedParam;
  readonly positionZ: TrackedParam;

  constructor(log: string[], id: string) {
    super(log, id);
    this.positionX = new TrackedParam(log, `${id}.positionX`, 0);
    this.positionY = new TrackedParam(log, `${id}.positionY`, 0);
    this.positionZ = new TrackedParam(log, `${id}.positionZ`, 0);
  }
}

const buffers: SoundEngineBuffers = {
  ambientNoise: new TrackedBuffer('ambientNoise') as unknown as AudioBuffer,
  stepNoise: new TrackedBuffer('stepNoise') as unknown as AudioBuffer,
  waterNoise: new TrackedBuffer('waterNoise') as unknown as AudioBuffer,
  thunderNoise: new TrackedBuffer('thunderNoise') as unknown as AudioBuffer,
};

function makeRecordingContext(log: string[]) {
  const counters = { source: 0, oscillator: 0, gain: 0, filter: 0, panner: 0 };
  const oscillators: TrackedOscillator[] = [];
  const destination = new TrackedNode(log, 'destination');
  const buffer = new TrackedBuffer('buffer') as unknown as AudioBuffer;

  const context = {
    currentTime: 4,
    state: 'running',
    sampleRate: 44100,
    destination,
    createBufferSource(): TrackedSource {
      counters.source += 1;
      const source = new TrackedSource(log, `source${counters.source}`);
      source.buffer = buffer as unknown as TrackedBuffer;
      log.length = log.length - 1;
      return source;
    },
    createOscillator(): TrackedOscillator {
      counters.oscillator += 1;
      const oscillator = new TrackedOscillator(log, `osc${counters.oscillator}`);
      oscillators.push(oscillator);
      return oscillator;
    },
    createGain(): TrackedGain {
      counters.gain += 1;
      return new TrackedGain(log, `gain${counters.gain}`);
    },
    createBiquadFilter(): TrackedFilter {
      counters.filter += 1;
      return new TrackedFilter(log, `filter${counters.filter}`);
    },
    createPanner(): TrackedPanner {
      counters.panner += 1;
      return new TrackedPanner(log, `panner${counters.panner}`);
    },
  };

  return { context: context as unknown as AudioContext, oscillators };
}

function fixedRandom(value: number, run: () => void): void {
  const original = Math.random;
  Math.random = () => value;
  try {
    run();
  } finally {
    Math.random = original;
  }
}

function ambienceInput(overrides: Partial<SpatialAmbienceInput> = {}): SpatialAmbienceInput {
  return {
    listenerX: 0,
    listenerY: 1.65,
    listenerZ: 0,
    forwardX: 0,
    forwardY: 0,
    forwardZ: -1,
    biome: 'forest',
    weather: 'clear',
    hourOfDay: 6.8,
    shelter: 'outdoor',
    ...overrides,
  };
}

test('playFootstepVoice keeps the wooden plank gain ramp', () => {
  const log: string[] = [];
  const { context } = makeRecordingContext(log);

  fixedRandom(0, () => playFootstepVoice(context, buffers, 'wood'));

  assert.deepEqual(log, [
    'osc1.type=triangle',
    'osc1.frequency.setValueAtTime(135)@4',
    'osc1.frequency.exponentialRampToValueAtTime(52)@4.085',
    'gain1.gain.setValueAtTime(0.13)@4',
    'gain1.gain.exponentialRampToValueAtTime(0.001)@4.095',
    'connect osc1 -> gain1',
    'connect gain1 -> destination',
    'start osc1@4',
    'stop osc1@4.1',
  ]);
});

test('playFootstepVoice keeps the swamp squelch gain ramp', () => {
  const log: string[] = [];
  const { context } = makeRecordingContext(log);

  fixedRandom(0, () => playFootstepVoice(context, buffers, 'swamp'));

  assert.deepEqual(log, [
    'source1.buffer=stepNoise',
    'filter1.type=bandpass',
    'filter1.frequency.setValueAtTime(240)@4',
    'filter1.frequency.exponentialRampToValueAtTime(590)@4.068',
    'filter1.Q=3.8',
    'gain1.gain.setValueAtTime(0.13)@4',
    'gain1.gain.exponentialRampToValueAtTime(0.005)@4.08',
    'connect source1 -> filter1',
    'connect filter1 -> gain1',
    'connect gain1 -> destination',
    'start source1@4',
  ]);
});

test('playThunderVoice keeps the low rumble gain and filter ramps', () => {
  const log: string[] = [];
  const { context } = makeRecordingContext(log);

  playThunderVoice(context, buffers);

  assert.deepEqual(log, [
    'source1.buffer=thunderNoise',
    'filter1.type=lowpass',
    'filter1.frequency.setValueAtTime(190)@4',
    'filter1.frequency.linearRampToValueAtTime(55)@6.4',
    'gain1.gain.setValueAtTime(0.42)@4',
    'gain1.gain.exponentialRampToValueAtTime(0.01)@6.5',
    'connect source1 -> filter1',
    'connect filter1 -> gain1',
    'connect gain1 -> destination',
    'start source1@4',
  ]);
});

test('playFireLogCatchVoice keeps the thermal flare whoosh envelope', () => {
  const log: string[] = [];
  const { context } = makeRecordingContext(log);

  playFireLogCatchVoice(context, buffers);

  assert.deepEqual(log, [
    'source1.buffer=waterNoise',
    'filter1.type=bandpass',
    'filter1.frequency.setValueAtTime(420)@4',
    'filter1.frequency.exponentialRampToValueAtTime(1150)@4.22',
    'filter1.frequency.exponentialRampToValueAtTime(340)@4.52',
    'filter1.Q=0.9',
    'gain1.gain.setValueAtTime(0.004)@4',
    'gain1.gain.linearRampToValueAtTime(0.11)@4.14',
    'gain1.gain.exponentialRampToValueAtTime(0.003)@4.55',
    'connect source1 -> filter1',
    'connect filter1 -> gain1',
    'connect gain1 -> destination',
    'start source1@4',
  ]);
});

test('SpatialVoiceScheduler keeps at most six simultaneous voices and frees slots when a voice ends', () => {
  const log: string[] = [];
  const { context, oscillators } = makeRecordingContext(log);
  const scheduler = new SpatialVoiceScheduler();
  const options = { context, muted: false, delegatedToSoundscape: false };

  for (let i = 0; i < 6; i++) {
    assert.ok(scheduler.trigger('bird', i, 2, 0, 0.8, undefined, options), `voice ${i} admitted`);
    assert.equal(scheduler.getStats().activeVoices, i + 1);
  }

  assert.equal(scheduler.trigger('bird', 1, 1, 1, 0.8, undefined, options), null);
  assert.equal(scheduler.getStats().activeVoices, 6);
  assert.equal(scheduler.getStats().totalTriggered, 6);

  const finished = oscillators.filter(node => node.onended);
  assert.equal(finished.length, 6);
  finished[0].onended?.();
  assert.equal(scheduler.getStats().activeVoices, 5);

  assert.ok(scheduler.trigger('cricket', 2, 2, 2, 0.8, undefined, options));
  assert.equal(scheduler.getStats().activeVoices, 6);

  scheduler.releaseActiveVoices();
  assert.equal(scheduler.getStats().activeVoices, 0);
});

test('SpatialVoiceScheduler rejects muted triggers and gain below the cutoff without allocating a voice', () => {
  const log: string[] = [];
  const { context, oscillators } = makeRecordingContext(log);
  const scheduler = new SpatialVoiceScheduler();
  const options = { context, muted: false, delegatedToSoundscape: false };

  assert.equal(scheduler.trigger('bird', 0, 0, 0, 0.8, undefined, { ...options, muted: true }), null);
  assert.equal(scheduler.trigger('bird', 0, 0, 0, 0.01, undefined, options), null);
  assert.equal(scheduler.getStats().activeVoices, 0);
  assert.equal(scheduler.getStats().totalTriggered, 0);
  assert.deepEqual(oscillators, []);
});

test('SpatialVoiceScheduler reports telemetry and default variants when no audio graph is available', () => {
  const scheduler = new SpatialVoiceScheduler();
  const options = { context: null, muted: false, delegatedToSoundscape: false };

  const bird = scheduler.trigger('bird', 12.34, 4.56, -7.89, 0.8, undefined, options);
  const cricket = scheduler.trigger('cricket', 0, 0, 0, 0.8, undefined, options);
  const insect = scheduler.trigger(
    'insect',
    1,
    2,
    3,
    0.8,
    { biome: 'swamp', weather: 'rain', hourOfDay: 3 },
    options
  );

  assert.deepEqual(bird && { ...bird, timestampMs: 0 }, {
    kind: 'bird',
    variant: 'willow_warbler',
    x: 12.3,
    y: 4.6,
    z: -7.9,
    distance: 14.9,
    biome: 'forest',
    weather: 'clear',
    hourOfDay: 12,
    timestampMs: 0,
  });
  assert.equal(cricket?.variant, 'field_cricket');
  assert.equal(insect?.variant, 'bog_mosquito');
  assert.equal(insect?.biome, 'swamp');
  assert.equal(insect?.weather, 'rain');

  const stats = scheduler.getStats();
  assert.equal(stats.totalTriggered, 3);
  assert.deepEqual(stats.byKind, { bird: 1, cricket: 1, insect: 1 });
  assert.equal(stats.activeVoices, 0);
  assert.equal(stats.lastProfile.birdRatePerMin, 14.33);
});

test('SpatialVoiceScheduler samples the profile but stays silent while the soundscape engine is delegated', () => {
  const scheduler = new SpatialVoiceScheduler();
  scheduler.update(0.05, ambienceInput(), {
    context: null,
    muted: false,
    delegatedToSoundscape: true,
  });

  assert.deepEqual(scheduler.getStats().lastProfile, {
    birdRatePerMin: 18.23,
    cricketRatePerMin: 0,
    insectRatePerMin: 0,
    birdGain: 0.85,
    cricketGain: 0.75,
    insectGain: 0.8,
  });
  assert.equal(scheduler.getStats().totalTriggered, 0);
});
