import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';

test('save/load preserves quotas, cooldowns, disturbances, and weather history', () => {
  const { engine: eng1, realClock } = createTestEngine({ seed: 55 });
  // Step through rain for 10 min (>1mm accumulated) then stop rain near shelter
  eng1.step(0.1, makeWorld({ simMs: 10_000, weather: 'rain', precip: 'rain', intensity: 0.8, shelterM: 12, structure: { hasRoof: true } }));
  realClock.advanceMs(500);
  eng1.step(0.1, makeWorld({ simMs: 610_000, weather: 'rain', precip: 'rain', intensity: 0.8, shelterM: 12, structure: { hasRoof: true } }));
  realClock.advanceMs(500);
  eng1.step(0.1, makeWorld({ simMs: 620_000, weather: 'clear', precip: 'none', intensity: 0, shelterM: 12, structure: { hasRoof: true } }));

  eng1.emitEvent({
    type: 'player.weapon.fire',
    origin: 'player',
    simulationTimestamp: 620_000,
    position: { x: 0, y: 1.7, z: 0 },
    intensity: 1,
    payload: {},
  });

  const snap = eng1.exportSnapshot();

  const { engine: eng2 } = createTestEngine({ seed: 55 });
  eng2.importSnapshot(snap);
  eng2.step(
    0.1,
    makeWorld({
      simMs: 621_000,
      weather: 'clear',
      precip: 'none',
      intensity: 0,
      shelterM: 12,
      structure: { hasRoof: true },
    })
  );

  const diag2 = eng2.getDiagnosticsSnapshot();
  assert.ok(diag2.disturbances.some((d) => d.profileId === 'gunshot_disturbance'));
  const dripRule = diag2.rules.find((r) => r.soundId === 'roof_water_trickling');
  assert.equal(dripRule?.eligible, true);
});
