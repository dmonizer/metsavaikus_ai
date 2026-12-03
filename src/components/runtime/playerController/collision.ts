import * as THREE from 'three';
import { canClearHeightCollider } from '../../../game/gameLogic';
import type { CircleCollider, WorldPropsContext } from '../../../world/architectureAndProps';
import type { WorldVegetationSystem } from '../../../world/foliageFactory';
import { pushCharacterOut } from '../../../world/spatialPhysics';
import { WORLD_HALF } from '../../../world/terrainMath';

const _nearbyVegColliders: CircleCollider[] = [];

export interface PlayerCollisionSources {
  getPropCircleColliders: () => CircleCollider[];
  getVegetation: () => WorldVegetationSystem | null;
  getPropsCtx: () => WorldPropsContext | null;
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
  currentEye: number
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
  }

  const limit = WORLD_HALF - 10;
  pos.x = THREE.MathUtils.clamp(pos.x, -limit, limit);
  pos.z = THREE.MathUtils.clamp(pos.z, -limit, limit);
}
