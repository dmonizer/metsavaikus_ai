import * as THREE from 'three';
import {
  getActiveBlueprint,
  getStreamSampleAt,
  WORLD_HALF,
  WORLD_SIZE,
} from './terrainMath';
import { smoothstep } from './terrainRelief';
import type { StreamBlueprint, WorldBlueprint } from './worldBlueprint';
import type { WaterObstacle } from './waterSimulationMath';

export const MAX_ENCODED_FLOW_SPEED = 3.0;
const OBSTACLE_CELL_SIZE = 16;
const OBSTACLE_GRID_DIM = Math.ceil(WORLD_SIZE / OBSTACLE_CELL_SIZE);
const MOUTH_PLUME_LENGTH_M = 3.6;

export interface WaterFlowSample {
  inStream: boolean;
  vx: number;
  vz: number;
  speed: number;
  slope: number;
  depth: number;
  /** 1.0 on dry land/banks outside the stream ribbon, 0.0 inside open water. */
  bankSolid: number;
  /** [0..1] weight of lake-mouth outflow plume beyond the stream end. */
  mouthOutflow: number;
}

export interface StreamObstacleEntry {
  id: number;
  x: number;
  z: number;
  radius: number;
  protrusion: number;
  streamIndex: number;
  instanceIndex: number;
  active: boolean;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Estimates signed lateral curvature along the nearest stream polyline segment.
 * Positive curvature means turning toward +perp; outer bend flows faster than inner bend.
 */
function sampleStreamBendAndSignedCross(
  stream: StreamBlueprint,
  x: number,
  z: number
): { signedCross: number; curvature: number; mouthDistPastEnd: number; mouthLatDist: number } {
  const pts = stream.points;
  const segCount = pts.length - 1;
  if (segCount < 1) {
    return { signedCross: 0, curvature: 0, mouthDistPastEnd: Infinity, mouthLatDist: Infinity };
  }

  let bestSeg = 0;
  let bestT = 0;
  let bestDistSq = Infinity;

  const grid = stream.segmentGrid;
  const gx = grid ? Math.floor((x - grid.originX) / grid.cellSize) : -1;
  const gz = grid ? Math.floor((z - grid.originZ) / grid.cellSize) : -1;
  const candidates =
    grid && gx >= 0 && gx < grid.cols && gz >= 0 && gz < grid.rows
      ? grid.cells[gz * grid.cols + gx]
      : null;
  const count = candidates ? candidates.length : segCount;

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
    const dSq = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSeg = i;
      bestT = t;
    }
  }

  const a = pts[bestSeg];
  const b = pts[bestSeg + 1];
  const cx = a.x + (b.x - a.x) * bestT;
  const cz = a.z + (b.z - a.z) * bestT;
  let fx = a.flowX + (b.flowX - a.flowX) * bestT;
  let fz = a.flowZ + (b.flowZ - a.flowZ) * bestT;
  const fl = Math.hypot(fx, fz) || 1;
  fx /= fl;
  fz /= fl;
  const perpX = -fz;
  const perpZ = fx;
  const halfW = Math.max(0.15, a.halfWidth + (b.halfWidth - a.halfWidth) * bestT);
  const signedCross = ((x - cx) * perpX + (z - cz) * perpZ) / halfW;

  // Signed turning rate (rad/m) across neighboring segments
  const prev = pts[Math.max(0, bestSeg - 1)];
  const next = pts[Math.min(segCount, bestSeg + 2)];
  const segSpan = Math.max(0.5, Math.hypot(next.x - prev.x, next.z - prev.z));
  const crossFlow = prev.flowX * next.flowZ - prev.flowZ * next.flowX;
  const dotFlow = clamp(prev.flowX * next.flowX + prev.flowZ * next.flowZ, -1, 1);
  const curvature = Math.atan2(crossFlow, dotFlow) / segSpan;

  // Check outflow projection past stream mouth
  const end = pts[segCount];
  const ex = x - end.x;
  const ez = z - end.z;
  const mouthDistPastEnd = ex * end.flowX + ez * end.flowZ;
  const mouthLatDist = Math.abs(ex * -end.flowZ + ez * end.flowX);

  return { signedCross, curvature, mouthDistPastEnd, mouthLatDist };
}

/**
 * Authoritative pure CPU water flow query at world (x, z).
 * Returns stream velocity with outer-bend acceleration, bank drag, and lake-mouth outflow plume.
 * Ready for both GPU base-flow rasterization and future floating/buoyancy consumers.
 */
export function sampleWaterFlowAt(
  x: number,
  z: number,
  bp: WorldBlueprint = getActiveBlueprint()
): WaterFlowSample {
  if (!Number.isFinite(x) || !Number.isFinite(z) || bp.streams.length === 0) {
    return {
      inStream: false,
      vx: 0,
      vz: 0,
      speed: 0,
      slope: 0,
      depth: 0,
      bankSolid: 1,
      mouthOutflow: 0,
    };
  }

  const st = getStreamSampleAt(x, z, bp);
  if (st) {
    const { signedCross, curvature, mouthDistPastEnd, mouthLatDist } =
      sampleStreamBendAndSignedCross(st.stream, x, z);

    const absCross = st.dist / Math.max(0.15, st.halfWidth);

    // Check if point is past the stream mouth inside the lake outflow plume
    if (st.progress >= 0.995 && mouthDistPastEnd > 0 && mouthDistPastEnd <= MOUTH_PLUME_LENGTH_M) {
      const endPt = st.stream.points[st.stream.points.length - 1];
      const plumeHalfW = endPt.halfWidth + mouthDistPastEnd * 0.62;
      if (mouthLatDist <= plumeHalfW) {
        const alongFade = 1 - smoothstep(0, MOUTH_PLUME_LENGTH_M, mouthDistPastEnd);
        const latFade = 1 - smoothstep(0.35, 1.0, mouthLatDist / Math.max(0.2, plumeHalfW));
        const plumeWeight = alongFade * latFade;
        const speed = (0.42 + clamp(endPt.slope * 8.0, 0, 1.1)) * plumeWeight;
        return {
          inStream: false,
          vx: endPt.flowX * speed,
          vz: endPt.flowZ * speed,
          speed,
          slope: endPt.slope * plumeWeight,
          depth: endPt.depth * alongFade,
          bankSolid: 0,
          mouthOutflow: plumeWeight,
        };
      }
    }

    // Inside stream channel (plus soft bank margin)
    const bankSolid = smoothstep(0.92, 1.18, absCross);
    if (absCross <= 1.2) {
      const baseSpeed = 0.52 + clamp(st.slope * 12.5, 0, 2.05);
      // Outer bend (-signedCross * curvature > 0) flows faster than inner bend
      const bendSpeedMult = clamp(1.0 - signedCross * curvature * 3.8 + Math.abs(curvature) * 1.4, 0.65, 1.48);
      const bankDrag = smoothstep(1.18, 0.25, absCross);
      const mouthTaper = st.progress > 0.88 ? 1 - 0.35 * smoothstep(0.88, 1.0, st.progress) : 1;
      const speed = clamp(baseSpeed * bendSpeedMult * (0.38 + 0.62 * bankDrag) * mouthTaper, 0, MAX_ENCODED_FLOW_SPEED);
      const localDepth = st.depth * Math.max(0, 1 - Math.min(1, absCross) * Math.min(1, absCross) * 0.88);
      return {
        inStream: absCross <= 1.02,
        vx: st.flowX * speed,
        vz: st.flowZ * speed,
        speed,
        slope: st.slope,
        depth: localDepth,
        bankSolid,
        mouthOutflow: st.progress > 0.88 ? smoothstep(0.88, 1.0, st.progress) * (1 - bankSolid) : 0,
      };
    }
  }

  // Fallback check for lake-mouth outflow plume slightly outside stream AABB padding
  for (let sIdx = 0; sIdx < bp.streams.length; sIdx++) {
    const stream = bp.streams[sIdx];
    const endPt = stream.points[stream.points.length - 1];
    if (!endPt) continue;
    const ex = x - endPt.x;
    const ez = z - endPt.z;
    if (ex * ex + ez * ez > (MOUTH_PLUME_LENGTH_M + 2.5) * (MOUTH_PLUME_LENGTH_M + 2.5)) continue;
    const along = ex * endPt.flowX + ez * endPt.flowZ;
    if (along <= 0 || along > MOUTH_PLUME_LENGTH_M) continue;
    const lat = Math.abs(ex * -endPt.flowZ + ez * endPt.flowX);
    const plumeHalfW = endPt.halfWidth + along * 0.62;
    if (lat <= plumeHalfW) {
      const alongFade = 1 - smoothstep(0, MOUTH_PLUME_LENGTH_M, along);
      const latFade = 1 - smoothstep(0.35, 1.0, lat / Math.max(0.2, plumeHalfW));
      const plumeWeight = alongFade * latFade;
      const speed = (0.42 + clamp(endPt.slope * 8.0, 0, 1.1)) * plumeWeight;
      return {
        inStream: false,
        vx: endPt.flowX * speed,
        vz: endPt.flowZ * speed,
        speed,
        slope: endPt.slope * plumeWeight,
        depth: endPt.depth * alongFade,
        bankSolid: 0,
        mouthOutflow: plumeWeight,
      };
    }
  }

  return {
    inStream: false,
    vx: 0,
    vz: 0,
    speed: 0,
    slope: 0,
    depth: 0,
    bankSolid: 1,
    mouthOutflow: 0,
  };
}

/**
 * Spatial registry of protruding stream boulders (static today, lazily promotable in Phase 04).
 */
export class StreamObstacleRegistry {
  private readonly entries: StreamObstacleEntry[] = [];
  private readonly buckets = new Map<number, StreamObstacleEntry[]>();

  private cellKey(cx: number, cz: number): number {
    return cz * OBSTACLE_GRID_DIM + cx;
  }

  private toCell(v: number): number {
    return clamp(Math.floor((v + WORLD_HALF) / OBSTACLE_CELL_SIZE), 0, OBSTACLE_GRID_DIM - 1);
  }

  add(entry: Omit<StreamObstacleEntry, 'id' | 'active'>): StreamObstacleEntry {
    const full: StreamObstacleEntry = {
      ...entry,
      id: this.entries.length,
      active: true,
    };
    this.entries.push(full);
    const cx = this.toCell(full.x);
    const cz = this.toCell(full.z);
    const key = this.cellKey(cx, cz);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = [];
      this.buckets.set(key, bucket);
    }
    bucket.push(full);
    return full;
  }

  setActive(id: number, active: boolean): void {
    const entry = this.entries[id];
    if (entry) entry.active = active;
  }

  getById(id: number): StreamObstacleEntry | undefined {
    return this.entries[id];
  }

  getAll(): readonly StreamObstacleEntry[] {
    return this.entries;
  }

  get size(): number {
    return this.entries.length;
  }

  /**
   * Appends active stream boulders overlapping [originX, originX+span] x [originZ, originZ+span]
   * into `out` without allocating intermediate arrays.
   */
  queryInWindow(
    originX: number,
    originZ: number,
    span: number,
    out: WaterObstacle[]
  ): number {
    const pad = 0.8;
    const minX = originX - pad;
    const maxX = originX + span + pad;
    const minZ = originZ - pad;
    const maxZ = originZ + span + pad;

    const cMinX = this.toCell(minX);
    const cMaxX = this.toCell(maxX);
    const cMinZ = this.toCell(minZ);
    const cMaxZ = this.toCell(maxZ);

    let added = 0;
    for (let cz = cMinZ; cz <= cMaxZ; cz++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        const bucket = this.buckets.get(this.cellKey(cx, cz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          if (!e.active) continue;
          if (e.x + e.radius < minX || e.x - e.radius > maxX) continue;
          if (e.z + e.radius < minZ || e.z - e.radius > maxZ) continue;
          out.push({
            x: e.x,
            z: e.z,
            radius: e.radius,
            submerged: 1.0,
          });
          added++;
        }
      }
    }
    return added;
  }
}

export function encodeFlowComponent(v: number): number {
  const norm = clamp(v / MAX_ENCODED_FLOW_SPEED, -1, 1) * 0.5 + 0.5;
  return Math.round(norm * 255);
}

export function decodeFlowComponent(byte: number): number {
  return ((byte / 255) * 2 - 1) * MAX_ENCODED_FLOW_SPEED;
}

export function hasStreamIntersectingWindow(
  streams: readonly StreamBlueprint[],
  originX: number,
  originZ: number,
  span: number
): boolean {
  const pad = MOUTH_PLUME_LENGTH_M + 1.5;
  const maxX = originX + span + pad;
  const maxZ = originZ + span + pad;
  const minX = originX - pad;
  const minZ = originZ - pad;
  for (let i = 0; i < streams.length; i++) {
    const st = streams[i];
    if (st.maxX >= minX && st.minX <= maxX && st.maxZ >= minZ && st.minZ <= maxZ) {
      return true;
    }
  }
  return false;
}

export interface StreamBaseFlowUpdateResult {
  hasStream: boolean;
  updatedCells: number;
}

/**
 * Incrementally maintains an RGBA8 DataTexture encoding stream banks and base velocity
 * for the active scrolling simulation window using O(N) dirty-strip updates on movement.
 * - R: bankSolid [0..255]
 * - G: baseVx encoded [-3..+3 m/s]
 * - B: baseVz encoded [-3..+3 m/s]
 * - A: slopeEnergy [0..255]
 */
export class StreamBaseFlowField {
  private resolution = 0;
  private span = 0;
  private originX = 0;
  private originZ = 0;
  private initialized = false;
  private data: Uint8Array = new Uint8Array(4);
  private scratchRow: Uint8Array = new Uint8Array(4);
  private texture: THREE.DataTexture;

  constructor() {
    this.texture = new THREE.DataTexture(
      this.data,
      1,
      1,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  getTexture(): THREE.DataTexture {
    return this.texture;
  }

  getData(): Uint8Array {
    return this.data;
  }

  private ensureSize(resolution: number): void {
    if (this.resolution === resolution) return;
    this.resolution = resolution;
    this.initialized = false;
    this.data = new Uint8Array(resolution * resolution * 4);
    this.scratchRow = new Uint8Array(resolution * 4);
    this.texture.dispose();
    this.texture = new THREE.DataTexture(
      this.data,
      resolution,
      resolution,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  private writeCell(
    ix: number,
    iz: number,
    originX: number,
    originZ: number,
    cellSize: number,
    bp: WorldBlueprint
  ): void {
    const wx = originX + (ix + 0.5) * cellSize;
    const wz = originZ + (iz + 0.5) * cellSize;
    const s = sampleWaterFlowAt(wx, wz, bp);
    const off = (iz * this.resolution + ix) * 4;
    this.data[off] = Math.round(clamp01(s.bankSolid) * 255);
    this.data[off + 1] = encodeFlowComponent(s.vx);
    this.data[off + 2] = encodeFlowComponent(s.vz);
    this.data[off + 3] = Math.round(clamp01(s.slope * 9.0 + s.mouthOutflow * 0.35) * 255);
  }

  update(
    originX: number,
    originZ: number,
    span: number,
    resolution: number,
    bp: WorldBlueprint = getActiveBlueprint()
  ): StreamBaseFlowUpdateResult {
    if (resolution <= 0 || span <= 0) {
      this.initialized = false;
      return { hasStream: false, updatedCells: 0 };
    }

    if (!hasStreamIntersectingWindow(bp.streams, originX, originZ, span)) {
      this.initialized = false;
      return { hasStream: false, updatedCells: 0 };
    }

    this.ensureSize(resolution);
    const cellSize = span / resolution;

    if (!this.initialized || this.span !== span) {
      this.originX = originX;
      this.originZ = originZ;
      this.span = span;
      this.initialized = true;
      for (let iz = 0; iz < resolution; iz++) {
        for (let ix = 0; ix < resolution; ix++) {
          this.writeCell(ix, iz, originX, originZ, cellSize, bp);
        }
      }
      this.texture.needsUpdate = true;
      return { hasStream: true, updatedCells: resolution * resolution };
    }

    const shiftX = Math.round((originX - this.originX) / cellSize);
    const shiftZ = Math.round((originZ - this.originZ) / cellSize);
    if (shiftX === 0 && shiftZ === 0) {
      return { hasStream: true, updatedCells: 0 };
    }

    this.originX = originX;
    this.originZ = originZ;

    // Teleport or large jump -> full rebuild
    if (Math.abs(shiftX) >= resolution || Math.abs(shiftZ) >= resolution) {
      for (let iz = 0; iz < resolution; iz++) {
        for (let ix = 0; ix < resolution; ix++) {
          this.writeCell(ix, iz, originX, originZ, cellSize, bp);
        }
      }
      this.texture.needsUpdate = true;
      return { hasStream: true, updatedCells: resolution * resolution };
    }

    // 1. Shift rows in Z (dest iz reads src iz + shiftZ)
    const rowStride = resolution * 4;
    if (shiftZ > 0) {
      for (let iz = 0; iz < resolution - shiftZ; iz++) {
        const srcOff = (iz + shiftZ) * rowStride;
        this.data.copyWithin(iz * rowStride, srcOff, srcOff + rowStride);
      }
    } else if (shiftZ < 0) {
      for (let iz = resolution - 1; iz >= -shiftZ; iz--) {
        const srcOff = (iz + shiftZ) * rowStride;
        this.data.copyWithin(iz * rowStride, srcOff, srcOff + rowStride);
      }
    }

    // 2. Shift columns in X inside surviving rows (dest ix reads src ix + shiftX)
    const zStartValid = shiftZ < 0 ? -shiftZ : 0;
    const zEndValid = shiftZ > 0 ? resolution - shiftZ : resolution;
    if (shiftX !== 0) {
      for (let iz = zStartValid; iz < zEndValid; iz++) {
        const rowOff = iz * rowStride;
        if (shiftX > 0) {
          this.data.copyWithin(rowOff, rowOff + shiftX * 4, rowOff + rowStride);
        } else {
          const absX = -shiftX;
          this.scratchRow.set(this.data.subarray(rowOff, rowOff + (resolution - absX) * 4));
          this.data.set(
            this.scratchRow.subarray(0, (resolution - absX) * 4),
            rowOff + absX * 4
          );
        }
      }
    }

    // 3. Rasterize ONLY newly entered border rows and columns (O(N))
    let updatedCells = 0;

    // Newly entered Z rows (full width)
    if (shiftZ > 0) {
      for (let iz = resolution - shiftZ; iz < resolution; iz++) {
        for (let ix = 0; ix < resolution; ix++) {
          this.writeCell(ix, iz, originX, originZ, cellSize, bp);
          updatedCells++;
        }
      }
    } else if (shiftZ < 0) {
      for (let iz = 0; iz < -shiftZ; iz++) {
        for (let ix = 0; ix < resolution; ix++) {
          this.writeCell(ix, iz, originX, originZ, cellSize, bp);
          updatedCells++;
        }
      }
    }

    // Newly entered X columns (only in rows not already written above)
    if (shiftX > 0) {
      for (let iz = zStartValid; iz < zEndValid; iz++) {
        for (let ix = resolution - shiftX; ix < resolution; ix++) {
          this.writeCell(ix, iz, originX, originZ, cellSize, bp);
          updatedCells++;
        }
      }
    } else if (shiftX < 0) {
      for (let iz = zStartValid; iz < zEndValid; iz++) {
        for (let ix = 0; ix < -shiftX; ix++) {
          this.writeCell(ix, iz, originX, originZ, cellSize, bp);
          updatedCells++;
        }
      }
    }

    this.texture.needsUpdate = true;
    return { hasStream: true, updatedCells };
  }

  dispose(): void {
    this.texture.dispose();
  }
}
