import test from 'node:test';
import assert from 'node:assert/strict';
import { MockAudioBackend, WebAudioHybridBackend } from './audioBackend';
import { WebAudioAssetCache } from './audioBackend/assetCache';
import type { StartVoiceParams } from './audioBackend/contracts';
import type { AssetDefinition } from './types';

interface ParamEvent {
  type: string;
  value: number;
  time: number;
}

class FakeParam {
  value: number;
  readonly events: ParamEvent[] = [];

  constructor(value = 0) {
    this.value = value;
  }

  setValueAtTime(value: number, time: number): this {
    return this.apply('setValueAtTime', value, time);
  }

  linearRampToValueAtTime(value: number, time: number): this {
    return this.apply('linearRampToValueAtTime', value, time);
  }

  exponentialRampToValueAtTime(value: number, time: number): this {
    return this.apply('exponentialRampToValueAtTime', value, time);
  }

  setTargetAtTime(value: number, time: number): this {
    return this.apply('setTargetAtTime', value, time);
  }

  cancelScheduledValues(time: number): this {
    return this.apply('cancelScheduledValues', this.value, time);
  }

  cancelAndHoldAtTime(time: number): this {
    return this.apply('cancelAndHoldAtTime', this.value, time);
  }

  private apply(type: string, value: number, time: number): this {
    this.value = value;
    this.events.push({ type, value, time });
    return this;
  }
}

class FakeNode {
  readonly outbound: FakeNode[] = [];
  disconnectCount = 0;

  connect<T extends FakeNode>(target: T): T {
    this.outbound.push(target);
    return target;
  }

  disconnect(): void {
    this.disconnectCount += 1;
    this.outbound.length = 0;
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  readonly frequency = new FakeParam(350);
  readonly Q = new FakeParam(1);
}

class FakeVoiceNode extends FakeNode {
  type = 'sine';
  buffer: unknown = null;
  loop = false;
  readonly playbackRate = new FakeParam(1);
  readonly frequency = new FakeParam(440);
  readonly startCalls: Array<{ when: number | undefined; offset: number | undefined }> = [];
  stopCount = 0;

  start(when?: number, offset?: number): void {
    this.startCalls.push({ when, offset });
  }

  stop(): void {
    this.stopCount += 1;
  }
}

class FakePanner extends FakeNode {
  panningModel = 'equalpower';
  distanceModel = 'inverse';
  refDistance = 1;
  maxDistance = 10000;
  rolloffFactor = 1;
  readonly positionX = new FakeParam();
  readonly positionY = new FakeParam();
  readonly positionZ = new FakeParam();
  readonly setPositionCalls: Array<[number, number, number]> = [];

  setPosition(x: number, y: number, z: number): void {
    this.setPositionCalls.push([x, y, z]);
  }
}

class FakeBuffer {
  readonly duration: number;
  private readonly samples: Float32Array;

  constructor(duration: number, length: number) {
    this.duration = duration;
    this.samples = new Float32Array(length);
  }

  getChannelData(): Float32Array {
    return this.samples;
  }
}

class FakeContext {
  currentTime = 0;
  state = 'running';
  sampleRate = 100;
  readonly destination = new FakeNode();
  readonly listener = { positionX: new FakeParam(), positionY: new FakeParam(), positionZ: new FakeParam() };
  readonly gains: FakeGain[] = [];
  readonly filters: FakeFilter[] = [];
  readonly sources: FakeVoiceNode[] = [];
  readonly oscillators: FakeVoiceNode[] = [];
  readonly panners: FakePanner[] = [];
  readonly decoded: ArrayBuffer[] = [];
  decodeDelayMs = 0;
  decodeDuration = 4;

  createGain(): FakeGain {
    return this.track(this.gains, new FakeGain());
  }

  createBiquadFilter(): FakeFilter {
    return this.track(this.filters, new FakeFilter());
  }

  createBufferSource(): FakeVoiceNode {
    return this.track(this.sources, new FakeVoiceNode());
  }

  createOscillator(): FakeVoiceNode {
    return this.track(this.oscillators, new FakeVoiceNode());
  }

  createPanner(): FakePanner {
    return this.track(this.panners, new FakePanner());
  }

  createBuffer(_channels: number, length: number): FakeBuffer {
    return new FakeBuffer(length / this.sampleRate, length);
  }

  private track<T>(created: T[], node: T): T {
    created.push(node);
    return node;
  }

  async decodeAudioData(bytes: ArrayBuffer): Promise<FakeBuffer> {
    this.decoded.push(bytes);
    if (this.decodeDelayMs > 0) {
      await new Promise(resolve => setTimeout(resolve, this.decodeDelayMs));
    }
    return new FakeBuffer(this.decodeDuration, 256);
  }
}

function asContext(ctx: FakeContext): AudioContext {
  return ctx as unknown as AudioContext;
}

const recording: AssetDefinition = { id: 'wolf', file: 'wolf-howl.mp3', durationSec: 6.5, preload: true };
const procedural: AssetDefinition = { id: 'cricket', file: 'cricket.mp3', procedural: true, proceduralKind: 'cricket' };

function voiceParams(asset: AssetDefinition, overrides: Partial<StartVoiceParams> = {}): StartVoiceParams {
  return {
    instanceId: 'voice-1',
    soundId: asset.id,
    asset,
    busId: 'world',
    spatialMode: 'non_spatial',
    position: null,
    referenceDistanceM: 5,
    maximumDistanceM: 120,
    rolloffFactor: 1,
    gain: 0.5,
    pitch: 1,
    lowpassHz: 18000,
    loop: false,
    offsetSec: 0,
    ...overrides,
  };
}

function stubFetch(responses: Map<string, () => Promise<Response>>) {
  const original = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    const handler = responses.get(url);
    if (!handler) throw new Error(`unexpected fetch ${url}`);
    return handler();
  }) as unknown as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

function flush(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function bytesResponse(payload = 'audio'): Promise<Response> {
  return Promise.resolve({
    ok: true,
    status: 200,
    arrayBuffer: async () => new TextEncoder().encode(payload).buffer,
  } as Response);
}

test('asset cache decodes a recording once and reuses the buffer', async () => {
  const fetchStub = stubFetch(new Map([['url:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const ctx = new FakeContext();
    const cache = new WebAudioAssetCache(file => `url:${file}`);
    const first = await cache.load(asContext(ctx), recording);
    const second = await cache.load(asContext(ctx), recording);
    assert.equal(fetchStub.calls.length, 1);
    assert.equal(ctx.decoded.length, 1);
    assert.equal(second, first);
    assert.equal(cache.get(recording.file), first);
    assert.deepEqual(cache.status(), { loaded: 1, pending: 0, failed: [] });
  } finally {
    fetchStub.restore();
  }
});

test('asset cache shares one download and decode between concurrent requests', async () => {
  const fetchStub = stubFetch(new Map([['url:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const ctx = new FakeContext();
    ctx.decodeDelayMs = 5;
    const cache = new WebAudioAssetCache(file => `url:${file}`);
    const pending = [cache.load(asContext(ctx), recording), cache.load(asContext(ctx), recording)];
    assert.equal(cache.status().pending, 1);
    const [a, b] = await Promise.all(pending);
    assert.equal(a, b);
    assert.equal(fetchStub.calls.length, 1);
    assert.deepEqual(cache.status(), { loaded: 1, pending: 0, failed: [] });
  } finally {
    fetchStub.restore();
  }
});

test('asset cache marks HTTP failures without retrying them on later voices', async () => {
  const fetchStub = stubFetch(new Map([
    ['url:wolf-howl.mp3', () => Promise.resolve({ ok: false, status: 503 } as Response)],
  ]));
  try {
    const ctx = new FakeContext();
    const cache = new WebAudioAssetCache(file => `url:${file}`);
    assert.equal(await cache.load(asContext(ctx), recording), null);
    assert.deepEqual(cache.status(), { loaded: 0, pending: 0, failed: [recording.file] });
    assert.equal(await cache.load(asContext(ctx), recording), null);
    assert.equal(fetchStub.calls.length, 1);
  } finally {
    fetchStub.restore();
  }
});

test('asset cache marks unresolvable urls as failed and skips procedural assets', async () => {
  const fetchStub = stubFetch(new Map());
  try {
    const ctx = new FakeContext();
    const cache = new WebAudioAssetCache(() => null);
    assert.equal(await cache.load(asContext(ctx), recording), null);
    assert.deepEqual(cache.status().failed, [recording.file]);
    assert.equal(await cache.load(asContext(ctx), procedural), null);
    assert.equal(await cache.load(asContext(ctx), { ...recording, id: 'muted', file: 'muted.mp3', placeholder: true }), null);
    assert.equal(fetchStub.calls.length, 0);
    assert.equal(ctx.decoded.length, 0);
  } finally {
    fetchStub.restore();
  }
});

test('asset cache defers loading until the playback context is unlocked', async () => {
  const fetchStub = stubFetch(new Map([['url:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const cache = new WebAudioAssetCache(file => `url:${file}`);
    assert.equal(await cache.load(null, recording), null);
    assert.equal(fetchStub.calls.length, 0);
    assert.deepEqual(cache.status(), { loaded: 0, pending: 0, failed: [] });
  } finally {
    fetchStub.restore();
  }
});

test('asset cache clears a failure together with its decoded buffer', async () => {
  const fetchStub = stubFetch(new Map([
    ['url:wolf-howl.mp3', () => bytesResponse()],
    ['url:owl.mp3', () => Promise.resolve({ ok: false, status: 404 } as Response)],
  ]));
  try {
    const ctx = new FakeContext();
    const cache = new WebAudioAssetCache(file => `url:${file}`);
    await cache.load(asContext(ctx), recording);
    await cache.load(asContext(ctx), { ...recording, id: 'owl', file: 'owl.mp3' });
    cache.clearFailed(recording.file);
    assert.equal(cache.has(recording.file), false);
    assert.deepEqual(cache.status().failed, ['owl.mp3']);
    cache.clearFailed();
    assert.deepEqual(cache.status().failed, []);
    await cache.load(asContext(ctx), recording);
    assert.equal(cache.has(recording.file), true);
    assert.equal(fetchStub.calls.length, 3);
  } finally {
    fetchStub.restore();
  }
});

test('asset cache disposal aborts pending downloads and drops late results', async () => {
  let aborted = false;
  const original = globalThis.fetch;
  globalThis.fetch = ((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      aborted = true;
      reject(new Error('aborted'));
    });
  })) as unknown as typeof fetch;
  try {
    const ctx = new FakeContext();
    const cache = new WebAudioAssetCache(file => `url:${file}`);
    const pending = cache.load(asContext(ctx), recording);
    assert.equal(cache.status().pending, 1);
    cache.dispose();
    assert.equal(aborted, true);
    assert.equal(await pending, null);
    assert.deepEqual(cache.status(), { loaded: 0, pending: 0, failed: [] });
  } finally {
    globalThis.fetch = original;
  }
});

test('asset cache does not cache a decode that finishes after disposal', async () => {
  const fetchStub = stubFetch(new Map([['url:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const ctx = new FakeContext();
    ctx.decodeDelayMs = 5;
    const cache = new WebAudioAssetCache(file => `url:${file}`);
    const pending = cache.load(asContext(ctx), recording);
    cache.dispose();
    assert.equal(await pending, null);
    assert.equal(cache.has(recording.file), false);
  } finally {
    fetchStub.restore();
  }
});

test('web backend reports an inert handle until an audio context is attached', () => {
  const backend = new WebAudioHybridBackend();
  const handle = backend.startVoice(voiceParams(recording));
  assert.equal(handle.instanceId, 'voice-1');
  assert.equal(handle.durationSec, 6.5);
  assert.equal(handle.isPendingLoad, false);
  assert.equal(handle.setPaused, undefined);
  handle.stop(1);
  assert.deepEqual(backend.getAssetStatus(), { loaded: 0, pending: 0, failed: [], procedural: 0 });
});

test('web backend routes a cached recording through the voice graph and releases it on stop', async () => {
  const fetchStub = stubFetch(new Map([['url:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const ctx = new FakeContext();
    const backend = new WebAudioHybridBackend({ resolveAssetUrl: file => `url:${file}` });
    backend.attachAudioContext(asContext(ctx));
    backend.preloadAssets([recording]);
    await backend.preloadRecordings();
    await flush();
    const status = backend.getAssetStatus();
    assert.equal(status.loaded, 1);

    ctx.currentTime = 3;
    const handle = backend.startVoice(voiceParams(recording, { offsetSec: 1.5, gain: 0.4, loop: true }));
    const source = ctx.sources.at(-1)!;
    assert.equal(source.loop, true);
    assert.deepEqual(source.startCalls, [{ when: 3, offset: 1.5 }]);
    assert.equal(handle.durationSec, ctx.decodeDuration);
    assert.equal(ctx.filters.length, 1);
    assert.equal(ctx.gains.length, 2);

    handle.stop(0.2);
    assert.equal(source.stopCount, 1);
    assert.equal(source.disconnectCount, 1);
    assert.equal(ctx.filters[0].disconnectCount, 1);
  } finally {
    fetchStub.restore();
  }
});

test('web backend pauses and resumes a decoded buffer at the paused offset', async () => {
  const fetchStub = stubFetch(new Map([['url:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const ctx = new FakeContext();
    const backend = new WebAudioHybridBackend({ resolveAssetUrl: file => `url:${file}` });
    backend.attachAudioContext(asContext(ctx));
    backend.preloadAssets([recording]);
    await backend.preloadRecordings();
    await flush();
    const handle = backend.startVoice(voiceParams(recording, { pitch: 2 }));
    ctx.currentTime = 2.5;
    handle.setPaused!(true);
    assert.equal(ctx.sources.at(-1)!.stopCount, 1);
    ctx.currentTime = 9;
    handle.setPaused!(false);
    const resumed = ctx.sources.at(-1)!;
    assert.equal(resumed.startCalls.length, 1);
    assert.equal(resumed.startCalls[0].offset, 1);
  } finally {
    fetchStub.restore();
  }
});

test('web backend falls back to a procedural synth when a recording cannot be decoded', async () => {
  const fetchStub = stubFetch(new Map([
    ['url:wolf-howl.mp3', () => Promise.resolve({ ok: false, status: 404 } as Response)],
  ]));
  try {
    const ctx = new FakeContext();
    const backend = new WebAudioHybridBackend({ resolveAssetUrl: file => `url:${file}` });
    backend.attachAudioContext(asContext(ctx));
    const handle = backend.startVoice(voiceParams(recording, { soundId: 'cricket' }));
    assert.equal(handle.isPendingLoad, true);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(handle.isPendingLoad, false);
    assert.equal(ctx.oscillators.length, 1);
    assert.equal(ctx.oscillators[0].startCalls.length, 1);
    handle.stop(0.1);
    assert.equal(ctx.oscillators[0].disconnectCount, 1);
    assert.deepEqual(backend.getAssetStatus().failed, [recording.file]);
  } finally {
    fetchStub.restore();
  }
});

test('web backend builds procedural voices from the configured recipe', () => {
  const ctx = new FakeContext();
  const backend = new WebAudioHybridBackend();
  backend.attachAudioContext(asContext(ctx));
  backend.preloadAssets([procedural]);
  const handle = backend.startVoice(voiceParams({ ...procedural, durationSec: 3.25 }, { soundId: 'cricket' }));
  assert.equal(handle.durationSec, 3.25);
  assert.equal(ctx.oscillators.length, 1);
  assert.equal(ctx.panners.length, 0);
  assert.equal(backend.getAssetStatus().procedural, 1);
});

test('web backend positions spatial voices through a panner and updates them in place', () => {
  const ctx = new FakeContext();
  const backend = new WebAudioHybridBackend();
  backend.attachAudioContext(asContext(ctx));
  const handle = backend.startVoice(voiceParams(procedural, {
    soundId: 'cricket',
    spatialMode: 'world',
    position: { x: 1, y: 2, z: 3 },
  }));
  const panner = ctx.panners[0];
  assert.equal(panner.refDistance, 5);
  assert.equal(panner.maxDistance, 120);
  assert.deepEqual(panner.setPositionCalls, []);
  assert.equal(panner.positionX.value, 1);
  ctx.currentTime = 1;
  backend.updateVoice(handle, { gain: 0.2, pitch: 0.5, lowpassHz: 900, position: { x: -1, y: 0, z: 4 } });
  assert.equal(panner.positionX.value, -1);
  assert.equal(panner.positionZ.value, 4);
  assert.equal(ctx.filters[0].frequency.value, 900);
  const voiceGain = ctx.gains[1];
  const gainEvents = voiceGain.gain.events.filter(event => event.type === 'setTargetAtTime');
  assert.equal(gainEvents.at(-1)!.value, 0.2);
  backend.updateVoice({ instanceId: 'missing', durationSec: 1, stop: () => {} }, {
    gain: 1, pitch: 1, lowpassHz: 1000, position: null,
  });
});

test('web backend keeps the limiter and listener wiring while attached', () => {
  const ctx = new FakeContext();
  const backend = new WebAudioHybridBackend();
  backend.attachAudioContext(asContext(ctx));
  const master = ctx.gains[0];
  assert.equal(master.outbound.length, 1);
  assert.equal(master.outbound[0], ctx.destination);
  backend.setMasterLimiter(true);
  assert.equal(master.disconnectCount, 1);
  backend.setListenerPose({ x: 4, y: 1.7, z: -2 }, { x: 0, y: 0, z: -1 });
  assert.equal(ctx.listener.positionX.value, 4);
  assert.equal(ctx.listener.positionZ.value, -2);
});

test('web backend disposal terminates every voice and clears the decode cache', async () => {
  const fetchStub = stubFetch(new Map([['url:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const ctx = new FakeContext();
    const backend = new WebAudioHybridBackend({ resolveAssetUrl: file => `url:${file}` });
    backend.attachAudioContext(asContext(ctx));
    backend.preloadAssets([recording]);
    await backend.preloadRecordings();
    await flush();
    const handle = backend.startVoice(voiceParams(recording));
    const source = ctx.sources.at(-1)!;
    backend.dispose();
    assert.equal(source.stopCount, 1);
    assert.deepEqual(backend.getAssetStatus(), { loaded: 0, pending: 0, failed: [], procedural: 0 });
    handle.stop(0.1);
    assert.equal(source.stopCount, 1);
  } finally {
    fetchStub.restore();
  }
});

test('web backend uses the resolveAssetUrl override for downloads', async () => {
  const fetchStub = stubFetch(new Map([['designer:wolf-howl.mp3', () => bytesResponse()]]));
  try {
    const requested: string[] = [];
    const ctx = new FakeContext();
    const backend = new WebAudioHybridBackend({
      resolveAssetUrl: file => {
        requested.push(file);
        return `designer:${file}`;
      },
    });
    backend.attachAudioContext(asContext(ctx));
    backend.preloadAssets([recording]);
    await backend.preloadRecordings();
    await flush();
    assert.deepEqual(requested, [recording.file]);
    assert.deepEqual(fetchStub.calls, ['designer:wolf-howl.mp3']);
    assert.equal(backend.getAssetStatus().loaded, 1);
  } finally {
    fetchStub.restore();
  }
});

test('mock backend stays importable from the audio backend entry point', () => {
  const backend = new MockAudioBackend();
  const handle = backend.startVoice(voiceParams({ ...recording, durationSec: undefined }));
  assert.equal(backend.kind, 'mock');
  assert.equal(handle.durationSec, 2.0);
  assert.equal(backend.records.length, 1);
});

test('unlock serializes background decoding while a requested voice can load immediately', async () => {
  const assets = ['first', 'second', 'urgent'].map(file => ({ ...recording, id: file, file }));
  const fetchStub = stubFetch(new Map(assets.map(({ file }) => [file, () => bytesResponse(file)])));
  const backend = new WebAudioHybridBackend({ resolveAssetUrl: file => file });
  const ctx = new FakeContext();
  const started: string[] = [];
  let releaseFirst!: () => void;
  const gate = new Promise<void>(resolve => { releaseFirst = resolve; });
  ctx.decodeAudioData = async bytes => {
    const file = new TextDecoder().decode(bytes);
    started.push(file);
    if (file === 'first') await gate;
    return new FakeBuffer(1, 256);
  };
  try {
    backend.preloadAssets(assets);
    await backend.preloadRecordings();
    backend.attachAudioContext(asContext(ctx));
    await flush();
    assert.deepEqual(started, ['first']);
    backend.startVoice(voiceParams(assets[2]));
    await flush();
    assert.deepEqual(started, ['first', 'urgent']);
    releaseFirst();
    await flush();
    assert.deepEqual(started, ['first', 'urgent', 'second']);
  } finally {
    backend.dispose();
    releaseFirst();
    fetchStub.restore();
  }
});
