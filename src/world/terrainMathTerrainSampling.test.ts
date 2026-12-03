import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHUNK_SIZE,
  getSwampFactor,
  getTerrainHeight,
  getWaterSurfaceAt,
  setActiveWorldSeed,
  WORLD_HALF,
  SWAMP_WATER_Y,
} from './terrainMath';
import { ComputeEngine } from './wasmCompute';

test('WASM fillTerrainChunk matches getTerrainHeight across seeds and outer map chunks', async () => {
  const engine = await ComputeEngine.create();
  const segs = 12;
  const count = (segs + 1) * (segs + 1);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  for (const seed of [2026, 9999]) {
    const bp = setActiveWorldSeed(seed);
    for (const [minX, minZ] of [
      [-48, -48],
      [Math.floor(bp.bogCenterX / 48) * 48, Math.floor(bp.bogCenterZ / 48) * 48],
      [480, -528],
    ]) {
      engine.fillTerrainChunk(minX, minZ, CHUNK_SIZE, segs, positions, normals, colors);
      for (let i = 0; i < count; i++) {
        const x = positions[i * 3];
        const y = positions[i * 3 + 1];
        const z = positions[i * 3 + 2];
        const expectedY = getTerrainHeight(x, z);
        assert.ok(
          Math.abs(y - expectedY) < 1e-4,
          `Seed ${seed} height mismatch at (${x}, ${z}): WASM=${y}, JS=${expectedY}`
        );

        const nLen = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]);
        assert.ok(Math.abs(nLen - 1) < 1e-3, `Normal should be unit length, got ${nLen}`);
      }
    }
  }
  setActiveWorldSeed(2026);
});

test('Non-bog valleys stay cleanly above SWAMP_WATER_Y and bog pools retain deep organic water across seeds', () => {
  for (const seed of [2026, 4042, 7777, 9999]) {
    const bp = setActiveWorldSeed(seed);
    let bogWaterCount = 0;

    for (let z = -WORLD_HALF + 40; z < WORLD_HALF; z += 16) {
      for (let x = -WORLD_HALF + 40; x < WORLD_HALF; x += 16) {
        const h = getTerrainHeight(x, z, bp);
        const swamp = getSwampFactor(x, z, bp);
        const water = getWaterSurfaceAt(x, z, bp, h);

        if (swamp === 0 && !water.hasWater) {
          assert.ok(
            h > SWAMP_WATER_Y + 0.15,
            `Seed ${seed}: non-bog dry terrain at (${x}, ${z}) dipped to ${h.toFixed(2)} <= water ${SWAMP_WATER_Y}`
          );
        }
        if (swamp > 0.4 && h < SWAMP_WATER_Y - 0.15) {
          bogWaterCount++;
        }
      }
    }

    assert.ok(
      bogWaterCount > 10,
      `Seed ${seed}: bog pools should retain organic water basins, found ${bogWaterCount}`
    );
  }

  setActiveWorldSeed(2026);
});
