import * as THREE from 'three';
import { t } from '../i18n/i18n';
import type { InteractiveEntry, RegisterInteractiveFn } from './props/propTypes';
import { extractGeometryVertices } from './rigidBodyWorld/shapeFactory';
import { getWaterSurfaceAt, WORLD_HALF, WORLD_SIZE } from './terrainMath';
import type { StreamObstacleRegistry } from './waterFlow';
import type { WaterObstacle } from './waterSimulationMath';
import type { WorldResources } from './worldResources';

export const STREAM_BOULDER_CARRY_MAX_RADIUS = 0.22;
export const STREAM_BOULDER_KICK_MAX_RADIUS = 0.32;

export type StreamBoulderMobility = 'carry_kick' | 'heavy_kick' | 'immovable';

export interface StreamBoulderInstanceSpec {
  instanceIndex: number;
  obstacleId: number | null;
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  r: number;
  g: number;
  b: number;
  radius: number;
  mobility: StreamBoulderMobility;
}

export interface StreamBoulderHoverTarget {
  instanceIndex: number;
  mobility: 'carry_kick' | 'heavy_kick';
  radius: number;
  distance: number;
  x: number;
  y: number;
  z: number;
}

export function classifyStreamBoulderMobility(radius: number): StreamBoulderMobility {
  if (!Number.isFinite(radius) || radius <= 0.04) return 'immovable';
  if (radius <= STREAM_BOULDER_CARRY_MAX_RADIUS) return 'carry_kick';
  if (radius <= STREAM_BOULDER_KICK_MAX_RADIUS) return 'heavy_kick';
  return 'immovable';
}

const CELL_SIZE = 16;
const GRID_DIM = Math.ceil(WORLD_SIZE / CELL_SIZE);
const _zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

function toCell(v: number): number {
  const idx = Math.floor((v + WORLD_HALF) / CELL_SIZE);
  return idx < 0 ? 0 : idx >= GRID_DIM ? GRID_DIM - 1 : idx;
}

export interface StreamBoulderPromoterDeps {
  boulderBatch: THREE.InstancedMesh | null;
  boulderGeometry: THREE.BufferGeometry | null;
  boulderMaterial: THREE.Material | null;
  specs: readonly StreamBoulderInstanceSpec[];
  obstacles: StreamObstacleRegistry;
  resources: WorldResources;
  registerInteractive: RegisterInteractiveFn;
  shadows: boolean;
}

export class StreamBoulderPromoter {
  private readonly specByIndex = new Map<number, StreamBoulderInstanceSpec>();
  private readonly buckets = new Map<number, StreamBoulderInstanceSpec[]>();
  private readonly colliderBuckets = new Map<number, StreamBoulderInstanceSpec[]>();
  private readonly promoted = new Map<number, InteractiveEntry>();

  constructor(private readonly deps: StreamBoulderPromoterDeps) {
    for (let i = 0; i < deps.specs.length; i++) {
      const s = deps.specs[i];
      const key = toCell(s.pz) * GRID_DIM + toCell(s.px);
      let colBucket = this.colliderBuckets.get(key);
      if (!colBucket) {
        colBucket = [];
        this.colliderBuckets.set(key, colBucket);
      }
      colBucket.push(s);

      if (s.mobility === 'immovable') continue;
      this.specByIndex.set(s.instanceIndex, s);
      let bucket = this.buckets.get(key);
      if (!bucket) {
        bucket = [];
        this.buckets.set(key, bucket);
      }
      bucket.push(s);
    }
  }

  queryNearbyUnpromoted(
    x: number,
    z: number,
    searchRadius: number,
    out: StreamBoulderInstanceSpec[]
  ): number {
    out.length = 0;
    if (!this.deps.boulderBatch || this.colliderBuckets.size === 0) return 0;
    const pad = searchRadius + 0.6;
    const cMinX = toCell(x - pad);
    const cMaxX = toCell(x + pad);
    const cMinZ = toCell(z - pad);
    const cMaxZ = toCell(z + pad);

    for (let cz = cMinZ; cz <= cMaxZ; cz++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        const bucket = this.colliderBuckets.get(cz * GRID_DIM + cx);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i];
          if (this.promoted.has(s.instanceIndex)) continue;
          const reach = searchRadius + s.radius;
          const dx = s.px - x;
          const dz = s.pz - z;
          if (dx * dx + dz * dz <= reach * reach) {
            out.push(s);
          }
        }
      }
    }
    return out.length;
  }

  get movableCount(): number {
    return this.specByIndex.size;
  }

  get promotedCount(): number {
    return this.promoted.size;
  }

  isPromoted(instanceIndex: number): boolean {
    return this.promoted.has(instanceIndex);
  }

  findTarget(
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    maxDist = 4.2,
    isObstructed?: (hitDist: number) => boolean
  ): StreamBoulderHoverTarget | null {
    if (!this.deps.boulderBatch || this.specByIndex.size === 0) return null;

    const minX = Math.min(rayOrigin.x, rayOrigin.x + rayDir.x * maxDist) - 0.6;
    const maxX = Math.max(rayOrigin.x, rayOrigin.x + rayDir.x * maxDist) + 0.6;
    const minZ = Math.min(rayOrigin.z, rayOrigin.z + rayDir.z * maxDist) - 0.6;
    const maxZ = Math.max(rayOrigin.z, rayOrigin.z + rayDir.z * maxDist) + 0.6;

    const cMinX = toCell(minX);
    const cMaxX = toCell(maxX);
    const cMinZ = toCell(minZ);
    const cMaxZ = toCell(maxZ);

    let best: StreamBoulderHoverTarget | null = null;
    let bestT = maxDist;

    for (let cz = cMinZ; cz <= cMaxZ; cz++) {
      for (let cx = cMinX; cx <= cMaxX; cx++) {
        const bucket = this.buckets.get(cz * GRID_DIM + cx);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const s = bucket[i];
          if (this.promoted.has(s.instanceIndex)) continue;
          if (s.mobility === 'immovable') continue;

          const ocX = s.px - rayOrigin.x;
          const ocY = s.py - rayOrigin.y;
          const ocZ = s.pz - rayOrigin.z;
          const proj = ocX * rayDir.x + ocY * rayDir.y + ocZ * rayDir.z;
          if (proj < 0 || proj > bestT + s.radius) continue;

          const dSq = ocX * ocX + ocY * ocY + ocZ * ocZ - proj * proj;
          const hitR = s.radius * 1.18 + 0.04;
          if (dSq > hitR * hitR) continue;

          const tHit = Math.max(0.05, proj - Math.sqrt(Math.max(0, hitR * hitR - dSq)));
          if (tHit >= bestT) continue;
          if (isObstructed && isObstructed(tHit)) continue;

          bestT = tHit;
          best = {
            instanceIndex: s.instanceIndex,
            mobility: s.mobility,
            radius: s.radius,
            distance: tHit,
            x: s.px,
            y: s.py,
            z: s.pz,
          };
        }
      }
    }

    return best;
  }

  promote(instanceIndex: number): InteractiveEntry | null {
    const existing = this.promoted.get(instanceIndex);
    if (existing) return existing;

    const spec = this.specByIndex.get(instanceIndex);
    if (!spec || spec.mobility === 'immovable') return null;

    const { boulderBatch, boulderGeometry, boulderMaterial, obstacles, resources, registerInteractive, shadows } =
      this.deps;
    if (!boulderBatch || !boulderGeometry || !boulderMaterial) return null;

    boulderBatch.setMatrixAt(instanceIndex, _zeroMatrix);
    boulderBatch.instanceMatrix.needsUpdate = true;

    if (spec.obstacleId !== null) {
      obstacles.setActive(spec.obstacleId, false);
    }

    const mesh = new THREE.Mesh(boulderGeometry, boulderMaterial);
    mesh.position.set(spec.px, spec.py, spec.pz);
    mesh.rotation.set(spec.rx, spec.ry, spec.rz);
    mesh.scale.set(spec.sx, spec.sy, spec.sz);
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;

    const isCarryable = spec.mobility === 'carry_kick';
    const mass = isCarryable
      ? 1.6 + spec.radius * 9.0
      : 5.5 + (spec.radius - STREAM_BOULDER_CARRY_MAX_RADIUS) * 45.0;

    mesh.userData.debugLayer = 'props';
    mesh.userData.debugName = isCarryable ? 'Stream Cobble (Promoted)' : 'Mossy Stream Boulder (Promoted)';

    resources.addComposite(mesh, { dispose: () => {} });

    const entry = registerInteractive(mesh, {
      name: isCarryable ? t('prop.streamCobbleName') : t('prop.streamBoulderName'),
      desc: isCarryable ? t('prop.streamCobbleDesc') : t('prop.streamBoulderDesc'),
      getName: () => (isCarryable ? t('prop.streamCobbleName') : t('prop.streamBoulderName')),
      getDesc: () => (isCarryable ? t('prop.streamCobbleDesc') : t('prop.streamBoulderDesc')),
      carryable: isCarryable,
      kickable: true,
      mass,
      radius: spec.radius,
      onGroundYOffset: spec.sy * 0.48,
      isDynamic: true,
      materialType: 'stone',
      rigidBodySpec: {
        shape: {
          kind: 'convexHull',
          vertices: extractGeometryVertices(boulderGeometry, spec.sx, spec.sy, spec.sz),
          fallbackRadius: spec.radius,
        },
        restitution: 0.22,
        friction: 0.8,
        linearDamping: 0.08,
        angularDamping: 0.28,
        groundLinearDamping: 1.8,
        groundAngularDamping: 3.8,
        ccdEnabled: isCarryable,
      },
    });

    this.promoted.set(instanceIndex, entry);
    return entry;
  }
}

export function collectDynamicWaterObstacles(
  dynamicObjects: readonly InteractiveEntry[],
  carrying: InteractiveEntry | null,
  originX: number,
  originZ: number,
  span: number,
  out: WaterObstacle[]
): number {
  const pad = 1.0;
  const minX = originX - pad;
  const maxX = originX + span + pad;
  const minZ = originZ - pad;
  const maxZ = originZ + span + pad;
  let added = 0;

  for (let i = 0; i < dynamicObjects.length; i++) {
    const obj = dynamicObjects[i];
    if (obj === carrying || obj.gathered || !obj.mesh.visible) continue;
    const pos = obj.mesh.position;
    if (pos.x < minX || pos.x > maxX || pos.z < minZ || pos.z > maxZ) continue;

    const water = getWaterSurfaceAt(pos.x, pos.z);
    if (!water.hasWater) continue;
    if (pos.y - obj.radius > water.waterY + 0.08) continue;
    if (pos.y + obj.radius < water.waterY - 0.16) continue;

    out.push({
      x: pos.x,
      z: pos.z,
      radius: Math.max(0.10, obj.radius),
      vx: obj.vel.x,
      vz: obj.vel.z,
      submerged: 1.0,
    });
    added++;
  }

  return added;
}
