import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import { SoundEngine } from '../world/soundEngine';
import { SoundscapeEngine } from './soundscapeEngine';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';
import type { SoundscapeConfig, SpatialQueryProvider, WorldContext } from './types';

test('breakable object intact impact vs breakage, plus correlated physics deduplication', () => {
  const { engine, backend } = createTestEngine();
  engine.step(0.1, makeWorld({ simMs: 1000 }));

  // Intact breakable wood -> hollow crate impact
  engine.emitEvent({
    type: 'object.impact',
    origin: 'player',
    simulationTimestamp: 1000,
    position: { x: 1, y: 1, z: 1 },
    dedupeKey: 'crate_hit_1',
    dedupeWindowMs: 120,
    payload: { material: 'wood', breakable: true, broken: false },
  });
  // Duplicate within 120ms window must be suppressed
  engine.emitEvent({
    type: 'object.impact',
    origin: 'player',
    simulationTimestamp: 1040,
    position: { x: 1, y: 1, z: 1 },
    dedupeKey: 'crate_hit_1',
    dedupeWindowMs: 120,
    payload: { material: 'wood', breakable: true, broken: false },
  });

  const hollowPlays = backend.records.filter((r) => r.soundId === 'crate_impact_hollow');
  assert.equal(hollowPlays.length, 1);

  // Actual break -> wood_break
  engine.emitEvent({
    type: 'object.break',
    origin: 'player',
    simulationTimestamp: 1200,
    position: { x: 1, y: 1, z: 1 },
    payload: { material: 'wood', breakable: true, broken: true },
  });
  assert.ok(backend.records.some((r) => r.soundId === 'wood_break'));
});

test('physical impacts route through one soundscape voice with bus mute/gain, spatial occlusion, and detached fallback', () => {
  const occludedCollider = { occluded: false };
  const spatialQuery: SpatialQueryProvider = {
    findPointOnFeature: () => null,
    computeOcclusionFactor: () => (occludedCollider.occluded ? 0.8 : 0),
  };
  const { engine, backend, realClock } = createTestEngine({ spatialQuery });
  try {
    // 1. Single prop collision creates one intended material-specific voice with spatial & bus metadata
    const nearPos = { x: 2, y: 0.4, z: 0 };
    const farPos = { x: 24, y: 0.4, z: 0 };
    engine.step(0.05, makeWorld({ simMs: 100, pos: { x: 0, y: 1.7, z: 0 } }));
    engine.emitEvent({
      type: 'object.impact',
      origin: 'environment',
      simulationTimestamp: 120,
      position: nearPos,
      intensity: 0.85,
      correlationId: 'prop_fall_1',
      dedupeKey: 'prop_fall_1',
      dedupeWindowMs: 120,
      payload: { material: 'stone', breakable: false, broken: false },
    });
    const nearHits = backend.records.filter((r) => r.soundId === 'stone_impact_solid');
    assert.equal(nearHits.length, 1);
    assert.equal(nearHits[0].busId, 'objects');
    assert.equal(nearHits[0].spatialMode, 'world');
    assert.deepEqual(nearHits[0].initialPosition, nearPos);
    realClock.advanceMs(50);
    engine.step(0.05, makeWorld({ simMs: 170, pos: { x: 0, y: 1.7, z: 0 } }));
    const clearGain = nearHits[0].gainHistory.at(-1) ?? 0;
    const clearLowpass = nearHits[0].lowpassHistory.at(-1) ?? 20000;
    assert.ok(clearGain > 0, `Expected non-zero near impact gain, got ${clearGain}`);

    // Occluded distant impact reduces gain and lowpass via spatial acoustics
    occludedCollider.occluded = true;
    engine.emitEvent({
      type: 'object.impact',
      origin: 'environment',
      simulationTimestamp: 320,
      position: farPos,
      intensity: 0.85,
      correlationId: 'prop_fall_2',
      dedupeKey: 'prop_fall_2',
      dedupeWindowMs: 120,
      payload: { material: 'stone', breakable: false, broken: false },
    });
    const allStoneHits = backend.records.filter((r) => r.soundId === 'stone_impact_solid');
    assert.equal(allStoneHits.length, 2);
    assert.deepEqual(allStoneHits[1].initialPosition, farPos);
    realClock.advanceMs(50);
    engine.step(0.05, makeWorld({ simMs: 370, pos: { x: 0, y: 1.7, z: 0 } }));
    assert.ok((allStoneHits[1].lowpassHistory.at(-1) ?? 20000) < clearLowpass);

    // Objects bus gain & mute consistently affect impact voices
    occludedCollider.occluded = false;
    engine.mixer.setBusVolume('objects', 0.25);
    engine.emitEvent({
      type: 'object.impact',
      origin: 'environment',
      simulationTimestamp: 500,
      position: nearPos,
      intensity: 0.9,
      dedupeKey: 'prop_fall_scaled',
      dedupeWindowMs: 120,
      payload: { material: 'metal', breakable: false, broken: false },
    });
    const scaledMetal = backend.records.find((r) => r.soundId === 'metal_impact_solid');
    assert.ok(scaledMetal);
    realClock.advanceMs(50);
    engine.step(0.05, makeWorld({ simMs: 550, pos: { x: 0, y: 1.7, z: 0 } }));
    assert.ok((scaledMetal.gainHistory.at(-1) ?? 1) < clearGain);

    engine.mixer.setBusMuted('objects', true);
    engine.emitEvent({
      type: 'object.impact',
      origin: 'environment',
      simulationTimestamp: 650,
      position: nearPos,
      intensity: 0.9,
      dedupeKey: 'prop_fall_muted',
      dedupeWindowMs: 120,
      payload: { material: 'wood', breakable: false, broken: false },
    });
    const mutedWood = backend.records.find((r) => r.soundId === 'wood_impact_solid');
    assert.ok(mutedWood);
    realClock.advanceMs(50);
    engine.step(0.05, makeWorld({ simMs: 700, pos: { x: 0, y: 1.7, z: 0 } }));
    assert.equal(mutedWood.gainHistory.at(-1) ?? 0, 0);

    // 2. SoundEngine fallback only synthesizes when SoundscapeEngine is detached
    const soundFacade = new SoundEngine();
    let fallbackSynthCalls = 0;
    soundFacade.playImpact = () => {
      fallbackSynthCalls++;
    };
    soundFacade.playPhysicalImpactFallback(0.8);
    assert.equal(fallbackSynthCalls, 1, 'Detached SoundEngine should invoke legacy synth fallback');

    soundFacade.attachSoundscapeEngine(engine, backend as never);
    soundFacade.playPhysicalImpactFallback(0.8);
    assert.equal(fallbackSynthCalls, 1, 'Attached SoundEngine must suppress duplicate legacy impact synth');
  } finally {
    engine.dispose();
  }
});

test('player.fall triggers distinct surface sounds, selects heavy splash on high drops, and supports custom distance/surface rules', () => {
  const customConfig: SoundscapeConfig = {
    ...DEFAULT_SOUNDSCAPE_CONFIG,
    sounds: [
      ...DEFAULT_SOUNDSCAPE_CONFIG.sounds,
      {
        id: 'custom_high_stone_drop',
        bus: 'player.movement',
        trigger: { type: 'event', event: 'player.fall' },
        conditions: {
          all: [
            { 'event.surface': { eq: 'stone' } },
            { 'event.distanceM': { gte: 1.2 } },
          ],
        },
        assets: [{ assetId: 'proc_fall_land_stone' }],
        playback: { volume: 0.9, maxInstances: 2, concurrencyPolicy: 'replace_oldest' },
        spatial: { mode: 'non_spatial' },
      },
    ],
  };

  const { engine, realClock, backend } = createTestEngine({ config: customConfig });
  let simMs = 5000;
  engine.step(0.1, makeWorld({ simMs }));

  // 1. Small bank drop-in into bog lake water (0.35m) -> player_fall_water
  engine.emitEvent({
    type: 'player.fall',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 0, y: -0.35, z: 0 },
    intensity: 0.65,
    payload: { distanceM: 0.35, surface: 'water', material: 'water', fromJump: false },
  });
  const smallWaterSplash = backend.records.find((r) => r.soundId === 'player_fall_water');
  assert.ok(smallWaterSplash, 'Expected player_fall_water on small bog bank drop-in');
  assert.equal(
    backend.records.some((r) => r.soundId === 'player_fall_water_heavy'),
    false,
    'Small bank drop should not trigger heavy plunge splash'
  );

  // 2. High jump plunge into bog lake water (1.45m) -> player_fall_water_heavy
  simMs += 400;
  realClock.advanceMs(400);
  engine.step(0.1, makeWorld({ simMs }));
  engine.emitEvent({
    type: 'player.fall',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 0, y: -0.35, z: 0 },
    intensity: 1.1,
    payload: { distanceM: 1.45, surface: 'water', material: 'water', fromJump: true },
  });
  assert.ok(
    backend.records.some((r) => r.soundId === 'player_fall_water_heavy'),
    'Expected player_fall_water_heavy on high jump plunge into water'
  );

  // 3. Stepping/jumping down onto different solid surfaces resolves distinct configured sounds
  const surfaceExpectations: Array<{
    surface: WorldContext['player']['surfaceMaterial'];
    distanceM: number;
    expectedSoundId: string;
  }> = [
    { surface: 'stone', distanceM: 0.6, expectedSoundId: 'player_fall_stone' },
    { surface: 'gravel', distanceM: 0.7, expectedSoundId: 'player_fall_stone' },
    { surface: 'wooden_boardwalk', distanceM: 0.65, expectedSoundId: 'player_fall_wood' },
    { surface: 'mud', distanceM: 0.55, expectedSoundId: 'player_fall_mud' },
    { surface: 'forest_floor', distanceM: 0.6, expectedSoundId: 'player_fall_forest' },
  ];

  for (const item of surfaceExpectations) {
    simMs += 400;
    realClock.advanceMs(400);
    engine.step(0.1, makeWorld({ simMs }));
    const before = backend.records.filter((r) => r.soundId === item.expectedSoundId).length;
    engine.emitEvent({
      type: 'player.fall',
      origin: 'player',
      simulationTimestamp: simMs,
      position: { x: 2, y: 1, z: 2 },
      payload: { distanceM: item.distanceM, surface: item.surface, material: item.surface },
    });
    const after = backend.records.filter((r) => r.soundId === item.expectedSoundId).length;
    assert.ok(
      after > before,
      `Expected player.fall on ${item.surface} (${item.distanceM}m) to trigger ${item.expectedSoundId}`
    );
  }

  // 4. Custom declarative rule filtering event.surface === 'stone' && event.distanceM >= 1.2
  assert.equal(
    backend.records.some((r) => r.soundId === 'custom_high_stone_drop'),
    false,
    '0.6m stone drop must not trigger custom >=1.2m rule'
  );
  simMs += 400;
  realClock.advanceMs(400);
  engine.step(0.1, makeWorld({ simMs }));
  engine.emitEvent({
    type: 'player.fall',
    origin: 'player',
    simulationTimestamp: simMs,
    position: { x: 2, y: 1, z: 2 },
    payload: { distanceM: 1.5, surface: 'stone', material: 'stone' },
  });
  assert.ok(
    backend.records.some((r) => r.soundId === 'custom_high_stone_drop'),
    'Expected custom declarative player.fall rule to fire on 1.5m stone drop'
  );

  engine.dispose();
});
