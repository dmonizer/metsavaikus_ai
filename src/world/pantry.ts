import * as THREE from 'three';
import type { WorldResources } from './worldResources';
import type { InteractiveEntry } from './architectureAndProps';
import { ITEM_CATALOG, type ItemId } from '../game/itemCatalog';
import { getItemName, t } from '../i18n/i18n';

type RegisterInteractive = (
  mesh: THREE.Object3D,
  options: Partial<InteractiveEntry> & { name: string; desc: string }
) => InteractiveEntry;

export interface PantryWorldTransform {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

export function buildPantry(
  parent: THREE.Group,
  width: number,
  depth: number,
  register: RegisterInteractive,
  resources: Pick<WorldResources, 'own' | 'add'>,
  worldTransform?: PantryWorldTransform
): void {
  const pantry = new THREE.Group();
  pantry.name = 'pantry';
  const pantryLx = width * 0.27;
  const pantryLy = 0.43;
  const pantryLz = -depth / 2 + 0.55;
  pantry.position.set(pantryLx, pantryLy, pantryLz);
  parent.add(pantry);
  const wood = new THREE.MeshStandardMaterial({ color: 0x795737, roughness: 0.9 });
  const shelfGeo = new THREE.BoxGeometry(1.55, 0.08, 0.55);
  const postGeo = new THREE.BoxGeometry(0.08, 1.7, 0.55);
  resources.own(wood, shelfGeo, postGeo);
  for (const height of [0.16, 0.72, 1.3]) {
    const shelf = new THREE.Mesh(shelfGeo, wood);
    shelf.position.y = height;
    shelf.castShadow = shelf.receiveShadow = true;
    pantry.add(shelf);
  }
  for (const x of [-0.74, 0.74]) {
    const post = new THREE.Mesh(postGeo, wood);
    post.position.set(x, 0.85, 0);
    post.castShadow = post.receiveShadow = true;
    pantry.add(post);
  }
  const provisions: Array<{
    id: ItemId;
    color: number;
    x: number;
    y: number;
    shape: 'loaf' | 'sausage' | 'jar';
  }> = [
    { id: 'rye_bread', color: 0x8d542b, x: -0.35, y: 0.88, shape: 'loaf' },
    { id: 'smoked_sausage', color: 0x8e3d2f, x: 0.34, y: 0.84, shape: 'sausage' },
    { id: 'dried_berries', color: 0x633348, x: -0.15, y: 1.49, shape: 'jar' },
  ];
  const cosR = worldTransform ? Math.cos(worldTransform.rotY) : 1;
  const sinR = worldTransform ? Math.sin(worldTransform.rotY) : 0;
  for (const provision of provisions) {
    const geometry =
      provision.shape === 'loaf'
        ? new THREE.SphereGeometry(0.18, 10, 8)
        : provision.shape === 'sausage'
          ? new THREE.CylinderGeometry(0.065, 0.065, 0.4, 10)
          : new THREE.CylinderGeometry(0.115, 0.115, 0.28, 12);
    if (provision.shape === 'loaf') geometry.scale(1.5, 0.7, 0.85);
    if (provision.shape === 'sausage') geometry.rotateZ(Math.PI / 2);
    const material = new THREE.MeshStandardMaterial({ color: provision.color, roughness: 0.8 });
    resources.own(geometry, material);
    const food = new THREE.Mesh(geometry, material);
    food.castShadow = food.receiveShadow = true;
    food.userData.pantry = pantry;
    if (worldTransform) {
      const flx = pantryLx + provision.x;
      const fly = pantryLy + provision.y;
      const flz = pantryLz + 0.04;
      food.position.set(
        worldTransform.x + flx * cosR + flz * sinR,
        worldTransform.y + fly,
        worldTransform.z - flx * sinR + flz * cosR
      );
      food.rotation.y = worldTransform.rotY;
      resources.add(food);
    } else {
      food.position.set(provision.x, provision.y, 0.04);
      pantry.add(food);
    }
    register(food, {
      name: getItemName(provision.id),
      getName: () => getItemName(provision.id),
      desc: t('prop.pantryFoodDesc'),
      getDesc: () => t('prop.pantryFoodDesc'),
      pickupItemId: provision.id,
      getPickupLabel: () => t('prop.pantryTake'),
      kickable: true,
      isDynamic: true,
      resting: true,
      mass: Math.max(0.25, ITEM_CATALOG[provision.id].weightKg),
      radius: 0.2,
      onGroundYOffset: provision.shape === 'jar' ? 0.14 : 0.1,
      rigidBodySpec: {
        shape:
          provision.shape === 'loaf'
            ? { kind: 'cuboid', hx: 0.22, hy: 0.11, hz: 0.14 }
            : provision.shape === 'sausage'
              ? { kind: 'cylinder', halfHeight: 0.2, radius: 0.065, axis: 'x' }
              : { kind: 'cylinder', halfHeight: 0.14, radius: 0.115, axis: 'y' },
        restitution: 0.14,
        friction: 0.82,
        groundLinearDamping: 2.2,
        groundAngularDamping: 4.0,
      },
    });
  }
}
