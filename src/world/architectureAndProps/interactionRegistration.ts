import * as THREE from 'three';
import type { PointSpatialIndex } from '../pointSpatialIndex';
import type { InteractiveEntry, RegisterInteractiveFn } from '../props/propTypes';

export interface InteractiveRegistrationDeps {
  interactiveIndex: PointSpatialIndex<InteractiveEntry>;
  interactiveObjects: InteractiveEntry[];
  interactiveMeshes: THREE.Object3D[];
  dynamicObjects: InteractiveEntry[];
}

export interface InteractiveRegistration {
  registerInteractive: RegisterInteractiveFn;
  updateInteractivePosition: (entry: InteractiveEntry) => void;
}

export function createInteractiveRegistration(
  deps: InteractiveRegistrationDeps
): InteractiveRegistration {
  const { interactiveIndex, interactiveObjects, interactiveMeshes, dynamicObjects } = deps;
  const interactiveWorldPosition = new THREE.Vector3();

  function updateInteractivePosition(entry: InteractiveEntry): void {
    if (entry.gathered) {
      interactiveIndex.delete(entry);
      return;
    }
    if (!entry.mesh.matrixAutoUpdate || !entry.mesh.matrixWorldAutoUpdate) {
      const prevWorldAuto = entry.mesh.matrixWorldAutoUpdate;
      entry.mesh.updateMatrix();
      entry.mesh.matrixWorldAutoUpdate = true;
      entry.mesh.updateMatrixWorld(true);
      entry.mesh.matrixWorldAutoUpdate = prevWorldAuto;
    }
    entry.mesh.getWorldPosition(interactiveWorldPosition);
    interactiveIndex.set(entry, interactiveWorldPosition.x, interactiveWorldPosition.z);
  }

  function registerInteractive(
    mesh: THREE.Object3D,
    opts: Partial<InteractiveEntry> & { name: string; desc: string }
  ): InteractiveEntry {
    const entry: InteractiveEntry = {
      mesh,
      name: opts.name,
      desc: opts.desc,
      getName: opts.getName,
      getDesc: opts.getDesc,
      getPickupLabel: opts.getPickupLabel,
      getSecondaryActionLabel: opts.getSecondaryActionLabel,
      gatherable: !!opts.gatherable,
      species: opts.species,
      gathered: false,
      pickupItemId: opts.pickupItemId,
      pickupLabel: opts.pickupLabel,
      carryable: !!opts.carryable && !opts.gatherable && !opts.pickupItemId,
      kickable: !!opts.kickable && !opts.gatherable,
      breakable: !!opts.breakable,
      breakSpeedThreshold: opts.breakSpeedThreshold,
      onWaterSubmerge: opts.onWaterSubmerge,
      onBreakImpact: opts.onBreakImpact,
      onKick: opts.onKick,
      onSecondaryAction: opts.onSecondaryAction,
      onTouch: opts.onTouch,
      onUse: opts.onUse
        ? () => {
            opts.onUse!();
            updateInteractivePosition(entry);
          }
        : undefined,
      radius: opts.radius ?? 0.35,
      mass: opts.mass ?? 1.0,
      vel: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      isDynamic: !!opts.isDynamic && !opts.gatherable,
      resting: !!opts.resting,
      onGroundYOffset: opts.onGroundYOffset ?? (opts.radius ?? 0.35),
      materialType: opts.materialType,
      ownCollider: opts.ownCollider,
      rigidBodySpec: opts.rigidBodySpec,
      container: opts.container,
      onContainerChanged: opts.onContainerChanged,
      droppedBottle: opts.droppedBottle,
    };
    mesh.updateMatrixWorld(true);
    mesh.userData.interactive = entry;
    mesh.traverse((child) => {
      child.userData.interactive = entry;
      if (child instanceof THREE.Mesh) child.receiveShadow = true;
    });
    updateInteractivePosition(entry);
    interactiveObjects.push(entry);
    interactiveMeshes.push(mesh);
    if (entry.isDynamic) dynamicObjects.push(entry);
    return entry;
  }

  return { registerInteractive, updateInteractivePosition };
}
