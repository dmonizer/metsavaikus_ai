import {
  ACTIVE_GRID,
  CHUNK_SIZE,
  getTerrainHeight,
  WORLD_HALF,
  worldToVirtualChunk,
} from '../terrainMath';
import type { PrefetchJob } from '../terrainChunkPrefetch';

const TERRAIN_LODS = [0, 1, 2] as const;

export interface ActiveChunkSlot {
  slotIdx: number;
  vcx: number;
  vcz: number;
  centerX: number;
  centerZ: number;
}

export interface TerrainWindowLayout {
  slots: ActiveChunkSlot[];
  spheres: Float32Array;
  lods: Int32Array;
}

export function layoutChunkWindow(pcx: number, pcz: number, layout: TerrainWindowLayout): void {
  const half = Math.floor(ACTIVE_GRID / 2);
  let idx = 0;
  for (let dz = -half; dz <= half; dz++) {
    for (let dx = -half; dx <= half; dx++) {
      const vcx = pcx + dx;
      const vcz = pcz + dz;
      const minX = vcx * CHUNK_SIZE;
      const minZ = vcz * CHUNK_SIZE;
      const centerX = minX + CHUNK_SIZE * 0.5;
      const centerZ = minZ + CHUNK_SIZE * 0.5;

      const outOfWorld =
        centerX < -WORLD_HALF - CHUNK_SIZE ||
        centerX > WORLD_HALF + CHUNK_SIZE ||
        centerZ < -WORLD_HALF - CHUNK_SIZE ||
        centerZ > WORLD_HALF + CHUNK_SIZE;

      const slot = layout.slots[idx];
      slot.vcx = vcx;
      slot.vcz = vcz;
      slot.centerX = centerX;
      slot.centerZ = centerZ;

      const sb = idx * 4;
      if (outOfWorld) {
        layout.spheres[sb] = centerX;
        layout.spheres[sb + 1] = 99999;
        layout.spheres[sb + 2] = centerZ;
        layout.spheres[sb + 3] = 0.01;
      } else {
        let minH = Infinity;
        let maxH = -Infinity;
        for (let sz = 0; sz <= 2; sz++) {
          for (let sx = 0; sx <= 2; sx++) {
            const h = getTerrainHeight(
              minX + (sx / 2) * CHUNK_SIZE,
              minZ + (sz / 2) * CHUNK_SIZE
            );
            if (h < minH) minH = h;
            if (h > maxH) maxH = h;
          }
        }
        const centerY = (minH + maxH) * 0.5;
        const halfY = (maxH - minH) * 0.5 + 1.8;
        const halfXZ = CHUNK_SIZE * 0.5;
        layout.spheres[sb] = centerX;
        layout.spheres[sb + 1] = centerY;
        layout.spheres[sb + 2] = centerZ;
        layout.spheres[sb + 3] = Math.hypot(halfXZ, halfY, halfXZ);
      }
      layout.lods[idx] = -1;
      idx++;
    }
  }
}

export function planPrefetchJobs(
  x: number,
  z: number,
  range: number,
  lod0: number,
  lod1: number,
  isCached: (key: string) => boolean
): PrefetchJob[] {
  const lead = CHUNK_SIZE / 2;
  const radius = range + lead;
  const jobs: PrefetchJob[] = [];
  const minChunk = worldToVirtualChunk(x - radius, z - radius);
  const maxChunk = worldToVirtualChunk(x + radius, z + radius);
  for (let vcz = minChunk.vcz; vcz <= maxChunk.vcz; vcz++) {
    for (let vcx = minChunk.vcx; vcx <= maxChunk.vcx; vcx++) {
      const cx = (vcx + 0.5) * CHUNK_SIZE;
      const cz = (vcz + 0.5) * CHUNK_SIZE;
      if (Math.max(Math.abs(cx), Math.abs(cz)) > WORLD_HALF + CHUNK_SIZE) continue;
      const distance = Math.hypot(cx - x, cz - z);
      if (distance > radius) continue;
      const nearestLod = distance < lod0 ? 0 : distance < lod1 ? 1 : 2;
      for (const lod of TERRAIN_LODS) {
        if (lod === 0 && distance > lod0 + lead) continue;
        if (lod === 1 && (distance < lod0 - lead || distance > lod1 + lead)) continue;
        if (lod === 2 && distance < lod1 - lead) continue;
        const key = `${vcx}_${vcz}_${lod}`;
        if (!isCached(key)) {
          jobs.push({ vcx, vcz, lod, key, priority: distance + (lod === nearestLod ? 0 : lead) });
        }
      }
    }
  }
  return jobs;
}
