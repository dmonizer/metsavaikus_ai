import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_DYNAMIC_OBSTACLES,
  MAX_IMPULSES_PER_STEP,
  WATER_SIM_FIXED_DT,
  WATER_SIM_MAX_COURANT,
  appendImpulseToBuffer,
  clampWaveSpeedForCfl,
  computeSimEdgeFade,
  computeSimScrollStep,
  createPackedImpulseBuffer,
  createPackedObstacleBuffer,
  packNearestObstacles,
  resolveWaterSimTierConfig,
  simUvToWorld,
  snapSimOrigin,
  worldToSimUv,
  type WaterObstacle,
} from './waterSimulationMath';

test('resolveWaterSimTierConfig matches Decision 1-A tier table', () => {
  assert.deepEqual(resolveWaterSimTierConfig(4, false), {
    enabled: true,
    resolution: 512,
    span: 32,
    cellSize: 0.0625,
    maxSubsteps: 2,
    halfRate: false,
  });
  assert.deepEqual(resolveWaterSimTierConfig(3, false), {
    enabled: true,
    resolution: 512,
    span: 32,
    cellSize: 0.0625,
    maxSubsteps: 2,
    halfRate: false,
  });
  assert.deepEqual(resolveWaterSimTierConfig(2, false), {
    enabled: true,
    resolution: 256,
    span: 16,
    cellSize: 0.0625,
    maxSubsteps: 2,
    halfRate: false,
  });
  assert.deepEqual(resolveWaterSimTierConfig(3, false, true), {
    enabled: true,
    resolution: 256,
    span: 16,
    cellSize: 0.0625,
    maxSubsteps: 2,
    halfRate: false,
  });
  assert.deepEqual(resolveWaterSimTierConfig(1, false), {
    enabled: true,
    resolution: 128,
    span: 16,
    cellSize: 0.125,
    maxSubsteps: 1,
    halfRate: true,
  });
  assert.equal(resolveWaterSimTierConfig(0, false).enabled, false);
  assert.equal(resolveWaterSimTierConfig(4, true).enabled, false);
});

test('texel-snapped scrolling produces exact integer shifts and resets on teleport', () => {
  const span = 16;
  const res = 256;
  const cellSize = span / res; // 0.0625

  const first = computeSimScrollStep(0, 0, 10.01, -20.02, span, res, false);
  assert.equal(first.resetAll, true);
  assert.equal(first.shiftTexelsX, 0);
  assert.equal(first.shiftTexelsZ, 0);

  // Sub-texel movement produces zero shift
  const tiny = computeSimScrollStep(
    first.nextOriginX,
    first.nextOriginZ,
    10.01 + cellSize * 0.25,
    -20.02 + cellSize * 0.1,
    span,
    res,
    true
  );
  assert.equal(tiny.resetAll, false);
  assert.equal(tiny.shiftTexelsX, 0);
  assert.equal(tiny.shiftTexelsZ, 0);

  // Crossing exact texel multiples produces exact integer shifts
  const step = computeSimScrollStep(
    first.nextOriginX,
    first.nextOriginZ,
    10.01 + cellSize * 3,
    -20.02 - cellSize * 2,
    span,
    res,
    true
  );
  assert.equal(step.resetAll, false);
  assert.equal(step.shiftTexelsX, 3);
  assert.equal(step.shiftTexelsZ, -2);
  assert.equal(
    Math.abs(step.nextOriginX - first.nextOriginX - 3 * cellSize) < 1e-9,
    true
  );

  // Teleporting farther than span triggers full reset
  const teleport = computeSimScrollStep(
    step.nextOriginX,
    step.nextOriginZ,
    step.nextOriginX + 80,
    step.nextOriginZ - 40,
    span,
    res,
    true
  );
  assert.equal(teleport.resetAll, true);
  assert.equal(teleport.shiftTexelsX, 0);
  assert.equal(teleport.shiftTexelsZ, 0);
});

test('worldToSimUv and simUvToWorld round-trip accurately across [-600, +600]', () => {
  const span = 32;
  const cellSize = span / 512;
  const testCoords: Array<[number, number]> = [
    [0, 0],
    [-412.35, 289.17],
    [599.5, -598.25],
    [-12.8, -0.05],
  ];
  for (const [wx, wz] of testCoords) {
    const ox = snapSimOrigin(wx, span, cellSize);
    const oz = snapSimOrigin(wz, span, cellSize);
    const uv = worldToSimUv(wx, wz, ox, oz, span);
    assert.ok(uv.u >= 0.45 && uv.u <= 0.55);
    assert.ok(uv.v >= 0.45 && uv.v <= 0.55);
    const back = simUvToWorld(uv.u, uv.v, ox, oz, span);
    assert.ok(Math.abs(back.x - wx) < 1e-6);
    assert.ok(Math.abs(back.z - wz) < 1e-6);
  }
});

test('CFL clamp guarantees stability for all speeds and cell sizes', () => {
  for (const cellSize of [0.0625, 0.125, 0.25]) {
    for (const desired of [0.5, 1.2, 5.0, 100.0]) {
      const res = clampWaveSpeedForCfl(desired, cellSize, WATER_SIM_FIXED_DT);
      assert.ok(res.courant <= WATER_SIM_MAX_COURANT + 1e-9);
      assert.ok(res.speed > 0);
    }
  }
  assert.equal(clampWaveSpeedForCfl(NaN, 0.0625).speed, 0);
  assert.equal(clampWaveSpeedForCfl(-2, 0.0625).speed, 0);
});

test('impulse buffer caps cleanly and rejects non-finite values', () => {
  const buf = createPackedImpulseBuffer();
  assert.equal(appendImpulseToBuffer(buf, { x: NaN, z: 0, radius: 0.3, strength: -0.2 }, 0.0625), false);
  assert.equal(buf.count, 0);

  for (let i = 0; i < MAX_IMPULSES_PER_STEP + 5; i++) {
    const ok = appendImpulseToBuffer(
      buf,
      { x: i, z: -i, radius: 0.01, strength: -10, foam: 2.5 },
      0.0625
    );
    assert.equal(ok, i < MAX_IMPULSES_PER_STEP);
  }
  assert.equal(buf.count, MAX_IMPULSES_PER_STEP);
  // Clamped radius >= cellSize * 1.25 and foam <= 1
  assert.ok(buf.data[2] >= 0.0625 * 1.25 - 1e-6);
  assert.equal(buf.extra[0], 1);
});

test('packNearestObstacles selects closest bounded set in ascending distance order', () => {
  const buf = createPackedObstacleBuffer();
  const scratch = new Float32Array(MAX_DYNAMIC_OBSTACLES);
  const obstacles: WaterObstacle[] = [];
  for (let i = 0; i < MAX_DYNAMIC_OBSTACLES + 12; i++) {
    obstacles.push({
      x: (i + 1) * 0.4,
      z: 0,
      radius: 0.2,
      vx: 0.5,
      vz: -0.25,
    });
  }
  // Reverse order + inject invalid entry to verify sorting and sanitization
  obstacles.reverse();
  obstacles.push({ x: NaN, z: 0, radius: 0.5 });

  const count = packNearestObstacles(buf, obstacles, 0, 0, 20, scratch);
  assert.equal(count, MAX_DYNAMIC_OBSTACLES);
  // Closest obstacle should be x = 0.4
  assert.ok(Math.abs(buf.data[0] - 0.4) < 1e-6);
  // Strictly non-decreasing distance
  for (let i = 1; i < count; i++) {
    assert.ok(buf.data[i * 4] >= buf.data[(i - 1) * 4]);
  }
});

test('computeSimEdgeFade smoothly ramps from 0 at border to 1 inside margin', () => {
  assert.equal(computeSimEdgeFade(0, 0.5), 0);
  assert.equal(computeSimEdgeFade(1, 0.5), 0);
  assert.equal(computeSimEdgeFade(0.5, 0.5), 1);
  const mid = computeSimEdgeFade(0.05, 0.5, 0.1);
  assert.ok(mid > 0.45 && mid < 0.55);
});
