import type { CircleCollider } from '../architectureAndProps';
import { bakeVegetationChunk } from '../vegetation/vegetationChunkBaker';
import {
  ChunkBucketBaked,
  COLLIDER_CELL_SIZE,
  MAX_CHUNK_CACHE,
} from '../vegetation/vegetationTypes';

export interface DeadfallSnapshot {
  readonly brokenIds: ReadonlySet<string>;
  readonly kicksRemaining: ReadonlyMap<string, number>;
}

export interface ChunkBucketSource {
  peek(key: string): ChunkBucketBaked | undefined;
  bake(vcx: number, vcz: number): ChunkBucketBaked;
}

export interface ChunkCacheDiagnostics {
  readonly chunkCacheSize: number;
  readonly chunkBakes: number;
  readonly chunkEvictions: number;
  readonly colliderCells: number;
}

export class VegetationChunkCache implements ChunkBucketSource {
  private readonly buckets = new Map<string, ChunkBucketBaked>();
  private readonly indexedChunks = new Set<string>();
  private readonly colliderGrid = new Map<string, CircleCollider[]>();
  private bakes = 0;
  private evictions = 0;

  constructor(
    private readonly isInsideBuilding: (x: number, z: number) => boolean,
    private readonly deadfall: DeadfallSnapshot
  ) {}

  peek(key: string): ChunkBucketBaked | undefined {
    return this.buckets.get(key);
  }

  bake(vcx: number, vcz: number): ChunkBucketBaked {
    const key = `${vcx}_${vcz}`;
    const cached = this.buckets.get(key);
    if (cached) {
      this.buckets.delete(key);
      this.buckets.set(key, cached);
      return cached;
    }

    const baked = bakeVegetationChunk(
      vcx,
      vcz,
      this.isInsideBuilding,
      this.deadfall.brokenIds,
      this.deadfall.kicksRemaining
    );

    if (!this.indexedChunks.has(key) && baked.colliders.length > 0) {
      this.indexedChunks.add(key);
      this.indexColliders(baked.colliders);
    }
    this.buckets.set(key, baked);
    if (baked.cells.length > 0) this.bakes++;
    if (this.buckets.size > MAX_CHUNK_CACHE) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey !== undefined) {
        this.buckets.delete(oldestKey);
        this.evictions++;
      }
    }

    return baked;
  }

  indexColliders(colliders: CircleCollider[]): void {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const gx = Math.floor(c.x / COLLIDER_CELL_SIZE);
      const gz = Math.floor(c.z / COLLIDER_CELL_SIZE);
      const key = `${gx}_${gz}`;
      let list = this.colliderGrid.get(key);
      if (!list) {
        list = [];
        this.colliderGrid.set(key, list);
      }
      if (!list.some((ex) => Math.abs(ex.x - c.x) < 0.05 && Math.abs(ex.z - c.z) < 0.05)) {
        list.push(c);
      }
    }
  }

  queryNearby(x: number, z: number, out: CircleCollider[]): void {
    out.length = 0;
    const cx = Math.floor(x / COLLIDER_CELL_SIZE);
    const cz = Math.floor(z / COLLIDER_CELL_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.colliderGrid.get(`${cx + dx}_${cz + dz}`);
        if (list) {
          for (let i = 0; i < list.length; i++) out.push(list[i]);
        }
      }
    }
  }

  consumeDiagnostics(): ChunkCacheDiagnostics {
    const out = {
      chunkCacheSize: this.buckets.size,
      chunkBakes: this.bakes,
      chunkEvictions: this.evictions,
      colliderCells: this.colliderGrid.size,
    };
    this.bakes = 0;
    this.evictions = 0;
    return out;
  }

  clear(): void {
    this.buckets.clear();
    this.indexedChunks.clear();
    this.colliderGrid.clear();
    this.bakes = 0;
    this.evictions = 0;
  }
}
