import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMushroomToBasket,
  buildInteractionPrompt,
  canClearHeightCollider,
  canRequestPointerLock,
  clampMouseLookDelta,
  createEmptyBasket,
  getWeatherWindProfile,
  MUSHROOM_SPECIES_INFO,
  MushroomSpecies,
  POINTER_LOCK_REACQUIRE_COOLDOWN_MS,
  safeRequestPointerLock,
} from './gameLogic';
import { SoundEngine } from '../world/soundEngine';


test('Mushroom basket tracks all 7 edible, inedible, and poisonous species cleanly', () => {
  const b0 = createEmptyBasket();
  const b1 = addMushroomToBasket(b0, 'kukeseen');
  const b2 = addMushroomToBasket(b1, 'kivipuravik');
  const b3 = addMushroomToBasket(b2, 'sapipuravik');
  const b4 = addMushroomToBasket(b3, 'punakarbseseen');
  const b5 = addMushroomToBasket(b4, 'valgekarbseseen');
  const b6 = addMushroomToBasket(b5, 'kuuseriisikas');
  const b7 = addMushroomToBasket(b6, 'kasepuravik');

  assert.equal(b0.total, 0);
  assert.equal(b7.total, 7);
  assert.equal(b7.edible, 4);
  assert.equal(b7.inedible, 1);
  assert.equal(b7.poisonous, 2);
  const allSpecies: MushroomSpecies[] = [
    'kukeseen',
    'kivipuravik',
    'kasepuravik',
    'kuuseriisikas',
    'sapipuravik',
    'punakarbseseen',
    'valgekarbseseen',
  ];
  for (const sp of allSpecies) {
    assert.equal(b7.bySpecies[sp], 1);
    assert.ok(MUSHROOM_SPECIES_INFO[sp].estonian.length > 0);
  }
  assert.equal(MUSHROOM_SPECIES_INFO.sapipuravik.edibility, 'inedible');
  assert.equal(MUSHROOM_SPECIES_INFO.punakarbseseen.edibility, 'poisonous');
  assert.equal(MUSHROOM_SPECIES_INFO.valgekarbseseen.edibility, 'poisonous');
});

test('Jump clearance allows hopping over split-pole fences while blocking ground-level walks', () => {
  const groundY = 1.4;
  const fenceHeight = 0.92;
  assert.equal(canClearHeightCollider(groundY, groundY, fenceHeight), false);
  assert.equal(canClearHeightCollider(groundY + 0.5, groundY, fenceHeight), false);
  assert.equal(canClearHeightCollider(groundY + 0.85, groundY, fenceHeight), true);
  assert.equal(canClearHeightCollider(groundY + 1.24, groundY, fenceHeight), true);
});

test('Gatherable mushrooms never expose Kick/Throw actions', () => {
  const prompt = buildInteractionPrompt(
    {
      name: 'Chanterelle (Kukeseen)',
      desc: 'Golden wild forest mushroom.',
      gatherable: true,
      carryable: false,
      kickable: false,
    },
    false
  );
  assert.ok(prompt);
  assert.equal(prompt!.title, 'Chanterelle (Kukeseen)');
  assert.equal(prompt!.actionsText, '[E] Gather  ·  [R] Inspect');
  assert.equal(prompt!.actionsText.includes('Kick'), false);
  assert.equal(prompt!.actionsText.includes('Throw'), false);
});

test('Carryable crates expose Pick up and Kick/Push when empty-handed', () => {
  const prompt = buildInteractionPrompt(
    {
      name: 'Wooden Crate',
      desc: 'Heavy crate.',
      carryable: true,
      kickable: true,
    },
    false
  );
  assert.ok(prompt);
  assert.equal(prompt!.actionsText, '[E] Pick up  ·  [F] Kick / Push  ·  [R] Inspect');
  assert.equal(buildInteractionPrompt({ name: 'Crate', desc: '' }, true), null);
});

test('Weather wind profile scales from mist to storm', () => {
  const mist = getWeatherWindProfile('mist');
  const clear = getWeatherWindProfile('clear');
  const rain = getWeatherWindProfile('rain');
  const storm = getWeatherWindProfile('storm');
  assert.ok(mist.baseStrength < clear.baseStrength);
  assert.ok(clear.baseStrength < rain.baseStrength);
  assert.ok(rain.baseStrength < storm.baseStrength);
  assert.ok(storm.gustAmplitude > clear.gustAmplitude);
});

test('SoundEngine keeps AudioParam timelines bounded across 12,000 frames (200s) and reuses buffers', () => {
  interface MockParam {
    value: number;
    pendingEvents: number;
    maxPendingEvents: number;
    totalScheduled: number;
    cancelScheduledValues: (t: number) => void;
    cancelAndHoldAtTime: (t: number) => void;
    setValueAtTime: (v: number, t: number) => void;
    setTargetAtTime: (v: number, t: number, tau: number) => void;
    exponentialRampToValueAtTime: (v: number, t: number) => void;
    linearRampToValueAtTime: (v: number, t: number) => void;
  }

  function makeParam(initial = 0): MockParam {
    const p: MockParam = {
      value: initial,
      pendingEvents: 0,
      maxPendingEvents: 0,
      totalScheduled: 0,
      cancelScheduledValues() {
        p.pendingEvents = 0;
      },
      cancelAndHoldAtTime() {
        p.pendingEvents = 0;
      },
      setValueAtTime(v: number) {
        p.value = v;
      },
      setTargetAtTime(v: number) {
        p.value = v;
        p.pendingEvents++;
        p.totalScheduled++;
        if (p.pendingEvents > p.maxPendingEvents) p.maxPendingEvents = p.pendingEvents;
      },
      exponentialRampToValueAtTime(v: number) {
        p.value = v;
      },
      linearRampToValueAtTime(v: number) {
        p.value = v;
      },
    };
    return p;
  }

  let createBufferCalls = 0;
  let disconnectedNodes = 0;
  const gainParams: MockParam[] = [];
  const oneShotSources: Array<{ onended: (() => void) | null }> = [];
  const mockCtx = {
    currentTime: 0,
    sampleRate: 44100,
    state: 'running',
    destination: {},
    resume: () => Promise.resolve(),
    suspend: () => Promise.resolve(),
    close: () => Promise.resolve(),
    createBuffer(_ch: number, len: number) {
      createBufferCalls++;
      const arr = new Float32Array(len);
      return { getChannelData: () => arr };
    },
    createBufferSource() {
      const node = {
        buffer: null,
        loop: false,
        onended: null as (() => void) | null,
        connect(dest: unknown) {
          return dest;
        },
        disconnect() {
          disconnectedNodes++;
        },
        start() {},
        stop() {},
      };
      oneShotSources.push(node);
      return node;
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(320),
        Q: makeParam(1),
        connect(dest: unknown) {
          return dest;
        },
        disconnect() {
          disconnectedNodes++;
        },
      };
    },
    createGain() {
      const g = makeParam(1);
      gainParams.push(g);
      return {
        gain: g,
        connect(dest: unknown) {
          return dest;
        },
        disconnect() {
          disconnectedNodes++;
        },
      };
    },
    createOscillator() {
      const node = {
        type: 'sine',
        frequency: makeParam(440),
        onended: null as (() => void) | null,
        connect(dest: unknown) {
          return dest;
        },
        disconnect() {
          disconnectedNodes++;
        },
        start() {},
        stop() {},
      };
      oneShotSources.push(node);
      return node;
    },
  };

  const sound = new SoundEngine();
  sound.init(mockCtx as unknown as AudioContext);
  const buffersAfterInit = createBufferCalls;
  assert.equal(buffersAfterInit, 4); // ambient noise + step + water + thunder

  // Simulate 200 seconds at 60Hz (12,000 frames) with gusting wind and weather changes
  for (let frame = 0; frame < 12000; frame++) {
    mockCtx.currentTime = frame / 60;
    const weather = frame < 3600 ? 'clear' : frame < 9000 ? 'rain' : 'storm';
    const wind = 0.5 + 0.35 * Math.sin(mockCtx.currentTime * 0.45);
    sound.updateAmbience(weather, wind);
  }

  const windGain = gainParams[0];
  const rainGain = gainParams[1];
  // Prior events must always be cancelled so pending timeline never grows beyond 1
  assert.equal(windGain.maxPendingEvents, 1);
  assert.equal(rainGain.maxPendingEvents, 1);
  // Throttling + deadband should reduce 12,000 calls to well under 500 scheduled updates
  assert.ok(windGain.totalScheduled < 500, `Expected <500 wind updates, got ${windGain.totalScheduled}`);
  assert.ok(rainGain.totalScheduled <= 4, `Expected <=4 rain updates, got ${rainGain.totalScheduled}`);

  // Footsteps and thunder should NOT allocate any new AudioBuffers at runtime
  sound.playFootstep('grass');
  sound.playFootstep('water');
  sound.playFootstep('wood');
  sound.playThunder();
  assert.equal(createBufferCalls, buffersAfterInit);

  // Firing onended disconnects one-shot audio graphs
  for (const s of oneShotSources) {
    if (s.onended) s.onended();
  }
  assert.ok(disconnectedNodes >= 10);
  sound.dispose();
});

test('safeRequestPointerLock respects exit cooldown, handles async rejections, and clampMouseLookDelta drops warp spikes', async () => {
  assert.equal(canRequestPointerLock(1000, 0, false), true);
  assert.equal(canRequestPointerLock(1000, 0, true), false);
  assert.equal(canRequestPointerLock(2000, 1200, false), false);
  assert.equal(
    canRequestPointerLock(1200 + POINTER_LOCK_REACQUIRE_COOLDOWN_MS, 1200, false),
    true
  );

  let calls = 0;
  let rejectedCallbacks = 0;
  const target = {
    requestPointerLock: () => {
      calls++;
      return Promise.reject(
        new DOMException(
          'Pointer lock cannot be acquired immediately after the user has exited the lock.',
          'SecurityError'
        )
      );
    },
  };

  // Blocked inside cooldown before even touching browser API
  assert.equal(safeRequestPointerLock(target, 2000, 1500, false), false);
  assert.equal(calls, 0);

  // Outside cooldown: catches async Promise rejection cleanly without unhandledRejection
  assert.equal(
    safeRequestPointerLock(target, 4000, 1500, false, () => {
      rejectedCallbacks++;
    }),
    true
  );
  assert.equal(calls, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(rejectedCallbacks, 1);

  // Synchronous throw is also caught
  const throwingTarget = {
    requestPointerLock: () => {
      throw new Error('Blocked');
    },
  };
  assert.equal(safeRequestPointerLock(throwingTarget, 4000, 0, false), false);

  // Mouse delta sanitization passes normal look deltas and suppresses warp spikes / NaNs
  assert.deepEqual(clampMouseLookDelta(14, -9), { dx: 14, dy: -9 });
  assert.deepEqual(clampMouseLookDelta(720, 450), { dx: 0, dy: 0 });
  assert.deepEqual(clampMouseLookDelta(Number.NaN, 5), { dx: 0, dy: 0 });
});
