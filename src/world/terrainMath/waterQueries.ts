import type { WorldBlueprint } from '../worldBlueprint';
import {
  computeFreshwaterLakeRimMetrics,
  evaluateBogPoolMask,
  evaluateRawBogMask,
  evaluateWaterRimDepth,
  SWAMP_WATER_Y,
} from '../terrainRelief';
import { getLakeSampleAt, getStreamSampleAt, type StreamSample } from './hydrography';
import { getTerrainHeight } from './terrainSampling';

export interface WaterSurfaceSample {
  hasWater: boolean;
  waterY: number;
  depth: number;
  kind: 'bog' | 'lake' | 'stream' | 'none';
  flowX: number;
  flowZ: number;
}

export function canPlaceStoneAt(x: number, z: number, bp: WorldBlueprint): boolean {
  if (evaluateRawBogMask(x, z, bp.bogLobes, bp.bogBounds) > 0.015) return false;
  const lk = getLakeSampleAt(x, z, bp);
  if (lk && lk.normDist < 1.08) return false;
  const st = getStreamSampleAt(x, z, bp);
  if (st && st.dist < st.halfWidth + 0.95) return false;
  return true;
}

function toStreamWaterSample(st: StreamSample, groundY: number): WaterSurfaceSample | null {
  if (st.dist > st.halfWidth * 1.15) return null;
  const depth = st.waterY - groundY;
  if (depth <= 0.005) return null;
  return {
    hasWater: true,
    waterY: st.waterY,
    depth,
    kind: 'stream',
    flowX: st.flowX,
    flowZ: st.flowZ,
  };
}

export function getWaterSurfaceAt(
  x: number,
  z: number,
  bp: WorldBlueprint,
  precomputedGroundY?: number
): WaterSurfaceSample {
  const groundY = precomputedGroundY !== undefined ? precomputedGroundY : getTerrainHeight(x, z, bp);
  let cachedStream: StreamSample | null | undefined;

  if (bp.lakes.length > 0) {
    for (let i = 0; i < bp.lakes.length; i++) {
      const lk = bp.lakes[i];
      if (x < lk.minX || x > lk.maxX || z < lk.minZ || z > lk.maxZ) continue;
      const distToCenter = Math.hypot(x - lk.x, z - lk.z);
      const rim = computeFreshwaterLakeRimMetrics(lk);
      if (distToCenter >= rim.radius - rim.rimOuterMargin) continue;
      const rawDepth = lk.waterY - groundY;
      if (rawDepth <= 0.005) continue;
      const visualDepth = evaluateWaterRimDepth(rawDepth, distToCenter, rim.rimStart, rim.rimSpan);
      if (visualDepth <= 0.005) continue;

      if (bp.streams.length > 0) {
        if (cachedStream === undefined) {
          cachedStream = getStreamSampleAt(x, z, bp);
        }
        const streamWater = cachedStream ? toStreamWaterSample(cachedStream, groundY) : null;
        if (streamWater) {
          if (cachedStream!.waterY > lk.waterY + 0.012) {
            return streamWater;
          }
          const lkSample = getLakeSampleAt(x, z, bp);
          if (!lkSample || lkSample.normDist >= 1.03) {
            return streamWater;
          }
        }
      }

      return {
        hasWater: true,
        waterY: lk.waterY,
        depth: rawDepth,
        kind: 'lake',
        flowX: 0,
        flowZ: 0,
      };
    }
  }

  if (bp.streams.length > 0) {
    const st = cachedStream !== undefined ? cachedStream : getStreamSampleAt(x, z, bp);
    const streamWater = st ? toStreamWaterSample(st, groundY) : null;
    if (streamWater) return streamWater;
  }

  if (evaluateRawBogMask(x, z, bp.bogLobes, bp.bogBounds) > 0.05) {
    const depth = SWAMP_WATER_Y - groundY;
    if (depth > 0.005) {
      return {
        hasWater: true,
        waterY: SWAMP_WATER_Y,
        depth,
        kind: 'bog',
        flowX: 0,
        flowZ: 0,
      };
    }
  }

  return {
    hasWater: false,
    waterY: SWAMP_WATER_Y,
    depth: 0,
    kind: 'none',
    flowX: 0,
    flowZ: 0,
  };
}

export function isDryLandForPlanting(
  x: number,
  z: number,
  minClearance = 0.24,
  sampleRadius = 1.2,
  bp: WorldBlueprint
): boolean {
  const centerH = getTerrainHeight(x, z, bp);
  if (centerH <= SWAMP_WATER_Y + minClearance) return false;

  const lk = getLakeSampleAt(x, z, bp);
  if (lk && lk.normDist < 1.07) return false;

  const st = getStreamSampleAt(x, z, bp);
  if (st && st.dist < st.halfWidth + 1.55) return false;

  const rawBog = evaluateRawBogMask(x, z, bp.bogLobes, bp.bogBounds);
  if (rawBog > 0.05) {
    const pool = evaluateBogPoolMask(x, z, bp.bogPools);
    if (pool.mask > 0.08) return false;
    const edgeClear = Math.max(0.06, minClearance * 0.55);
    const r = Math.min(1.15, sampleRadius);
    if (
      getTerrainHeight(x + r, z, bp) <= SWAMP_WATER_Y + edgeClear ||
      getTerrainHeight(x - r, z, bp) <= SWAMP_WATER_Y + edgeClear ||
      getTerrainHeight(x, z + r, bp) <= SWAMP_WATER_Y + edgeClear ||
      getTerrainHeight(x, z - r, bp) <= SWAMP_WATER_Y + edgeClear
    ) {
      return false;
    }
  } else {
    const edgeClear = Math.max(0.14, minClearance * 0.72);
    const r = sampleRadius;
    if (
      getTerrainHeight(x + r, z, bp) <= SWAMP_WATER_Y + edgeClear ||
      getTerrainHeight(x - r, z, bp) <= SWAMP_WATER_Y + edgeClear ||
      getTerrainHeight(x, z + r, bp) <= SWAMP_WATER_Y + edgeClear ||
      getTerrainHeight(x, z - r, bp) <= SWAMP_WATER_Y + edgeClear
    ) {
      return false;
    }
  }

  return true;
}
