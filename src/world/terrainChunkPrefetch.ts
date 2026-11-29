import { WorldBuildQueue } from './worldBuildQueue';
import type { TerrainChunkData, TerrainChunkRequest } from './terrainChunkGeometry';

export interface PrefetchJob extends TerrainChunkRequest {
  key: string;
  priority: number;
}
export type TerrainWorkerRequest = { seed: number; wasm: boolean } | TerrainChunkRequest;

export class TerrainChunkPrefetch extends WorldBuildQueue<PrefetchJob, TerrainChunkData> {
  constructor(seed: number, wasm: boolean, cached: (key: string) => boolean,
    accept: (job: PrefetchJob, data: TerrainChunkData) => void) {
    super(() => new Worker(new URL('./terrainChunk.worker.ts', import.meta.url), {
      type: 'module', name: 'terrain-chunks',
    }), { seed, wasm } satisfies TerrainWorkerRequest, cached, accept);
  }
}
