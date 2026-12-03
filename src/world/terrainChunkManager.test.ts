import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { buildGridIndices, TerrainChunkIndices } from './terrainChunkManager/gridIndices';
import {
  TerrainChunkGeometryCache,
  type TerrainGeometryBuild,
  type TerrainGeometryCacheOptions,
} from './terrainChunkManager/geometryCache';
import { LOD_SEGS, SHORE_LOD0_SEGS } from './terrainChunkGeometry';
import { layoutChunkWindow, planPrefetchJobs } from './terrainChunkManager/windowPlanning';
import { CHUNK_COUNT, CHUNK_SIZE, setActiveWorldSeed, WORLD_HALF } from './terrainMath';
import { TerrainRoadField } from './terrainChunkManager/roadField';
import { TerrainChunkMaterial } from './terrainChunkManager/terrainMaterial';
import {
  ROAD_FIELD_RESOLUTION,
  ROAD_FIELD_SNAP_METERS,
  ROAD_FIELD_SPAN_METERS,
} from './roadStyles';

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

test('layoutChunkWindow fills the sliding window slots, spheres and LOD resets deterministically', () => {
  setActiveWorldSeed(2026);
  const slots = Array.from({ length: CHUNK_COUNT }, (_, slotIdx) => ({
    slotIdx,
    vcx: 0,
    vcz: 0,
    centerX: 0,
    centerZ: 0,
  }));
  const spheres = new Float32Array(CHUNK_COUNT * 4);
  const lods = new Int32Array(CHUNK_COUNT).fill(3);
  layoutChunkWindow(2, -3, { slots, spheres, lods });

  assert.deepEqual(slots[0], { slotIdx: 0, vcx: -3, vcz: -8, centerX: -120, centerZ: -360 });
  assert.deepEqual(slots[CHUNK_COUNT - 1], { slotIdx: 120, vcx: 7, vcz: 2, centerX: 360, centerZ: 120 });
  assert.deepEqual(Array.from(lods), new Array(CHUNK_COUNT).fill(-1));
  assert.equal(Array.from({ length: CHUNK_COUNT }, (_, i) => spheres[i * 4 + 1] > 9000).filter(Boolean).length, 0);
  assert.equal(
    createHash('sha256').update(JSON.stringify(slots)).digest('hex'),
    'eba108d5719ae4e7483a68be5ef5154c9e5a724e76820ad39357b21145d274a0'
  );
  assert.equal(
    createHash('sha256')
      .update(JSON.stringify(Array.from(spheres).map((value) => Number(value.toFixed(6)))))
      .digest('hex'),
    '0c2392a6b5cad7b37c9011c5587c5b1a8eb9300738f5632e201ec6d0d3e6e0b2'
  );
});

test('layoutChunkWindow parks slots beyond the map edge at an unreachable sphere height', () => {
  setActiveWorldSeed(2026);
  const edgeCenter = Math.floor((WORLD_HALF + CHUNK_SIZE * 4) / CHUNK_SIZE);
  const slots = Array.from({ length: CHUNK_COUNT }, (_, slotIdx) => ({
    slotIdx,
    vcx: 0,
    vcz: 0,
    centerX: 0,
    centerZ: 0,
  }));
  const spheres = new Float32Array(CHUNK_COUNT * 4);
  const lods = new Int32Array(CHUNK_COUNT).fill(3);
  layoutChunkWindow(edgeCenter, edgeCenter, { slots, spheres, lods });

  let parked = 0;
  for (let i = 0; i < CHUNK_COUNT; i++) {
    const centerX = slots[i].centerX;
    const centerZ = slots[i].centerZ;
    const outOfWorld =
      centerX < -WORLD_HALF - CHUNK_SIZE || centerX > WORLD_HALF + CHUNK_SIZE ||
      centerZ < -WORLD_HALF - CHUNK_SIZE || centerZ > WORLD_HALF + CHUNK_SIZE;
    if (!outOfWorld) continue;
    parked++;
    assert.equal(spheres[i * 4], centerX);
    assert.equal(spheres[i * 4 + 1], 99999);
    assert.equal(spheres[i * 4 + 2], centerZ);
    assert.equal(spheres[i * 4 + 3], Math.fround(0.01));
    assert.equal(lods[i], -1);
  }
  assert.equal(parked, 117, 'only the four slots within one chunk of the outer edge stay active');
  assert.equal(lods.filter((lod) => lod !== -1).length, 0);
});

test('planPrefetchJobs schedules overlapping LOD bands inside the prefetch radius', () => {
  setActiveWorldSeed(2026);
  const range = 118;
  const lod0 = 40;
  const lod1 = 80;
  const jobs = planPrefetchJobs(12.5, -33.25, range, lod0, lod1, () => false);
  assert.equal(
    createHash('sha256')
      .update(JSON.stringify(jobs.map((job) => [job.key, Number(job.priority.toFixed(6))])))
      .digest('hex'),
    'c224a8dca536fe2f82f87badd55a2bb523029a4483a1ed5d84eaba295f460dd2'
  );
  assert.equal(new Set(jobs.map((job) => job.key)).size, jobs.length, 'no chunk is planned twice');
  const lead = CHUNK_SIZE / 2;
  for (const job of jobs) {
    assert.equal(job.key, `${job.vcx}_${job.vcz}_${job.lod}`);
    const distance = Math.hypot((job.vcx + 0.5) * CHUNK_SIZE - 12.5, (job.vcz + 0.5) * CHUNK_SIZE + 33.25);
    assert.ok(distance <= range + lead, `${job.key} planned beyond the prefetch radius`);
    if (job.lod === 0) assert.ok(distance <= lod0 + lead, `${job.key} lod0 outside its band`);
    if (job.lod === 1) assert.ok(distance >= lod0 - lead && distance <= lod1 + lead, `${job.key} lod1 outside its band`);
    if (job.lod === 2) assert.ok(distance >= lod1 - lead, `${job.key} lod2 outside its band`);
  }
  const nearest = jobs.filter((job) => job.priority === Math.min(...jobs.map((other) => other.priority)));
  assert.ok(nearest.every((job) => job.lod === 0), 'the nearest chunk is planned at the highest detail');
});

test('planPrefetchJobs skips cached chunks and clips the plan at the map edge', () => {
  setActiveWorldSeed(2026);
  const uncached = planPrefetchJobs(0, 0, 118, 40, 80, () => false);
  const hidden = uncached[0].key;
  const filtered = planPrefetchJobs(0, 0, 118, 40, 80, (key) => key === hidden);
  assert.equal(filtered.length, uncached.length - 1);
  assert.equal(filtered.some((job) => job.key === hidden), false);
  assert.deepEqual(
    filtered.map((job) => job.key),
    uncached.slice(1).map((job) => job.key)
  );

  const edge = planPrefetchJobs(WORLD_HALF, WORLD_HALF, 225, 58, 118, () => false);
  assert.ok(edge.length > 0);
  for (const job of edge) {
    const cx = (job.vcx + 0.5) * CHUNK_SIZE;
    const cz = (job.vcz + 0.5) * CHUNK_SIZE;
    assert.ok(Math.max(Math.abs(cx), Math.abs(cz)) <= WORLD_HALF + CHUNK_SIZE, `${job.key} outside the map`);
  }
});

test('road field snaps to the grid, skips nearby syncs and rebakes on far moves or seed changes', () => {
  setActiveWorldSeed(2026);
  const field = new TerrainRoadField();
  assert.equal(field.map.image.width, ROAD_FIELD_RESOLUTION);
  assert.equal(field.map.image.height, ROAD_FIELD_RESOLUTION);
  assert.deepEqual(field.bounds.value.toArray(), [
    -ROAD_FIELD_SPAN_METERS * 0.5,
    -ROAD_FIELD_SPAN_METERS * 0.5,
    ROAD_FIELD_SPAN_METERS,
  ]);

  field.sync(0.4, -0.4);
  const bakedAtOrigin = field.map.version;
  assert.deepEqual(field.bounds.value.toArray(), [
    -ROAD_FIELD_SPAN_METERS * 0.5,
    -ROAD_FIELD_SPAN_METERS * 0.5,
    ROAD_FIELD_SPAN_METERS,
  ]);
  field.sync(0.9, -0.9);
  assert.equal(field.map.version, bakedAtOrigin, 'a nearby camera must not rebake the field');

  field.sync(ROAD_FIELD_SNAP_METERS * 10, 0);
  assert.equal(field.map.version, bakedAtOrigin + 1);
  assert.equal(field.bounds.value.x, ROAD_FIELD_SNAP_METERS * 10 - ROAD_FIELD_SPAN_METERS * 0.5);

  setActiveWorldSeed(7013);
  field.sync(ROAD_FIELD_SNAP_METERS * 10, 0);
  assert.equal(field.map.version, bakedAtOrigin + 2, 'a new seed must rebake at the same position');

  let disposals = 0;
  field.map.addEventListener('dispose', () => {
    disposals++;
  });
  field.dispose();
  assert.equal(disposals, 1, 'the road field disposes the texture it created');
});

test('terrain material patches the chunk shader with live fade, bog and road field uniforms', () => {
  setActiveWorldSeed(2026);
  const roadField = new TerrainRoadField();
  const chunkMaterial = new TerrainChunkMaterial({
    groundDetailTex: new THREE.Texture(),
    roadField,
    bogMask: { centerX: 10, centerZ: -20, maskRadius: 148 },
  });
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <worldpos_vertex>',
    fragmentShader: [
      '#include <color_fragment>',
      '#include <map_fragment>',
      '#include <roughnessmap_fragment>',
      '#include <fog_fragment>',
    ].join('\n'),
  };
  chunkMaterial.material.onBeforeCompile(shader as never, null as never);
  const fallbackShoreDepth = shader.uniforms.uShoreDepthMap.value as THREE.DataTexture;
  assert.equal(shader.uniforms.uRoadFieldMap.value, roadField.map);
  assert.equal(shader.uniforms.uRoadFieldBounds, roadField.bounds);
  assert.deepEqual((shader.uniforms.uBogCenterRadius.value as THREE.Vector3).toArray(), [10, -20, 148]);
  assert.match(shader.vertexShader, /vTerrainWorldPos/);
  assert.match(shader.fragmentShader, /terrainHorizonFade/);
  assert.match(shader.fragmentShader, /roughnessFactor = mix\(roughnessFactor, 0\.06, swashWaterMask\)/);

  chunkMaterial.setHorizonFade(238);
  assert.equal(shader.uniforms.uTerrainFadeEnd.value, 236);
  assert.equal(shader.uniforms.uTerrainFadeStart.value, 200);

  const shoreDepth = new THREE.DataTexture(new Uint8Array([42, 0, 0, 255]), 1, 1);
  chunkMaterial.setBogShoreDepth(shoreDepth, 1, 2, 3);
  assert.equal(shader.uniforms.uShoreDepthMap.value, shoreDepth);
  assert.deepEqual((shader.uniforms.uBogCenterRadius.value as THREE.Vector3).toArray(), [1, 2, 3]);

  chunkMaterial.setLighting(0.5, 7, 1.25, new THREE.Color(0x102030));
  assert.equal(shader.uniforms.uSunDay.value, 0.5);
  assert.equal(shader.uniforms.uTime.value, 7);
  assert.equal(shader.uniforms.uWindStrength.value, 1.25);
  assert.equal((shader.uniforms.uSkyHorizon.value as THREE.Color).getHex(), 0x102030);
  chunkMaterial.setLighting(1, 0);
  assert.equal((shader.uniforms.uSkyHorizon.value as THREE.Color).getHex(), 0x102030, 'omitting the sky colour keeps the previous one');
  assert.equal(shader.uniforms.uWindStrength.value, 0.25);

  let textureDisposals = 0;
  fallbackShoreDepth.addEventListener('dispose', () => {
    textureDisposals++;
  });
  let materialDisposals = 0;
  chunkMaterial.material.addEventListener('dispose', () => {
    materialDisposals++;
  });
  chunkMaterial.dispose();
  assert.equal(textureDisposals, 1, 'the fallback shore depth texture is disposed by its creator');
  assert.equal(materialDisposals, 1);
  shoreDepth.dispose();
  roadField.dispose();
});
