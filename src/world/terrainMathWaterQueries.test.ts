import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlaceStoneAt,
  CHUNK_SIZE,
  getDistanceToNearestVillage,
  getRawBogMask,
  getTerrainHeight,
  isDryLandForPlanting,
  setActiveWorldSeed,
  SWAMP_WATER_Y,
} from './terrainMath';
import { bakeVegetationChunk } from './vegetation/vegetationChunkBaker';

test('isDryLandForPlanting strictly excludes open lake water and flooded rims while accepting dry hills & islands', () => {
  const bp = setActiveWorldSeed(2026);
  // Every swamp island peak must be plantable dry land
  const isl0 = bp.swampIslands[0];
  assert.equal(isDryLandForPlanting(isl0.x, isl0.z, 0.34, 1.5, bp), true);

  // Sample across the bog pools and bog islands: NO submerged point (h <= SWAMP_WATER_Y + 0.34) may ever pass
  let submergedCount = 0;
  let dryCount = 0;
  for (const pool of bp.bogPools) {
    const span = Math.max(pool.rx, pool.rz) + 18;
    for (let dx = -span; dx <= span; dx += 6) {
      for (let dz = -span; dz <= span; dz += 6) {
        const x = pool.x + dx;
        const z = pool.z + dz;
        const h = getTerrainHeight(x, z, bp);
        const plantable = isDryLandForPlanting(x, z, 0.34, 1.5, bp);
        if (h <= SWAMP_WATER_Y + 0.34) {
          submergedCount++;
          assert.equal(
            plantable,
            false,
            `Submerged/shoreline spot (${x.toFixed(1)}, ${z.toFixed(1)}, y=${h.toFixed(2)}) must never allow trees`
          );
        } else if (plantable) {
          dryCount++;
        }
      }
    }
  }
  assert.ok(submergedCount > 20, `Expected open bog water spots to test, found ${submergedCount}`);
  assert.ok(dryCount > 5, `Expected dry bog plain/ridges around pools to remain plantable, found ${dryCount}`);
});

test('Bog strictly contains ZERO stones/boulders while dry forest chunks spawn boulders', () => {
  const bp = setActiveWorldSeed(2026);
  const noBroken = new Set<string>();
  const noKicks = new Map<string, number>();

  // Direct predicate check: bog floor, bog pools, and bog islands must all forbid stones
  for (const lobe of bp.bogLobes) {
    assert.equal(canPlaceStoneAt(lobe.x, lobe.z, bp), false, 'Bog lobe center must forbid stones');
  }
  for (const pool of bp.bogPools) {
    assert.equal(canPlaceStoneAt(pool.x, pool.z, bp), false, 'Bog pool must forbid stones');
  }
  for (const isl of bp.swampIslands) {
    assert.equal(canPlaceStoneAt(isl.x, isl.z, bp), false, 'Bog island inside bog basin must forbid stones');
  }

  // Bake real vegetation chunks inside the bog basin -> zero boulders or boulderOutcrops
  let bogChunksTested = 0;
  let bogPineCount = 0;
  for (let cz = -9; cz <= 9; cz++) {
    for (let cx = -9; cx <= 9; cx++) {
      const centerX = (cx + 0.5) * CHUNK_SIZE;
      const centerZ = (cz + 0.5) * CHUNK_SIZE;
      // Only test chunks whose entire footprint lies within the peat bog basin
      const cornersInBog = [
        [centerX - 24, centerZ - 24],
        [centerX + 24, centerZ - 24],
        [centerX - 24, centerZ + 24],
        [centerX + 24, centerZ + 24],
      ].every(([x, z]) => getRawBogMask(x, z, bp) > 0.2);
      if (!cornersInBog) continue;

      const baked = bakeVegetationChunk(cx, cz, () => false, noBroken, noKicks);
      bogChunksTested++;
      const chunkBogPines = baked.cells.reduce((acc, c) => acc + c.bogPine.count, 0);
      const chunkBoulders = baked.cells.reduce((acc, c) => acc + c.boulder.count, 0);
      const chunkOutcrops = baked.cells.reduce((acc, c) => acc + c.boulderOutcrop.count, 0);
      bogPineCount += chunkBogPines;
      assert.equal(
        chunkBoulders,
        0,
        `Bog chunk (${cx}, ${cz}) spawned ${chunkBoulders} boulders (must be 0)`
      );
      assert.equal(
        chunkOutcrops,
        0,
        `Bog chunk (${cx}, ${cz}) spawned ${chunkOutcrops} boulder outcrops (must be 0)`
      );
    }
  }
  assert.ok(bogChunksTested >= 12, `Expected >= 12 interior bog chunks to verify, found ${bogChunksTested}`);
  assert.ok(bogPineCount >= 20, `Expected small bog pines scattered across flat bog chunks, found ${bogPineCount}`);

  // Bake dry forest chunks -> stones/boulders DO spawn in the forest
  let dryForestBoulders = 0;
  let dryChunksTested = 0;
  for (let cz = -8; cz <= 8; cz++) {
    for (let cx = -8; cx <= 8; cx++) {
      const centerX = (cx + 0.5) * CHUNK_SIZE;
      const centerZ = (cz + 0.5) * CHUNK_SIZE;
      if (getRawBogMask(centerX, centerZ, bp) > 0.01) continue;
      if (getDistanceToNearestVillage(centerX, centerZ, bp).dist < 40) continue;
      const baked = bakeVegetationChunk(cx, cz, () => false, noBroken, noKicks);
      dryForestBoulders += baked.cells.reduce((acc, c) => acc + c.boulder.count + c.boulderOutcrop.count, 0);
      dryChunksTested++;
      if (dryChunksTested >= 20) break;
    }
    if (dryChunksTested >= 20) break;
  }
  assert.ok(
    dryForestBoulders > 0,
    `Expected granite boulders in dry forest chunks, got ${dryForestBoulders}`
  );
});
