import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';

test('ground footstep totals drive one discrete audio event per footfall without counting airborne travel', () => {
  const { engine } = createTestEngine({ seed: 2026 });
  const step = (total: number, distance: number, simMs: number) => {
    const world = makeWorld({ activity: 'walking', isMoving: true, speedMps: 1.5,
      distMoved: distance, surface: 'wooden_floor', simMs });
    world.player.groundFootstepsTotal = total;
    engine.step(0.1, world);
  };
  step(0, 0, 0);
  step(1, 0.77, 1000);
  const count = () => engine.getDiagnosticsSnapshot().recentEvents.filter((e) => e.type === 'player.step').length;
  assert.equal(count(), 1);
  step(1, 10, 2000);
  assert.equal(count(), 1);
  step(3, 11.54, 3000);
  assert.equal(count(), 3);
});
