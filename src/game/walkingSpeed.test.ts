import assert from 'node:assert/strict';
import test from 'node:test';
import { getWalkingSpeed } from './walkingSpeed';

const dryGround = { isSwampWading: false, speedMultiplier: 1 };

test('flat, downhill and gentle uphill walking use the same base speed', () => {
  for (const grade of [0, -0.5, 0.15]) {
    assert.equal(getWalkingSpeed(dryGround, grade), 3.45);
  }
});

test('steep uphill and soft peat each reduce walking speed by 15 percent', () => {
  const softPeat = { isSwampWading: true, speedMultiplier: 0.68 };
  const flatSpeed = getWalkingSpeed(dryGround, 0);
  assert.equal(getWalkingSpeed(dryGround, 0.35), flatSpeed * 0.85);
  assert.equal(getWalkingSpeed(dryGround, 0.6), flatSpeed * 0.85);
  assert.ok(Math.abs(getWalkingSpeed(dryGround, 0.25) / flatSpeed - 0.925) < 1e-8);
  assert.equal(getWalkingSpeed(softPeat, 0), flatSpeed * 0.85);
  assert.equal(getWalkingSpeed(softPeat, 0.6), flatSpeed * 0.85);
});

test('open water retains its depth-based wading multiplier for walking', () => {
  assert.equal(getWalkingSpeed({ isSwampWading: false, speedMultiplier: 0.7 }, 0), 3.45 * 0.7);
});
