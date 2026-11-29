import type { Footprint } from '../shelterGeometry';
import { WorldBuildQueue } from '../worldBuildQueue';
import type { GrassTileBaked } from './vegetationTypes';

interface GrassJob {
  key: string;
  tx: number;
  tz: number;
  priority: number;
}
export type GrassWorkerRequest = { seed: number; footprints: readonly Footprint[] } | GrassJob;

export class GrassTilePrefetch extends WorldBuildQueue<GrassJob, GrassTileBaked> {
  constructor(seed: number, footprints: readonly Footprint[], cached: (key: string) => boolean,
    accept: (job: GrassJob, tile: GrassTileBaked) => void) {
    super(() => new Worker(new URL('./grassTile.worker.ts', import.meta.url), {
      type: 'module', name: 'grass-tiles',
    }), { seed, footprints: footprints.filter(area => !area.temporary) } satisfies GrassWorkerRequest, cached, accept);
  }

  around(cx: number, cz: number, visibleRings: number): void {
    if (!this.available) return;
    const radius = visibleRings + 1;
    const jobs: GrassJob[] = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const tx = cx + dx, tz = cz + dz;
        jobs.push({ tx, tz, key: `${tx}_${tz}`, priority: dx * dx + dz * dz });
      }
    }
    this.schedule(jobs);
  }
}
