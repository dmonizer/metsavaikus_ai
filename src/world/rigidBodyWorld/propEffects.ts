import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { SurfaceMaterial } from '../../soundscape/types';
import type { InteractiveEntry } from '../props/propTypes';
import type { StreamBoulderInstanceSpec } from '../streamBoulderPromotion';
import { getWaterSurfaceAt } from '../terrainMath';
import {
  computePropSplashImpulse,
  computeStreamDriftVelocity,
  computeSubmergedFraction,
  isHeavySinkingProp,
} from '../waterInteraction';
import {
  createZeroWaterWaveSample,
  sampleWaterWaveField,
  type WaterSplashWaveBuffer,
} from '../waterWaveField';
import type { StaticColliderBridge } from './staticBridge';
import type { StepRigidBodyWorldParams } from './types';

const CONTACT_COOLDOWN_SEC = 0.11;
const _bodyQuat = new THREE.Quaternion();
const _localUp = new THREE.Vector3();
const _localForward = new THREE.Vector3();
const _rightingTorque = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _waveUp = new THREE.Vector3(0, 1, 0);
const _rotAxis = new THREE.Vector3();
const _angVec = new THREE.Vector3();
const _angTilt = new THREE.Vector3();
const _targetTilt = new THREE.Vector3();
const _nextAng = new THREE.Vector3();
const _waveSample = createZeroWaterWaveSample();

export interface PropEffectRecord {
  entry: InteractiveEntry;
  body: RAPIER.RigidBody;
  colliders: RAPIER.Collider[];
  inWater: boolean;
}

function setRecordFriction(rec: PropEffectRecord, friction: number): void {
  for (let i = 0; i < rec.colliders.length; i++) {
    rec.colliders[i].setFriction(friction);
  }
}

export function applyPropWaterInteraction(
  rec: PropEffectRecord,
  dt: number,
  params: StepRigidBodyWorldParams,
  fallbackSplashWaves?: WaterSplashWaveBuffer
): void {
  const { entry, body } = rec;
  const t = body.translation();
  const water = getWaterSurfaceAt(t.x, t.z);
  const inWaterNow =
    water.hasWater &&
    water.depth > 0.02 &&
    t.y - entry.radius <= water.waterY + 0.03;

  if (!inWaterNow) {
    if (rec.inWater) {
      rec.inWater = false;
      setRecordFriction(rec, entry.rigidBodySpec?.friction ?? 0.8);
    }
    return;
  }

  const v = body.linvel();
  const sinks = isHeavySinkingProp(entry.materialType, entry.mass, Boolean(entry.container));

  if (!rec.inWater) {
    rec.inWater = true;
    setRecordFriction(rec, 0.08);
    entry.onWaterSubmerge?.();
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
      const splashWaves = params.splashWaves ?? fallbackSplashWaves;
      splashWaves?.pushFromImpulse(splash.impulse, params.elapsed);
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
  const q = body.rotation();
  const submergedFrac = computeSubmergedFraction(t.y, entry.radius, water.waterY);
  const drift =
    !sinks && water.kind === 'stream'
      ? computeStreamDriftVelocity(t.x, t.z, submergedFrac)
      : null;

  _bodyQuat.set(q.x, q.y, q.z, q.w);
  _localUp.set(0, 1, 0).applyQuaternion(_bodyQuat);
  _rightingTorque.crossVectors(_localUp, _worldUp);
  const rightingGain = (sinks ? 1.8 : 4.2) * submergedFrac * dt;

  if (sinks && t.y < water.waterY) {
    const buoyRatio = entry.container ? 0.72 : 0.45;
    const nextVy = Math.max(-2.4, lin.y + 15.0 * buoyRatio * submergedFrac * dt);
    const damp = Math.pow(0.14, dt);
    const angDamp = Math.pow(0.16, dt);
    body.setLinvel({ x: lin.x * damp, y: nextVy, z: lin.z * damp }, true);
    body.setAngvel(
      {
        x: ang.x * angDamp + _rightingTorque.x * rightingGain,
        y: ang.y * angDamp,
        z: ang.z * angDamp + _rightingTorque.z * rightingGain,
      },
      true
    );
  } else if (!sinks) {
    const splashWaves = params.splashWaves ?? fallbackSplashWaves;
    sampleWaterWaveField(
      {
        x: t.x,
        z: t.z,
        elapsed: params.elapsed,
        windStrength: params.windStrength ?? 0.6,
        swellStrength: params.waterSwellStrength ?? 0,
        waterDepth: water.depth,
        waterKind: water.kind,
        propRadius: entry.radius,
      },
      splashWaves,
      _waveSample
    );

    const draftOffset = Math.min(0.18, entry.radius * 0.42);
    const targetY = water.waterY + _waveSample.heightOffset - draftOffset + entry.onGroundYOffset;
    const depth = targetY - t.y;
    const relVy = lin.y - _waveSample.velY * (0.75 * submergedFrac);
    const buoyAccel = 15.0 * (0.4 + submergedFrac * 1.45) + depth * 32 - relVy * 5.8;
    const nextVy = lin.y + buoyAccel * dt;
    const damp = Math.pow(0.24, dt);
    const angDamp = Math.pow(0.18, dt);
    const waveFlowX = _waveSample.flowX * submergedFrac;
    const waveFlowZ = _waveSample.flowZ * submergedFrac;
    let nextVx = lin.x * damp + waveFlowX * (1 - damp);
    let nextVz = lin.z * damp + waveFlowZ * (1 - damp);
    if (drift) {
      const flowBlend = 1 - Math.exp(-3.4 * dt);
      nextVx += (drift.vx + waveFlowX - nextVx) * flowBlend;
      nextVz += (drift.vz + waveFlowZ - nextVz) * flowBlend;
    }

    const gradClampX = Math.max(-0.78, Math.min(0.78, _waveSample.gradX * 1.35));
    const gradClampZ = Math.max(-0.78, Math.min(0.78, _waveSample.gradZ * 1.35));
    _waveUp.set(-gradClampX, 1, -gradClampZ).normalize();
    const dotUp = Math.max(-1, Math.min(1, _localUp.dot(_waveUp)));
    const theta = Math.acos(dotUp);
    _rightingTorque.crossVectors(_localUp, _waveUp);
    const crossLenSq = _rightingTorque.lengthSq();
    if (crossLenSq > 1e-8) {
      _rotAxis.copy(_rightingTorque).multiplyScalar(1 / Math.sqrt(crossLenSq));
    } else if (dotUp < 0) {
      _rotAxis.set(1, 0, 0).cross(_waveUp);
      if (_rotAxis.lengthSq() < 1e-6) {
        _rotAxis.set(0, 0, 1).cross(_waveUp);
      }
      _rotAxis.normalize();
    } else {
      _rotAxis.set(0, 0, 0);
    }

    _angVec.set(ang.x, ang.y, ang.z);
    const yawScalar = _angVec.dot(_waveUp);
    _angTilt.copy(_angVec).addScaledVector(_waveUp, -yawScalar);
    const angularRate = entry.radius <= 0.28 ? 9.5 : 6.8;
    const blendRate = entry.radius <= 0.28 ? 30.0 : 20.0;
    const targetTiltSpeed = Math.min(12.5, theta * angularRate);
    _targetTilt.copy(_rotAxis).multiplyScalar(targetTiltSpeed);
    const tiltBlend = 1 - Math.exp(-blendRate * Math.max(0.5, submergedFrac) * dt);
    _angTilt.lerp(_targetTilt, tiltBlend);

    _localForward.set(1, 0, 0).applyQuaternion(_bodyQuat);
    const yawCross =
      (_waveSample.gradX + _waveSample.flowX * 0.45) * _localForward.z -
      (_waveSample.gradZ + _waveSample.flowZ * 0.45) * _localForward.x;
    const nextYawScalar = yawScalar * angDamp + yawCross * submergedFrac * dt * 1.8;
    _nextAng.copy(_angTilt).addScaledVector(_waveUp, nextYawScalar);

    const keepAwake = water.depth > 0.04 || _waveSample.waveEnergy > 0.002 || drift !== null;
    body.setLinvel({ x: nextVx, y: nextVy, z: nextVz }, keepAwake);
    body.setAngvel({ x: _nextAng.x, y: _nextAng.y, z: _nextAng.z }, keepAwake);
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

    const t = primary.body.translation();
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
      else if (staticMat === 'ground') {
        if (impactSpeed < 1.15 && !primary.entry.breakable) return;
        material = staticBridge.resolveSurfaceMaterialAt(t.x, t.y, t.z, primary.entry.radius);
      }
    }

    const intensity = Math.min(1.25, Math.max(0.25, impactSpeed / 7.2));
    onContactImpact({
      entry: primary.entry,
      otherEntry: otherRec?.entry,
      x: t.x,
      y: t.y,
      z: t.z,
      intensity,
      impactSpeed,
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
