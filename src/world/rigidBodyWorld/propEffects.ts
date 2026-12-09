import type RAPIER from '@dimforge/rapier3d-compat';
import type { SurfaceMaterial } from '../../soundscape/types';
import type { InteractiveEntry } from '../props/propTypes';
import type { StreamBoulderInstanceSpec } from '../streamBoulderPromotion';
import { getWaterSurfaceAt } from '../terrainMath';
import { computePropSplashImpulse, isHeavySinkingProp } from '../waterInteraction';
import type { StaticColliderBridge } from './staticBridge';
import type { StepRigidBodyWorldParams } from './types';

const CONTACT_COOLDOWN_SEC = 0.11;

export interface PropEffectRecord {
  entry: InteractiveEntry;
  body: RAPIER.RigidBody;
  inWater: boolean;
}

export function applyPropWaterInteraction(
  rec: PropEffectRecord,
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

export function drainPropContactEvents<T extends PropEffectRecord>(
  eventQueue: RAPIER.EventQueue,
  recordByColliderHandle: ReadonlyMap<number, T>,
  staticBridge: StaticColliderBridge,
  promoteStreamBoulder: (instanceIndex: number) => InteractiveEntry | null,
  contactCooldowns: Map<string, number>,
  params: StepRigidBodyWorldParams
): void {
  const { elapsed, dt, onContactImpact } = params;

  eventQueue.drainContactForceEvents((ev) => {
    const h1 = ev.collider1();
    const h2 = ev.collider2();
    const rec1 = recordByColliderHandle.get(h1);
    const rec2 = recordByColliderHandle.get(h2);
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
    const pairKey = h1 < h2 ? `${h1}_${h2}` : `${h2}_${h1}`;
    const lastAt = contactCooldowns.get(pairKey) ?? -Infinity;
    if (elapsed - lastAt < CONTACT_COOLDOWN_SEC) return;
    contactCooldowns.set(pairKey, elapsed);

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

  if (contactCooldowns.size > 256) {
    for (const [k, ts] of contactCooldowns) {
      if (elapsed - ts > CONTACT_COOLDOWN_SEC * 4) {
        contactCooldowns.delete(k);
      }
    }
  }
}
