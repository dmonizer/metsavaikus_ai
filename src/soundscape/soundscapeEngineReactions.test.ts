import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';
import type { SoundscapeConfig } from './types';

test('disturbance suppression, exceptions, overlapping policies, independent recovery, and region departure/return', () => {
  const { engine, realClock, backend } = createTestEngine({ seed: 77 });
  engine.step(0.1, makeWorld({ simMs: 100_000, hour: 12, biome: 'forest' }));

  // Fire weapon at origin -> schedules gunshot_disturbance (activationDelayMs: 250ms, radius: 300m)
  engine.emitEvent({
    type: 'player.weapon.fire',
    origin: 'player',
    simulationTimestamp: 100_000,
    position: { x: 0, y: 1.7, z: 0 },
    intensity: 1,
    payload: {},
  });

  // Advance past 250ms activation delay
  realClock.advanceMs(350);
  engine.step(0.1, makeWorld({ simMs: 100_350, hour: 12, biome: 'forest' }));

  // Wildlife birds blocked by active gunshot disturbance
  const birdRule = engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'forest_birds_chirp');
  assert.equal(birdRule?.eligible, false);

  // Player footsteps (discrete wooden floor + continuous gravel walk) & startled bird escape remain exempt!
  engine.emitEvent({
    type: 'player.step',
    origin: 'player',
    simulationTimestamp: 100_360,
    position: { x: 0, y: 1.7, z: 0 },
    payload: { material: 'wooden_floor', gait: 'walk' },
  });
  engine.step(0.1, makeWorld({ simMs: 100_450, hour: 12, biome: 'forest', activity: 'walking', gait: 'walk', surface: 'gravel', distMoved: 2 }));
  engine.emitEvent({
    type: 'wildlife.bird.startled_gunshot',
    origin: 'environment',
    simulationTimestamp: 100_460,
    position: { x: 10, y: 4, z: 0 },
    payload: {},
  });
  assert.ok(backend.records.some((r) => r.soundId === 'wooden_floor_walk'));
  assert.ok(backend.records.some((r) => r.soundId === 'gravel_walk_loop'));
  assert.ok(backend.records.some((r) => r.soundId === 'bird_escaping_flight_gunshot'));

  // Departure > 300m away leaves disturbance zone -> birds eligible again; returning inside radius re-suppresses!
  realClock.advanceMs(50);
  engine.step(0.05, makeWorld({ simMs: 102_000, hour: 12, biome: 'forest', pos: { x: 320, y: 1.7, z: 0 } }));
  const farBirdRule = engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'forest_birds_chirp');
  assert.equal(farBirdRule?.eligible, true);

  realClock.advanceMs(50);
  engine.step(0.05, makeWorld({ simMs: 104_000, hour: 12, biome: 'forest', pos: { x: 10, y: 1.7, z: 0 } }));
  const returnedBirdRule = engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'forest_birds_chirp');
  assert.equal(returnedBirdRule?.eligible, false);

  // Overlapping thunder_disturbance adds a second distinct disturbance
  engine.emitEvent({
    type: 'weather.thunder',
    origin: 'environment',
    simulationTimestamp: 105_000,
    position: { x: 20, y: 40, z: 20 },
    intensity: 1,
    payload: {},
  });
  realClock.advanceMs(300);
  engine.step(0.1, makeWorld({ simMs: 105_300, hour: 12, biome: 'forest', pos: { x: 10, y: 1.7, z: 0 } }));
  assert.ok(engine.getDiagnosticsSnapshot().disturbances.length >= 2);

  // Insects (recoveryDelay 10-30s + fade 30s) recover before birds (recoveryDelay 3-5m + fade 2m)
  realClock.advanceMs(1000);
  engine.step(0.1, makeWorld({ simMs: 175_000, hour: 12, biome: 'forest', pos: { x: 10, y: 1.7, z: 0 } }));
  const suppAfter1Min = engine.disturbances.evaluateSuppression({
    soundId: 'bog_mosquitoes',
    busId: 'environment.wildlife.insects',
    tags: ['insects'],
    position: { x: 10, y: 1.7, z: 0 },
    simTimeMs: 175_000,
    mixer: engine.mixer,
  });
  const birdSuppAfter1Min = engine.disturbances.evaluateSuppression({
    soundId: 'forest_birds_chirp',
    busId: 'environment.wildlife.birds',
    tags: ['birds'],
    position: { x: 10, y: 1.7, z: 0 },
    simTimeMs: 175_000,
    mixer: engine.mixer,
  });
  assert.ok(suppAfter1Min.gainMultiplier > birdSuppAfter1Min.gainMultiplier);
});

test('reaction chain depth guard, voice budget eviction/virtualisation, music toggle, hot-reload, missing assets, and dispose', () => {
  const loopConfig: SoundscapeConfig = {
    ...DEFAULT_SOUNDSCAPE_CONFIG,
    engine: {
      ...DEFAULT_SOUNDSCAPE_CONFIG.engine,
      maxReactionChainDepth: 3,
      maxEventsPerChain: 4,
      maxActiveVoices: 4,
    },
    // Keep incidental wildlife from taking the slot this test expects wind to
    // regain once the auditioned one-shot has finished.
    sounds: DEFAULT_SOUNDSCAPE_CONFIG.sounds.map((sound) => sound.trigger.type === 'stochastic'
      ? { ...sound, schedule: { ...sound.schedule, probabilityPerAttempt: 0 } }
      : sound),
    reactions: [
      {
        id: 'infinite_loop_rx',
        event: 'custom.ping',
        probability: 1,
        emitEvent: { type: 'custom.ping' },
      },
    ],
  };

  const { engine, realClock, backend } = createTestEngine({ config: loopConfig });
  backend.markAssetMissing('wolf_howl_mp3');
  engine.step(0.1, makeWorld({ simMs: 1000, windSpeed: 0.7 }));

  engine.emitEvent({
    type: 'custom.ping',
    origin: 'environment',
    simulationTimestamp: 1000,
    payload: {},
  });
  const pings = engine.eventBus.getTraceHistory().filter((e) => e.type === 'custom.ping');
  assert.ok(pings.length <= 5, `Chain guard failed, dispatched ${pings.length} pings`);

  // Auditioning sounds respects maxActiveVoices budget & handles missing assets cleanly without throwing
  assert.equal(engine.auditionSound('nonexistent_sound'), false);
  assert.equal(engine.auditionSound('wooden_floor_walk'), true);
  assert.equal(engine.auditionSound('wolf_howl'), true);
  const diagBudget = engine.getDiagnosticsSnapshot();
  assert.ok(diagBudget.activeCount <= 4, `Active voices exceeded maxActiveVoices=4: ${diagBudget.activeCount}`);

  // Music disable stops music independently while transient voices finish & virtualised wind_open automatically resumes
  engine.setMusicEnabled(false);
  const howlDurationSec = loopConfig.assets.find((asset) => asset.id === 'wolf_howl_mp3')!.durationSec!;
  const recoverySteps = Math.ceil((howlDurationSec / 0.97 + 2) / 0.25);
  for (let i = 0; i < recoverySteps; i++) {
    realClock.advanceMs(250);
    engine.step(0.25, makeWorld({ simMs: 1200 + i * 250, windSpeed: 0.9 }));
  }
  assert.equal(engine.getDiagnosticsSnapshot().music.enabled, false);
  assert.ok(backend.records.some((r) => r.soundId === 'wind_open' && !r.stopped), JSON.stringify(engine.getDiagnosticsSnapshot().voices));

  // Invalid hot reload preserves valid config
  const badRes = engine.reloadConfigFromJson('{ invalid json');
  assert.equal(badRes.ok, false);
  assert.ok(badRes.issues.length > 0);
  assert.ok(engine.getConfig().sounds.length > 5);

  // Valid hot reload updates config cleanly
  const validClone = JSON.parse(JSON.stringify(engine.getRawConfig())) as SoundscapeConfig;
  validClone.engine.maxActiveVoices = 12;
  const okRes = engine.reloadConfigFromJson(JSON.stringify(validClone));
  assert.equal(okRes.ok, true);
  assert.equal(engine.getConfig().engine.maxActiveVoices, 12);

  engine.dispose();
  assert.equal(backend.disposed, true);
  assert.ok(backend.records.every((r) => r.stopped));
});

for (const pitch of [0.5, 1, 2]) {
  test(`one-shot reserves its slot for the entire clip at pitch ${pitch}`, () => {
    const config = structuredClone(DEFAULT_SOUNDSCAPE_CONFIG);
    config.assets = [{ id: 'test_clip', file: 'test-clip.mp3', durationSec: 4 }];
    config.sounds = [{
      id: 'test_one_shot',
      bus: 'player.movement',
      trigger: { type: 'event', event: 'test.play' },
      assets: [{ assetId: 'test_clip' }],
      playback: { pitch, maxInstances: 1, concurrencyPolicy: 'reject_new' },
      spatial: { mode: 'non_spatial' },
    }];
    config.materials = [];
    config.biomes = [];
    config.reactions = [];
    config.disturbances = [];
    config.music = [];
    const { engine, realClock, backend } = createTestEngine({ config });
    engine.step(0, makeWorld({ simMs: 1000 }));
    assert.equal(engine.auditionSound('test_one_shot'), true);

    // Playback follows real time, even when the simulation runs much faster.
    const playbackSec = 4 / pitch;
    const stepSec = 0.05;
    const steps = Math.round(playbackSec / stepSec);
    for (let i = 1; i < steps; i++) {
      realClock.advanceMs(stepSec * 1000);
      engine.step(stepSec, makeWorld({ simMs: 1000 + i * 10000, timeAccel: 200 }));
    }
    assert.equal(backend.records[0].stopped, false, 'Clip must finish before its slot is released');
    assert.equal(engine.auditionSound('test_one_shot'), false, 'Concurrent trigger must be rejected');
    realClock.advanceMs(stepSec * 2000);
    engine.step(stepSec * 2, makeWorld({ simMs: 1000 + (steps + 1) * 10000, timeAccel: 200 }));
    assert.equal(backend.records[0].stopped, true);
    assert.equal(engine.auditionSound('test_one_shot'), true, 'Slot becomes available after playback');
    engine.dispose();
  });
}

test('wildlife.call triggers wolf_howl at spatial distance, enforces night conditions/quotas/cooldowns, and supports gainScale calibration', () => {
  const { engine, realClock, backend } = createTestEngine({ seed: 777 });

  // Verify wildlife assets are preloaded and quiet recordings carry gainScale normalization
  const wolfAsset = DEFAULT_SOUNDSCAPE_CONFIG.assets.find((a) => a.id === 'wolf_howl_mp3');
  const owlAsset = DEFAULT_SOUNDSCAPE_CONFIG.assets.find((a) => a.id === 'tawny_owl_mp3');
  assert.equal(wolfAsset?.preload, true);
  assert.equal(owlAsset?.preload, true);
  assert.ok((wolfAsset?.gainScale ?? 1) > 1);
  assert.ok((owlAsset?.gainScale ?? 1) > 1);

  // Daytime (14:00): normal wildlife.call respects conditions and does not fire wolf_howl
  let simMs = 14 * 3600_000;
  engine.step(0.1, makeWorld({ simMs, hour: 14, biome: 'forest', weather: 'clear' }));
  engine.emitEvent({
    type: 'wildlife.call',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 0, y: 2.2, z: 0 },
    intensity: 0.9,
    payload: { species: 'wolf_howl' },
  });
  assert.equal(
    backend.records.filter((r) => r.soundId === 'wolf_howl').length,
    0,
    'wolf_howl should not play on non-forced wildlife.call during daytime'
  );

  // Nighttime (01:55): wildlife.call { species: 'wolf_howl' } plays spatially at distance & updates quota
  simMs = (24 + 1 + 55 / 60) * 3600_000;
  realClock.advanceMs(500);
  engine.step(0.1, makeWorld({ simMs, day: 2, hour: 1 + 55 / 60, biome: 'forest', weather: 'clear' }));
  engine.emitEvent({
    type: 'wildlife.call',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 0, y: 2.2, z: 0 },
    intensity: 0.9,
    payload: { species: 'wolf_howl' },
  });

  const wolfRecs = backend.records.filter((r) => r.soundId === 'wolf_howl');
  assert.equal(wolfRecs.length, 1, 'Expected wildlife.call to play wolf_howl at 01:55');
  assert.ok(wolfRecs[0].initialPosition, 'wolf_howl should use generated_point spatial position');
  const distFromListener = Math.hypot(
    wolfRecs[0].initialPosition!.x,
    wolfRecs[0].initialPosition!.z
  );
  assert.ok(
    distFromListener >= 100 && distFromListener <= 300,
    `Expected wolf_howl to spawn at distant forest range (110..280m), got ${distFromListener.toFixed(1)}m`
  );
  // Advance fade-in past 120ms and verify calibrated gain & updated rule quota
  realClock.advanceMs(200);
  engine.step(0.2, makeWorld({ simMs: simMs + 200, day: 2, hour: 1 + 55 / 60, biome: 'forest', weather: 'clear' }));
  const ruleAfterFirst = engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'wolf_howl');
  assert.equal(ruleAfterFirst?.quotaUsed, 1);
  assert.ok(
    (wolfRecs[0].gainHistory.at(-1) ?? 0) >= 0.65,
    `Expected calibrated wolf_howl gain >= 0.65, got ${wolfRecs[0].gainHistory.at(-1)}`
  );

  // Immediate repeat emit within 1h minInterval cooldown must be suppressed
  engine.emitEvent({
    type: 'wildlife.call',
    origin: 'player',
    simulationTimestamp: simMs + 200,
    position: { x: 0, y: 2.2, z: 0 },
    intensity: 0.9,
    payload: { species: 'wolf_howl' },
  });
  assert.equal(
    backend.records.filter((r) => r.soundId === 'wolf_howl').length,
    1,
    'Immediate repeat wildlife.call should respect minInterval cooldown'
  );

  // Wait past finite clip completion + clear quotas -> wildlife.call immediately plays again
  for (let i = 0; i < 45; i++) {
    realClock.advanceMs(200);
    simMs += 200;
    engine.step(0.2, makeWorld({ simMs, day: 2, hour: 1 + 55 / 60, biome: 'forest', weather: 'clear' }));
  }
  engine.resetQuotasAndCooldowns();
  engine.emitEvent({
    type: 'wildlife.call',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 0, y: 2.2, z: 0 },
    intensity: 0.9,
    payload: { species: 'wolf_howl' },
  });
  assert.equal(
    backend.records.filter((r) => r.soundId === 'wolf_howl').length,
    2,
    'wildlife.call should play wolf_howl again after resetQuotasAndCooldowns()'
  );

  engine.dispose();
});
