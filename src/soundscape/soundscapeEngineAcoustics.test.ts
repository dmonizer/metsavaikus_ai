import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';

test('structural acoustics: smooth transitions, broken roof vs enclosed house, door openness, listener pose, and local footsteps unaffected', () => {
  const { engine, realClock, backend } = createTestEngine();
  // Start outdoors
  engine.step(0.1, makeWorld({ simMs: 1000, weather: 'rain', precip: 'rain', intensity: 0.8, forward: { x: 1, y: 0, z: 0 } }));
  const outdoorEval = engine.getDiagnosticsSnapshot().acoustics;
  assert.equal(outdoorEval.exteriorGain, 1);
  assert.deepEqual(backend.listenerForwards.at(-1), { x: 1, y: 0, z: 0 });

  // Enter wooden_house -> exteriorGain transitions smoothly, not instantaneously
  realClock.advanceMs(50);
  engine.step(
    0.05,
    makeWorld({
      simMs: 1050,
      weather: 'rain',
      precip: 'rain',
      intensity: 0.8,
      structure: {
        id: 'house_1',
        quality: 'warm_house',
        profileId: 'wooden_house',
        enclosure: 0.92,
        roofCoverage: 1,
        hasRoof: true,
        portalOpenness: 0.05,
      },
    })
  );
  const midEval = engine.getDiagnosticsSnapshot().acoustics;
  assert.ok(midEval.exteriorGain < 1 && midEval.exteriorGain > 0.25, `Expected smooth transition, got ${midEval.exteriorGain}`);

  // Settle into closed wooden_house
  for (let i = 0; i < 40; i++) {
    realClock.advanceMs(100);
    engine.step(
      0.1,
      makeWorld({
        simMs: 1100 + i * 100,
        weather: 'rain',
        precip: 'rain',
        intensity: 0.8,
        structure: {
          id: 'house_1',
          quality: 'warm_house',
          profileId: 'wooden_house',
          enclosure: 0.92,
          roofCoverage: 1,
          hasRoof: true,
          portalOpenness: 0.05,
        },
      })
    );
  }
  const closedGain = engine.getDiagnosticsSnapshot().acoustics.exteriorGain;

  // Open door increases portalOpenness -> higher exterior gain bleed
  for (let i = 0; i < 40; i++) {
    realClock.advanceMs(100);
    engine.step(
      0.1,
      makeWorld({
        simMs: 5100 + i * 100,
        weather: 'rain',
        precip: 'rain',
        intensity: 0.8,
        structure: {
          id: 'house_1',
          quality: 'warm_house',
          profileId: 'wooden_house',
          enclosure: 0.92,
          roofCoverage: 1,
          hasRoof: true,
          portalOpenness: 0.95,
        },
      })
    );
  }
  const openDoorGain = engine.getDiagnosticsSnapshot().acoustics.exteriorGain;
  assert.ok(openDoorGain > closedGain, `Expected open door gain ${openDoorGain} > closed ${closedGain}`);

  // Local wooden_floor footstep inside house bypasses exterior attenuation
  engine.emitEvent({
    type: 'player.step',
    origin: 'player',
    simulationTimestamp: 9200,
    position: { x: 0, y: 1.7, z: 0 },
    payload: { material: 'wooden_floor', gait: 'walk' },
  });
  realClock.advanceMs(30);
  engine.step(
    0.03,
    makeWorld({
      simMs: 9230,
      weather: 'rain',
      precip: 'rain',
      intensity: 0.8,
      structure: {
        id: 'house_1',
        quality: 'warm_house',
        profileId: 'wooden_house',
        enclosure: 0.92,
        roofCoverage: 1,
        hasRoof: true,
        portalOpenness: 0.05,
      },
    })
  );
  const stepVoice = engine.getDiagnosticsSnapshot().voices.find((v) => v.soundId === 'wooden_floor_walk');
  assert.ok(stepVoice, 'Expected wooden_floor_walk voice inside house');
  assert.ok(stepVoice.lowpassHz >= 15000, `Expected unmuffled indoor step lowpass, got ${stepVoice.lowpassHz}`);
  const dayAmbInside = engine.getDiagnosticsSnapshot().voices.find((v) => v.soundId === 'forest_day_ambience');
  assert.ok(!dayAmbInside || stepVoice.effectiveGain > dayAmbInside.effectiveGain, 'Local footstep should bypass exterior attenuation');

  // Partially missing roof (decrepit_missing_roof) lets through more exterior sound than intact closed house
  for (let i = 0; i < 40; i++) {
    realClock.advanceMs(100);
    engine.step(
      0.1,
      makeWorld({
        simMs: 9300 + i * 100,
        structure: {
          id: 'hut_1',
          quality: 'drafty_hut',
          profileId: 'decrepit_missing_roof',
          enclosure: 0.55,
          roofCoverage: 0.45,
          hasRoof: true,
          portalOpenness: 0.45,
          abandoned: true,
        },
      })
    );
  }
  const brokenRoofGain = engine.getDiagnosticsSnapshot().acoustics.exteriorGain;
  assert.ok(brokenRoofGain > closedGain, `Expected broken roof gain ${brokenRoofGain} > closed ${closedGain}`);
});

test('post-rain roof dripping requires preceding rain, waterside splash distance gating works, and no duplicated thunder', () => {
  const { engine, realClock, backend } = createTestEngine();

  // Clear without preceding rain -> NO post-rain roof dripping; water > 100m -> NO splash
  engine.step(0.1, makeWorld({ simMs: 1000, weather: 'clear', precip: 'none', riverM: 300, waterM: 300, shelterM: 10, structure: { hasRoof: true } }));
  assert.equal(
    engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'roof_water_trickling')?.eligible,
    false
  );
  assert.equal(
    engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'occasional_waterside_splash')?.eligible,
    false
  );

  // Rain for 10 min then clear near shelter & water -> roof dripping & waterside splash become eligible
  realClock.advanceMs(500);
  engine.step(0.1, makeWorld({ simMs: 601_000, weather: 'rain', precip: 'rain', intensity: 0.8, riverM: 25, waterM: 25, shelterM: 10, structure: { hasRoof: true } }));
  realClock.advanceMs(500);
  engine.step(0.1, makeWorld({ simMs: 605_000, weather: 'clear', precip: 'none', riverM: 25, waterM: 25, shelterM: 10, structure: { hasRoof: true } }));

  assert.equal(
    engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'roof_water_trickling')?.eligible,
    true
  );
  assert.equal(
    engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'occasional_waterside_splash')?.eligible,
    true
  );

  // Embedded thunder suppresses standalone thunder_clap event & switches rain loop cleanly without duplicate thunder
  engine.step(0.1, makeWorld({ simMs: 606_000, weather: 'storm', precip: 'rain', intensity: 1, useEmbeddedThunder: true }));
  const beforeThunder = backend.records.filter((r) => r.soundId === 'thunder_clap').length;
  engine.emitEvent({
    type: 'weather.thunder',
    origin: 'environment',
    simulationTimestamp: 606_000,
    position: { x: 80, y: 40, z: 0 },
    intensity: 1,
    payload: {},
  });
  const afterThunder = backend.records.filter((r) => r.soundId === 'thunder_clap').length;
  assert.equal(afterThunder, beforeThunder, 'Embedded thunder should suppress standalone thunder_clap');
  assert.equal(
    engine.getDiagnosticsSnapshot().rules.find((r) => r.soundId === 'rain_embedded_thunder_loop')?.eligible,
    true
  );
});
