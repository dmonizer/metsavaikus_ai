import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import { hasValidationErrors, normalizeAndValidateConfig } from './configSchema';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';
import type { SoundscapeConfig } from './types';

test('default soundscape config validates cleanly and rejects broken schema references', () => {
  const norm = normalizeAndValidateConfig(DEFAULT_SOUNDSCAPE_CONFIG);
  assert.equal(hasValidationErrors(norm.issues), false, JSON.stringify(norm.issues));

  const badConfig: SoundscapeConfig = {
    ...DEFAULT_SOUNDSCAPE_CONFIG,
    sounds: [
      ...DEFAULT_SOUNDSCAPE_CONFIG.sounds,
      {
        id: 'broken_sound',
        bus: 'nonexistent.bus',
        trigger: { type: 'event', event: 'test.evt' },
        assets: [{ assetId: 'missing_asset_id' }],
        playback: {},
        spatial: { mode: 'non_spatial' },
      },
    ],
  };
  const badNorm = normalizeAndValidateConfig(badConfig);
  assert.equal(hasValidationErrors(badNorm.issues), true);
  assert.ok(badNorm.issues.some((i) => i.property === 'bus'));
  assert.ok(badNorm.issues.some((i) => i.property.startsWith('assets')));
});

test('time acceleration does not cause burst playback, RNG is deterministic, and backward time jumps recover cleanly', () => {
  const runOnce = () => {
    const { engine, realClock, backend } = createTestEngine({ seed: 999 });
    engine.step(0.1, makeWorld({ simMs: 1000, hour: 12, biome: 'forest' }));
    realClock.advanceMs(100);
    // Jump 2 simulation hours across a single fast-forward step
    engine.step(0.1, makeWorld({ simMs: 7_201_000, hour: 14, timeAccel: 60, biome: 'forest' }));
    const afterJumpCount = backend.records.length;
    assert.ok(afterJumpCount < 15, `Time acceleration caused burst: ${afterJumpCount}`);

    // Backward time jump
    realClock.advanceMs(100);
    engine.step(0.1, makeWorld({ simMs: 500_000, hour: 10, biome: 'forest' }));
    return backend.records.map((r) => r.soundId);
  };

  const seqA = runOnce();
  const seqB = runOnce();
  assert.deepEqual(seqA, seqB);
});

test('frame-rate independence between 60Hz and 10Hz stepping produces consistent stochastic counts', () => {
  const runStepped = (hz: number) => {
    const { engine, realClock, backend } = createTestEngine({ seed: 2025 });
    const dt = 1 / hz;
    const totalSteps = hz * 30; // 30s
    let simMs = 12 * 3600_000;
    for (let i = 0; i < totalSteps; i++) {
      realClock.advanceMs(dt * 1000);
      simMs += dt * 1000;
      engine.step(dt, makeWorld({ simMs, hour: 12, biome: 'forest', windSpeed: 0.6 }));
    }
    return backend.records.filter((r) => r.soundId === 'forest_birds_chirp').length;
  };

  const count60 = runStepped(60);
  const count10 = runStepped(10);
  assert.ok(Math.abs(count60 - count10) <= 6, `Rate diverged sharply: 60Hz=${count60}, 10Hz=${count10}`);
});
