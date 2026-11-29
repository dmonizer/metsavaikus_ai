import { getActiveBlueprint, setActiveWorldSeed } from '../terrainMath';
import type { Footprint } from '../shelterGeometry';
import { bakeGrassTile } from './grassTileStreamer';
import type { GrassWorkerRequest } from './grassTilePrefetch';

let footprints: readonly Footprint[] = [];
self.onmessage = ({ data }: MessageEvent<GrassWorkerRequest>) => {
  try {
    if ('seed' in data) {
      if (getActiveBlueprint().seed !== data.seed) setActiveWorldSeed(data.seed);
      footprints = data.footprints;
      return;
    }
    const tile = bakeGrassTile(data.tx, data.tz, { footprints });
    const transfer: ArrayBuffer[] = [];
    for (const slab of [tile.slab, tile.shortSlab, tile.mossSlab, tile.tallSlab]) {
      // Empty slabs share buffers across tiles and stay owned by the worker.
      if (slab.count) transfer.push(slab.matrices.buffer as ArrayBuffer, slab.colors.buffer as ArrayBuffer);
    }
    self.postMessage(tile, { transfer });
  } catch {
    self.postMessage(null);
  }
};
