import * as THREE from 'three';

export interface OrientedBoxFrame {
  cx: number;
  cy: number;
  cz: number;
  /** Row-major 3x3 world-to-local rotation matrix (rows are local X/Y/Z unit axes in world space). */
  invBasis: readonly [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  halfW: number;
  halfH: number;
  halfD: number;
}

/** World-space bounds, optionally retaining the oriented shape that produced them. */
export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  groundY: number;
  heightAboveGround: number;
  jumpable: boolean;
  active: boolean;
  frame?: { x: number; z: number; yaw: number; halfW: number; halfD: number };
  obb?: OrientedBoxFrame;
  /** Overhead shells (sloped roofs, gables) block physics/rays without wall-pushing standing characters underneath. */
  overhead?: boolean;
}

interface SweepHit {
  time: number;
  normal: THREE.Vector3;
  penetration: number;
}

/** Swept sphere against a box expanded by radius. Conservative at box corners. */
export function sweepSphere(
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
  box: BoxCollider,
  horizontalOnly = false
): SweepHit | null {
  if (!box.active) return null;

  if (box.obb && !horizontalOnly) {
    const o = box.obb;
    const m = o.invBasis;
    const sx = start.x - o.cx;
    const sy = start.y - o.cy;
    const sz = start.z - o.cz;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const dz = end.z - start.z;
    const origin = [
      sx * m[0] + sy * m[1] + sz * m[2],
      sx * m[3] + sy * m[4] + sz * m[5],
      sx * m[6] + sy * m[7] + sz * m[8],
    ];
    const delta = [
      dx * m[0] + dy * m[1] + dz * m[2],
      dx * m[3] + dy * m[4] + dz * m[5],
      dx * m[6] + dy * m[7] + dz * m[8],
    ];
    const lo = [-o.halfW - radius, -o.halfH - radius, -o.halfD - radius];
    const hi = [o.halfW + radius, o.halfH + radius, o.halfD + radius];

    let enter = -Infinity,
      exit = Infinity,
      axis = 0,
      sign = 0;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(delta[i]) < 1e-10) {
        if (origin[i] < lo[i] || origin[i] > hi[i]) return null;
        continue;
      }
      const a = (lo[i] - origin[i]) / delta[i],
        b = (hi[i] - origin[i]) / delta[i];
      const near = Math.min(a, b),
        far = Math.max(a, b);
      if (near > enter) {
        enter = near;
        axis = i;
        sign = delta[i] > 0 ? -1 : 1;
      }
      exit = Math.min(exit, far);
      if (enter > exit) return null;
    }
    if (exit < 0 || enter > 1) return null;
    let penetration = 0;
    if (enter < 0) {
      let distance = Infinity;
      for (let i = 0; i < 3; i++) {
        for (const side of [-1, 1]) {
          const d = side < 0 ? origin[i] - lo[i] : hi[i] - origin[i];
          if (d < distance) {
            distance = d;
            axis = i;
            sign = side;
          }
        }
      }
      penetration = Math.max(0, distance);
      if (distance < 1e-5 && delta[axis] * sign >= 0) return null;
    }
    const lx = axis === 0 ? sign : 0;
    const ly = axis === 1 ? sign : 0;
    const lz = axis === 2 ? sign : 0;
    return {
      time: Math.max(0, enter),
      penetration,
      normal: new THREE.Vector3(
        lx * m[0] + ly * m[3] + lz * m[6],
        lx * m[1] + ly * m[4] + lz * m[7],
        lx * m[2] + ly * m[5] + lz * m[8]
      ),
    };
  }

  const f = box.frame;
  const c = Math.cos(f?.yaw ?? 0),
    s = Math.sin(f?.yaw ?? 0);
  const cx = f?.x ?? (box.minX + box.maxX) / 2;
  const cz = f?.z ?? (box.minZ + box.maxZ) / 2;
  const hw = f?.halfW ?? (box.maxX - box.minX) / 2;
  const hd = f?.halfD ?? (box.maxZ - box.minZ) / 2;
  const origin = [
    (start.x - cx) * c - (start.z - cz) * s,
    start.y,
    (start.x - cx) * s + (start.z - cz) * c,
  ];
  const delta = [
    (end.x - start.x) * c - (end.z - start.z) * s,
    end.y - start.y,
    (end.x - start.x) * s + (end.z - start.z) * c,
  ];
  const lo = [-hw - radius, horizontalOnly ? -Infinity : box.groundY - radius, -hd - radius];
  const hi = [
    hw + radius,
    horizontalOnly ? Infinity : box.groundY + box.heightAboveGround + radius,
    hd + radius,
  ];
  let enter = -Infinity,
    exit = Infinity,
    axis = 0,
    sign = 0;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(delta[i]) < 1e-10) {
      if (origin[i] < lo[i] || origin[i] > hi[i]) return null;
      continue;
    }
    const a = (lo[i] - origin[i]) / delta[i],
      b = (hi[i] - origin[i]) / delta[i];
    const near = Math.min(a, b),
      far = Math.max(a, b);
    if (near > enter) {
      enter = near;
      axis = i;
      sign = delta[i] > 0 ? -1 : 1;
    }
    exit = Math.min(exit, far);
    if (enter > exit) return null;
  }
  if (exit < 0 || enter > 1) return null;
  let penetration = 0;
  if (enter < 0) {
    // Depenetrate on the nearest face, never arbitrarily send an indoor body outside.
    let distance = Infinity;
    for (let i = 0; i < 3; i++) {
      for (const side of [-1, 1]) {
        const d = side < 0 ? origin[i] - lo[i] : hi[i] - origin[i];
        if (d < distance) {
          distance = d;
          axis = i;
          sign = side;
        }
      }
    }
    penetration = Math.max(0, distance);
    // A body already touching and travelling away needs no collision response.
    if (distance < 1e-5 && delta[axis] * sign >= 0) return null;
  }
  const local = new THREE.Vector3();
  local.setComponent(axis, sign);
  return {
    time: Math.max(0, enter),
    penetration,
    normal: new THREE.Vector3(local.x * c + local.z * s, local.y, -local.x * s + local.z * c),
  };
}

/** Continuous collision response shared by throws, drops and carried-object placement. */
export function moveSphere(
  position: THREE.Vector3,
  velocity: THREE.Vector3,
  dt: number,
  radius: number,
  boxes: readonly BoxCollider[],
  restitution = 0.35
): boolean {
  let remaining = dt,
    collided = false;
  for (let iteration = 0; iteration < 6 && remaining > 1e-7; iteration++) {
    const target = position.clone().addScaledVector(velocity, remaining);
    let first: SweepHit | null = null;
    for (const box of boxes) {
      const hit = sweepSphere(position, target, radius, box);
      if (hit && (!first || hit.time < first.time)) first = hit;
    }
    if (!first) {
      position.copy(target);
      break;
    }
    collided = true;
    position.addScaledVector(velocity, remaining * Math.max(0, first.time - 1e-5));
    position.addScaledVector(first.normal, first.penetration + 0.001);
    const incoming = velocity.dot(first.normal);
    if (incoming < 0) velocity.addScaledVector(first.normal, -(1 + restitution) * incoming);
    remaining *= 1 - first.time;
  }
  return collided;
}

/** Resolve a stationary sphere with the same oriented bounds as continuous movement. */
export function pushSphereOut(position: THREE.Vector3, radius: number, box: BoxCollider): void {
  const hit = sweepSphere(position, position, radius, box);
  if (hit && hit.penetration > 0) position.addScaledVector(hit.normal, hit.penetration + 0.001);
}

/** Upright characters resolve sideways while their vertical span overlaps a solid wall. */
export function pushCharacterOut(
  feet: THREE.Vector3,
  radius: number,
  height: number,
  box: BoxCollider
): void {
  if (box.overhead) return;
  if (feet.y >= box.groundY + box.heightAboveGround || feet.y + height <= box.groundY) return;
  const hit = sweepSphere(feet, feet, radius, box, true);
  if (hit && hit.penetration > 0) feet.addScaledVector(hit.normal, hit.penetration + 0.001);
}

const _rayEndScratch = new THREE.Vector3();

/** Returns distance to nearest active solid collider obstructing [origin, origin + dir * maxDistance], or null. */
export function findNearestColliderObstructionDistance(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDistance: number,
  boxes: readonly BoxCollider[],
  ignoreBox?: BoxCollider | null
): number | null {
  if (maxDistance <= 1e-4) return null;
  _rayEndScratch.copy(origin).addScaledVector(dir, maxDistance);
  let bestTime = Infinity;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (!box.active || box === ignoreBox) continue;
    const hit = sweepSphere(origin, _rayEndScratch, 0, box);
    if (hit && hit.time < bestTime) {
      bestTime = hit.time;
    }
  }
  return bestTime <= 1 ? bestTime * maxDistance : null;
}

/** Shared visibility check along [origin, target], ignoring optional own collider (e.g. a closed door itself). */
export function isSegmentObstructed(
  origin: THREE.Vector3,
  target: THREE.Vector3,
  boxes: readonly BoxCollider[],
  ignoreBox?: BoxCollider | null
): boolean {
  const dist = origin.distanceTo(target);
  if (dist <= 0.025) return false;
  const dirX = (target.x - origin.x) / dist;
  const dirY = (target.y - origin.y) / dist;
  const dirZ = (target.z - origin.z) / dist;
  _rayEndScratch.copy(origin);
  _rayEndScratch.x += dirX * (dist - 0.02);
  _rayEndScratch.y += dirY * (dist - 0.02);
  _rayEndScratch.z += dirZ * (dist - 0.02);
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (!box.active || box === ignoreBox) continue;
    if (sweepSphere(origin, _rayEndScratch, 0, box)) {
      return true;
    }
  }
  return false;
}

export interface DynamicSphereBody {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  radius: number;
  mass: number;
  resting: boolean;
}

export interface SphereCollisionOutcome {
  impactSpeed: number;
  x: number;
  y: number;
  z: number;
}

export function resolveDynamicSpherePair(
  a: DynamicSphereBody,
  b: DynamicSphereBody,
  restitution = 0.42
): SphereCollisionOutcome | null {
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  const dz = b.pos.z - a.pos.z;
  const minDist = a.radius + b.radius;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= minDist * minDist) return null;

  const dist = Math.sqrt(distSq);
  let nx = 1;
  let ny = 0;
  let nz = 0;
  if (dist > 1e-5) {
    const invDist = 1 / dist;
    nx = dx * invDist;
    ny = dy * invDist;
    nz = dz * invDist;
  }

  const invMassA = 1 / Math.max(0.1, a.mass);
  const invMassB = 1 / Math.max(0.1, b.mass);
  const invMassSum = invMassA + invMassB;

  const overlap = minDist - dist + 0.001;
  const sepA = overlap * (invMassA / invMassSum);
  const sepB = overlap * (invMassB / invMassSum);
  a.pos.x -= nx * sepA;
  a.pos.y -= ny * sepA;
  a.pos.z -= nz * sepA;
  b.pos.x += nx * sepB;
  b.pos.y += ny * sepB;
  b.pos.z += nz * sepB;

  const rvx = b.vel.x - a.vel.x;
  const rvy = b.vel.y - a.vel.y;
  const rvz = b.vel.z - a.vel.z;
  const vn = rvx * nx + rvy * ny + rvz * nz;
  const impactSpeed = vn < 0 ? -vn : 0;

  if (vn < 0) {
    const j = (-(1 + restitution) * vn) / invMassSum;
    const jx = nx * j;
    const jy = ny * j;
    const jz = nz * j;
    a.vel.x -= jx * invMassA;
    a.vel.y -= jy * invMassA;
    a.vel.z -= jz * invMassA;
    b.vel.x += jx * invMassB;
    b.vel.y += jy * invMassB;
    b.vel.z += jz * invMassB;

    const spinKick = Math.min(6, impactSpeed * 0.9);
    a.angVel.x += nz * spinKick * 0.5;
    a.angVel.z -= nx * spinKick * 0.5;
    b.angVel.x -= nz * spinKick * 0.5;
    b.angVel.z += nx * spinKick * 0.5;

    if (impactSpeed > 0.2) {
      a.resting = false;
      b.resting = false;
    }
  }

  return {
    impactSpeed,
    x: a.pos.x + nx * a.radius,
    y: a.pos.y + ny * a.radius,
    z: a.pos.z + nz * a.radius,
  };
}

export function resolveDynamicVsStaticSphere(
  body: DynamicSphereBody,
  sx: number,
  sy: number,
  sz: number,
  staticRadius: number,
  restitution = 0.45
): SphereCollisionOutcome | null {
  const dx = body.pos.x - sx;
  const dy = body.pos.y - sy;
  const dz = body.pos.z - sz;
  const minDist = body.radius + staticRadius;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= minDist * minDist) return null;

  const dist = Math.sqrt(distSq);
  let nx = 1;
  let ny = 0;
  let nz = 0;
  if (dist > 1e-5) {
    const invDist = 1 / dist;
    nx = dx * invDist;
    ny = dy * invDist;
    nz = dz * invDist;
  }

  const overlap = minDist - dist + 0.001;
  body.pos.x += nx * overlap;
  body.pos.y += ny * overlap;
  body.pos.z += nz * overlap;

  const vn = body.vel.x * nx + body.vel.y * ny + body.vel.z * nz;
  const impactSpeed = vn < 0 ? -vn : 0;

  if (vn < 0) {
    const impulse = -(1 + restitution) * vn;
    body.vel.x += nx * impulse;
    body.vel.y += ny * impulse;
    body.vel.z += nz * impulse;

    const spinKick = Math.min(7, impactSpeed * 1.1);
    body.angVel.x += nz * spinKick * 0.5;
    body.angVel.z -= nx * spinKick * 0.5;
  }

  return {
    impactSpeed,
    x: sx + nx * staticRadius,
    y: sy + ny * staticRadius,
    z: sz + nz * staticRadius,
  };
}
