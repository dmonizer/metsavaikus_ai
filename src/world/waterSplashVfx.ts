import * as THREE from 'three';
import {
  ApplyForce,
  BatchedRenderer,
  Bezier,
  ColorOverLife,
  ConeEmitter,
  ConstantColor,
  ConstantValue,
  Gradient,
  IntervalValue,
  ParticleSystem,
  PiecewiseBezier,
  RenderMode,
  SizeOverLife,
  Vector3 as QuarksVector3,
  Vector4 as QuarksVector4,
} from 'three.quarks';
import type { QualityTier } from '../game/qualityGovernor';
import { getActiveBlueprint } from './terrainMath';
import type { WaterBodyKind, WaterDisturbanceEvent } from './waterInteraction';

export interface SplashBurstParams {
  dropletCount: number;
  mistCount: number;
  speedMin: number;
  speedMax: number;
  sizeMin: number;
  sizeMax: number;
  lifeMin: number;
  lifeMax: number;
  spreadRadius: number;
  coneAngle: number;
}

export interface SplashTint {
  r: number;
  g: number;
  b: number;
  alpha: number;
}

export interface SplashLightingInput {
  skyColor: { r: number; g: number; b: number };
  sunColor: { r: number; g: number; b: number };
  dayFactor: number;
}

export interface CascadePoint {
  x: number;
  y: number;
  z: number;
  slope: number;
}

interface PooledSplashSlot {
  system: ParticleSystem;
  shape: ConeEmitter;
  burstCount: ConstantValue;
  startSpeed: IntervalValue;
  startSize: IntervalValue;
  startLife: IntervalValue;
  startColor: ConstantColor;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function resolveSplashBudgetScale(
  tier: QualityTier,
  isSoftwareGl: boolean,
  explicitScale?: number
): number {
  if (isSoftwareGl || tier <= 0) return 0;
  if (typeof explicitScale === 'number' && Number.isFinite(explicitScale)) {
    return clamp(explicitScale, 0, 1.5);
  }
  if (tier === 1) return 0.4;
  if (tier === 2) return 0.7;
  if (tier === 3) return 1.0;
  return 1.25;
}

export function computeSplashBurstParams(
  event: Readonly<WaterDisturbanceEvent>,
  budgetScale: number
): SplashBurstParams {
  const scale = clamp(budgetScale, 0, 1.5);
  const energy = clamp(event.energy, 0, 1);

  if (scale <= 0.001) {
    return {
      dropletCount: 0,
      mistCount: 0,
      speedMin: 0,
      speedMax: 0,
      sizeMin: 0.02,
      sizeMax: 0.03,
      lifeMin: 0.1,
      lifeMax: 0.2,
      spreadRadius: 0.08,
      coneAngle: 0.5,
    };
  }

  switch (event.kind) {
    case 'prop_impact': {
      const droplets = Math.max(4, Math.round((8 + energy * 34) * scale));
      const mist = Math.max(1, Math.round((2 + energy * 10) * scale));
      return {
        dropletCount: droplets,
        mistCount: mist,
        speedMin: 1.4 + energy * 1.4,
        speedMax: 2.3 + energy * 3.1,
        sizeMin: 0.028 + energy * 0.018,
        sizeMax: 0.055 + energy * 0.048,
        lifeMin: 0.28 + energy * 0.16,
        lifeMax: 0.52 + energy * 0.34,
        spreadRadius: clamp(event.radius * 0.55, 0.08, 0.38),
        coneAngle: 0.42 + (1 - energy) * 0.22,
      };
    }
    case 'player_plunge': {
      const droplets = Math.max(8, Math.round((16 + energy * 28) * scale));
      const mist = Math.max(2, Math.round((5 + energy * 9) * scale));
      return {
        dropletCount: droplets,
        mistCount: mist,
        speedMin: 1.5 + energy * 1.2,
        speedMax: 2.5 + energy * 2.4,
        sizeMin: 0.032 + energy * 0.016,
        sizeMax: 0.068 + energy * 0.04,
        lifeMin: 0.32 + energy * 0.14,
        lifeMax: 0.58 + energy * 0.3,
        spreadRadius: clamp(event.radius * 0.65, 0.16, 0.48),
        coneAngle: 0.62,
      };
    }
    case 'swim_stroke': {
      if (energy < 0.22) {
        return {
          dropletCount: 0,
          mistCount: 0,
          speedMin: 0,
          speedMax: 0,
          sizeMin: 0.02,
          sizeMax: 0.03,
          lifeMin: 0.1,
          lifeMax: 0.2,
          spreadRadius: 0.12,
          coneAngle: 0.65,
        };
      }
      const droplets = Math.max(3, Math.round((6 + energy * 12) * scale));
      const mist = Math.max(1, Math.round((1 + energy * 4) * scale));
      return {
        dropletCount: droplets,
        mistCount: mist,
        speedMin: 0.75 + energy * 0.65,
        speedMax: 1.35 + energy * 1.25,
        sizeMin: 0.024 + energy * 0.01,
        sizeMax: 0.048 + energy * 0.022,
        lifeMin: 0.22 + energy * 0.1,
        lifeMax: 0.42 + energy * 0.2,
        spreadRadius: 0.14,
        coneAngle: 0.72,
      };
    }
    case 'footstep': {
      const droplets = Math.max(2, Math.round((4 + energy * 10) * scale));
      const mist = energy > 0.35 ? Math.max(1, Math.round((1 + energy * 3) * scale)) : 0;
      return {
        dropletCount: droplets,
        mistCount: mist,
        speedMin: 0.65 + energy * 0.55,
        speedMax: 1.15 + energy * 1.15,
        sizeMin: 0.02 + energy * 0.01,
        sizeMax: 0.042 + energy * 0.02,
        lifeMin: 0.18 + energy * 0.1,
        lifeMax: 0.34 + energy * 0.18,
        spreadRadius: 0.11,
        coneAngle: 0.78,
      };
    }
    case 'storm_drip': {
      const droplets = Math.max(1, Math.round((2 + energy * 2) * scale));
      return {
        dropletCount: droplets,
        mistCount: 0,
        speedMin: 0.45,
        speedMax: 0.95 + energy * 0.35,
        sizeMin: 0.014,
        sizeMax: 0.028,
        lifeMin: 0.12,
        lifeMax: 0.24,
        spreadRadius: 0.04,
        coneAngle: 0.55,
      };
    }
  }
}

export function computeSplashTint(
  lighting: SplashLightingInput,
  waterKind: WaterBodyKind
): SplashTint {
  const day = clamp(lighting.dayFactor, 0, 1);
  const ambientFloor = 0.14 + day * 0.48;
  const skyR = clamp(lighting.skyColor.r, 0, 1);
  const skyG = clamp(lighting.skyColor.g, 0, 1);
  const skyB = clamp(lighting.skyColor.b, 0, 1);
  const sunR = clamp(lighting.sunColor.r, 0, 1);
  const sunG = clamp(lighting.sunColor.g, 0, 1);
  const sunB = clamp(lighting.sunColor.b, 0, 1);

  let r = skyR * 0.52 + sunR * 0.48;
  let g = skyG * 0.52 + sunG * 0.48;
  let b = skyB * 0.52 + sunB * 0.48;

  if (waterKind === 'bog') {
    r = r * 0.88 + 0.07 * day;
    g = g * 0.82 + 0.05 * day;
    b = b * 0.72 + 0.02 * day;
  } else {
    r = r * 0.84 + 0.16 * day;
    g = g * 0.88 + 0.16 * day;
    b = b * 0.92 + 0.16 * day;
  }

  const maxBright = 0.24 + day * 0.72;
  const scale = Math.min(maxBright, ambientFloor + day * 0.42);
  const peak = Math.max(r, g, b, 0.001);
  const norm = peak > maxBright ? maxBright / peak : 1;

  return {
    r: clamp(r * norm * (0.45 + 0.55 * scale), 0.05, maxBright),
    g: clamp(g * norm * (0.45 + 0.55 * scale), 0.06, maxBright),
    b: clamp(b * norm * (0.45 + 0.55 * scale), 0.07, maxBright),
    alpha: 0.46 + day * 0.34,
  };
}

export function createRadialSoftTexture(size = 64, sharpness = 2.2): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.sqrt(dx * dx + dy * dy);
      const falloff = r >= 1 ? 0 : Math.pow(1 - r * r, sharpness);
      const highlight = r >= 0.45 ? 0 : Math.pow(1 - r / 0.45, 2) * 0.25;
      const lum = Math.min(255, Math.round((0.82 + highlight) * 255));
      const alpha = Math.min(255, Math.round(falloff * 255));
      const idx = (y * size + x) * 4;
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = lum;
      data[idx + 3] = alpha;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function collectStreamCascadePoints(minSlope = 0.055): CascadePoint[] {
  const bp = getActiveBlueprint();
  const points: CascadePoint[] = [];
  for (let si = 0; si < bp.streams.length; si++) {
    const stream = bp.streams[si];
    for (let pi = 0; pi < stream.points.length; pi += 2) {
      const pt = stream.points[pi];
      if (pt.slope >= minSlope && pt.depth > 0.03) {
        points.push({
          x: pt.x,
          y: pt.waterY + 0.04,
          z: pt.z,
          slope: pt.slope,
        });
      }
    }
  }
  return points;
}

export interface WaterSplashVfxOptions {
  initialTier: QualityTier;
  isSoftwareGl: boolean;
  cascadePoints?: readonly CascadePoint[];
}

export class WaterSplashVfxSystem {
  readonly group = new THREE.Group();
  private readonly batchRenderer: BatchedRenderer;
  private readonly dropletTexture: THREE.DataTexture;
  private readonly mistTexture: THREE.DataTexture;
  private readonly dropletMaterial: THREE.MeshBasicMaterial;
  private readonly mistMaterial: THREE.MeshBasicMaterial;
  private readonly dropletPool: PooledSplashSlot[] = [];
  private readonly mistPool: PooledSplashSlot[] = [];
  private readonly cascadeSlot: PooledSplashSlot;
  private readonly cascadePoints: readonly CascadePoint[];

  private dropletCursor = 0;
  private mistCursor = 0;
  private cascadeAccum = 0;
  private budgetScale: number;
  private disposed = false;
  private lastLighting: SplashLightingInput = {
    skyColor: { r: 0.72, g: 0.8, b: 0.88 },
    sunColor: { r: 1.0, g: 0.96, b: 0.88 },
    dayFactor: 1,
  };

  constructor(private readonly options: WaterSplashVfxOptions) {
    this.group.name = 'water_splash_vfx';
    this.budgetScale = resolveSplashBudgetScale(options.initialTier, options.isSoftwareGl);
    this.cascadePoints = options.cascadePoints ?? collectStreamCascadePoints();

    this.dropletTexture = createRadialSoftTexture(32, 2.8);
    this.mistTexture = createRadialSoftTexture(64, 1.5);

    this.dropletMaterial = new THREE.MeshBasicMaterial({
      map: this.dropletTexture,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true,
    });
    this.mistMaterial = new THREE.MeshBasicMaterial({
      map: this.mistTexture,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: true,
    });

    this.batchRenderer = new BatchedRenderer();
    this.batchRenderer.frustumCulled = false;
    this.group.add(this.batchRenderer);

    for (let i = 0; i < 12; i++) {
      this.dropletPool.push(this.createBurstSlot(this.dropletMaterial, -9.8, false));
    }
    for (let i = 0; i < 8; i++) {
      this.mistPool.push(this.createBurstSlot(this.mistMaterial, -1.6, true));
    }
    this.cascadeSlot = this.createBurstSlot(this.mistMaterial, -0.45, true);
  }

  private createBurstSlot(
    material: THREE.MeshBasicMaterial,
    gravityY: number,
    isMist: boolean
  ): PooledSplashSlot {
    const shape = new ConeEmitter({
      radius: 0.14,
      angle: 0.55,
      thickness: 0.7,
    });
    const burstCount = new ConstantValue(0);
    const startSpeed = new IntervalValue(1.0, 2.2);
    const startSize = new IntervalValue(isMist ? 0.12 : 0.025, isMist ? 0.24 : 0.055);
    const startLife = new IntervalValue(0.25, 0.55);
    const startColor = new ConstantColor(new QuarksVector4(0.85, 0.9, 0.94, isMist ? 0.34 : 0.78));

    const sizeCurve = isMist
      ? new PiecewiseBezier([[new Bezier(0.6, 1.05, 1.45, 1.8), 0]])
      : new PiecewiseBezier([[new Bezier(1.0, 0.95, 0.75, 0.2), 0]]);
    const alphaFade = new Gradient(
      [
        [new QuarksVector3(1, 1, 1), 0],
        [new QuarksVector3(1, 1, 1), 1],
      ],
      [
        [1, 0],
        [0, 1],
      ]
    );

    const system = new ParticleSystem({
      duration: 1.4,
      looping: false,
      autoDestroy: false,
      worldSpace: true,
      shape,
      startLife,
      startSpeed,
      startSize,
      startColor,
      emissionOverTime: new ConstantValue(0),
      emissionBursts: [
        {
          time: 0,
          count: burstCount,
          cycle: 1,
          interval: 0.01,
          probability: 1,
        },
      ],
      behaviors: [
        new ApplyForce(new QuarksVector3(0, gravityY, 0), new ConstantValue(1)),
        new SizeOverLife(sizeCurve),
        new ColorOverLife(alphaFade),
      ],
      material,
      renderMode: RenderMode.BillBoard,
      renderOrder: 6,
    });

    system.emitter.rotation.x = -Math.PI / 2;
    system.pause();
    this.group.add(system.emitter);
    this.batchRenderer.addSystem(system);

    return {
      system,
      shape,
      burstCount,
      startSpeed,
      startSize,
      startLife,
      startColor,
    };
  }

  get activeBudgetScale(): number {
    return this.budgetScale;
  }

  get activeParticleCount(): number {
    let total = this.cascadeSlot.system.particleNum;
    for (let i = 0; i < this.dropletPool.length; i++) {
      total += this.dropletPool[i].system.particleNum;
    }
    for (let i = 0; i < this.mistPool.length; i++) {
      total += this.mistPool[i].system.particleNum;
    }
    return total;
  }

  setQualityTier(tier: QualityTier, explicitScale?: number): void {
    this.budgetScale = resolveSplashBudgetScale(tier, this.options.isSoftwareGl, explicitScale);
  }

  setLighting(lighting: SplashLightingInput): void {
    this.lastLighting = lighting;
  }

  emitSplash(event: Readonly<WaterDisturbanceEvent>): boolean {
    if (this.disposed || this.budgetScale <= 0.001) return false;
    const params = computeSplashBurstParams(event, this.budgetScale);
    if (params.dropletCount <= 0 && params.mistCount <= 0) return false;

    const tint = computeSplashTint(this.lastLighting, event.waterKind);

    if (params.dropletCount > 0) {
      const slot = this.dropletPool[this.dropletCursor];
      this.dropletCursor = (this.dropletCursor + 1) % this.dropletPool.length;
      slot.shape.radius = params.spreadRadius;
      slot.shape.angle = params.coneAngle;
      slot.burstCount.value = params.dropletCount;
      slot.startSpeed.a = params.speedMin;
      slot.startSpeed.b = params.speedMax;
      slot.startSize.a = params.sizeMin;
      slot.startSize.b = params.sizeMax;
      slot.startLife.a = params.lifeMin;
      slot.startLife.b = params.lifeMax;
      slot.startColor.color.set(tint.r, tint.g, tint.b, tint.alpha);
      slot.system.emitter.position.set(event.x, event.y + 0.03, event.z);
      slot.system.emitter.updateMatrixWorld(true);
      slot.system.restart();
    }

    if (params.mistCount > 0) {
      const slot = this.mistPool[this.mistCursor];
      this.mistCursor = (this.mistCursor + 1) % this.mistPool.length;
      slot.shape.radius = params.spreadRadius * 1.15;
      slot.shape.angle = Math.min(1.05, params.coneAngle + 0.2);
      slot.burstCount.value = params.mistCount;
      slot.startSpeed.a = params.speedMin * 0.35;
      slot.startSpeed.b = params.speedMax * 0.48;
      slot.startSize.a = 0.11 + event.energy * 0.08;
      slot.startSize.b = 0.22 + event.energy * 0.16;
      slot.startLife.a = params.lifeMin * 1.1;
      slot.startLife.b = params.lifeMax * 1.35;
      slot.startColor.color.set(tint.r, tint.g, tint.b, tint.alpha * 0.42);
      slot.system.emitter.position.set(event.x, event.y + 0.06, event.z);
      slot.system.emitter.updateMatrixWorld(true);
      slot.system.restart();
    }

    return true;
  }

  update(dt: number, cameraX: number, cameraZ: number): void {
    if (this.disposed) return;
    const safeDt = clamp(dt, 0, 0.08);
    if (safeDt <= 0) return;

    if (this.budgetScale > 0.001 && this.cascadePoints.length > 0) {
      this.cascadeAccum += safeDt * (3.2 * Math.min(1, this.budgetScale));
      if (this.cascadeAccum >= 1) {
        this.cascadeAccum -= 1;
        let nearest: CascadePoint | null = null;
        let nearestDistSq = 14 * 14;
        for (let i = 0; i < this.cascadePoints.length; i++) {
          const pt = this.cascadePoints[i];
          const dx = pt.x - cameraX;
          const dz = pt.z - cameraZ;
          const dSq = dx * dx + dz * dz;
          if (dSq < nearestDistSq) {
            nearestDistSq = dSq;
            nearest = pt;
          }
        }
        if (nearest) {
          const tint = computeSplashTint(this.lastLighting, 'stream');
          const intensity = clamp((nearest.slope - 0.05) * 8, 0.25, 1);
          this.cascadeSlot.shape.radius = 0.22;
          this.cascadeSlot.shape.angle = 0.95;
          this.cascadeSlot.burstCount.value = Math.max(1, Math.round(2 * intensity * this.budgetScale));
          this.cascadeSlot.startSpeed.a = 0.22;
          this.cascadeSlot.startSpeed.b = 0.55 + intensity * 0.35;
          this.cascadeSlot.startSize.a = 0.14;
          this.cascadeSlot.startSize.b = 0.28;
          this.cascadeSlot.startLife.a = 0.55;
          this.cascadeSlot.startLife.b = 1.05;
          this.cascadeSlot.startColor.color.set(tint.r, tint.g, tint.b, tint.alpha * 0.26);
          this.cascadeSlot.system.emitter.position.set(nearest.x, nearest.y, nearest.z);
          this.cascadeSlot.system.emitter.updateMatrixWorld(true);
          this.cascadeSlot.system.restart();
        }
      }
    }

    this.batchRenderer.update(safeDt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    const allSlots = [...this.dropletPool, ...this.mistPool, this.cascadeSlot];
    for (let i = 0; i < allSlots.length; i++) {
      const slot = allSlots[i];
      this.batchRenderer.deleteSystem(slot.system);
      slot.system.dispose();
      slot.system.emitter.removeFromParent();
    }
    for (let i = 0; i < this.batchRenderer.batches.length; i++) {
      const batch = this.batchRenderer.batches[i];
      batch.dispose();
      batch.geometry?.dispose();
      if (Array.isArray(batch.material)) {
        for (const m of batch.material) m.dispose();
      } else {
        batch.material?.dispose();
      }
    }
    this.batchRenderer.batches.length = 0;
    this.batchRenderer.removeFromParent();
    this.dropletMaterial.dispose();
    this.mistMaterial.dispose();
    this.dropletTexture.dispose();
    this.mistTexture.dispose();
    this.group.removeFromParent();
  }
}

export function createWaterSplashVfx(options: WaterSplashVfxOptions): WaterSplashVfxSystem {
  return new WaterSplashVfxSystem(options);
}
