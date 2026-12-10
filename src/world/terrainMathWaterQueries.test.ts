import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canPlaceStoneAt,
  CHUNK_SIZE,
  getDistanceToNearestVillage,
  getLakeSampleAt,
  getNearestWaterFeatureDistances,
  getRawBogMask,
  getStreamSampleAt,
  getTerrainHeight,
  getWaterSurfaceAt,
  isDryLandForPlanting,
  isPointNearAnyLakeDisc,
  setActiveWorldSeed,
  SWAMP_WATER_Y,
} from './terrainMath';
import { computeFreshwaterLakeRimMetrics, evaluateWaterRimDepth } from './terrainRelief';
import { resolveSurfaceMaterial } from './surfaceMaterial';
import { bakeGrassTile } from './vegetation/grassTileStreamer';
import { GRASS_TILE_SIZE } from './vegetation/vegetationTypes';
import { bakeVegetationChunk } from './vegetation/vegetationChunkBaker';
import { PlayerWaterWaker, StormWaterDripEmitter, WaterDisturbanceQueue } from './waterInteraction';
import type { WaterImpulse } from './waterSimulationMath';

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

test('Flooded low ground inside lake discs supports wading waves, audio material, rain drips, and shallow shore grass', () => {
  const bp = setActiveWorldSeed(2026);
  let floodedSpot: { x: number; z: number; depth: number; waterY: number } | null = null;
  let shallowSpot: { x: number; z: number } | null = null;

  for (const lk of bp.lakes) {
    const rim = computeFreshwaterLakeRimMetrics(lk);
    for (let dx = -rim.radius; dx <= rim.radius; dx += 2) {
      for (let dz = -rim.radius; dz <= rim.radius; dz += 2) {
        const dist = Math.hypot(dx, dz);
        if (dist >= rim.radius - rim.rimOuterMargin) continue;
        const wx = lk.x + dx;
        const wz = lk.z + dz;
        const lkSample = getLakeSampleAt(wx, wz, bp);
        if (lkSample && lkSample.normDist < 1.03) continue;
        if (getStreamSampleAt(wx, wz, bp)) continue;
        const gy = getTerrainHeight(wx, wz, bp);
        const rawDepth = lk.waterY - gy;
        const visualDepth = evaluateWaterRimDepth(rawDepth, dist, rim.rimStart, rim.rimSpan);
        if (visualDepth > 0.05) {
          const water = getWaterSurfaceAt(wx, wz, bp, gy);
          assert.equal(water.hasWater, true, `Expected flooded lake disc point (${wx.toFixed(1)}, ${wz.toFixed(1)}) to have water`);
          assert.equal(water.kind, 'lake');
          assert.equal(water.waterY, lk.waterY);
          assert.ok(water.depth > 0.05);
          assert.equal(isPointNearAnyLakeDisc(wx, wz, 0, bp), true);
          if (!floodedSpot && water.depth > 0.12) {
            floodedSpot = { x: wx, z: wz, depth: water.depth, waterY: water.waterY };
          }
          if (!shallowSpot && water.depth >= 0.06 && water.depth <= 0.22) {
            shallowSpot = { x: wx, z: wz };
          }
        }
      }
    }
  }

  assert.ok(floodedSpot, 'Expected flooded low-lying lake margin spot on seed 2026');
  assert.ok(shallowSpot, 'Expected shallow flooded lakeside spot on seed 2026');

  const waker = new PlayerWaterWaker();
  const queue = new WaterDisturbanceQueue();
  const impulses: WaterImpulse[] = [];
  let obs = null;
  for (let i = 0; i < 16; i++) {
    obs = waker.step(
      {
        dt: 0.05,
        x: floodedSpot.x,
        z: floodedSpot.z,
        vx: 0,
        vz: -2.4,
        yaw: 0,
        speedMps: 2.4,
        onGround: true,
        onBoardwalk: false,
        inWater: true,
        isSwimming: false,
        waterDepth: floodedSpot.depth,
        waterY: floodedSpot.waterY,
        waterKind: 'lake',
      },
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }
  assert.ok(obs !== null);
  assert.ok(impulses.length >= 1, 'Expected wading wave impulses in flooded lake margin');

  const surfaceMat = resolveSurfaceMaterial({
    onBoardwalk: false,
    inWater: floodedSpot.depth > 0.02,
    structure: null,
    swampWading: false,
    road: { dist: 99, isTrail: false },
    biomeId: 'forest',
  });
  assert.equal(surfaceMat, 'water');

  const emitter = new StormWaterDripEmitter();
  let dripCount = 0;
  for (let i = 0; i < 40; i++) {
    dripCount += emitter.step(
      0.05,
      floodedSpot.x,
      floodedSpot.z,
      'storm',
      (x, z) => getWaterSurfaceAt(x, z, bp),
      () => false,
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }
  assert.ok(dripCount > 0, 'Expected rain drips over flooded lake margin');

  const tx = Math.floor(shallowSpot.x / GRASS_TILE_SIZE);
  const tz = Math.floor(shallowSpot.z / GRASS_TILE_SIZE);
  const tile = bakeGrassTile(tx, tz, { footprints: [] });
  let floodedGrassCount = 0;
  const checkSlab = (matrices: Float32Array, count: number) => {
    for (let i = 0; i < count; i++) {
      const gx = matrices[i * 16 + 12];
      const gz = matrices[i * 16 + 14];
      const w = getWaterSurfaceAt(gx, gz, bp);
      if (w.hasWater && w.kind === 'lake' && w.depth > 0.02 && w.depth <= 0.42) {
        floodedGrassCount++;
      }
    }
  };
  checkSlab(tile.slab.matrices, tile.slab.count);
  checkSlab(tile.tallSlab.matrices, tile.tallSlab.count);
  assert.ok(floodedGrassCount > 0, 'Expected shallow flooded lakeside grass to remain emerging from water');

  const lakeStream = bp.streams.find((s) => s.targetKind === 'lake' && s.targetId);
  assert.ok(lakeStream);
  const targetLake = bp.lakes.find((lk) => lk.id === lakeStream.targetId)!;
  const uphillPt = lakeStream.points.find((pt) => pt.waterY > targetLake.waterY + 0.05);
  assert.ok(uphillPt);
  const streamWater = getWaterSurfaceAt(uphillPt.x, uphillPt.z, bp);
  assert.equal(streamWater.hasWater, true);
  assert.equal(streamWater.kind, 'stream');
  assert.ok(getNearestWaterFeatureDistances(targetLake.x, targetLake.z, bp).lakeM === 0);
});
