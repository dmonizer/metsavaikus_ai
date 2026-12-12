import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeStrideVeerDeltaYaw, getStrideTerrainScale, STRIDE_CURVATURE_RAD_PER_M } from './strideVeer';

test('handedness reverses yaw; stationary and disabled veering stay zero', () => {
  const right = computeStrideVeerDeltaYaw('right', 2, 0);
  assert.ok(right > 0);
  assert.equal(computeStrideVeerDeltaYaw('left', 2, 0), -right);
  assert.equal(computeStrideVeerDeltaYaw('off', 2, 0), 0);
  assert.equal(computeStrideVeerDeltaYaw('right', 0, 0), 0);
});

test('roads nearly eliminate curvature while swamp and slope add only a gentle increase', () => {
  assert.equal(getStrideTerrainScale(true, true, 0.4), 0.02);
  assert.equal(getStrideTerrainScale(false, false, 0), 1);
  assert.equal(getStrideTerrainScale(false, false, -0.5), 1.1);
  assert.equal(STRIDE_CURVATURE_RAD_PER_M, 0.0042 / 2);
  assert.equal(getStrideTerrainScale(false, true, 0), 1.15);
  assert.equal(getStrideTerrainScale(false, true, -0.5), 1.25);
  const normal = computeStrideVeerDeltaYaw('right', 1, 0);
  assert.equal(computeStrideVeerDeltaYaw('right', 1, 0, 0.02), normal * 0.02);
  assert.ok(Math.abs(computeStrideVeerDeltaYaw('right', 1, 0, 1.25) - normal * 1.25) < 1e-14);
});

test('distance integral is independent of frame partitioning and bounded at sprint speed', () => {
  let sum = 0;
  for (let i = 0; i < 1800; i++) {
    const delta = computeStrideVeerDeltaYaw('right', 0.1, i * 0.1);
    assert.ok(delta <= 0.1 * STRIDE_CURVATURE_RAD_PER_M * 1.35);
    sum += delta;
  }
  assert.ok(Math.abs(sum - computeStrideVeerDeltaYaw('right', 180, 0)) < 1e-10);
  assert.ok(Math.abs(sum * 180 / Math.PI - 21.65) < 0.2);
});

test('long blind walking follows a roughly 476m radius circle', () => {
  const radius = 1 / STRIDE_CURVATURE_RAD_PER_M;
  const circumference = 2 * Math.PI * radius;
  let x = 0, z = 0, yaw = 0;
  const steps = 15000;
  const ds = circumference / steps;
  for (let i = 0; i < steps; i++) {
    yaw += computeStrideVeerDeltaYaw('right', ds, i * ds);
    x -= Math.sin(yaw) * ds;
    z -= Math.cos(yaw) * ds;
    if (i === Math.floor(steps / 2)) assert.ok(Math.abs(Math.hypot(x, z) / 2 - radius) < 1);
  }
  assert.ok(Math.hypot(x, z) < 1);
});
