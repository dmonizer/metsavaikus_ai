import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGridIndices, TerrainChunkIndices } from './terrainChunkManager/gridIndices';
import { LOD_SEGS, SHORE_LOD0_SEGS } from './terrainChunkGeometry';

function checksum(values: ArrayLike<number>): number {
  let hash = 2166136261;
  for (let i = 0; i < values.length; i++) {
    hash = Math.imul(hash ^ values[i], 16777619);
  }
  return hash >>> 0;
}

test('buildGridIndices emits two upward-facing triangles per cell inside the vertex grid', () => {
  assert.deepEqual(Array.from(buildGridIndices(1)), [0, 2, 1, 1, 2, 3]);
  for (const segs of [...LOD_SEGS, SHORE_LOD0_SEGS]) {
    const indices = buildGridIndices(segs);
    assert.equal(indices.length, segs * segs * 6);
    const vertices = (segs + 1) * (segs + 1);
    for (const index of indices) {
      assert.ok(index < vertices, `index ${index} outside ${vertices} vertices for ${segs} segments`);
    }
  }
});

test('buildGridIndices topology checksums stay locked for every chunk resolution', () => {
  const locked: Record<number, number> = {
    6: 4149872205,
    12: 1001702069,
    24: 2866221573,
    48: 2999624389,
  };
  for (const [segs, expected] of Object.entries(locked)) {
    assert.equal(checksum(buildGridIndices(Number(segs))), expected, `${segs} segment topology changed`);
  }
});

test('TerrainChunkIndices shares one index attribute per LOD and one shoreline attribute', () => {
  const indices = new TerrainChunkIndices();
  assert.equal(indices.forChunk(24, 0), indices.forChunk(24, 0));
  assert.equal(indices.forChunk(12, 1), indices.forChunk(12, 1));
  assert.notEqual(indices.forChunk(24, 0), indices.forChunk(12, 1));
  assert.notEqual(indices.forChunk(12, 1), indices.forChunk(6, 2));
  const shore = indices.forChunk(SHORE_LOD0_SEGS, 0);
  assert.equal(shore, indices.forChunk(SHORE_LOD0_SEGS, 2));
  assert.notEqual(shore, indices.forChunk(24, 0));
  assert.equal(shore.array.length, SHORE_LOD0_SEGS * SHORE_LOD0_SEGS * 6);
  assert.equal(indices.forChunk(24, 0).array.length, 24 * 24 * 6);
});
