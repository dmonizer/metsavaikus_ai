import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { InteractiveEntry } from '../props/propTypes';
import { unfreezeObject } from '../staticTransforms';
import { getTerrainHeight, getWaterSurfaceAt } from '../terrainMath';
import { isHeavySinkingProp } from '../waterInteraction';
import type { WaterSplashWaveBuffer } from '../waterWaveField';
import { applyPropWaterInteraction, drainPropContactEvents } from './propEffects';
import type { RapierModule } from './rapierLoader';
import { buildPropColliderDescs } from './shapeFactory';
import type { StaticColliderBridge } from './staticBridge';
import type { StepRigidBodyWorldParams } from './types';

const AIR_DENSITY_KG_M3 = 1.225;

interface DynamicBodyRecord {
  entry: InteractiveEntry;
  body: RAPIER.RigidBody;
  colliders: RAPIER.Collider[];
  colliderHandles: number[];
  lastSyncedVel: THREE.Vector3;
  lastSyncedAngVel: THREE.Vector3;
  lastSyncedMass: number;
  lowSpeedContactSec: number;
  wasCarried: boolean;
  inWater: boolean;
}

export interface DynamicPropBodiesDeps {
  rapier: RapierModule;
  world: RAPIER.World;
  eventQueue: RAPIER.EventQueue;
  staticBridge: StaticColliderBridge;
  dynamicObjects: InteractiveEntry[];
  updateInteractivePosition: (entry: InteractiveEntry) => void;
  invalidateLightShadows: () => void;
  promoteStreamBoulder: (instanceIndex: number) => InteractiveEntry | null;
  splashWaves?: WaterSplashWaveBuffer;
}

export class DynamicPropBodies {
  private readonly records = new Map<InteractiveEntry, DynamicBodyRecord>();
  private readonly recordByColliderHandle = new Map<number, DynamicBodyRecord>();
  private readonly contactCooldowns = new Map<string, number>();
  private readonly awakeStreamPoints: Array<{ x: number; z: number; radius: number }> = [];

  constructor(private readonly deps: DynamicPropBodiesDeps) {}

  step(params: StepRigidBodyWorldParams): void {
    const dt = params.dt;
    if (dt <= 0) return;

    this.deps.staticBridge.syncWorldStructures();
    this.reconcileDynamicObjects();
    this.prepareBodiesForStep(params);

    if (this.awakeStreamPoints.length > 0) {
      this.deps.staticBridge.streamAroundPoints(this.awakeStreamPoints, params.vegetation);
    }

    this.deps.world.timestep = dt;
    this.deps.world.step(this.deps.eventQueue);

    this.applyContactDampingAndSettle(dt);
    this.syncBodiesAfterStep();
    drainPropContactEvents(
      this.deps.eventQueue,
      this.recordByColliderHandle,
      this.deps.staticBridge,
      this.deps.promoteStreamBoulder,
      this.contactCooldowns,
      params
    );
  }

  private reconcileDynamicObjects(): void {
    const { dynamicObjects, rapier, world } = this.deps;
    for (let i = 0; i < dynamicObjects.length; i++) {
      const entry = dynamicObjects[i];
      const existing = this.records.get(entry);
      if (existing) {
        if (entry.gathered) {
          this.removeRecord(existing);
        }
        continue;
      }
      if (entry.gathered) continue;

      const pos = entry.mesh.position;
      const quat = entry.mesh.quaternion;
      const hasVelocity = entry.vel.lengthSq() > 1e-4 || entry.angVel.lengthSq() > 1e-4;
      const canFloat = !isHeavySinkingProp(entry.materialType, entry.mass, Boolean(entry.container));
      let startsInWater = false;
      if (canFloat) {
        const water = getWaterSurfaceAt(pos.x, pos.z);
        startsInWater =
          water.hasWater && water.depth > 0.02 && pos.y - entry.radius <= water.waterY + 0.08;
      }
      const startSleeping = entry.resting && !hasVelocity && !startsInWater;

      const spec = entry.rigidBodySpec;
      const desc = rapier.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setLinearDamping(spec?.linearDamping ?? 0.08)
        .setAngularDamping(spec?.angularDamping ?? 0.14)
        .setCcdEnabled(Boolean(spec?.ccdEnabled))
        .setSleeping(startSleeping);

      if (!startSleeping && hasVelocity) {
        desc.setLinvel(entry.vel.x, entry.vel.y, entry.vel.z);
        desc.setAngvel({ x: entry.angVel.x, y: entry.angVel.y, z: entry.angVel.z });
      }

      const body = world.createRigidBody(desc);
      const colliderDescs = buildPropColliderDescs(rapier, entry, spec);
      const colliders: RAPIER.Collider[] = [];
      const colliderHandles: number[] = [];
      const rec: DynamicBodyRecord = {
        entry,
        body,
        colliders,
        colliderHandles,
        lastSyncedVel: startSleeping ? new THREE.Vector3() : entry.vel.clone(),
        lastSyncedAngVel: startSleeping ? new THREE.Vector3() : entry.angVel.clone(),
        lastSyncedMass: Math.max(0.05, entry.mass),
        lowSpeedContactSec: 0,
        wasCarried: false,
        inWater: false,
      };
      for (let c = 0; c < colliderDescs.length; c++) {
        const col = world.createCollider(colliderDescs[c], body);
        colliders.push(col);
        colliderHandles.push(col.handle);
        this.recordByColliderHandle.set(col.handle, rec);
      }
      this.records.set(entry, rec);
    }
  }

  private removeRecord(rec: DynamicBodyRecord): void {
    for (let i = 0; i < rec.colliderHandles.length; i++) {
      this.recordByColliderHandle.delete(rec.colliderHandles[i]);
    }
    this.deps.world.removeRigidBody(rec.body);
    this.records.delete(rec.entry);
  }

  private prepareBodiesForStep(params: StepRigidBodyWorldParams): void {
    const { carriedEntry, dt } = params;
    this.awakeStreamPoints.length = 0;

    for (const rec of this.records.values()) {
      const { entry, body } = rec;
      if (entry === carriedEntry) {
        rec.inWater = false;
        if (!rec.wasCarried) {
          body.setEnabled(false);
          rec.wasCarried = true;
        }
        continue;
      }

      if (rec.wasCarried) {
        rec.wasCarried = false;
        rec.lowSpeedContactSec = 0;
        this.syncMassIfChanged(rec);
        const p = entry.mesh.position;
        const q = entry.mesh.quaternion;
        body.setTranslation({ x: p.x, y: p.y, z: p.z }, false);
        body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, false);
        body.setLinvel({ x: entry.vel.x, y: entry.vel.y, z: entry.vel.z }, false);
        body.setAngvel({ x: entry.angVel.x, y: entry.angVel.y, z: entry.angVel.z }, false);
        rec.lastSyncedVel.copy(entry.vel);
        rec.lastSyncedAngVel.copy(entry.angVel);
        body.setEnabled(true);
        body.wakeUp();
        entry.resting = false;
      } else {
        this.syncMassIfChanged(rec);
        const velMutated =
          entry.vel.distanceToSquared(rec.lastSyncedVel) > 1e-6 ||
          entry.angVel.distanceToSquared(rec.lastSyncedAngVel) > 1e-6;
        if (velMutated || (!entry.resting && body.isSleeping())) {
          rec.lowSpeedContactSec = 0;
          if (body.isSleeping()) {
            const p = entry.mesh.position;
            const q = entry.mesh.quaternion;
            body.setTranslation({ x: p.x, y: p.y, z: p.z }, false);
            body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, false);
          }
          body.setLinvel({ x: entry.vel.x, y: entry.vel.y, z: entry.vel.z }, false);
          body.setAngvel({ x: entry.angVel.x, y: entry.angVel.y, z: entry.angVel.z }, false);
          rec.lastSyncedVel.copy(entry.vel);
          rec.lastSyncedAngVel.copy(entry.angVel);
          body.wakeUp();
          entry.resting = false;
        }
      }

      if (!body.isEnabled()) continue;
      const splashWaves = params.splashWaves ?? this.deps.splashWaves;
      if (body.isSleeping()) {
        const canFloat = !isHeavySinkingProp(entry.materialType, entry.mass, Boolean(entry.container));
        let wakeForWater = canFloat && rec.inWater;
        if (!wakeForWater && canFloat && splashWaves && splashWaves.hasActiveWaves(params.elapsed)) {
          const sp = body.translation();
          if (splashWaves.hasNearbyWave(sp.x, sp.z, params.elapsed, entry.radius + 1.0)) {
            const w = getWaterSurfaceAt(sp.x, sp.z);
            if (w.hasWater && w.depth > 0.02 && sp.y - entry.radius <= w.waterY + 0.08) {
              wakeForWater = true;
            }
          }
        }
        if (!wakeForWater) continue;
        body.wakeUp();
        entry.resting = false;
      }

      const t = body.translation();
      this.awakeStreamPoints.push({ x: t.x, z: t.z, radius: entry.radius });
      applyPropWaterInteraction(rec, dt, params, splashWaves);
      if (!rec.inWater) {
        this.applyAerodynamicDrag(rec, dt);
      }
    }
  }

  private syncMassIfChanged(rec: DynamicBodyRecord): void {
    const nextMass = Math.max(0.05, rec.entry.mass);
    if (Math.abs(nextMass - rec.lastSyncedMass) <= 1e-4) return;
    rec.lastSyncedMass = nextMass;
    const shape = rec.entry.rigidBodySpec?.shape;
    const forceThreshold = Math.max(2.5, nextMass * 15 * 1.9);
    if (shape?.kind === 'compound' && rec.colliders.length === shape.parts.length) {
      let weightSum = 0;
      for (let i = 0; i < shape.parts.length; i++) {
        weightSum += Math.max(0.05, shape.parts[i].densityScale ?? 1);
      }
      for (let i = 0; i < rec.colliders.length; i++) {
        const partWeight = Math.max(0.05, shape.parts[i].densityScale ?? 1);
        rec.colliders[i].setMass((nextMass * partWeight) / Math.max(0.05, weightSum));
        rec.colliders[i].setContactForceEventThreshold(forceThreshold);
      }
    } else if (rec.colliders.length > 0) {
      const eachMass = nextMass / rec.colliders.length;
      for (let i = 0; i < rec.colliders.length; i++) {
        rec.colliders[i].setMass(eachMass);
        rec.colliders[i].setContactForceEventThreshold(forceThreshold);
      }
    }
    rec.body.recomputeMassPropertiesFromColliders();
    if (!rec.body.isSleeping()) rec.body.wakeUp();
  }

  private applyAerodynamicDrag(rec: DynamicBodyRecord, dt: number): void {
    const { entry, body } = rec;
    const v = body.linvel();
    const speedSq = v.x * v.x + v.y * v.y + v.z * v.z;
    if (speedSq < 0.0625) return;
    const speed = Math.sqrt(speedSq);
    const spec = entry.rigidBodySpec;
    const area = spec?.dragAreaM2 ?? Math.PI * entry.radius * entry.radius;
    const cd = spec?.dragCoeff ?? (spec?.shape.kind === 'cuboid' ? 1.05 : 0.72);
    const dragFactor = (0.5 * AIR_DENSITY_KG_M3 * cd * area * speed * dt) / Math.max(0.05, entry.mass);
    const clampedScale = Math.max(0.35, 1 - dragFactor);
    body.setLinvel({ x: v.x * clampedScale, y: v.y * clampedScale, z: v.z * clampedScale }, false);
  }

  applyImpulseAtPoint(
    entry: InteractiveEntry,
    impulse: THREE.Vector3,
    worldPoint: THREE.Vector3
  ): boolean {
    const rec = this.records.get(entry);
    if (!rec) return false;
    const { body } = rec;
    if (!body.isEnabled()) return false;
    this.syncMassIfChanged(rec);
    rec.lowSpeedContactSec = 0;
    if (body.isSleeping()) {
      const p = entry.mesh.position;
      const q = entry.mesh.quaternion;
      body.setTranslation({ x: p.x, y: p.y, z: p.z }, false);
      body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, false);
    }
    body.applyImpulseAtPoint(
      { x: impulse.x, y: impulse.y, z: impulse.z },
      { x: worldPoint.x, y: worldPoint.y, z: worldPoint.z },
      true
    );
    const v = body.linvel();
    const w = body.angvel();
    entry.vel.set(v.x, v.y, v.z);
    entry.angVel.set(w.x, w.y, w.z);
    rec.lastSyncedVel.set(v.x, v.y, v.z);
    rec.lastSyncedAngVel.set(w.x, w.y, w.z);
    entry.resting = false;
    entry.mesh.visible = true;
    return true;
  }

  private hasSurfaceContact(rec: DynamicBodyRecord): boolean {
    const { world } = this.deps;
    for (let i = 0; i < rec.colliders.length; i++) {
      let hit = false;
      const col = rec.colliders[i];
      world.contactPairsWith(col, (other) => {
        if (hit) return;
        world.contactPair(col, other, (manifold) => {
          if (manifold.numContacts() > 0) hit = true;
        });
      });
      if (hit) return true;
    }
    return false;
  }

  private applyContactDampingAndSettle(dt: number): void {
    for (const rec of this.records.values()) {
      const { entry, body } = rec;
      if (!body.isEnabled() || body.isSleeping() || rec.inWater) {
        rec.lowSpeedContactSec = 0;
        continue;
      }
      if (!this.hasSurfaceContact(rec)) {
        rec.lowSpeedContactSec = 0;
        continue;
      }

      const t = body.translation();
      const surface = this.deps.staticBridge.resolveSurfaceKind(t.x, t.y, t.z, entry.radius);
      const linMult =
        surface === 'road_or_floor' ? 0.65 : surface === 'trail' ? 1.45 : surface === 'mud' ? 3.4 : 2.5;
      const angMult =
        surface === 'road_or_floor' ? 0.65 : surface === 'trail' ? 1.6 : surface === 'mud' ? 3.8 : 3.0;
      const spec = entry.rigidBodySpec;
      const groundLinDamp = (spec?.groundLinearDamping ?? 1.8) * linMult;
      const groundAngDamp = (spec?.groundAngularDamping ?? 3.2) * angMult;
      const linFactor = Math.exp(-groundLinDamp * dt);
      const angFactor = Math.exp(-groundAngDamp * dt);
      const v = body.linvel();
      const w = body.angvel();
      const vx = v.x * linFactor;
      const vy = v.y;
      const vz = v.z * linFactor;
      const wx = w.x * angFactor;
      const wy = w.y * angFactor;
      const wz = w.z * angFactor;
      const linSpeedSq = vx * vx + vy * vy + vz * vz;
      const angSpeedSq = wx * wx + wy * wy + wz * wz;
      const linStopSq = surface === 'road_or_floor' ? 0.025 : surface === 'mud' ? 0.11 : 0.08;
      const angStopSq = surface === 'road_or_floor' ? 0.14 : surface === 'mud' ? 0.42 : 0.35;
      const settleDuration = surface === 'road_or_floor' ? 0.24 : surface === 'mud' ? 0.11 : 0.14;

      if (linSpeedSq < linStopSq && angSpeedSq < angStopSq) {
        rec.lowSpeedContactSec += dt;
        if (rec.lowSpeedContactSec >= settleDuration) {
          body.setLinvel({ x: 0, y: 0, z: 0 }, false);
          body.setAngvel({ x: 0, y: 0, z: 0 }, false);
          body.sleep();
          continue;
        }
      } else {
        rec.lowSpeedContactSec = 0;
      }

      body.setLinvel({ x: vx, y: vy, z: vz }, false);
      body.setAngvel({ x: wx, y: wy, z: wz }, false);
    }
  }

  private syncBodiesAfterStep(): void {
    const { updateInteractivePosition, invalidateLightShadows } = this.deps;
    for (const rec of this.records.values()) {
      const { entry, body } = rec;
      if (!body.isEnabled()) continue;
      const sleeping = body.isSleeping();
      if (sleeping && entry.resting) continue;

      const t = body.translation();
      const q = body.rotation();
      unfreezeObject(entry.mesh);
      entry.mesh.position.set(t.x, t.y, t.z);
      entry.mesh.quaternion.set(q.x, q.y, q.z, q.w);
      entry.mesh.updateMatrixWorld(true);

      if (sleeping) {
        entry.vel.set(0, 0, 0);
        entry.angVel.set(0, 0, 0);
        rec.lastSyncedVel.set(0, 0, 0);
        rec.lastSyncedAngVel.set(0, 0, 0);
        entry.resting = true;
      } else {
        const v = body.linvel();
        const w = body.angvel();
        entry.vel.set(v.x, v.y, v.z);
        entry.angVel.set(w.x, w.y, w.z);
        rec.lastSyncedVel.set(v.x, v.y, v.z);
        rec.lastSyncedAngVel.set(w.x, w.y, w.z);
        entry.resting = false;
        entry.mesh.visible = true;
        invalidateLightShadows();
      }
      updateInteractivePosition(entry);
    }
  }

  getBodyForEntry(entry: InteractiveEntry): RAPIER.RigidBody | undefined {
    return this.records.get(entry)?.body;
  }

  clear(): void {
    this.records.clear();
    this.recordByColliderHandle.clear();
    this.contactCooldowns.clear();
    this.awakeStreamPoints.length = 0;
  }
}

export function getSpawnTerrainClearanceY(x: number, z: number, offset: number): number {
  return getTerrainHeight(x, z) + offset;
}
