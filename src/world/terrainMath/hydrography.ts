import type {
  LakeBlueprint,
  StreamBlueprint,
  SwampIslandBlueprint,
  WorldBlueprint,
} from '../worldBlueprint';
import { STREAM_SAMPLE_MARGIN } from '../worldBlueprint';
import {
  clamp01,
  computeFreshwaterLakeRadius,
  evaluateRawBogMask,
  smoothstep,
  SWAMP_WATER_Y,
} from '../terrainRelief';
import { getGridCell, pointToSegmentDistance } from './blueprintGrid';

export interface LakeSample {
  lake: LakeBlueprint;
  normDist: number;
}

export interface StreamSample {
  stream: StreamBlueprint;
  dist: number;
  waterY: number;
  halfWidth: number;
  depth: number;
  slope: number;
  flowX: number;
  flowZ: number;
  progress: number;
}

export function getRawBogMask(x: number, z: number, bp: WorldBlueprint): number {
  return evaluateRawBogMask(x, z, bp.bogLobes, bp.bogBounds);
}

export function isInBogBasin(x: number, z: number, bp: WorldBlueprint): boolean {
  return evaluateRawBogMask(x, z, bp.bogLobes, bp.bogBounds) > 0.02;
}

export function getNearestSwampIsland(
  x: number,
  z: number,
  bp: WorldBlueprint
): { island: SwampIslandBlueprint | null; dist: number; islandMask: number } {
  const bounds = bp.bogBounds;
  if (x < bounds.minX - 60 || x > bounds.maxX + 60 || z < bounds.minZ - 60 || z > bounds.maxZ + 60) {
    return { island: null, dist: 999, islandMask: 0 };
  }

  let best: SwampIslandBlueprint | null = null;
  let bestDist = 999;
  let bestMask = 0;

  for (let i = 0; i < bp.swampIslands.length; i++) {
    const isl = bp.swampIslands[i];
    const dx = x - isl.x;
    const dz = z - isl.z;
    const maxCheck = isl.radius * 1.45;
    const dSq = dx * dx + dz * dz;
    if (dSq > maxCheck * maxCheck && best !== null && dSq > bestDist * bestDist) continue;

    const d = Math.sqrt(dSq);
    if (d < bestDist) {
      bestDist = d;
      best = isl;
    }
    if (d < maxCheck) {
      const ang = Math.atan2(dz, dx);
      const rWobble = isl.radius * (1 + 0.14 * Math.sin(ang * 3 + i * 1.9));
      const m = 1 - smoothstep(rWobble * 0.52, rWobble * 1.15, d);
      if (m > bestMask) {
        bestMask = m;
        best = isl;
        bestDist = d;
      }
    }
  }
  return { island: best, dist: bestDist, islandMask: bestMask };
}

export function getSwampFactor(x: number, z: number, bp: WorldBlueprint): number {
  const raw = evaluateRawBogMask(x, z, bp.bogLobes, bp.bogBounds);
  if (raw <= 0.001) return 0;
  const isl = getNearestSwampIsland(x, z, bp);
  return raw * (1 - isl.islandMask * 0.96);
}

export function getLakeSampleAt(x: number, z: number, bp: WorldBlueprint): LakeSample | null {
  for (let i = 0; i < bp.lakes.length; i++) {
    const lk = bp.lakes[i];
    if (x < lk.minX || x > lk.maxX || z < lk.minZ || z > lk.maxZ) continue;
    const dx = x - lk.x;
    const dz = z - lk.z;
    const lx = dx * lk.cosRot + dz * lk.sinRot;
    const lz = -dx * lk.sinRot + dz * lk.cosRot;
    const nx = lx / lk.rx;
    const nz = lz / lk.rz;
    const r = Math.hypot(nx, nz);
    if (r > 1.75) continue;
    const ang = Math.atan2(nz, nx);
    const wobble =
      1 +
      Math.sin(ang * 2 + lk.wobblePhase1) * lk.wobbleAmp +
      Math.cos(ang * 3 + lk.wobblePhase2) * (lk.wobbleAmp * 0.6);
    const normDist = r / wobble;
    if (normDist < 1.56) {
      return { lake: lk, normDist };
    }
  }
  return null;
}

export function getStreamSampleAt(x: number, z: number, bp: WorldBlueprint): StreamSample | null {
  let best: StreamSample | null = null;
  let bestMargin = Infinity;

  for (let sIdx = 0; sIdx < bp.streams.length; sIdx++) {
    const st = bp.streams[sIdx];
    if (x < st.minX || x > st.maxX || z < st.minZ || z > st.maxZ) continue;
    const pts = st.points;
    const segCount = pts.length - 1;
    const candidates = st.segmentGrid && getGridCell(st.segmentGrid, x, z);
    const count = candidates?.length ?? segCount;
    for (let j = 0; j < count; j++) {
      const i = candidates ? candidates[j] : j;
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 1e-6 ? clamp01(((x - a.x) * dx + (z - a.z) * dz) / lenSq) : 0;
      const cx = a.x + dx * t;
      const cz = a.z + dz * t;
      const dist = Math.hypot(x - cx, z - cz);
      const halfWidth = a.halfWidth + (b.halfWidth - a.halfWidth) * t;
      const margin = dist - halfWidth;
      if (margin < STREAM_SAMPLE_MARGIN && margin < bestMargin) {
        bestMargin = margin;
        const depth = a.depth + (b.depth - a.depth) * t;
        const waterY = a.waterY + (b.waterY - a.waterY) * t;
        const slope = a.slope + (b.slope - a.slope) * t;
        let fx = a.flowX + (b.flowX - a.flowX) * t;
        let fz = a.flowZ + (b.flowZ - a.flowZ) * t;
        const fl = Math.hypot(fx, fz) || 1;
        fx /= fl;
        fz /= fl;
        best = {
          stream: st,
          dist,
          waterY,
          halfWidth,
          depth,
          slope,
          flowX: fx,
          flowZ: fz,
          progress: (i + t) / Math.max(1, segCount),
        };
      }
    }
  }
  return best;
}

export function applyBogShoreDropOff(h: number, swamp: number, distToRoadM: number): number {
  if (swamp <= 0.2 || distToRoadM < 4.5) return h;

  const bankMask = smoothstep(0.2, 0.55, swamp) * smoothstep(4.5, 8.5, distToRoadM);
  const rel = h - SWAMP_WATER_Y;

  if (rel >= 0.0 && rel < 0.34) {
    const rimT = smoothstep(0.0, 0.055, rel) * (1 - smoothstep(0.18, 0.34, rel));
    return h + rimT * 0.24 * bankMask;
  }

  if (rel < 0.0 && rel > -0.36) {
    const depthT = smoothstep(0.0, -0.13, rel);
    const steepTarget = SWAMP_WATER_Y - 0.24 - depthT * 1.32;
    return h + (steepTarget - h) * bankMask;
  }

  if (rel <= -0.36) {
    const deepFloor = Math.min(h, SWAMP_WATER_Y - 1.56 + (rel + 0.36) * 0.72);
    return h + (deepFloor - h) * bankMask;
  }

  return h;
}

export function getNearestWaterFeatureDistances(
  x: number,
  z: number,
  bp: WorldBlueprint
): { waterM: number; streamM: number; lakeM: number; bogPoolM: number } {
  let waterM = 999;
  let streamM = 999;
  let lakeM = 999;
  let bogPoolM = 999;

  for (let i = 0; i < bp.lakes.length; i++) {
    const lk = bp.lakes[i];
    const dx = x - lk.x;
    const dz = z - lk.z;
    const centerDist = Math.hypot(dx, dz);
    let d = 0;
    if (centerDist > 1e-4) {
      const lx = dx * lk.cosRot + dz * lk.sinRot;
      const lz = -dx * lk.sinRot + dz * lk.cosRot;
      const invEdge = Math.hypot(lx / lk.rx, lz / lk.rz);
      const approxEdgeDist = invEdge > 1e-4 ? centerDist / invEdge : (lk.rx + lk.rz) * 0.5;
      d = Math.max(0, centerDist - approxEdgeDist);
    }
    if (d < lakeM) lakeM = d;
    if (d < waterM) waterM = d;
  }

  for (let i = 0; i < bp.streams.length; i++) {
    const st = bp.streams[i];
    if (
      x < st.minX - Math.min(waterM, streamM) - 40 ||
      x > st.maxX + Math.min(waterM, streamM) + 40 ||
      z < st.minZ - Math.min(waterM, streamM) - 40 ||
      z > st.maxZ + Math.min(waterM, streamM) + 40
    ) {
      continue;
    }
    for (let j = 0; j < st.points.length - 1; j++) {
      const a = st.points[j];
      const b = st.points[j + 1];
      const d = Math.max(0, pointToSegmentDistance(x, z, a.x, a.z, b.x, b.z) - (a.halfWidth + b.halfWidth) * 0.5);
      if (d < streamM) streamM = d;
      if (d < waterM) waterM = d;
    }
  }

  for (let i = 0; i < bp.bogPools.length; i++) {
    const p = bp.bogPools[i];
    const approxR = (p.rx + p.rz) * 0.5;
    const d = Math.max(0, Math.hypot(x - p.x, z - p.z) - approxR);
    if (d < bogPoolM) bogPoolM = d;
    if (d < waterM) waterM = d;
  }

  return { waterM, streamM, lakeM, bogPoolM };
}

export function isPointNearAnyLakeDisc(
  x: number,
  z: number,
  marginM: number,
  bp: WorldBlueprint
): boolean {
  for (let i = 0; i < bp.lakes.length; i++) {
    const lk = bp.lakes[i];
    const reach = computeFreshwaterLakeRadius(lk) + marginM;
    const dx = x - lk.x;
    const dz = z - lk.z;
    if (dx * dx + dz * dz <= reach * reach) return true;
  }
  return false;
}
