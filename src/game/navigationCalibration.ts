import { distToRoadDetail, getTerrainHeight, getWaterSurfaceAt, WORLD_HALF } from '../world/terrainMath';
import type { WorldBlueprint } from '../world/worldBlueprint';

export interface CalibrationStretch {
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
}

const cache = new WeakMap<WorldBlueprint, CalibrationStretch | null>();

export function findCalibrationStretch(bp: WorldBlueprint): CalibrationStretch | null {
  if (cache.has(bp)) return cache.get(bp)!;
  let best: CalibrationStretch | null = null;
  let bestScore = Infinity;
  for (const road of bp.roadSegments) {
    const length = Math.hypot(road.bx - road.ax, road.bz - road.az);
    if (length < 1) continue;
    const ux = (road.bx - road.ax) / length;
    const uz = (road.bz - road.az) / length;
    const startX = (road.ax + road.bx) / 2 - ux * 50;
    const startZ = (road.az + road.bz) / 2 - uz * 50;
    const distance = Math.hypot(startX - bp.spawnX, startZ - bp.spawnZ);
    if (distance > 600) continue;
    let minY = Infinity;
    let maxY = -Infinity;
    let previousY: number | null = null;
    let valid = true;
    for (let d = 0; d <= 100; d += 2) {
      const x = startX + ux * d;
      const z = startZ + uz * d;
      const y = getTerrainHeight(x, z, bp);
      const path = distToRoadDetail(x, z, bp);
      if (Math.abs(x) > WORLD_HALF - 10 || Math.abs(z) > WORLD_HALF - 10 ||
          getWaterSurfaceAt(x, z, bp, y).hasWater || path.dist > (path.isTrail ? 1.5 : 3.3) ||
          (previousY !== null && Math.abs(y - previousY) / 2 > 0.1)) {
        valid = false;
        break;
      }
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      previousY = y;
    }
    const score = distance + (road.isTrail ? 0 : 100);
    if (!valid || maxY - minY > 3 || score >= bestScore) continue;
    bestScore = score;
    best = { startX, startZ, endX: startX + ux * 100, endZ: startZ + uz * 100 };
  }
  cache.set(bp, best);
  return best;
}
