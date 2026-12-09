import { getActiveBlueprint, getStreamSampleAt } from './terrainMath';
import type { WorldBlueprint } from './worldBlueprint';
import type { WaterImpulse, WaterObstacle } from './waterSimulationMath';

export type WaterDisturbanceKind =
  | 'footstep'
  | 'swim_stroke'
  | 'player_plunge'
  | 'prop_impact'
  | 'storm_drip';

export type WaterBodyKind = 'bog' | 'lake' | 'stream' | 'none';

export interface WaterDisturbanceEvent {
  kind: WaterDisturbanceKind;
  x: number;
  y: number;
  z: number;
  radius: number;
  energy: number;
  waterKind: WaterBodyKind;
  vx: number;
  vz: number;
}

export interface WaterSplashResult {
  impulse: WaterImpulse;
  energy: number;
}

export interface PlayerWaterMotionInput {
  dt: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speedMps: number;
  onGround: boolean;
  onBoardwalk: boolean;
  inWater: boolean;
  isSwimming: boolean;
  waterDepth: number;
  waterY: number;
  waterKind: WaterBodyKind;
}

export interface WaterSurfaceSample {
  hasWater: boolean;
  waterY: number;
  depth: number;
  kind: WaterBodyKind;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function computeStreamBedFloorY(
  x: number,
  z: number,
  terrainY: number,
  bp: WorldBlueprint = getActiveBlueprint()
): number {
  const st = getStreamSampleAt(x, z, bp);
  if (!st || st.dist > st.halfWidth * 1.48) return terrainY;
  const pts = st.stream.points;
  const endPt = pts[pts.length - 1];
  const distFromEnd = endPt ? Math.hypot(x - endPt.x, z - endPt.z) : 999;
  const mouthSink = 1 - smoothstep(0, 7.5, distFromEnd);
  const absFrac = st.dist / Math.max(0.15, st.halfWidth);

  let visualBedY: number;
  if (absFrac <= 0.85) {
    const t = absFrac / 0.85;
    const centerY = st.waterY - st.depth - mouthSink * 0.22;
    const edgeY = st.waterY - st.depth * 0.34 - mouthSink * 0.2;
    visualBedY = centerY + (edgeY - centerY) * t;
  } else {
    const t = clamp((absFrac - 0.85) / 0.63, 0, 1);
    const edgeY = st.waterY - st.depth * 0.34 - mouthSink * 0.2;
    const bankY = Math.max(terrainY, st.waterY + 0.02) * (1 - mouthSink) + Math.min(terrainY, st.waterY - 0.18) * mouthSink;
    visualBedY = edgeY + (bankY - edgeY) * t;
  }

  return Math.max(terrainY, visualBedY);
}

export class WaterDisturbanceQueue {
  private readonly items: WaterDisturbanceEvent[];
  private count = 0;

  constructor(private readonly capacity = 48) {
    this.items = Array.from({ length: capacity }, () => ({
      kind: 'footstep',
      x: 0,
      y: 0,
      z: 0,
      radius: 0.2,
      energy: 0,
      waterKind: 'none',
      vx: 0,
      vz: 0,
    }));
  }

  get pendingCount(): number {
    return this.count;
  }

  push(
    kind: WaterDisturbanceKind,
    x: number,
    y: number,
    z: number,
    radius: number,
    energy: number,
    waterKind: WaterBodyKind,
    vx = 0,
    vz = 0
  ): boolean {
    if (this.count >= this.capacity) return false;
    const slot = this.items[this.count++];
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.radius = radius;
    slot.energy = clamp(energy, 0, 1);
    slot.waterKind = waterKind;
    slot.vx = vx;
    slot.vz = vz;
    return true;
  }

  drain(visitor: (event: Readonly<WaterDisturbanceEvent>) => void): number {
    const n = this.count;
    for (let i = 0; i < n; i++) {
      visitor(this.items[i]);
    }
    this.count = 0;
    return n;
  }

  clear(): void {
    this.count = 0;
  }
}

export type WaterImpactEventType =
  | 'water.impact.stone'
  | 'water.impact.wood'
  | 'water.impact.metal'
  | 'water.impact.object';

export function resolveWaterImpactEventType(
  materialType: string | undefined
): WaterImpactEventType {
  if (materialType === 'stone' || materialType === 'concrete') return 'water.impact.stone';
  if (materialType === 'wood') return 'water.impact.wood';
  if (materialType === 'metal') return 'water.impact.metal';
  return 'water.impact.object';
}

export function isHeavySinkingProp(
  materialType: string | undefined,
  mass: number,
  isContainer = false
): boolean {
  if (isContainer && Number.isFinite(mass) && mass >= 8.0) return true;
  if (materialType === 'wood') return false;
  if (
    materialType === 'stone' ||
    materialType === 'metal' ||
    materialType === 'concrete' ||
    materialType === 'glass'
  ) {
    return true;
  }
  return Number.isFinite(mass) && mass >= 2.0;
}

export function computeSubmergedFraction(
  centerY: number,
  radius: number,
  waterY: number
): number {
  const r = Math.max(0.05, radius);
  return clamp((waterY - (centerY - r)) / (2 * r), 0, 1);
}

export function computeStreamDriftVelocity(
  x: number,
  z: number,
  submergedFraction: number,
  bp: WorldBlueprint = getActiveBlueprint()
): { vx: number; vz: number } | null {
  if (submergedFraction <= 0.02) return null;
  const st = getStreamSampleAt(x, z, bp);
  if (!st || st.dist > st.halfWidth * 1.15) return null;
  const flowSpeed = clamp(0.95 + st.slope * 7.2, 0.8, 3.6) * clamp(submergedFraction, 0.25, 1);
  return {
    vx: st.flowX * flowSpeed,
    vz: st.flowZ * flowSpeed,
  };
}

export function computePropSplashImpulse(
  radius: number,
  mass: number,
  impactSpeedY: number,
  horizontalSpeed: number
): WaterSplashResult | null {
  const vy = Math.max(0, impactSpeedY);
  const vh = Math.max(0, horizontalSpeed);
  if (vy < 0.35 && vh < 0.8) return null;

  const safeRadius = clamp(Number.isFinite(radius) ? radius : 0.16, 0.06, 0.65);
  const safeMass = clamp(Number.isFinite(mass) ? mass : 1.5, 0.15, 25);
  const momentumFactor = Math.pow(safeMass, 0.34) * (vy * 0.92 + vh * 0.28);
  const energy = clamp(momentumFactor / 8.2, 0.12, 1.0);
  const impulseRadius = clamp(safeRadius * 1.55 + energy * 0.34, 0.22, 0.78);
  const strength = -(0.78 + energy * 1.62);
  const foam = clamp(0.32 + energy * 0.68, 0.32, 1.0);

  return {
    impulse: {
      x: 0,
      z: 0,
      radius: impulseRadius,
      strength,
      foam,
    },
    energy,
  };
}

export function emitPlayerPlungeDisturbance(
  x: number,
  waterY: number,
  z: number,
  impactSpeed: number,
  waterDepth: number,
  waterKind: WaterBodyKind,
  onImpulse?: (impulse: WaterImpulse) => void,
  queue?: WaterDisturbanceQueue
): WaterSplashResult | null {
  if (waterDepth <= 0.02 || waterKind === 'none') return null;
  const speed = Math.max(0, impactSpeed);
  const energy = clamp((speed - 0.8) / 8.5, 0.24, 1.0);
  const radius = clamp(0.44 + energy * 0.38, 0.44, 0.82);
  const impulse: WaterImpulse = {
    x,
    z,
    radius,
    strength: -(1.25 + energy * 1.2),
    foam: clamp(0.62 + energy * 0.38, 0.62, 1.0),
  };
  onImpulse?.(impulse);
  queue?.push('player_plunge', x, waterY, z, radius, energy, waterKind, 0, 0);
  return { impulse, energy };
}

export interface SwimIdleSwayOffset {
  y: number;
  lateral: number;
  roll: number;
}

export function computeSwimIdleSway(phase: number, idleBlend: number): SwimIdleSwayOffset {
  const b = clamp(idleBlend, 0, 1);
  if (b <= 0.0001) {
    return { y: 0, lateral: 0, roll: 0 };
  }
  return {
    y: Math.sin(phase) * 0.068 * b,
    lateral: Math.sin(phase * 0.67 + 0.8) * 0.055 * b,
    roll: Math.sin(phase * 0.67 + 0.4) * 0.014 * b,
  };
}

export class PlayerWaterWaker {
  private strideAccum = 0;
  private strokeAccum = 0;
  private footSide: -1 | 1 = 1;
  private armSide: -1 | 1 = 1;
  private readonly obstacleScratch: WaterObstacle = {
    x: 0,
    z: 0,
    radius: 0.22,
    vx: 0,
    vz: 0,
    submerged: 1,
  };
  private readonly impulseScratch: WaterImpulse = {
    x: 0,
    z: 0,
    radius: 0.2,
    strength: 0,
    foam: 0,
  };

  reset(): void {
    this.strideAccum = 0;
    this.strokeAccum = 0;
    this.footSide = 1;
    this.armSide = 1;
  }

  step(
    input: PlayerWaterMotionInput,
    onImpulse?: (impulse: WaterImpulse) => void,
    queue?: WaterDisturbanceQueue
  ): WaterObstacle | null {
    if (
      input.onBoardwalk ||
      !input.inWater ||
      input.waterDepth <= 0.02 ||
      input.waterKind === 'none'
    ) {
      this.strideAccum = 0.78;
      this.strokeAccum = 0.72;
      return null;
    }

    const dt = clamp(input.dt, 0, 0.1);
    const fwdX = -Math.sin(input.yaw);
    const fwdZ = -Math.cos(input.yaw);
    const rightX = Math.cos(input.yaw);
    const rightZ = -Math.sin(input.yaw);

    if (input.isSwimming) {
      this.obstacleScratch.x = input.x;
      this.obstacleScratch.z = input.z;
      this.obstacleScratch.radius = 0.34;
      this.obstacleScratch.vx = input.vx;
      this.obstacleScratch.vz = input.vz;
      this.obstacleScratch.submerged = 1;

      const moving = input.speedMps > 0.22;
      const cadence = moving ? 1.35 + Math.min(1.1, input.speedMps * 0.36) : 0.95;
      this.strokeAccum += dt * cadence;

      if (this.strokeAccum >= 1) {
        this.strokeAccum -= Math.floor(this.strokeAccum);
        const side = this.armSide;
        this.armSide = side === 1 ? -1 : 1;

        const reachFwd = moving ? 0.54 : 0.36;
        const reachLat = side * 0.46;
        const px = input.x + fwdX * reachFwd + rightX * reachLat;
        const pz = input.z + fwdZ * reachFwd + rightZ * reachLat;
        const energy = moving ? clamp(0.38 + input.speedMps * 0.18, 0.38, 0.9) : 0.16;

        this.impulseScratch.x = px;
        this.impulseScratch.z = pz;
        this.impulseScratch.radius = moving ? 0.28 + energy * 0.18 : 0.25;
        this.impulseScratch.strength = moving ? -(0.65 + energy * 1.25) : -0.82;
        this.impulseScratch.foam = moving ? 0.36 + energy * 0.48 : 0.16;
        onImpulse?.(this.impulseScratch);
        queue?.push(
          'swim_stroke',
          px,
          input.waterY,
          pz,
          this.impulseScratch.radius,
          energy,
          input.waterKind,
          input.vx,
          input.vz
        );
      }

      this.strideAccum = 0;
      return this.obstacleScratch;
    }

    this.obstacleScratch.x = input.x;
    this.obstacleScratch.z = input.z;
    this.obstacleScratch.radius = 0.16;
    this.obstacleScratch.vx = input.vx;
    this.obstacleScratch.vz = input.vz;
    this.obstacleScratch.submerged = clamp(0.45 + input.waterDepth * 1.1, 0.45, 1);

    if (input.onGround && input.speedMps > 0.14) {
      const cadence = 1.45 + input.speedMps * 0.52;
      this.strideAccum += dt * cadence;

      if (this.strideAccum >= 1) {
        this.strideAccum -= Math.floor(this.strideAccum);
        const side = this.footSide;
        this.footSide = side === 1 ? -1 : 1;

        const px = input.x + fwdX * 0.34 + rightX * (side * 0.3);
        const pz = input.z + fwdZ * 0.34 + rightZ * (side * 0.3);
        const depthFactor = clamp(input.waterDepth / 0.4, 0.32, 1.0);
        const speedFactor = clamp(input.speedMps / 4.8, 0.28, 1.0);
        const energy = clamp(0.28 + depthFactor * speedFactor * 0.65, 0.28, 0.92);

        this.impulseScratch.x = px;
        this.impulseScratch.z = pz;
        this.impulseScratch.radius = 0.26 + energy * 0.16;
        this.impulseScratch.strength = -(0.85 + energy * 1.25);
        this.impulseScratch.foam = 0.32 + energy * 0.45;
        onImpulse?.(this.impulseScratch);
        queue?.push(
          'footstep',
          px,
          input.waterY,
          pz,
          this.impulseScratch.radius,
          energy,
          input.waterKind,
          input.vx,
          input.vz
        );
      }
    } else {
      this.strideAccum = Math.max(this.strideAccum, 0.78);
    }

    this.strokeAccum = 0;
    return this.obstacleScratch;
  }
}

export class StormWaterDripEmitter {
  private accum = 0;
  private rngState = 0x51a7b3d1;
  private readonly impulseScratch: WaterImpulse = {
    x: 0,
    z: 0,
    radius: 0.14,
    strength: -0.028,
    foam: 0.08,
  };

  private nextRand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 0x100000000;
  }

  reset(): void {
    this.accum = 0;
  }

  step(
    dt: number,
    centerX: number,
    centerZ: number,
    weather: string,
    sampleWater: (x: number, z: number) => WaterSurfaceSample,
    isSheltered: (x: number, y: number, z: number) => boolean,
    onImpulse?: (impulse: WaterImpulse) => void,
    queue?: WaterDisturbanceQueue
  ): number {
    const dropsPerSec = weather === 'storm' ? 9.5 : weather === 'rain' ? 3.2 : 0;
    if (dropsPerSec <= 0) {
      this.accum = 0;
      return 0;
    }

    this.accum = Math.min(2.5, this.accum + clamp(dt, 0, 0.1) * dropsPerSec);
    let emitted = 0;
    const maxPerFrame = 2;

    while (this.accum >= 1 && emitted < maxPerFrame) {
      this.accum -= 1;
      const angle = this.nextRand() * Math.PI * 2;
      const dist = 0.9 + Math.sqrt(this.nextRand()) * 6.4;
      const x = centerX + Math.cos(angle) * dist;
      const z = centerZ + Math.sin(angle) * dist;

      const water = sampleWater(x, z);
      if (!water.hasWater || water.depth <= 0.02 || water.kind === 'none') continue;
      if (isSheltered(x, water.waterY, z)) continue;

      const energy = weather === 'storm' ? 0.18 + this.nextRand() * 0.24 : 0.12 + this.nextRand() * 0.14;
      this.impulseScratch.x = x;
      this.impulseScratch.z = z;
      this.impulseScratch.radius = 0.13 + energy * 0.12;
      this.impulseScratch.strength = -(0.32 + energy * 0.52);
      this.impulseScratch.foam = weather === 'storm' ? 0.14 + energy * 0.16 : 0.08;
      onImpulse?.(this.impulseScratch);
      queue?.push('storm_drip', x, water.waterY, z, this.impulseScratch.radius, energy, water.kind, 0, 0);
      emitted++;
    }

    return emitted;
  }
}
