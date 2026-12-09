import * as THREE from 'three';
import { canClearHeightCollider } from '../../../game/gameLogic';
import type { CircleCollider, InteractiveEntry, WorldPropsContext } from '../../../world/architectureAndProps';
import type { WorldVegetationSystem } from '../../../world/foliageFactory';
import { pushCharacterOut } from '../../../world/spatialPhysics';
import { WORLD_HALF } from '../../../world/terrainMath';

const _nearbyVegColliders: CircleCollider[] = [];
const _nearbyDynamicProps: InteractiveEntry[] = [];

export interface PlayerCollisionSources {
  getPropCircleColliders: () => CircleCollider[];
  getVegetation: () => WorldVegetationSystem | null;
  getPropsCtx: () => WorldPropsContext | null;
}

export function resolveDynamicEntryCollision(
  pos: THREE.Vector3,
  pR: number,
  currentEye: number,
  entry: InteractiveEntry
): boolean {
  if (!entry.isDynamic || entry.gathered || !entry.mesh.visible) return false;
  if (entry.mass < 0.65 && entry.radius < 0.25) return false;

  const ep = entry.mesh.position;
  const halfH = Math.max(0.14, entry.onGroundYOffset || entry.radius);
  if (ep.y + halfH <= pos.y + 0.24 || ep.y - halfH >= pos.y + currentEye + 0.15) {
    return false;
  }

  const shape = entry.rigidBodySpec?.shape;
  const propHorizR =
    shape?.kind === 'cuboid'
      ? (shape.hx + shape.hz) * 0.5
      : Math.max(0.18, entry.radius * 0.85);
  const minD = pR + propHorizR;
  const dx = pos.x - ep.x;
  const dz = pos.z - ep.z;
  const d2 = dx * dx + dz * dz;
  if (d2 >= minD * minD) return false;

  const d = Math.sqrt(d2);
  const nx = d > 1e-4 ? dx / d : 1;
  const nz = d > 1e-4 ? dz / d : 0;
  const overlap = minD - d;

  pos.x = ep.x + nx * minD;
  pos.z = ep.z + nz * minD;

  const maxPushSpeed = THREE.MathUtils.clamp(5.2 / (Math.max(0.4, entry.mass) + 1.0), 0.35, 2.8);
  const pushSpeed = THREE.MathUtils.clamp(overlap * 14, 0.35, maxPushSpeed);
  entry.resting = false;
  entry.vel.x = -nx * pushSpeed;
  entry.vel.z = -nz * pushSpeed;
  return true;
}

function applyCirclePush(pos: THREE.Vector3, list: CircleCollider[], pR: number): void {
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const minD = pR + c.r;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD * minD && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      pos.x = c.x + (dx / d) * minD;
      pos.z = c.z + (dz / d) * minD;
    }
  }
}

export function resolveWorldCollisions(
  pos: THREE.Vector3,
  sources: PlayerCollisionSources,
  currentEye: number,
  carriedEntry: InteractiveEntry | null = null
): void {
  const pR = 0.42;
  applyCirclePush(pos, sources.getPropCircleColliders(), pR);

  const vegetation = sources.getVegetation();
  if (vegetation) {
    vegetation.queryNearbyColliders(pos.x, pos.z, _nearbyVegColliders);
    applyCirclePush(pos, _nearbyVegColliders, pR);
  }

  const propsCtx = sources.getPropsCtx();
  if (propsCtx) {
    for (let i = 0; i < propsCtx.boxColliders.length; i++) {
      const b = propsCtx.boxColliders[i];
      if (!b.active) continue;
      if (b.jumpable && canClearHeightCollider(pos.y, b.groundY, b.heightAboveGround)) {
        continue;
      }
      pushCharacterOut(pos, pR, currentEye + 0.2, b);
    }

    propsCtx.queryInteractiveObjects(pos.x, pos.z, 2.2, _nearbyDynamicProps);
    for (let i = 0; i < _nearbyDynamicProps.length; i++) {
      const entry = _nearbyDynamicProps[i];
      if (entry === carriedEntry) continue;
      resolveDynamicEntryCollision(pos, pR, currentEye, entry);
    }
  }

  const limit = WORLD_HALF - 10;
  pos.x = THREE.MathUtils.clamp(pos.x, -limit, limit);
  pos.z = THREE.MathUtils.clamp(pos.z, -limit, limit);
}
