import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { SurfaceMaterial } from '../../soundscape/types';
import type { InteractiveEntry } from '../props/propTypes';
import { unfreezeObject } from '../staticTransforms';
import type { StreamBoulderInstanceSpec } from '../streamBoulderPromotion';
import { getTerrainHeight, getWaterSurfaceAt } from '../terrainMath';
import {
  computePropSplashImpulse,
  isHeavySinkingProp,
} from '../waterInteraction';
import type { RapierModule } from './rapierLoader';
import { buildPropColliderDescs } from './shapeFactory';
import type { StaticColliderBridge } from './staticBridge';
import type { StepRigidBodyWorldParams } from './types';

const WAKE_NEAR_PLAYER_DIST_SQ = 42 * 42;
const CONTACT_COOLDOWN_SEC = 0.11;

interface DynamicBodyRecord {
  entry: InteractiveEntry;
  body: RAPIER.RigidBody;
  colliders: RAPIER.Collider[];
  colliderHandles: number[];
  lastSyncedVel: THREE.Vector3;
  lastSyncedAngVel: THREE.Vector3;
  lowSpeedContactSec: number;
  wasCarried: boolean;
  inWater: boolean;
  settledNearPlayer: boolean;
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
    this.reconcileDynamicObjects(params.playerPos ?? null);
    this.prepareBodiesForStep(params);

    if (this.awakeStreamPoints.length > 0) {
      this.deps.staticBridge.streamAroundPoints(this.awakeStreamPoints, params.vegetation);
    }

    this.deps.world.timestep = dt;
    this.deps.world.step(this.deps.eventQueue);

    this.applyContactDampingAndSettle(dt);
    this.syncBodiesAfterStep();
    this.drainContactEvents(params);
  }

  private reconcileDynamicObjects(playerPos: THREE.Vector3 | null): void {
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
      let startSleeping = entry.resting;
      let settledNearPlayer = false;

      if (!startSleeping && !hasVelocity && playerPos) {
        const dx = pos.x - playerPos.x;
        const dz = pos.z - playerPos.z;
        if (dx * dx + dz * dz > WAKE_NEAR_PLAYER_DIST_SQ) {
          startSleeping = true;
          entry.resting = true;
        } else {
          settledNearPlayer = true;
        }
      } else if (!playerPos && !startSleeping) {
        settledNearPlayer = true;
      }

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
        lowSpeedContactSec: 0,
        wasCarried: false,
        inWater: false,
        settledNearPlayer,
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
    const { carriedEntry, playerPos, dt } = params;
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
        rec.settledNearPlayer = true;
        rec.lowSpeedContactSec = 0;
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
        const velMutated =
          entry.vel.distanceToSquared(rec.lastSyncedVel) > 1e-6 ||
          entry.angVel.distanceToSquared(rec.lastSyncedAngVel) > 1e-6;
        if (velMutated || (!entry.resting && body.isSleeping())) {
          rec.settledNearPlayer = true;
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
        } else if (!rec.settledNearPlayer && playerPos && body.isSleeping()) {
          const p = body.translation();
          const dx = p.x - playerPos.x;
          const dz = p.z - playerPos.z;
          if (dx * dx + dz * dz <= WAKE_NEAR_PLAYER_DIST_SQ) {
            rec.settledNearPlayer = true;
            rec.lowSpeedContactSec = 0;
            body.wakeUp();
            entry.resting = false;
          }
        }
      }

      if (!body.isEnabled() || body.isSleeping()) continue;

      const t = body.translation();
      this.awakeStreamPoints.push({ x: t.x, z: t.z, radius: entry.radius });
      this.applyWaterInteraction(rec, dt, params);
    }
  }

  private applyWaterInteraction(
    rec: DynamicBodyRecord,
    dt: number,
    params: StepRigidBodyWorldParams
  ): void {
    const { entry, body } = rec;
    const t = body.translation();
    const water = getWaterSurfaceAt(t.x, t.z);
    const inWaterNow =
      water.hasWater &&
      water.depth > 0.02 &&
      t.y - entry.radius <= water.waterY + 0.03;

    if (!inWaterNow) {
      rec.inWater = false;
      return;
    }

    const v = body.linvel();
    const w = body.angvel();
    const sinks = isHeavySinkingProp(entry.materialType, entry.mass);

    if (!rec.inWater) {
      rec.inWater = true;
      const horizSpeed = Math.hypot(v.x, v.z);
      const splash = computePropSplashImpulse(
        entry.radius,
        entry.mass,
        Math.max(0, -v.y),
        horizSpeed
      );
      if (splash) {
        splash.impulse.x = t.x;
        splash.impulse.z = t.z;
        params.onWaterImpulse?.(splash.impulse);
        params.waterDisturbances?.push(
          'prop_impact',
          t.x,
          water.waterY,
          t.z,
          splash.impulse.radius,
          splash.energy,
          water.kind,
          v.x,
          v.z
        );
        params.onWaterEntry?.({
          entry,
          waterY: water.waterY,
          waterKind: water.kind,
          splashImpulse: splash.impulse,
          splashEnergy: splash.energy,
          impactSpeed: Math.hypot(v.x, v.y, v.z),
        });
        const nextVy = v.y < -0.5 ? v.y * (sinks ? 0.55 : 0.4) : v.y;
        body.setLinvel({ x: v.x * 0.72, y: nextVy, z: v.z * 0.72 }, true);
      }
    }

    const lin = body.linvel();
    const ang = body.angvel();
    if (sinks && t.y < water.waterY) {
      const nextVy = Math.max(-2.4, lin.y + 7.4 * dt);
      const damp = Math.pow(0.14, dt);
      const angDamp = Math.pow(0.16, dt);
      body.setLinvel({ x: lin.x * damp, y: nextVy, z: lin.z * damp }, true);
      body.setAngvel({ x: ang.x * angDamp, y: ang.y * angDamp, z: ang.z * angDamp }, true);
    } else if (!sinks) {
      const targetY = water.waterY - Math.min(0.16, entry.radius * 0.45) + entry.onGroundYOffset;
      const depth = targetY - t.y;
      const accelY = depth > -0.05 ? Math.min(34, depth * 38 - lin.y * 8 + 15) : 0;
      const damp = Math.pow(0.22, dt);
      const angDamp = Math.pow(0.2, dt);
      body.setLinvel(
        { x: lin.x * damp, y: lin.y + accelY * dt, z: lin.z * damp },
        true
      );
      body.setAngvel({ x: ang.x * angDamp, y: ang.y * angDamp, z: ang.z * angDamp }, true);
    }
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

      const spec = entry.rigidBodySpec;
      const groundLinDamp = spec?.groundLinearDamping ?? 1.8;
      const groundAngDamp = spec?.groundAngularDamping ?? 3.2;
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

      if (linSpeedSq < 0.025 && angSpeedSq < 0.14) {
        rec.lowSpeedContactSec += dt;
        if (rec.lowSpeedContactSec >= 0.22) {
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
        invalidateLightShadows();
      }
      updateInteractivePosition(entry);
    }
  }

  private drainContactEvents(params: StepRigidBodyWorldParams): void {
    const { eventQueue, staticBridge, promoteStreamBoulder } = this.deps;
    const { elapsed, dt, onContactImpact } = params;

    eventQueue.drainContactForceEvents((ev) => {
      const h1 = ev.collider1();
      const h2 = ev.collider2();
      const rec1 = this.recordByColliderHandle.get(h1);
      const rec2 = this.recordByColliderHandle.get(h2);
      const primary = rec1 ?? rec2;
      if (!primary) return;

      const otherRec = rec1 && rec2 && rec2 !== rec1 ? rec2 : undefined;
      const staticHandle = rec1 && !rec2 ? h2 : !rec1 && rec2 ? h1 : undefined;
      const boulderSpec: StreamBoulderInstanceSpec | undefined =
        staticHandle !== undefined ? staticBridge.getStreamBoulderByHandle(staticHandle) : undefined;

      const minMass = otherRec
        ? Math.min(primary.entry.mass, otherRec.entry.mass)
        : primary.entry.mass;
      const totalForce = ev.totalForceMagnitude();
      if (totalForce <= minMass * 15 * 2.1) return;

      const impactSpeed = (totalForce * dt) / Math.max(0.05, minMass);
      if (impactSpeed < 0.75) return;

      if (boulderSpec && boulderSpec.mobility !== 'immovable' && impactSpeed >= 1.1) {
        promoteStreamBoulder(boulderSpec.instanceIndex);
        staticBridge.removeStreamBoulderCollider(boulderSpec.instanceIndex);
      }

      if (!onContactImpact) return;
      const pairKey =
        h1 < h2 ? `${h1}_${h2}` : `${h2}_${h1}`;
      const lastAt = this.contactCooldowns.get(pairKey) ?? -Infinity;
      if (elapsed - lastAt < CONTACT_COOLDOWN_SEC) return;
      this.contactCooldowns.set(pairKey, elapsed);

      let material: SurfaceMaterial = primary.entry.materialType ?? 'wood';
      if (otherRec) {
        const mA = primary.entry.materialType ?? 'wood';
        const mB = otherRec.entry.materialType ?? 'wood';
        material =
          mA === 'stone' || mB === 'stone'
            ? 'stone'
            : mA === 'metal' || mB === 'metal'
              ? 'metal'
              : mA;
      } else if (staticHandle !== undefined) {
        const staticMat = staticBridge.getColliderMaterial(staticHandle);
        if (staticMat === 'stone') material = 'stone';
        else if (staticMat === 'ground' && impactSpeed < 1.15) return;
      }

      const t = primary.body.translation();
      const intensity = Math.min(1.25, Math.max(0.25, impactSpeed / 7.2));
      onContactImpact({
        entry: primary.entry,
        otherEntry: otherRec?.entry,
        x: t.x,
        y: t.y,
        z: t.z,
        intensity,
        material,
        breakable: Boolean(primary.entry.breakable || otherRec?.entry.breakable),
      });
    });

    if (this.contactCooldowns.size > 256) {
      for (const [k, ts] of this.contactCooldowns) {
        if (elapsed - ts > CONTACT_COOLDOWN_SEC * 4) {
          this.contactCooldowns.delete(k);
        }
      }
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
