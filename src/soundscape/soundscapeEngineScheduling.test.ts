import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';
import type { SoundscapeConfig } from './types';

test('midnight-crossing wolf window (23:00-04:00) enforces active window and max 2 per night', () => {
  const { engine, realClock, backend } = createTestEngine({ seed: 42 });
  // Daytime at 14:00 -> wolf must be blocked
  engine.step(0.1, makeWorld({ simMs: 14 * 3600_000, hour: 14, biome: 'forest' }));
  let wolfRule = engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'wolf_howl');
  assert.equal(wolfRule?.eligible, false);

  // Night crossing midnight from 23:12 -> 02:30 -> occurrences stay within [1,2] quota
  let simMs = 23.2 * 3600_000;
  for (let i = 0; i < 65; i++) {
    realClock.advanceMs(5000);
    simMs += 180_000; // 3 min steps across midnight
    const hr = (simMs / 3600_000) % 24;
    engine.step(0.1, makeWorld({ simMs, hour: hr, biome: 'forest' }));
  }

  wolfRule = engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'wolf_howl');
  const wolfPlays = backend.records.filter((r) => r.soundId === 'wolf_howl');
  assert.ok(wolfPlays.length >= 1 && wolfPlays.length <= 2, `Expected 1..2 wolf howls per window, got ${wolfPlays.length}`);
  assert.ok(wolfRule && wolfRule.quotaUsed <= 2);
});

test('shared quotaGroup across woodpecker variants enforces combined window cap and re-entry preserves quota', () => {
  const { engine, realClock, backend } = createTestEngine({ seed: 101 });
  let simMs = 5.2 * 3600_000;

  // Step through morning 05:00-08:00 window in forest -> shared quotaGroup woodpecker_drumming max 3
  for (let i = 0; i < 60; i++) {
    realClock.advanceMs(2000);
    simMs += 120_000; // 2m steps
    engine.step(0.1, makeWorld({ simMs, hour: (simMs / 3600_000) % 24, biome: 'forest' }));
  }

  // Leave forest into meadow and re-enter forest inside same morning window -> quota must NOT reset!
  simMs += 60_000;
  realClock.advanceMs(2000);
  engine.step(0.1, makeWorld({ simMs, hour: (simMs / 3600_000) % 24, biome: 'meadow' }));

  for (let i = 0; i < 30; i++) {
    realClock.advanceMs(2000);
    simMs += 60_000;
    engine.step(0.1, makeWorld({ simMs, hour: (simMs / 3600_000) % 24, biome: 'forest' }));
  }

  const woodpeckerPlays = backend.records.filter((r) =>
    r.soundId.startsWith('woodpecker_drumming')
  );
  assert.ok(
    woodpeckerPlays.length <= 3,
    `Expected combined woodpecker quota <= 3, got ${woodpeckerPlays.length}`
  );
});

test('nighttime bird escape cap (<=2) and 1h minInterval are strictly enforced', () => {
  const { engine, realClock, backend } = createTestEngine({ seed: 7 });
  let simMs = 23.0 * 3600_000;
  engine.step(0.1, makeWorld({ simMs, hour: 23, biome: 'forest' }));

  const playTimes: number[] = [];
  for (let i = 0; i < 5; i++) {
    const before = backend.records.filter((r) => r.soundId === 'nighttime_bird_escape').length;
    engine.emitEvent({
      type: 'wildlife.bird.escape',
      origin: 'environment',
      simulationTimestamp: simMs,
      payload: {},
    });
    const after = backend.records.filter((r) => r.soundId === 'nighttime_bird_escape').length;
    if (after > before) playTimes.push(simMs);

    // Advance 4s of real time so transient bird flight (3.2s) finishes naturally, plus 35m sim time
    for (let s = 0; s < 16; s++) {
      realClock.advanceMs(250);
      simMs += 131_250; // ~2.18m * 16 = 35m sim time per iteration
      engine.step(0.25, makeWorld({ simMs, hour: (simMs / 3600_000) % 24, biome: 'forest' }));
    }
  }

  const nightBirds = backend.records.filter((r) => r.soundId === 'nighttime_bird_escape');
  assert.equal(nightBirds.length, 2, `Expected exactly 2 night birds across 2.5h night, got ${nightBirds.length}`);
  assert.ok(
    playTimes[1] - playTimes[0] >= 60 * 60_000,
    `Night birds violated 1h minInterval: delta=${playTimes[1] - playTimes[0]}`
  );
});

test('condition changes during delayed reactions cancel invalidated delayed sound', () => {
  const testConfig: SoundscapeConfig = {
    ...DEFAULT_SOUNDSCAPE_CONFIG,
    reactions: [
      {
        id: 'delayed_clear_echo',
        event: 'player.kick',
        probability: 1,
        delayMs: ['1000ms', '1000ms'],
        clock: 'simulation',
        executeConditions: { 'weather.type': { eq: 'clear' } },
        playSound: 'wood_break',
      },
    ],
  };
  const { engine, realClock, backend } = createTestEngine({ config: testConfig });
  engine.step(0.1, makeWorld({ simMs: 10_000, weather: 'clear' }));
  const beforeCount = backend.records.filter((r) => r.soundId === 'wood_break').length;

  engine.emitEvent({
    type: 'player.kick',
    origin: 'player',
    simulationTimestamp: 10_000,
    payload: {},
  });

  // Switch weather to storm before 1000ms delay completes
  realClock.advanceMs(1500);
  engine.step(0.1, makeWorld({ simMs: 11_500, weather: 'storm', precip: 'rain', intensity: 1 }));
  const afterCount = backend.records.filter((r) => r.soundId === 'wood_break').length;
  assert.equal(afterCount, beforeCount);
});

test('queued concurrencyPolicy on a saturated bus never freezes step() and recovers when slots free', () => {
  const config = structuredClone(DEFAULT_SOUNDSCAPE_CONFIG);
  const movementBus = config.buses.find((b) => b.id === 'player.movement');
  assert.ok(movementBus);
  movementBus.maxConcurrency = 1;

  const { engine, realClock, backend } = createTestEngine({ config });

  // Occupy the single player.movement slot with forest_floor_walk
  let simMs = 1000;
  engine.step(
    0.1,
    makeWorld({
      simMs,
      activity: 'walking',
      gait: 'walk',
      surface: 'forest_floor',
      distMoved: 1.0,
    })
  );

  // Trigger swamp_mud_wade (which has concurrencyPolicy: 'queue') while the bus is full
  engine.emitEvent({
    type: 'player.step',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 0, y: 1.7, z: 0 },
    payload: { material: 'mud', gait: 'wade' },
  });

  // Stepping repeatedly while bus remains full (< 160ms maxQueueAgeMs) must NEVER infinite-loop
  for (let i = 0; i < 2; i++) {
    realClock.advanceMs(40);
    simMs += 40;
    engine.step(
      0.04,
      makeWorld({
        simMs,
        activity: 'walking',
        gait: 'walk',
        surface: 'forest_floor',
        distMoved: 1.0 + i * 0.2,
      })
    );
  }
  assert.equal(engine.instances.getQueuedCount(), 1, 'swamp_mud_wade should remain queued while bus is busy');

  // Free the bus slot by going idle within 160ms -> queued swamp_mud_wade dequeues and plays cleanly
  realClock.advanceMs(40);
  simMs += 40;
  engine.step(
    0.04,
    makeWorld({
      simMs,
      activity: 'idle',
      gait: null,
      surface: 'mud',
      distMoved: 2.0,
    })
  );

  assert.ok(
    backend.records.some((r) => r.soundId === 'swamp_mud_wade'),
    'Queued swamp_mud_wade should play once the movement bus slot frees up within maxQueueAgeMs'
  );

  // Now saturate the bus again and hold past maxQueueAgeMs (160ms) -> must expire cleanly without freezing
  const mudCountBeforeExpiry = backend.records.filter((r) => r.soundId === 'swamp_mud_wade').length;
  realClock.advanceMs(500);
  simMs += 500;
  engine.step(
    0.1,
    makeWorld({
      simMs,
      activity: 'walking',
      gait: 'walk',
      surface: 'forest_floor',
      distMoved: 2.5,
    })
  );
  engine.emitEvent({
    type: 'player.step',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 0, y: 1.7, z: 0 },
    payload: { material: 'mud', gait: 'wade' },
  });
  for (let i = 0; i < 6; i++) {
    realClock.advanceMs(50);
    simMs += 50;
    engine.step(
      0.05,
      makeWorld({
        simMs,
        activity: 'walking',
        gait: 'walk',
        surface: 'forest_floor',
        distMoved: 2.5 + i * 0.2,
      })
    );
  }
  assert.equal(engine.instances.getQueuedCount(), 0, 'Expired queued item must be dropped after maxQueueAgeMs');
  assert.equal(
    backend.records.filter((r) => r.soundId === 'swamp_mud_wade').length,
    mudCountBeforeExpiry,
    'Expired swamp_mud_wade must not play stale after maxQueueAgeMs'
  );
  engine.dispose();
});

test('wolf_howl resolves distinct per-night quotas across consecutive nights and resetQuotasAndCooldowns clears limits', () => {
  const { engine, realClock, backend } = createTestEngine({ seed: 2026 });

  // Night 1 (Day 0): 23:05 -> 03:55
  let simMs = 23.08 * 3600_000;
  for (let i = 0; i < 95; i++) {
    realClock.advanceMs(3000);
    simMs += 180_000; // 3m steps
    const hr = (simMs / 3600_000) % 24;
    engine.step(0.1, makeWorld({ simMs, hour: hr, biome: 'forest' }));
  }
  const night1Plays = backend.records.filter((r) => r.soundId === 'wolf_howl').length;
  assert.ok(
    night1Plays >= 1 && night1Plays <= 2,
    `Expected 1..2 wolf howls on Night 1, got ${night1Plays}`
  );

  // Advance to Night 2 (24h later): must NOT be stuck in all_time quota!
  simMs = 24 * 3600_000 + 23.08 * 3600_000;
  for (let i = 0; i < 95; i++) {
    realClock.advanceMs(3000);
    simMs += 180_000;
    const hr = (simMs / 3600_000) % 24;
    engine.step(0.1, makeWorld({ simMs, day: 2, hour: hr, biome: 'forest' }));
  }
  const totalAfterNight2 = backend.records.filter((r) => r.soundId === 'wolf_howl').length;
  assert.ok(
    totalAfterNight2 > night1Plays,
    `Expected wolf_howl to trigger again on Night 2 (night1=${night1Plays}, totalAfterNight2=${totalAfterNight2})`
  );

  // Clearing quotas resets window counters and cooldowns cleanly
  engine.resetQuotasAndCooldowns();
  const wolfRule = engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'wolf_howl');
  assert.equal(wolfRule?.quotaUsed, 0);
  assert.equal(wolfRule?.cooldownRemainingSimSec, 0);

  engine.dispose();
});
