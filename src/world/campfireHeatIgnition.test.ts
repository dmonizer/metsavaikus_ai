import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAMPFIRE_LOG_IGNITE_HOLD_SEC,
  findCampfireEmberHit,
  isPointInCampfireEmberZone,
  stepFirewoodHeatState,
} from './props/campfiresAndTents/campfireHeatIgnition';

test('ember zone checks radial stone-ring interior and vertical bounds', () => {
  assert.equal(isPointInCampfireEmberZone(0, 0.12, 0), true);
  assert.equal(isPointInCampfireEmberZone(0.55, 0.2, 0.2), true);
  assert.equal(isPointInCampfireEmberZone(0.85, 0.15, 0), false);
  assert.equal(isPointInCampfireEmberZone(0, 0.85, 0), false);
});

test('stepFirewoodHeatState ignores fast passes and unlit pits, ignites settled firewood after hold', () => {
  const heatMap = new WeakMap<object, number>();
  const log = { id: 'log_1' };
  const coldPit = { x: 10, y: 1, z: 10, lit: false };
  const litPit = { x: 10, y: 1, z: 10, lit: true };

  assert.equal(findCampfireEmberHit([coldPit], 10, 1.15, 10), null);
  assert.equal(stepFirewoodHeatState(heatMap, log, 10, 1.15, 10, 0, true, [coldPit], 1.0), null);

  assert.equal(stepFirewoodHeatState(heatMap, log, 10, 1.15, 10, 8.0, false, [litPit], 0.5), null);

  const half = CAMPFIRE_LOG_IGNITE_HOLD_SEC * 0.6;
  assert.equal(stepFirewoodHeatState(heatMap, log, 10, 1.15, 10, 0.1, false, [litPit], half), null);
  assert.equal(stepFirewoodHeatState(heatMap, log, 10, 1.15, 10, 0.1, false, [litPit], half), litPit);
});
