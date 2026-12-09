import * as THREE from 'three';
import {
  computeCarryHoldLerpAlpha,
  computeThrowExertionCost,
  computeThrowLaunchSpeed,
} from '../../../game/throwPhysics';
import type { PlayerSurvivalState } from '../../../game/survivalEngine';
import type { InteractiveEntry, WorldPropsContext } from '../../../world/architectureAndProps';
import { moveSphere } from '../../../world/spatialPhysics';
import { unfreezeObject } from '../../../world/staticTransforms';

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _lookDir = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _holdPos = new THREE.Vector3();

export function releaseCarriedItem(
  item: InteractiveEntry,
  camera: THREE.PerspectiveCamera,
  pitch: number,
  yaw: number,
  velocity: THREE.Vector3,
  getPropsCtx: () => WorldPropsContext | null,
  throwImpulse: number,
  onCarryChange: (label: string) => void,
  survival?: PlayerSurvivalState | null
): void {
  item.resting = false;
  unfreezeObject(item.mesh);
  _euler.set(pitch, yaw, 0, 'YXZ');
  _lookDir.set(0, 0, -1).applyEuler(_euler);
  item.mesh.position.copy(camera.position);
  const releaseOffset = _lookDir.clone().multiplyScalar(1.05);
  const propsCtx = getPropsCtx();
  if (propsCtx) {
    moveSphere(item.mesh.position, releaseOffset, 1, item.radius, propsCtx.boxColliders, 0);
  }
  if (throwImpulse <= 0) {
    item.vel.copy(velocity);
    item.angVel.set(0, 0, 0);
  } else {
    const isGentleDrop = throwImpulse < 4.0;
    const launchSpeed = computeThrowLaunchSpeed({
      massKg: item.mass,
      physicalTiredness: survival?.physicalTiredness ?? 0,
      energy: survival?.energy ?? 100,
      isGentleDrop,
    });
    if (survival) {
      survival.physicalTiredness = Math.min(
        100,
        survival.physicalTiredness + computeThrowExertionCost(item.mass, isGentleDrop)
      );
    }
    item.vel.copy(velocity).addScaledVector(_lookDir, launchSpeed);
    item.vel.y += launchSpeed * (isGentleDrop ? 0.2 : 0.25);
    if (!isGentleDrop) {
      const spinAmp = Math.min(4.2, 3.6 / Math.sqrt(Math.max(0.5, item.mass)));
      item.angVel.set(
        (Math.random() - 0.5) * spinAmp,
        (Math.random() - 0.5) * spinAmp,
        (Math.random() - 0.5) * spinAmp
      );
    } else {
      item.angVel.set(0, 0, 0);
    }
  }
  item.mesh.updateMatrix();
  item.mesh.updateMatrixWorld(true);
  onCarryChange('');
}

export function applyCarriedItemHold(
  propsCtx: WorldPropsContext | null,
  carried: InteractiveEntry,
  camera: THREE.PerspectiveCamera,
  pitch: number,
  yaw: number,
  isInWater: boolean,
  activeWaterY: number,
  dt = 0
): void {
  carried.resting = false;
  unfreezeObject(carried.mesh);
  carried.mesh.visible = true;
  _euler.set(pitch, yaw, 0, 'YXZ');
  _lookDir.set(0, 0, -1).applyEuler(_euler);
  _camRight.set(1, 0, 0).applyEuler(_euler);
  _camUp.set(0, 1, 0).applyEuler(_euler);
  const isCompactHandheld = carried.radius <= 0.24;
  const holdDist = isCompactHandheld ? 0.68 : 1.12;
  const holdDown = isCompactHandheld ? -0.17 : -0.22;
  const holdSide = isCompactHandheld ? 0.16 : 0;
  _holdPos
    .copy(camera.position)
    .addScaledVector(_lookDir, holdDist)
    .addScaledVector(_camUp, holdDown)
    .addScaledVector(_camRight, holdSide);
  if (isInWater) {
    _holdPos.y = Math.max(_holdPos.y, activeWaterY + carried.radius * 0.6 + 0.04);
  }
  const holdOffset = _holdPos.clone().sub(camera.position);
  const safeHold = camera.position.clone();
  if (propsCtx) moveSphere(safeHold, holdOffset, 1, carried.radius, propsCtx.boxColliders, 0);
  const distSq = carried.mesh.position.distanceToSquared(safeHold);
  if (distSq > 0.000001) {
    propsCtx?.invalidateLightShadows();
  }
  if (dt > 0 && distSq < 2.25) {
    const alpha = computeCarryHoldLerpAlpha(dt, carried.mass);
    carried.mesh.position.lerp(safeHold, alpha);
  } else {
    carried.mesh.position.copy(safeHold);
  }
  carried.mesh.updateMatrixWorld();
  propsCtx?.updateInteractivePosition(carried);
}
