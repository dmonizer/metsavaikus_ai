// Run with node --import tsx scripts/bench-stream-sampling.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildTerrainChunk } from '../src/world/terrainChunkGeometry.ts';
import { CHUNK_SIZE, getStreamSampleAt, setActiveWorldSeed } from '../src/world/terrainMath.ts';
import { ComputeEngine } from '../src/world/wasmCompute.ts';

const compute = await ComputeEngine.create();
const bp = setActiveWorldSeed(7013);
const grids = bp.streams.map(stream => stream.segmentGrid);
const samples = [];
const chunks = new Map();
for (const stream of bp.streams) {
  for (const p of stream.points) {
    for (let offset = -10; offset <= 10; offset += 0.25) {
      samples.push([p.x + p.flowZ * offset, p.z - p.flowX * offset]);
    }
  }
  for (const fraction of [0.25, 0.75]) {
    const p = stream.points[Math.floor(stream.points.length * fraction)];
    const vcx = Math.floor(p.x / CHUNK_SIZE), vcz = Math.floor(p.z / CHUNK_SIZE);
    chunks.set(vcx + ',' + vcz, { vcx, vcz, lod: 0 });
  }
}

function run(indexed, verify) {
  bp.streams.forEach((stream, i) => { stream.segmentGrid = indexed ? grids[i] : undefined; });
  const start = performance.now();
  let sum = 0;
  for (const [x, z] of samples) sum += getStreamSampleAt(x, z)?.dist ?? 0;
  const sampled = performance.now();
  const meshes = Array.from(chunks.values(), request => buildTerrainChunk(compute, request));
  const built = performance.now();
  let digest;
  if (verify) {
    const hash = createHash('sha256');
    for (const mesh of meshes) {
      for (const array of [mesh.positions, mesh.normals, mesh.colors, mesh.uvs, mesh.splats]) hash.update(array);
    }
    digest = hash.digest('hex');
  }
  return { queryMs: sampled - start, meshMs: built - sampled, sum, hash: digest };
}

const timings = [[], []];
const reference = run(false, true);
assert.equal(run(true, true).hash, reference.hash);
for (let pair = 0; pair < 26; pair++) {
  for (const mode of (pair % 2 ? [1, 0] : [0, 1])) {
    const result = run(Boolean(mode), false);
    assert.equal(result.sum, reference.sum);
    if (pair >= 6) timings[mode].push(result);
  }
}
console.log('seed,queries,chunks,mesh_sha256');
console.log([bp.seed, samples.length, chunks.size, reference.hash].join(','));
console.log('lookup,query_batch_p50_ms,whole_chunk_batch_p50_ms');
for (const [i, rows] of timings.entries()) {
  const median = key => {
    const sorted = rows.map(row => row[key]).sort((a, b) => a - b);
    const middle = sorted.length / 2;
    return ((sorted[middle - 1] + sorted[middle]) / 2).toFixed(3);
  };
  console.log([i ? 'grid' : 'linear', median('queryMs'), median('meshMs')].join(','));
}
