import * as THREE from 'three';
import {
  computeContainerTotalMassKg,
  isContainerEmpty,
  lootAllFromContainer,
  type PropContainerState,
} from '../../game/containerState';
import { t } from '../../i18n/i18n';
import type { InteractiveEntry, PropBuildContext } from './propTypes';

export interface CrateVisualHandle {
  group: THREE.Group;
  syncVisual: (isEmpty: boolean) => void;
}

export function buildWoodenCrateVisual(
  ctx: PropBuildContext,
  width: number,
  height: number,
  depth: number,
  crateMat: THREE.Material
): CrateVisualHandle {
  const group = new THREE.Group();
  const bodyGeo = new THREE.BoxGeometry(width, height, depth);
  const lidGeo = new THREE.BoxGeometry(width * 0.86, 0.04, depth * 0.86);
  const lidMat = new THREE.MeshStandardMaterial({
    color: 0x3b2d1f,
    roughness: 0.94,
    metalness: 0.0,
  });
  ctx.resources.own(bodyGeo, lidGeo, lidMat);

  const bodyMesh = new THREE.Mesh(bodyGeo, crateMat);
  bodyMesh.castShadow = ctx.shadows;
  bodyMesh.receiveShadow = true;

  const lidMesh = new THREE.Mesh(lidGeo, lidMat);
  lidMesh.receiveShadow = true;
  group.add(bodyMesh, lidMesh);

  const syncVisual = (isEmpty: boolean) => {
    if (isEmpty) {
      lidMesh.position.set(0, height * 0.5 - 0.055, 0);
      lidMesh.rotation.set(0.08, 0.06, -0.11);
    } else {
      lidMesh.position.set(0, height * 0.5 + 0.01, 0);
      lidMesh.rotation.set(0, 0, 0);
    }
  };

  return { group, syncVisual };
}

export interface RegisterContainerCrateOptions {
  ctx: PropBuildContext;
  visual: CrateVisualHandle;
  container: PropContainerState;
  width: number;
  height: number;
  depth: number;
  getName: () => string;
  getDesc: () => string;
}

export function registerContainerCrate({
  ctx,
  visual,
  container,
  width,
  height,
  depth,
  getName,
  getDesc,
}: RegisterContainerCrateOptions): InteractiveEntry {
  visual.syncVisual(isContainerEmpty(container));
  const initialMass = computeContainerTotalMassKg(container);
  const radius = Math.hypot(width, height, depth) * 0.36;

  let entry!: InteractiveEntry;
  const syncContainerState = () => {
    entry.mass = computeContainerTotalMassKg(container);
    visual.syncVisual(isContainerEmpty(container));
  };

  entry = ctx.registerInteractive(visual.group, {
    name: getName(),
    desc: getDesc(),
    getName,
    getDesc,
    carryable: true,
    kickable: true,
    breakable: true,
    breakSpeedThreshold: 6.8,
    onBreakImpact: () => {
      if (entry.gathered) return false;
      entry.gathered = true;
      entry.resting = true;
      entry.mesh.visible = false;
      ctx.interactiveIndex.delete(entry);
      ctx.markLightShadowsDirty();
      return true;
    },
    isDynamic: true,
    resting: true,
    materialType: 'wood',
    radius,
    mass: initialMass,
    onGroundYOffset: height * 0.5,
    container,
    onContainerChanged: syncContainerState,
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: width * 0.5, hy: height * 0.5, hz: depth * 0.5 },
      restitution: 0.14,
      friction: 0.82,
      linearDamping: 0.1,
      angularDamping: 0.25,
      groundLinearDamping: 1.8,
      groundAngularDamping: 3.4,
      dragAreaM2: Math.max(width * height, width * depth),
      dragCoeff: 1.05,
    },
    onUse: () => {
      if (ctx.handlers?.onOpenContainer) {
        ctx.handlers.onOpenContainer(entry);
        return;
      }
      if (isContainerEmpty(container)) {
        ctx.showToast(t('prop.crateEmpty'));
        return;
      }
      const loot = lootAllFromContainer(
        container,
        {
          stacks: {},
          bottles: [],
          wornItems: {},
          flashlightBattery: 0,
          lighterUses: 0,
          matchStrikes: 0,
          nextBottleUid: 1,
        }
      );
      syncContainerState();
      ctx.sound.playImpact(0.5);
      ctx.handlers?.onLootCrate?.(container.id, getName(), loot);
    },
    onTouch: () =>
      ctx.showToast(isContainerEmpty(container) ? t('prop.crateTouchEmpty') : t('prop.crateTouchFull')),
  });

  return entry;
}
