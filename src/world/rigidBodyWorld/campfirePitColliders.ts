import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { CampfireEntry } from '../props/propTypes';
import {
  CAMPFIRE_RING_RADIUS_M,
  CAMPFIRE_RING_STONE_RADIUS_M,
  CAMPFIRE_RING_STONES,
} from '../props/campfiresAndTents/campfireHeatIgnition';
import type { RapierModule } from './rapierLoader';

const _quat = new THREE.Quaternion();
const _quatAlt = new THREE.Quaternion();
const _yAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);

export function createCampfirePitColliders(
  rapier: RapierModule,
  world: RAPIER.World,
  cf: CampfireEntry,
  registerMaterial: (handle: number, material: 'stone' | 'wood') => void
): RAPIER.Collider[] {
  const colliders: RAPIER.Collider[] = [];
  for (let s = 0; s < CAMPFIRE_RING_STONES; s++) {
    const angle = (s / CAMPFIRE_RING_STONES) * Math.PI * 2;
    const stoneDesc = rapier.ColliderDesc.ball(CAMPFIRE_RING_STONE_RADIUS_M)
      .setTranslation(
        cf.x + Math.cos(angle) * CAMPFIRE_RING_RADIUS_M,
        cf.y + 0.12,
        cf.z + Math.sin(angle) * CAMPFIRE_RING_RADIUS_M
      )
      .setFriction(0.78)
      .setRestitution(0.28);
    const col = world.createCollider(stoneDesc);
    registerMaterial(col.handle, 'stone');
    colliders.push(col);
  }

  const baseLogAngles = [0.28, -0.85];
  const baseLogHeights = [0.11, 0.16];
  _quatAlt.setFromAxisAngle(_zAxis, Math.PI * 0.5);
  for (let b = 0; b < baseLogAngles.length; b++) {
    _quat.setFromAxisAngle(_yAxis, baseLogAngles[b]).multiply(_quatAlt);
    const logDesc = rapier.ColliderDesc.capsule(0.36, 0.082)
      .setTranslation(cf.x, cf.y + baseLogHeights[b], cf.z)
      .setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w })
      .setFriction(0.82)
      .setRestitution(0.2);
    const col = world.createCollider(logDesc);
    registerMaterial(col.handle, 'wood');
    colliders.push(col);
  }

  return colliders;
}
