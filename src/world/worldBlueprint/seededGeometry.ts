import { ROAD_STYLES } from '../roadStyles';
import { WORLD_HALF, WORLD_SIZE, clamp01, type WorldBounds2D } from '../terrainRelief';
import type { RoadKind, RoadSegmentBlueprint, UniformSpatialGrid } from './types';

export function randRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min);
}

export function clampWorld(v: number, margin: number): number {
  const lim = WORLD_HALF - margin;
  return v < -lim ? -lim : v > lim ? lim : v;
}

export function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

export function makeRoadSegment(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  kind: RoadKind
): RoadSegmentBlueprint {
  const style = ROAD_STYLES[kind];
  const pad = style.segmentBoundsPad;
  return {
    ax,
    az,
    bx,
    bz,
    kind,
    isTrail: style.isTrail,
    isMainRoad: kind === 'gravel_road',
    minX: Math.min(ax, bx) - pad,
    maxX: Math.max(ax, bx) + pad,
    minZ: Math.min(az, bz) - pad,
    maxZ: Math.max(az, bz) + pad,
  };
}

export function buildUniformGrid(
  itemCount: number,
  getBounds: (idx: number) => WorldBounds2D,
  cellSize = 50,
  bounds?: WorldBounds2D
): UniformSpatialGrid {
  const originX = bounds?.minX ?? -WORLD_HALF;
  const originZ = bounds?.minZ ?? -WORLD_HALF;
  const cols = bounds ? 1 + Math.floor((bounds.maxX - originX) / cellSize) : Math.ceil(WORLD_SIZE / cellSize);
  const rows = bounds ? 1 + Math.floor((bounds.maxZ - originZ) / cellSize) : Math.ceil(WORLD_SIZE / cellSize);
  const buckets: number[][] = Array.from({ length: cols * rows }, () => []);

  for (let i = 0; i < itemCount; i++) {
    const b = getBounds(i);
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((b.minX - originX) / cellSize)));
    const c1 = Math.max(0, Math.min(cols - 1, Math.floor((b.maxX - originX) / cellSize)));
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((b.minZ - originZ) / cellSize)));
    const r1 = Math.max(0, Math.min(rows - 1, Math.floor((b.maxZ - originZ) / cellSize)));
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * cols;
      for (let c = c0; c <= c1; c++) {
        buckets[rowOff + c].push(i);
      }
    }
  }

  return {
    cellSize,
    cols,
    rows,
    originX,
    originZ,
    cells: buckets.map((arr) => Int32Array.from(arr)),
  };
}


export function minDistToSegments(
  x: number,
  z: number,
  segs: readonly RoadSegmentBlueprint[],
  mainOnly = false
): number {
  let best = Infinity;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (mainOnly && !s.isMainRoad) continue;
    const d = distToSegment2D(x, z, s.ax, s.az, s.bx, s.bz);
    if (d < best) best = d;
  }
  return best;
}

export function nearestPointOnSegments(
  x: number,
  z: number,
  segs: readonly RoadSegmentBlueprint[],
  mainOnly = false
): { x: number; z: number; dist: number } {
  let bestDist = Infinity;
  let bestX = 0;
  let bestZ = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (mainOnly && !s.isMainRoad) continue;
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 1e-6 ? clamp01(((x - s.ax) * dx + (z - s.az) * dz) / lenSq) : 0;
    const px = s.ax + dx * t;
    const pz = s.az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestX = px;
      bestZ = pz;
    }
  }
  return { x: bestX, z: bestZ, dist: bestDist };
}

export function subdivideCatmullRom(
  pts: ReadonlyArray<{ x: number; z: number }>,
  stepsPerSpan = 4
): Array<{ x: number; z: number }> {
  if (pts.length < 2) return [...pts];
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < stepsPerSpan; s++) {
      const t = s / stepsPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      out.push({ x: clampWorld(x, 12), z: clampWorld(z, 12) });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
