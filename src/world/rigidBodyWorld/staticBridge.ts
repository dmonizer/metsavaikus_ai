import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { SurfaceMaterial } from '../../soundscape/types';
import { isPointOnBoardwalkZone, type BoardwalkZone, type CampfireEntry, type CircleCollider } from '../props/propTypes';
import type { Footprint, ShelterGeometry } from '../shelterGeometry';
import type { BoxCollider } from '../spatialPhysics';
import type { StreamBoulderInstanceSpec } from '../streamBoulderPromotion';
import { resolveSurfaceMaterial } from '../surfaceMaterial';
import { distToRoadDetail, getActiveBlueprint, getSwampFactor, getTerrainHeight, isInBogBasin } from '../terrainMath';
import { createCampfirePitColliders } from './campfirePitColliders';
import { computeStreamBedFloorY } from '../waterInteraction';
import type { RapierModule } from './rapierLoader';
import type { VegetationColliderQuery } from './types';

const TERRAIN_TILE_SIZE = 16;
const TERRAIN_SUBDIVS = 8;
const STREAM_TERRAIN_SUBDIVS = 24;
const TERRAIN_TILE_TTL = 180;
const DYNAMIC_STATIC_TTL = 90;

function tileOverlapsStream(minX: number, maxX: number, minZ: number, maxZ: number): boolean {
  const streams = getActiveBlueprint().streams;
  for (let i = 0; i < streams.length; i++) {
    const s = streams[i];
    if (s.maxX >= minX - 2 && s.minX <= maxX + 2 && s.maxZ >= minZ - 2 && s.minZ <= maxZ + 2) {
      return true;
    }
  }
  return false;
}

const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _basisZ = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);

export type StaticColliderMaterial = 'wood' | 'stone' | 'ground';
export type RollingSurfaceKind = 'road_or_floor' | 'trail' | 'mud' | 'grass_or_forest';

export interface StaticBridgeDeps {
  rapier: RapierModule;
  world: RAPIER.World;
  boxColliders: BoxCollider[];
  circleColliders: CircleCollider[];
  boardwalkZones: BoardwalkZone[];
  shelters: ShelterGeometry;
  campfires: readonly CampfireEntry[];
  queryNearbyStreamBoulders: (
    x: number,
    z: number,
    searchRadius: number,
    out: StreamBoulderInstanceSpec[]
  ) => number;
}

interface BoxEntry {
  collider: RAPIER.Collider;
  active: boolean;
}

interface StreamedTileEntry {
  collider: RAPIER.Collider;
  lastUsedStep: number;
}

interface StreamedCircleEntry {
  collider: RAPIER.Collider;
  lastUsedStep: number;
}

interface StreamedBoulderEntry {
  collider: RAPIER.Collider;
  spec: StreamBoulderInstanceSpec;
  lastUsedStep: number;
}

export class StaticColliderBridge {
  private readonly boxMap = new Map<BoxCollider, BoxEntry>();
  private readonly circleMap = new Map<CircleCollider, RAPIER.Collider>();
  private readonly floorMap = new Map<Footprint, RAPIER.Collider>();
  private readonly boardwalkMap = new Map<BoardwalkZone, RAPIER.Collider>();
  private readonly campfireMap = new Map<CampfireEntry, RAPIER.Collider[]>();
  private readonly terrainTiles = new Map<string, StreamedTileEntry>();
  private readonly vegColliders = new Map<string, StreamedCircleEntry>();
  private readonly streamBoulders = new Map<number, StreamedBoulderEntry>();
  private readonly colliderMaterials = new Map<number, StaticColliderMaterial>();
  private readonly boulderByColliderHandle = new Map<number, StreamBoulderInstanceSpec>();
  private readonly scratchVeg: CircleCollider[] = [];
  private readonly scratchBoulders: StreamBoulderInstanceSpec[] = [];
  private stepCounter = 0;

  constructor(private readonly deps: StaticBridgeDeps) {
    this.syncWorldStructures();
  }

  getColliderMaterial(handle: number): StaticColliderMaterial | undefined {
    return this.colliderMaterials.get(handle);
  }

  resolveSurfaceMaterialAt(x: number, y: number, z: number, radius: number): SurfaceMaterial {
    const { boardwalkZones, shelters } = this.deps;
    let onBoardwalk = false;
    for (let i = 0; i < boardwalkZones.length; i++) {
      const zone = boardwalkZones[i];
      if (isPointOnBoardwalkZone(zone, x, z) && y - radius <= zone.y + 0.25) {
        onBoardwalk = true;
        break;
      }
    }
    const floorY = shelters.floorHeight(x, z, -9999);
    const onFloor = floorY > -9000 && y - radius <= floorY + 0.25;
    const terrainY = getTerrainHeight(x, z);
    const onGroundLevel = y - radius <= terrainY + 0.35;
    const road = distToRoadDetail(x, z);
    const swampWading = onGroundLevel && (isInBogBasin(x, z) || getSwampFactor(x, z) > 0.45);
    return resolveSurfaceMaterial({
      onBoardwalk,
      inWater: false,
      structure: onFloor || !onGroundLevel
        ? { id: 'shelter', quality: 'intact', floorMaterial: 'wooden_floor' }
        : null,
      swampWading,
      road,
      biomeId: 'forest',
    });
  }

  resolveSurfaceKind(x: number, y: number, z: number, radius: number): RollingSurfaceKind {
    const material = this.resolveSurfaceMaterialAt(x, y, z, radius);
    if (material === 'wooden_boardwalk' || material === 'wooden_floor' || material === 'gravel') {
      return 'road_or_floor';
    }
    if (material === 'mud') return 'mud';
    const road = distToRoadDetail(x, z);
    if (road.dist < 3.3 && road.isTrail) return 'trail';
    return 'grass_or_forest';
  }

  getStreamBoulderByHandle(handle: number): StreamBoulderInstanceSpec | undefined {
    return this.boulderByColliderHandle.get(handle);
  }

  removeStreamBoulderCollider(instanceIndex: number): void {
    const entry = this.streamBoulders.get(instanceIndex);
    if (!entry) return;
    const handle = entry.collider.handle;
    this.boulderByColliderHandle.delete(handle);
    this.colliderMaterials.delete(handle);
    this.deps.world.removeCollider(entry.collider, true);
    this.streamBoulders.delete(instanceIndex);
  }

  syncWorldStructures(): void {
    this.syncBoxes();
    this.syncCircles();
    this.syncShelterFloors();
    this.syncBoardwalks();
    this.syncCampfirePits();
  }

  streamAroundPoints(
    points: ReadonlyArray<{ x: number; z: number; radius: number }>,
    vegetation?: VegetationColliderQuery | null
  ): void {
    this.stepCounter++;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      this.ensureTerrainAround(p.x, p.z, Math.max(2.5, p.radius + 2.5));
      if (vegetation) {
        this.ensureVegetationAround(p.x, p.z, vegetation);
      }
      this.ensureStreamBouldersAround(p.x, p.z, Math.max(1.2, p.radius + 1.2));
    }
    this.evictStaleStreamedColliders();
  }

  private syncBoxes(): void {
    const { rapier, world, boxColliders } = this.deps;
    const activeSet = new Set<BoxCollider>(boxColliders);
    for (const [box, entry] of this.boxMap) {
      if (!activeSet.has(box)) {
        this.colliderMaterials.delete(entry.collider.handle);
        world.removeCollider(entry.collider, true);
        this.boxMap.delete(box);
      }
    }

    for (let i = 0; i < boxColliders.length; i++) {
      const box = boxColliders[i];
      const existing = this.boxMap.get(box);
      if (existing) {
        if (existing.active !== box.active) {
          existing.active = box.active;
          existing.collider.setEnabled(box.active);
        }
        continue;
      }

      let desc: RAPIER.ColliderDesc;
      if (box.obb) {
        const o = box.obb;
        const m = o.invBasis;
        _basisX.set(m[0], m[1], m[2]).normalize();
        _basisY.set(m[3], m[4], m[5]).normalize();
        _basisZ.set(m[6], m[7], m[8]).normalize();
        _rotMat.makeBasis(_basisX, _basisY, _basisZ);
        _quat.setFromRotationMatrix(_rotMat);
        desc = rapier.ColliderDesc.cuboid(
          Math.max(0.02, o.halfW),
          Math.max(0.02, o.halfH),
          Math.max(0.02, o.halfD)
        )
          .setTranslation(o.cx, o.cy, o.cz)
          .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
      } else if (box.frame) {
        const f = box.frame;
        _quat.setFromAxisAngle(_yAxis, f.yaw);
        desc = rapier.ColliderDesc.cuboid(
          Math.max(0.02, f.halfW),
          Math.max(0.02, box.heightAboveGround * 0.5),
          Math.max(0.02, f.halfD)
        )
          .setTranslation(f.x, box.groundY + box.heightAboveGround * 0.5, f.z)
          .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
      } else {
        const hx = Math.max(0.02, (box.maxX - box.minX) * 0.5);
        const hy = Math.max(0.02, box.heightAboveGround * 0.5);
        const hz = Math.max(0.02, (box.maxZ - box.minZ) * 0.5);
        desc = rapier.ColliderDesc.cuboid(hx, hy, hz).setTranslation(
          (box.minX + box.maxX) * 0.5,
          box.groundY + hy,
          (box.minZ + box.maxZ) * 0.5
        );
      }

      desc.setFriction(0.75).setRestitution(0.15).setEnabled(box.active);
      const collider = world.createCollider(desc);
      this.colliderMaterials.set(collider.handle, 'wood');
      this.boxMap.set(box, { collider, active: box.active });
    }
  }

  private syncCircles(): void {
    const { rapier, world, circleColliders } = this.deps;
    for (let i = 0; i < circleColliders.length; i++) {
      const c = circleColliders[i];
      if (this.circleMap.has(c)) continue;
      const baseY = getTerrainHeight(c.x, c.z);
      const halfHeight = 6.0;
      const desc = rapier.ColliderDesc.cylinder(halfHeight, Math.max(0.05, c.r))
        .setTranslation(c.x, baseY + halfHeight - 0.5, c.z)
        .setFriction(0.7)
        .setRestitution(0.2);
      const collider = world.createCollider(desc);
      this.colliderMaterials.set(collider.handle, 'stone');
      this.circleMap.set(c, collider);
    }
  }

  private syncShelterFloors(): void {
    const { rapier, world, shelters } = this.deps;
    const footprints = shelters.footprints;
    const activeSet = new Set<Footprint>(footprints);
    for (const [fp, col] of this.floorMap) {
      if (!activeSet.has(fp)) {
        this.colliderMaterials.delete(col.handle);
        world.removeCollider(col, true);
        this.floorMap.delete(fp);
      }
    }

    const halfThick = 0.12;
    for (let i = 0; i < footprints.length; i++) {
      const fp = footprints[i];
      if (fp.clearingOnly || fp.roofOnly || this.floorMap.has(fp)) continue;
      let desc: RAPIER.ColliderDesc;
      if (fp.shape === 'circle') {
        desc = rapier.ColliderDesc.cylinder(halfThick, Math.max(0.1, fp.halfW)).setTranslation(
          fp.x,
          fp.floorY - halfThick,
          fp.z
        );
      } else {
        _quat.setFromAxisAngle(_yAxis, fp.yaw);
        desc = rapier.ColliderDesc.cuboid(
          Math.max(0.1, fp.halfW),
          halfThick,
          Math.max(0.1, fp.halfD)
        )
          .setTranslation(fp.x, fp.floorY - halfThick, fp.z)
          .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
      }
      desc.setFriction(0.75).setRestitution(0.18);
      const collider = world.createCollider(desc);
      this.colliderMaterials.set(collider.handle, 'wood');
      this.floorMap.set(fp, collider);
    }
  }

  private syncBoardwalks(): void {
    const { rapier, world, boardwalkZones } = this.deps;
    const halfThick = 0.06;
    for (let i = 0; i < boardwalkZones.length; i++) {
      const zone = boardwalkZones[i];
      if (this.boardwalkMap.has(zone)) continue;
      let desc: RAPIER.ColliderDesc;
      if (
        zone.cx !== undefined &&
        zone.cz !== undefined &&
        zone.cosYaw !== undefined &&
        zone.sinYaw !== undefined &&
        zone.halfW !== undefined &&
        zone.halfL !== undefined
      ) {
        const yaw = Math.atan2(zone.sinYaw, zone.cosYaw);
        _quat.setFromAxisAngle(_yAxis, yaw);
        desc = rapier.ColliderDesc.cuboid(
          Math.max(0.1, zone.halfW),
          halfThick,
          Math.max(0.1, zone.halfL)
        )
          .setTranslation(zone.cx, zone.y - halfThick, zone.cz)
          .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });
      } else {
        desc = rapier.ColliderDesc.cuboid(
          Math.max(0.1, (zone.maxX - zone.minX) * 0.5),
          halfThick,
          Math.max(0.1, (zone.maxZ - zone.minZ) * 0.5)
        ).setTranslation(
          (zone.minX + zone.maxX) * 0.5,
          zone.y - halfThick,
          (zone.minZ + zone.maxZ) * 0.5
        );
      }
      desc.setFriction(0.76).setRestitution(0.18);
      const collider = world.createCollider(desc);
      this.colliderMaterials.set(collider.handle, 'wood');
      this.boardwalkMap.set(zone, collider);
    }
  }

  private syncCampfirePits(): void {
    const { rapier, world, campfires } = this.deps;
    for (let i = 0; i < campfires.length; i++) {
      const cf = campfires[i];
      if (this.campfireMap.has(cf)) continue;
      const colliders = createCampfirePitColliders(rapier, world, cf, (handle, mat) => {
        this.colliderMaterials.set(handle, mat);
      });
      this.campfireMap.set(cf, colliders);
    }
  }

  private ensureTerrainAround(x: number, z: number, radius: number): void {
    const minTx = Math.floor((x - radius) / TERRAIN_TILE_SIZE);
    const maxTx = Math.floor((x + radius) / TERRAIN_TILE_SIZE);
    const minTz = Math.floor((z - radius) / TERRAIN_TILE_SIZE);
    const maxTz = Math.floor((z + radius) / TERRAIN_TILE_SIZE);

    for (let tz = minTz; tz <= maxTz; tz++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const key = `${tx}_${tz}`;
        const existing = this.terrainTiles.get(key);
        if (existing) {
          existing.lastUsedStep = this.stepCounter;
          continue;
        }
        const cx = (tx + 0.5) * TERRAIN_TILE_SIZE;
        const cz = (tz + 0.5) * TERRAIN_TILE_SIZE;
        const startX = cx - TERRAIN_TILE_SIZE * 0.5;
        const startZ = cz - TERRAIN_TILE_SIZE * 0.5;
        const subdivs = tileOverlapsStream(
          startX,
          startX + TERRAIN_TILE_SIZE,
          startZ,
          startZ + TERRAIN_TILE_SIZE
        )
          ? STREAM_TERRAIN_SUBDIVS
          : TERRAIN_SUBDIVS;
        const gridVerts = subdivs + 1;
        const step = TERRAIN_TILE_SIZE / subdivs;
        const heights = new Float32Array(gridVerts * gridVerts);
        for (let col = 0; col <= subdivs; col++) {
          const sx = startX + col * step;
          for (let row = 0; row <= subdivs; row++) {
            const sz = startZ + row * step;
            heights[col * gridVerts + row] = computeStreamBedFloorY(
              sx,
              sz,
              getTerrainHeight(sx, sz)
            );
          }
        }
        const desc = this.deps.rapier.ColliderDesc.heightfield(
          subdivs,
          subdivs,
          heights,
          { x: TERRAIN_TILE_SIZE, y: 1, z: TERRAIN_TILE_SIZE }
        )
          .setTranslation(cx, 0, cz)
          .setFriction(0.82)
          .setRestitution(0.14);
        const collider = this.deps.world.createCollider(desc);
        this.colliderMaterials.set(collider.handle, 'ground');
        this.terrainTiles.set(key, { collider, lastUsedStep: this.stepCounter });
      }
    }
  }

  private ensureVegetationAround(
    x: number,
    z: number,
    vegetation: VegetationColliderQuery
  ): void {
    this.scratchVeg.length = 0;
    vegetation.queryNearbyColliders(x, z, this.scratchVeg);
    for (let i = 0; i < this.scratchVeg.length; i++) {
      const c = this.scratchVeg[i];
      const key = `${Math.round(c.x * 20)}_${Math.round(c.z * 20)}_${Math.round(c.r * 20)}`;
      const existing = this.vegColliders.get(key);
      if (existing) {
        existing.lastUsedStep = this.stepCounter;
        continue;
      }
      const baseY = getTerrainHeight(c.x, c.z);
      const halfHeight = 6.0;
      const desc = this.deps.rapier.ColliderDesc.cylinder(halfHeight, Math.max(0.05, c.r))
        .setTranslation(c.x, baseY + halfHeight - 0.6, c.z)
        .setFriction(0.75)
        .setRestitution(0.2);
      const collider = this.deps.world.createCollider(desc);
      this.colliderMaterials.set(collider.handle, 'wood');
      this.vegColliders.set(key, { collider, lastUsedStep: this.stepCounter });
    }
  }

  private ensureStreamBouldersAround(x: number, z: number, radius: number): void {
    const count = this.deps.queryNearbyStreamBoulders(x, z, radius, this.scratchBoulders);
    for (let i = 0; i < count; i++) {
      const spec = this.scratchBoulders[i];
      const existing = this.streamBoulders.get(spec.instanceIndex);
      if (existing) {
        existing.lastUsedStep = this.stepCounter;
        continue;
      }
      const desc = this.deps.rapier.ColliderDesc.ball(Math.max(0.05, spec.radius))
        .setTranslation(spec.px, spec.py, spec.pz)
        .setFriction(0.75)
        .setRestitution(0.26);
      const collider = this.deps.world.createCollider(desc);
      this.colliderMaterials.set(collider.handle, 'stone');
      this.boulderByColliderHandle.set(collider.handle, spec);
      this.streamBoulders.set(spec.instanceIndex, {
        collider,
        spec,
        lastUsedStep: this.stepCounter,
      });
    }
  }

  private evictStaleStreamedColliders(): void {
    const { world } = this.deps;
    for (const [key, entry] of this.terrainTiles) {
      if (this.stepCounter - entry.lastUsedStep > TERRAIN_TILE_TTL) {
        this.colliderMaterials.delete(entry.collider.handle);
        world.removeCollider(entry.collider, true);
        this.terrainTiles.delete(key);
      }
    }
    for (const [key, entry] of this.vegColliders) {
      if (this.stepCounter - entry.lastUsedStep > DYNAMIC_STATIC_TTL) {
        this.colliderMaterials.delete(entry.collider.handle);
        world.removeCollider(entry.collider, true);
        this.vegColliders.delete(key);
      }
    }
    for (const [idx, entry] of this.streamBoulders) {
      if (this.stepCounter - entry.lastUsedStep > DYNAMIC_STATIC_TTL) {
        const handle = entry.collider.handle;
        this.boulderByColliderHandle.delete(handle);
        this.colliderMaterials.delete(handle);
        world.removeCollider(entry.collider, true);
        this.streamBoulders.delete(idx);
      }
    }
  }

  clear(): void {
    this.boxMap.clear();
    this.circleMap.clear();
    this.floorMap.clear();
    this.boardwalkMap.clear();
    this.campfireMap.clear();
    this.terrainTiles.clear();
    this.vegColliders.clear();
    this.streamBoulders.clear();
    this.colliderMaterials.clear();
    this.boulderByColliderHandle.clear();
  }
}
