import {
  getNearestSwampIsland,
  getRawBogMask,
  getTerrainHeight,
  getWaterSurfaceAt,
  hash2D,
  SWAMP_WATER_Y,
} from '../terrainMath';
import { computeFreshwaterLakeRadius, evaluateBoardwalkCurvePoint } from '../terrainRelief';
import type { RoadKind, RoadSegmentBlueprint, WorldBlueprint } from '../worldBlueprint';
import type { MinimapBoardwalkRect } from './types';

export interface MapPoint2D {
  x: number;
  z: number;
}

export interface MapPolyline {
  kind: RoadKind;
  points: MapPoint2D[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MapWetTopoMarker {
  x: number;
  z: number;
  variant: 'flooded' | 'bog';
}

export interface MapVectorGeometry {
  roads: MapPolyline[];
  streams: Array<{ points: MapPoint2D[]; minX: number; maxX: number; minZ: number; maxZ: number }>;
  boardwalks: Array<{ points: MapPoint2D[]; minX: number; maxX: number; minZ: number; maxZ: number }>;
  wetMarkers: MapWetTopoMarker[];
}

export interface MapVectorBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function quantizeKey(x: number, z: number): string {
  return `${Math.round(x * 20)},${Math.round(z * 20)}`;
}

function computePolylineBounds(points: readonly MapPoint2D[]): MapVectorBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

export function buildRoadPolylines(segments: readonly RoadSegmentBlueprint[]): MapPolyline[] {
  const result: MapPolyline[] = [];
  const kinds: RoadKind[] = ['single_track', 'forest_track', 'gravel_road'];

  for (const kind of kinds) {
    const kindSegs = segments.filter((s) => s.kind === kind);
    if (kindSegs.length === 0) continue;

    const used = new Uint8Array(kindSegs.length);
    const byEndpoint = new Map<string, number[]>();
    const addEndpoint = (key: string, idx: number) => {
      const list = byEndpoint.get(key);
      if (list) list.push(idx);
      else byEndpoint.set(key, [idx]);
    };

    for (let i = 0; i < kindSegs.length; i++) {
      const s = kindSegs[i];
      addEndpoint(quantizeKey(s.ax, s.az), i);
      addEndpoint(quantizeKey(s.bx, s.bz), i);
    }

    const pickNextSegment = (
      endX: number,
      endZ: number,
      dirX: number,
      dirZ: number
    ): { segIdx: number; nextX: number; nextZ: number } | null => {
      const list = byEndpoint.get(quantizeKey(endX, endZ));
      if (!list) return null;
      let bestIdx = -1;
      let bestDot = -2;
      let bestNextX = endX;
      let bestNextZ = endZ;

      for (let i = 0; i < list.length; i++) {
        const idx = list[i];
        if (used[idx]) continue;
        const s = kindSegs[idx];
        const distA = Math.hypot(s.ax - endX, s.az - endZ);
        const distB = Math.hypot(s.bx - endX, s.bz - endZ);
        let nx: number;
        let nz: number;
        if (distA <= distB && distA < 0.25) {
          nx = s.bx;
          nz = s.bz;
        } else if (distB < 0.25) {
          nx = s.ax;
          nz = s.az;
        } else {
          continue;
        }
        const vx = nx - endX;
        const vz = nz - endZ;
        const len = Math.hypot(vx, vz) || 1;
        const dot = (vx / len) * dirX + (vz / len) * dirZ;
        if (dot > bestDot) {
          bestDot = dot;
          bestIdx = idx;
          bestNextX = nx;
          bestNextZ = nz;
        }
      }

      if (bestIdx < 0) return null;
      return { segIdx: bestIdx, nextX: bestNextX, nextZ: bestNextZ };
    };

    for (let startIdx = 0; startIdx < kindSegs.length; startIdx++) {
      if (used[startIdx]) continue;
      used[startIdx] = 1;
      const startSeg = kindSegs[startIdx];
      const forwardPts: MapPoint2D[] = [
        { x: startSeg.ax, z: startSeg.az },
        { x: startSeg.bx, z: startSeg.bz },
      ];

      while (true) {
        const tail = forwardPts[forwardPts.length - 1];
        const prev = forwardPts[forwardPts.length - 2];
        const segLen = Math.hypot(tail.x - prev.x, tail.z - prev.z) || 1;
        const next = pickNextSegment(
          tail.x,
          tail.z,
          (tail.x - prev.x) / segLen,
          (tail.z - prev.z) / segLen
        );
        if (!next) break;
        used[next.segIdx] = 1;
        forwardPts.push({ x: next.nextX, z: next.nextZ });
      }

      const backwardPts: MapPoint2D[] = [];
      while (true) {
        const head = backwardPts.length > 0 ? backwardPts[backwardPts.length - 1] : forwardPts[0];
        const nextAfterHead =
          backwardPts.length > 1
            ? backwardPts[backwardPts.length - 2]
            : backwardPts.length === 1
              ? forwardPts[0]
              : forwardPts[1];
        const segLen = Math.hypot(head.x - nextAfterHead.x, head.z - nextAfterHead.z) || 1;
        const prev = pickNextSegment(
          head.x,
          head.z,
          (head.x - nextAfterHead.x) / segLen,
          (head.z - nextAfterHead.z) / segLen
        );
        if (!prev) break;
        used[prev.segIdx] = 1;
        backwardPts.push({ x: prev.nextX, z: prev.nextZ });
      }

      const points =
        backwardPts.length > 0 ? [...backwardPts.reverse(), ...forwardPts] : forwardPts;
      const b = computePolylineBounds(points);
      result.push({ kind, points, ...b });
    }
  }

  return result;
}

export function buildBoardwalkPolylines(
  bp: WorldBlueprint,
  boardwalkZones: readonly MinimapBoardwalkRect[]
): Array<{ points: MapPoint2D[]; minX: number; maxX: number; minZ: number; maxZ: number }> {
  const out: Array<{ points: MapPoint2D[]; minX: number; maxX: number; minZ: number; maxZ: number }> =
    [];

  if (bp.boardwalkLinks.length > 0) {
    for (const link of bp.boardwalkLinks) {
      const len = Math.hypot(link.bx - link.ax, link.bz - link.az);
      if (len < 1) continue;
      const steps = Math.max(4, Math.round(len / 4));
      const points: MapPoint2D[] = [];
      for (let i = 0; i <= steps; i++) {
        points.push(evaluateBoardwalkCurvePoint(link.ax, link.az, link.bx, link.bz, i / steps));
      }
      out.push({ points, ...computePolylineBounds(points) });
    }
    return out;
  }

  for (const bw of boardwalkZones) {
    const points: MapPoint2D[] = [
      { x: bw.minX, z: (bw.minZ + bw.maxZ) * 0.5 },
      { x: bw.maxX, z: (bw.minZ + bw.maxZ) * 0.5 },
    ];
    out.push({ points, ...computePolylineBounds(points) });
  }
  return out;
}

export function buildWetTopoMarkers(bp: WorldBlueprint): MapWetTopoMarker[] {
  const markers: MapWetTopoMarker[] = [];

  for (let li = 0; li < bp.lakes.length; li++) {
    const lk = bp.lakes[li];
    const radius = computeFreshwaterLakeRadius(lk);
    const step = 14;
    const minGx = Math.floor((lk.x - radius) / step);
    const maxGx = Math.ceil((lk.x + radius) / step);
    const minGz = Math.floor((lk.z - radius) / step);
    const maxGz = Math.ceil((lk.z + radius) / step);
    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const jx = (hash2D(gx * 13 + li, gz * 17) - 0.5) * step * 0.72;
        const jz = (hash2D(gx * 29, gz * 31 + li) - 0.5) * step * 0.72;
        const wx = gx * step + step * 0.5 + jx;
        const wz = gz * step + step * 0.5 + jz;
        if (Math.hypot(wx - lk.x, wz - lk.z) >= radius - 1.5) continue;
        const w = getWaterSurfaceAt(wx, wz, bp);
        if (w.hasWater && w.kind === 'lake' && w.depth <= 0.48) {
          markers.push({ x: wx, z: wz, variant: 'flooded' });
        }
      }
    }
  }

  const bogStep = 44;
  const minBx = Math.floor(bp.bogBounds.minX / bogStep);
  const maxBx = Math.ceil(bp.bogBounds.maxX / bogStep);
  const minBz = Math.floor(bp.bogBounds.minZ / bogStep);
  const maxBz = Math.ceil(bp.bogBounds.maxZ / bogStep);
  for (let bz = minBz; bz <= maxBz; bz++) {
    for (let bx = minBx; bx <= maxBx; bx++) {
      const jx = (hash2D(bx * 19 + 7, bz * 23) - 0.5) * bogStep * 0.65;
      const jz = (hash2D(bx * 37, bz * 41 + 11) - 0.5) * bogStep * 0.65;
      const wx = bx * bogStep + bogStep * 0.5 + jx;
      const wz = bz * bogStep + bogStep * 0.5 + jz;
      if (getRawBogMask(wx, wz, bp) <= 0.38) continue;
      if (getNearestSwampIsland(wx, wz, bp).islandMask > 0.35) continue;
      if (getTerrainHeight(wx, wz, bp) <= SWAMP_WATER_Y + 0.02) continue;
      markers.push({ x: wx, z: wz, variant: 'bog' });
    }
  }

  return markers;
}

export function buildMapVectorGeometry(
  bp: WorldBlueprint,
  boardwalkZones: readonly MinimapBoardwalkRect[]
): MapVectorGeometry {
  return {
    roads: buildRoadPolylines(bp.roadSegments),
    streams: bp.streams
      .filter((s) => s.points.length >= 2)
      .map((s) => {
        const points = s.points.map((p) => ({ x: p.x, z: p.z }));
        return { points, ...computePolylineBounds(points) };
      }),
    boardwalks: buildBoardwalkPolylines(bp, boardwalkZones),
    wetMarkers: buildWetTopoMarkers(bp),
  };
}
