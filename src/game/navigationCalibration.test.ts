import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCalibrationStretch } from './navigationCalibration';
import { distToRoadDetail, getTerrainHeight, getWaterSurfaceAt, setActiveWorldSeed } from '../world/terrainMath';

test('calibration posts deterministically bound a dry, straight, nearly level 100m path near spawn', () => {
  for (const seed of [1, 42, 100, 2026, 4091, 17707, 51555, 89999]) {
    const bp = setActiveWorldSeed(seed);
    const stretch = findCalibrationStretch(bp);
    assert.ok(stretch, `seed ${seed} needs a calibration stretch`);
    assert.deepEqual(stretch, findCalibrationStretch(setActiveWorldSeed(seed)));
    assert.equal(findCalibrationStretch(bp), stretch);
    const dx = stretch.endX - stretch.startX;
    const dz = stretch.endZ - stretch.startZ;
    assert.ok(Math.abs(Math.hypot(dx, dz) - 100) < 1e-8);
    assert.ok(Math.hypot(stretch.startX - bp.spawnX, stretch.startZ - bp.spawnZ) <= 600);
    let previousY: number | null = null;
    for (let d = 0; d <= 100; d += 2) {
      const x: number = stretch.startX + dx * d / 100;
      const z: number = stretch.startZ + dz * d / 100;
      const y = getTerrainHeight(x, z, bp);
      assert.equal(getWaterSurfaceAt(x, z, bp, y).hasWater, false);
      const road = distToRoadDetail(x, z, bp);
      assert.ok(road.dist <= (road.isTrail ? 1.5 : 3.3));
      if (previousY !== null) assert.ok(Math.abs(y - previousY) / 2 <= 0.1);
      previousY = y;
    }
  }
});
