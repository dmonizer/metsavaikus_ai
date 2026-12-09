import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { InteractiveEntry } from '../props/propTypes';
import type { RapierModule } from './rapierLoader';
import type { RigidBodyPrimitiveShape, RigidBodyPropSpec } from './types';

const _axisQuatX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
const _axisQuatZ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

export function extractGeometryVertices(
  geometry: THREE.BufferGeometry,
  sx = 1,
  sy = 1,
  sz = 1
): Float32Array {
  const pos = geometry.getAttribute('position');
  if (!pos) return new Float32Array(0);
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    out[i * 3] = pos.getX(i) * sx;
    out[i * 3 + 1] = pos.getY(i) * sy;
    out[i * 3 + 2] = pos.getZ(i) * sz;
  }
  return out;
}

function buildPrimitiveColliderDesc(
  rapier: RapierModule,
  shape: RigidBodyPrimitiveShape
): RAPIER.ColliderDesc {
  if (shape.kind === 'cuboid') {
    return rapier.ColliderDesc.cuboid(
      Math.max(0.02, shape.hx),
      Math.max(0.02, shape.hy),
      Math.max(0.02, shape.hz)
    );
  }
  if (shape.kind === 'sphere') {
    return rapier.ColliderDesc.ball(Math.max(0.02, shape.radius));
  }
  const halfHeight = Math.max(0.02, shape.halfHeight);
  const radius = Math.max(0.02, shape.radius);
  const desc =
    shape.kind === 'cylinder'
      ? rapier.ColliderDesc.cylinder(halfHeight, radius)
      : rapier.ColliderDesc.capsule(halfHeight, radius);
  if (shape.axis === 'x') {
    desc.setRotation({ x: _axisQuatX.x, y: _axisQuatX.y, z: _axisQuatX.z, w: _axisQuatX.w });
  } else if (shape.axis === 'z') {
    desc.setRotation({ x: _axisQuatZ.x, y: _axisQuatZ.y, z: _axisQuatZ.z, w: _axisQuatZ.w });
  }
  return desc;
}

export function buildPropColliderDescs(
  rapier: RapierModule,
  entry: InteractiveEntry,
  spec?: RigidBodyPropSpec
): RAPIER.ColliderDesc[] {
  const totalMass = Math.max(0.05, entry.mass);
  const restitution = spec?.restitution ?? 0.22;
  const friction = spec?.friction ?? 0.72;
  const forceThreshold = Math.max(2.5, totalMass * 15 * 1.9);

  if (!spec) {
    const desc = rapier.ColliderDesc.ball(Math.max(0.05, entry.radius))
      .setMass(totalMass)
      .setRestitution(restitution)
      .setFriction(friction)
      .setActiveEvents(rapier.ActiveEvents.CONTACT_FORCE_EVENTS)
      .setContactForceEventThreshold(forceThreshold);
    return [desc];
  }

  const shape = spec.shape;
  if (shape.kind === 'compound') {
    let weightSum = 0;
    for (let i = 0; i < shape.parts.length; i++) {
      weightSum += Math.max(0.05, shape.parts[i].densityScale ?? 1);
    }
    const descs: RAPIER.ColliderDesc[] = [];
    for (let i = 0; i < shape.parts.length; i++) {
      const part = shape.parts[i];
      const partWeight = Math.max(0.05, part.densityScale ?? 1);
      const partMass = (totalMass * partWeight) / Math.max(0.05, weightSum);
      const desc = buildPrimitiveColliderDesc(rapier, part.shape)
        .setTranslation(part.offset[0], part.offset[1], part.offset[2])
        .setMass(partMass)
        .setRestitution(restitution)
        .setFriction(friction)
        .setActiveEvents(rapier.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(forceThreshold);
      descs.push(desc);
    }
    return descs;
  }

  let desc: RAPIER.ColliderDesc | null = null;
  if (shape.kind === 'convexHull') {
    if (shape.vertices.length >= 12) {
      desc = rapier.ColliderDesc.convexHull(shape.vertices);
    }
    if (!desc) {
      desc = rapier.ColliderDesc.ball(Math.max(0.05, shape.fallbackRadius));
    }
  } else {
    desc = buildPrimitiveColliderDesc(rapier, shape);
  }

  desc
    .setMass(totalMass)
    .setRestitution(restitution)
    .setFriction(friction)
    .setActiveEvents(rapier.ActiveEvents.CONTACT_FORCE_EVENTS)
    .setContactForceEventThreshold(forceThreshold);
  return [desc];
}
