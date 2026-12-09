import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { InteractiveEntry } from '../world/props/propTypes';
import { resolveDynamicEntryCollision } from './runtime/playerController/collision';

function makeBox(x: number, y: number, z: number, mass: number): InteractiveEntry {
  const mesh = new THREE.Object3D();
  mesh.position.set(x, y, z);
  return {
    mesh,
    name: 'Wooden Crate',
    desc: 'Crate',
    gatherable: false,
    gathered: false,
    carryable: true,
    kickable: true,
    radius: 0.42,
    mass,
    vel: new THREE.Vector3(),
    angVel: new THREE.Vector3(),
    isDynamic: true,
    resting: true,
    onGroundYOffset: 0.36,
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: 0.36, hy: 0.36, hz: 0.36 },
    },
  };
}

test('swimmer and walker collide with floating or grounded dynamic crates instead of passing through', () => {
  const floatingCrate = makeBox(10, 0.18, 10, 1.8);
  const swimmerPos = new THREE.Vector3(10, -1.25, 10.3);

  const collided = resolveDynamicEntryCollision(swimmerPos, 0.42, 1.45, floatingCrate);
  assert.equal(collided, true);
  assert.ok(swimmerPos.z >= 10 + 0.42 + 0.36 - 1e-4, 'swimmer should stay outside crate bounds');
  assert.equal(floatingCrate.resting, false, 'bumping floating crate should wake it');
  assert.ok(floatingCrate.vel.z < -0.5, 'bumping floating crate should nudge it away from swimmer');

  const smallItem = makeBox(10, 0.18, 10, 0.2);
  smallItem.radius = 0.16;
  const dryPos = new THREE.Vector3(10, 0, 10.1);
  assert.equal(resolveDynamicEntryCollision(dryPos, 0.42, 1.65, smallItem), false);
});
