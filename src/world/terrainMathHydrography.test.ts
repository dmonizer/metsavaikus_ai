import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBogShoreDropOff,
  getStreamSampleAt,
  getTerrainHeight,
  setActiveWorldSeed,
  SWAMP_WATER_Y,
} from './terrainMath';
import { generateWorldBlueprint } from './worldBlueprint';

test('applyBogShoreDropOff creates a slightly raised peat bank and steep straight-down drop into bog lakes while preserving roads and dry forest', () => {
  // Outside the bog (swamp <= 0.02) or on roads (dRoad <= 3.0), height is untouched
  assert.equal(applyBogShoreDropOff(SWAMP_WATER_Y + 0.1, 0, 20), SWAMP_WATER_Y + 0.1);
  assert.equal(applyBogShoreDropOff(SWAMP_WATER_Y - 0.1, 0.9, 2.0), SWAMP_WATER_Y - 0.1);

  // Inside the bog: shore lip slightly above waterline gets lifted into a noticeable peat bank rim
  const rimH = applyBogShoreDropOff(SWAMP_WATER_Y + 0.08, 0.85, 25);
  assert.ok(
    rimH > SWAMP_WATER_Y + 0.25,
    `Expected raised bog peat bank rim > ${(SWAMP_WATER_Y + 0.25).toFixed(2)}, got ${rimH.toFixed(3)}`
  );

  // Just inside the bog lake edge: drops steeply straight down into deep dark water
  const edgeWaterH = applyBogShoreDropOff(SWAMP_WATER_Y - 0.12, 0.85, 25);
  assert.ok(
    edgeWaterH < SWAMP_WATER_Y - 1.05,
    `Expected steep bog drop-off < ${(SWAMP_WATER_Y - 1.05).toFixed(2)}, got ${edgeWaterH.toFixed(3)}`
  );

  // Verify sharp vertical drop across a narrow transition (bank -> water > 1.25m step)
  assert.ok(
    rimH - edgeWaterH > 1.25,
    `Expected steep drop > 1.25m from bank (${rimH.toFixed(2)}) to lake (${edgeWaterH.toFixed(2)})`
  );

  // Verify real terrain across bog pool shorelines exhibits raised banks immediately adjacent to deep bog water
  const bp = setActiveWorldSeed(2026);
  const p0 = bp.bogPools[0];
  assert.ok(p0, 'Expected at least one bog lake pool');
  let steepShoreCrossings = 0;
  for (let ang = 0; ang < Math.PI * 2; ang += Math.PI / 18) {
    let prevH = getTerrainHeight(p0.x, p0.z, bp);
    for (let r = 2; r <= Math.max(p0.rx, p0.rz) + 18; r += 2) {
      const x = p0.x + Math.cos(ang) * r;
      const z = p0.z + Math.sin(ang) * r;
      const h = getTerrainHeight(x, z, bp);
      if (
        (prevH < SWAMP_WATER_Y - 0.5 && h > SWAMP_WATER_Y + 0.18) ||
        (h < SWAMP_WATER_Y - 0.5 && prevH > SWAMP_WATER_Y + 0.18)
      ) {
        steepShoreCrossings++;
        break;
      }
      prevH = h;
    }
  }
  assert.ok(
    steepShoreCrossings >= 10,
    `Expected steep raised-bank bog pool crossings around pool perimeter, found ${steepShoreCrossings}`
  );
});

test('stream segment cells preserve channel, bank and cell-edge samples from the full scan', () => {
  for (const seed of [2026, 7013]) {
    const bp = generateWorldBlueprint(seed);
    const linear = { ...bp, streams: bp.streams.map(stream => ({ ...stream, segmentGrid: undefined })) };
    const compare = (x: number, z: number) => {
      const indexed = getStreamSampleAt(x, z, bp);
      const reference = getStreamSampleAt(x, z, linear);
      assert.deepEqual(indexed && { ...indexed, stream: indexed.stream.id },
        reference && { ...reference, stream: reference.stream.id }, `seed ${seed} at ${x}, ${z}`);
    };
    assert.ok(bp.streams.length);
    for (const stream of bp.streams) {
      const grid = stream.segmentGrid;
      assert.ok(grid);
      for (const p of stream.points) {
        for (const offset of [0, p.halfWidth, p.halfWidth + 4.5 - 1e-8, p.halfWidth + 4.5 + 1e-8]) {
          compare(p.x + p.flowZ * offset, p.z - p.flowX * offset);
          compare(p.x - p.flowZ * offset, p.z + p.flowX * offset);
        }
      }
      for (let z = stream.minZ; z <= stream.maxZ; z += grid.cellSize / 2) {
        for (let x = stream.minX; x <= stream.maxX; x += grid.cellSize / 2) {
          compare(x, z);
          compare(x - 1e-8, z + 1e-8);
        }
      }
      compare(stream.maxX, stream.maxZ);
    }
  }
});
