import { getActiveBlueprint, setActiveWorldSeed } from '../src/world/terrainMath';
import * as THREE from 'three';
import { type Footprint, ShelterGeometry } from '../src/world/shelterGeometry';
import { WorldVegetationSystem } from '../src/world/foliageFactory';
import type { WorldTextures } from '../src/world/proceduralTextures';
import { GrassTilePrefetch } from '../src/world/vegetation/grassTilePrefetch';
import { bakeGrassTile } from '../src/world/vegetation/grassTileStreamer';
import { GRASS_TILE_SIZE, type GrassTileBaked } from '../src/world/vegetation/vegetationTypes';

function checkTile(actual: GrassTileBaked, expected: GrassTileBaked, key: string) {
  for (const field of ['cx', 'cy', 'cz', 'r'] as const) {
    if (actual[field] !== expected[field]) throw Error('Grass tile sphere differs: ' + key);
  }
  for (const layer of ['slab', 'shortSlab', 'mossSlab', 'tallSlab'] as const) {
    if (actual[layer].count !== expected[layer].count) throw Error('Grass count differs: ' + key);
    for (const field of ['matrices', 'colors', 'bounds'] as const) {
      const a = actual[layer][field], b = expected[layer][field];
      const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
      const reference = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
      if (bytes.length !== reference.length || bytes.some((v, i) => v !== reference[i])) {
        throw Error(`Grass tile ${key} differs in ${layer}.${field}`);
      }
    }
  }
}

export async function verifyGrassWorker(): Promise<number> {
  const originalSeed = getActiveBlueprint().seed;
  let verified = 0;
  try {
    for (const seed of [2026, 7013]) {
      const bp = setActiveWorldSeed(seed);
      const x = Math.floor(bp.spawnX / GRASS_TILE_SIZE), z = Math.floor(bp.spawnZ / GRASS_TILE_SIZE);
      const footprint = { id: 'house', x: (x + 0.5) * GRASS_TILE_SIZE, z: (z + 0.5) * GRASS_TILE_SIZE,
        yaw: 0.37, halfW: 4, halfD: 5, floorY: 0 };
      const footprints: Footprint[] = [footprint, { ...footprint, id: 'tent', x: footprint.x + 16, temporary: true }];
      const tiles = new Map<string, GrassTileBaked>();
      const worker = new GrassTilePrefetch(seed, footprints, key => tiles.has(key),
        (job, tile) => tiles.set(job.key, tile));
      try {
        const pool = bp.bogPools[0];
        const jobs = [[x, z], [x + 1, z], [Math.floor(pool.x / GRASS_TILE_SIZE), Math.floor(pool.z / GRASS_TILE_SIZE)],
          [100, 100], [101, 100]].map(([tx, tz], priority) => ({ tx, tz, priority, key: `${tx}_${tz}` }));
        worker.schedule([...jobs]);
        await worker.whenIdle();
        for (const { tx, tz, key } of jobs) {
          const tile = tiles.get(key);
          if (!tile) throw Error('Missing worker grass tile ' + key);
          checkTile(tile, bakeGrassTile(tx, tz, { footprints }), key);
          verified++;
        }
        worker.around(x + 20, z + 15, 4);
        const pending = worker.whenIdle(), size = tiles.size;
        worker.dispose();
        await pending;
        if (tiles.size !== size || worker.available) throw Error('Retired grass worker accepted a tile');
      } finally {
        worker.dispose();
      }
    }
  } finally {
    setActiveWorldSeed(originalSeed);
  }
  if (verified !== 10) throw Error('Expected ten grass tile comparisons');
  return verified;
}


// Compare the actual active instance buffers, including selection order, with worker creation denied.
export async function verifyPackedGrass(): Promise<number> {
  const bp = getActiveBlueprint();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const shelters = new ShelterGeometry();
  const NativeWorker = window.Worker;
  const snapshots: Uint8Array[][] = [];
  let instances = 0;
  try {
    for (const useWorker of [true, false]) {
      if (!useWorker) {
        window.Worker = new Proxy(NativeWorker, { construct() { throw Error('Worker denied by fixture'); } });
      }
      const vegetation = new WorldVegetationSystem(textures, false, true, shelters);
      try {
        await vegetation.prewarmAround(bp.spawnX, bp.spawnZ, { grassMaxRing: 1 });
        const totals = vegetation.consumeDiagnostics();
        if (useWorker ? (!totals.grassWorkerBakes || totals.grassMainBakes) : !totals.grassMainBakes) {
          throw Error('Unexpected grass baking backend');
        }
        const buffers: Uint8Array[] = [];
        let count = 0;
        for (const mesh of vegetation.group.children) {
          if (!(mesh instanceof THREE.InstancedMesh) || !mesh.count) continue;
          count += mesh.count;
          for (const attr of [mesh.instanceMatrix, mesh.instanceColor!]) {
            const a = attr.array;
            buffers.push(new Uint8Array(a.buffer, a.byteOffset, mesh.count * attr.itemSize * a.BYTES_PER_ELEMENT).slice());
          }
        }
        if (!count || count !== vegetation.grassCount) throw Error('Incomplete grass instance snapshot');
        instances = count;
        snapshots.push(buffers);
      } finally {
        vegetation.dispose();
      }
    }
  } finally {
    window.Worker = NativeWorker;
    shelters.dispose();
    texture.dispose();
  }
  const [prefetched, local] = snapshots;
  if (prefetched.length !== local.length || prefetched.some((a, i) =>
    a.length !== local[i].length || a.some((byte, j) => byte !== local[i][j]))) {
    throw Error('Packed grass instance buffers differ');
  }
  return instances;
}
