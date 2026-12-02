import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildGridIndices, TerrainChunkIndices } from './terrainChunkManager/gridIndices';
import {
  TerrainChunkGeometryCache,
  type TerrainGeometryBuild,
  type TerrainGeometryCacheOptions,
} from './terrainChunkManager/geometryCache';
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

function chunkData(segs: number) {
  const vertices = (segs + 1) * (segs + 1);
  return {
    positions: new Float32Array(vertices * 3),
    normals: new Float32Array(vertices * 3),
    colors: new Float32Array(vertices * 3),
    uvs: new Float32Array(vertices * 2),
    splats: new Float32Array(vertices * 4),
    segs,
    buildMs: 0,
  };
}

function createCache(
  overrides: Partial<TerrainGeometryCacheOptions> = {},
  build: TerrainGeometryCacheOptions['build'] = () => chunkData(6)
) {
  const builds: TerrainGeometryBuild[] = [];
  const cache = new TerrainChunkGeometryCache({
    indices: new TerrainChunkIndices(),
    build,
    isInUse: () => false,
    onBuilt: (built) => builds.push(built),
    ...overrides,
  });
  return { cache, builds };
}

test('geometry cache reuses one geometry per chunk key and resets counters on consume', () => {
  let buildCount = 0;
  const { cache } = createCache({}, () => {
    buildCount++;
    return chunkData(6);
  });
  const first = cache.acquire({ vcx: 3, vcz: -2, lod: 0 });
  const second = cache.acquire({ vcx: 3, vcz: -2, lod: 0 });
  assert.equal(second, first, 'a repeated acquire must return the cached geometry');
  assert.equal(buildCount, 1, 'a cached chunk must never be built twice');
  assert.equal(cache.has('3_-2_0'), true);
  assert.equal(cache.has('3_-2_1'), false);
  assert.deepEqual(cache.consumeCounters(), { geoBuilds: 1, workerBuilds: 0, geoEvictions: 0 });
  assert.deepEqual(cache.consumeCounters(), { geoBuilds: 0, workerBuilds: 0, geoEvictions: 0 });
});

test('geometry cache reports the source and vertex count of every stored build', () => {
  const { cache, builds } = createCache();
  cache.insert('0_0_0', 0, chunkData(6), 'worker');
  cache.insert('1_0_0', 0, chunkData(24), 'main');
  assert.deepEqual(builds.map((built) => [built.key, built.source]), [['0_0_0', 'worker'], ['1_0_0', 'main']]);
  assert.deepEqual(builds.map((built) => built.vertices), [49, 625]);
  assert.deepEqual(cache.consumeCounters(), { geoBuilds: 2, workerBuilds: 1, geoEvictions: 0 });
});

test('geometry cache refreshes reuse order so recently acquired chunks survive eviction', () => {
  const { cache } = createCache();
  const kept = cache.acquire({ vcx: 0, vcz: 0, lod: 0 });
  cache.acquire({ vcx: 1, vcz: 0, lod: 0 });
  cache.acquire({ vcx: 0, vcz: 0, lod: 0 });
  for (let i = 0; i < 419; i++) {
    cache.insert(`filler_${i}`, 0, chunkData(6), 'main');
  }
  assert.equal(cache.size, 420);
  assert.equal(cache.has('0_0_0'), true);
  assert.equal(cache.has('1_0_0'), false);
  assert.equal(cache.acquire({ vcx: 0, vcz: 0, lod: 0 }), kept);
  assert.equal(cache.consumeCounters().geoEvictions, 1);
});

test('geometry cache never evicts or disposes a geometry that a mesh still references', () => {
  let pinned: THREE.BufferGeometry | null = null;
  const { cache } = createCache({ isInUse: (geometry) => geometry === pinned });
  pinned = cache.insert('pinned', 0, chunkData(6), 'main');
  let disposals = 0;
  const originalDispose = pinned.dispose.bind(pinned);
  pinned.dispose = () => {
    disposals++;
    originalDispose();
  };
  for (let i = 0; i < 420; i++) {
    cache.insert(`filler_${i}`, 0, chunkData(6), 'main');
  }
  assert.equal(cache.has('pinned'), true, 'an in-use geometry must stay cached');
  assert.equal(cache.size, 420);
  assert.equal(disposals, 0);
  assert.deepEqual(cache.consumeCounters(), { geoBuilds: 421, workerBuilds: 0, geoEvictions: 1 });
});

test('geometry cache disposes every cached geometry exactly once and is idempotent', () => {
  const { cache } = createCache();
  const geometries = ['a', 'b', 'c'].map((key) => cache.insert(key, 0, chunkData(6), 'main'));
  const disposed: string[] = [];
  for (const [index, geometry] of geometries.entries()) {
    const original = geometry.dispose.bind(geometry);
    geometry.dispose = () => {
      disposed.push(String(index));
      original();
    };
  }
  cache.disposeAll();
  assert.deepEqual(disposed, ['0', '1', '2']);
  assert.equal(cache.size, 0);
  assert.equal(cache.has('a'), false);
  cache.disposeAll();
  assert.deepEqual(disposed, ['0', '1', '2'], 'disposeAll must not dispose twice');
});
