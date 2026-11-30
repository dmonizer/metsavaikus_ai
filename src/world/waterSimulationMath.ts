import type { QualityTier } from '../game/qualityGovernor';

export const MAX_IMPULSES_PER_STEP = 16;
export const MAX_DYNAMIC_OBSTACLES = 32;
export const WATER_SIM_FIXED_DT = 1 / 60;
export const WATER_SIM_MAX_SUBSTEPS = 2;
export const WATER_SIM_MAX_COURANT = 0.42;
export const WATER_SIM_HEIGHT_CLAMP = 0.35;
export const WATER_SIM_VELOCITY_CLAMP = 2.5;

export interface WaterSimTierConfig {
  enabled: boolean;
  resolution: number;
  span: number;
  cellSize: number;
  maxSubsteps: number;
  halfRate: boolean;
}

export interface SimGridWindow {
  originX: number;
  originZ: number;
  cellSize: number;
  span: number;
  resolution: number;
}

export interface SimScrollStep {
  nextOriginX: number;
  nextOriginZ: number;
  shiftTexelsX: number;
  shiftTexelsZ: number;
  resetAll: boolean;
}

export interface WaterImpulse {
  x: number;
  z: number;
  radius: number;
  strength: number;
  foam?: number;
}

export interface WaterObstacle {
  x: number;
  z: number;
  radius: number;
  vx?: number;
  vz?: number;
  submerged?: number;
}

export interface PackedImpulseBuffer {
  /** (x, z, radius, strength) */
  data: Float32Array;
  /** (foam, 0, 0, 0) */
  extra: Float32Array;
  count: number;
}

export interface PackedObstacleBuffer {
  /** (x, z, radius, submerged) */
  data: Float32Array;
  /** (vx, vz, 0, 0) */
  vel: Float32Array;
  count: number;
}

/**
 * Maps adaptive QualityTier + hardware flags to Phase 01 Decision 1-A grid dimensions:
 * - High/Ultra: 512x512 over 32m (6.25 cm/cell)
 * - Balanced:   256x256 over 16m (6.25 cm/cell)
 * - Low:        128x128 over 16m (12.5 cm/cell)
 * - Minimal / Software GL: disabled neutral 1x1 fallback
 */
export function resolveWaterSimTierConfig(
  tier: QualityTier,
  isSoftwareGl: boolean,
  isLowPowerGpu = false
): WaterSimTierConfig {
  if (isSoftwareGl || tier <= 0) {
    return {
      enabled: false,
      resolution: 0,
      span: 16,
      cellSize: 0.125,
      maxSubsteps: 0,
      halfRate: false,
    };
  }
  if (tier === 1) {
    return {
      enabled: true,
      resolution: 128,
      span: 16,
      cellSize: 16 / 128,
      maxSubsteps: 1,
      halfRate: true,
    };
  }
  if (tier === 2 || isLowPowerGpu) {
    return {
      enabled: true,
      resolution: 256,
      span: 16,
      cellSize: 16 / 256,
      maxSubsteps: WATER_SIM_MAX_SUBSTEPS,
      halfRate: false,
    };
  }
  return {
    enabled: true,
    resolution: 512,
    span: 32,
    cellSize: 32 / 512,
    maxSubsteps: WATER_SIM_MAX_SUBSTEPS,
    halfRate: false,
  };
}

/**
 * Computes texel-snapped world origin for a player-centered square simulation window.
 * Snapping to exact cellSize multiples guarantees integer texel scroll shifts (zero blur).
 */
export function snapSimOrigin(focusCoord: number, span: number, cellSize: number): number {
  if (!Number.isFinite(focusCoord) || !Number.isFinite(span) || !Number.isFinite(cellSize) || cellSize <= 0) {
    return 0;
  }
  return Math.floor((focusCoord - span * 0.5) / cellSize) * cellSize;
}

/**
 * Computes the next texel-snapped origin and integer texel shift from the previous window.
 * If the shift spans the full grid (e.g., teleport), signals resetAll so stale state clears.
 */
export function computeSimScrollStep(
  prevOriginX: number,
  prevOriginZ: number,
  focusX: number,
  focusZ: number,
  span: number,
  resolution: number,
  initialized: boolean
): SimScrollStep {
  const cellSize = span / Math.max(1, resolution);
  const nextOriginX = snapSimOrigin(focusX, span, cellSize);
  const nextOriginZ = snapSimOrigin(focusZ, span, cellSize);

  if (!initialized) {
    return {
      nextOriginX,
      nextOriginZ,
      shiftTexelsX: 0,
      shiftTexelsZ: 0,
      resetAll: true,
    };
  }

  const shiftTexelsX = Math.round((nextOriginX - prevOriginX) / cellSize);
  const shiftTexelsZ = Math.round((nextOriginZ - prevOriginZ) / cellSize);
  const resetAll =
    Math.abs(shiftTexelsX) >= resolution || Math.abs(shiftTexelsZ) >= resolution;

  return {
    nextOriginX,
    nextOriginZ,
    shiftTexelsX: resetAll ? 0 : shiftTexelsX,
    shiftTexelsZ: resetAll ? 0 : shiftTexelsZ,
    resetAll,
  };
}

export function worldToSimUv(
  worldX: number,
  worldZ: number,
  originX: number,
  originZ: number,
  span: number
): { u: number; v: number } {
  const invSpan = span > 0 ? 1 / span : 0;
  return {
    u: (worldX - originX) * invSpan,
    v: (worldZ - originZ) * invSpan,
  };
}

export function simUvToWorld(
  u: number,
  v: number,
  originX: number,
  originZ: number,
  span: number
): { x: number; z: number } {
  return {
    x: originX + u * span,
    z: originZ + v * span,
  };
}

/**
 * Computes CFL-clamped wave propagation speed c (m/s) for 2D explicit/symplectic shallow water.
 */
export function clampWaveSpeedForCfl(
  desiredSpeed: number,
  cellSize: number,
  dt: number = WATER_SIM_FIXED_DT
): { speed: number; courant: number } {
  if (!Number.isFinite(desiredSpeed) || desiredSpeed <= 0 || cellSize <= 0 || dt <= 0) {
    return { speed: 0, courant: 0 };
  }
  const maxSpeed = (WATER_SIM_MAX_COURANT * cellSize) / dt;
  const speed = Math.min(desiredSpeed, maxSpeed);
  const courant = (speed * dt) / cellSize;
  return { speed, courant };
}

/**
 * Smooth perimeter edge fade matching the shader's outer blend margin.
 */
export function computeSimEdgeFade(u: number, v: number, margin = 0.1): number {
  const edge = Math.min(Math.min(u, 1 - u), Math.min(v, 1 - v));
  if (edge <= 0) return 0;
  if (edge >= margin) return 1;
  const t = edge / margin;
  return t * t * (3 - 2 * t);
}

export function createPackedImpulseBuffer(): PackedImpulseBuffer {
  return {
    data: new Float32Array(MAX_IMPULSES_PER_STEP * 4),
    extra: new Float32Array(MAX_IMPULSES_PER_STEP * 4),
    count: 0,
  };
}

export function createPackedObstacleBuffer(): PackedObstacleBuffer {
  return {
    data: new Float32Array(MAX_DYNAMIC_OBSTACLES * 4),
    vel: new Float32Array(MAX_DYNAMIC_OBSTACLES * 4),
    count: 0,
  };
}

/**
 * Appends an impulse into a bounded pre-allocated buffer (zero allocations).
 * Drops invalid/NaN entries and caps at MAX_IMPULSES_PER_STEP.
 */
export function appendImpulseToBuffer(
  buf: PackedImpulseBuffer,
  impulse: WaterImpulse,
  cellSize: number
): boolean {
  if (buf.count >= MAX_IMPULSES_PER_STEP) return false;
  const { x, z, radius, strength } = impulse;
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(z) ||
    !Number.isFinite(radius) ||
    !Number.isFinite(strength)
  ) {
    return false;
  }
  const safeRadius = Math.max(cellSize * 1.25, Math.min(4.0, Math.abs(radius)));
  const safeStrength = Math.max(-WATER_SIM_VELOCITY_CLAMP, Math.min(WATER_SIM_VELOCITY_CLAMP, strength));
  const rawFoam = impulse.foam ?? 0;
  const safeFoam = Number.isFinite(rawFoam) ? Math.max(0, Math.min(1, rawFoam)) : 0;

  const off = buf.count * 4;
  buf.data[off] = x;
  buf.data[off + 1] = z;
  buf.data[off + 2] = safeRadius;
  buf.data[off + 3] = safeStrength;

  buf.extra[off] = safeFoam;
  buf.extra[off + 1] = 0;
  buf.extra[off + 2] = 0;
  buf.extra[off + 3] = 0;

  buf.count++;
  return true;
}

/**
 * Packs up to MAX_DYNAMIC_OBSTACLES nearest to (focusX, focusZ) within the active bubble.
 * Uses insertion selection into the pre-allocated output arrays to avoid heap churn.
 */
export function packNearestObstacles(
  buf: PackedObstacleBuffer,
  obstacles: readonly WaterObstacle[],
  focusX: number,
  focusZ: number,
  maxDist: number,
  scratchDistSq: Float32Array
): number {
  let count = 0;
  const maxDistSq = maxDist * maxDist;

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (
      !Number.isFinite(o.x) ||
      !Number.isFinite(o.z) ||
      !Number.isFinite(o.radius) ||
      o.radius <= 0.01
    ) {
      continue;
    }
    const dx = o.x - focusX;
    const dz = o.z - focusZ;
    const dSq = dx * dx + dz * dz;
    const reach = maxDist + o.radius;
    if (dSq > reach * reach && dSq > maxDistSq) continue;

    // Find insertion slot maintaining ascending distance order up to MAX_DYNAMIC_OBSTACLES
    let slot = count;
    if (count === MAX_DYNAMIC_OBSTACLES) {
      if (dSq >= scratchDistSq[MAX_DYNAMIC_OBSTACLES - 1]) continue;
      slot = MAX_DYNAMIC_OBSTACLES - 1;
    } else {
      count++;
    }

    while (slot > 0 && dSq < scratchDistSq[slot - 1]) {
      scratchDistSq[slot] = scratchDistSq[slot - 1];
      const dst = slot * 4;
      const src = (slot - 1) * 4;
      buf.data[dst] = buf.data[src];
      buf.data[dst + 1] = buf.data[src + 1];
      buf.data[dst + 2] = buf.data[src + 2];
      buf.data[dst + 3] = buf.data[src + 3];
      buf.vel[dst] = buf.vel[src];
      buf.vel[dst + 1] = buf.vel[src + 1];
      buf.vel[dst + 2] = buf.vel[src + 2];
      buf.vel[dst + 3] = buf.vel[src + 3];
      slot--;
    }

    scratchDistSq[slot] = dSq;
    const off = slot * 4;
    const sub = o.submerged ?? 1;
    buf.data[off] = o.x;
    buf.data[off + 1] = o.z;
    buf.data[off + 2] = Math.min(4.0, o.radius);
    buf.data[off + 3] = Number.isFinite(sub) ? Math.max(0, Math.min(1, sub)) : 1;

    const vx = o.vx ?? 0;
    const vz = o.vz ?? 0;
    buf.vel[off] = Number.isFinite(vx) ? Math.max(-8, Math.min(8, vx)) : 0;
    buf.vel[off + 1] = Number.isFinite(vz) ? Math.max(-8, Math.min(8, vz)) : 0;
    buf.vel[off + 2] = 0;
    buf.vel[off + 3] = 0;
  }

  buf.count = count;
  return count;
}
