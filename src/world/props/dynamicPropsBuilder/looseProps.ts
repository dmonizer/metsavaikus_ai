import * as THREE from 'three';
import type { AuthoredModel } from '../authoredModel';
import { createPropContainerState } from '../../../game/containerState';
import { getBottleWeightKg, ItemId, ITEM_CATALOG } from '../../../game/itemCatalog';
import { getItemName, t } from '../../../i18n/i18n';
import { ROAD_STYLES } from '../../roadStyles';
import { extractGeometryVertices } from '../../rigidBodyWorld/shapeFactory';
import { canPlaceStoneAt, distToRoadDetail, getTerrainHeight } from '../../terrainMath';
import type { WorldBlueprint } from '../../worldBlueprint/types';
import { buildWoodenCrateVisual, registerContainerCrate } from '../containerVisuals';
import type {
  InteractiveEntry,
  PropBuildContext,
  SpawnCrateOptions,
  SpawnPickupOptions,
} from '../propTypes';
import type { PlacedPropRecord } from './spawnRecords';

const BARREL_HEIGHT = 0.95;
const AUTHORED_BARREL_SCALE = 1.12;

export interface LooseProps {
  spawnCrate: (x: number, z: number, sizeOrOpts?: number | SpawnCrateOptions) => InteractiveEntry;
  spawnBarrel: (x: number, z: number) => void;
  spawnStone: (x: number, z: number) => void;
  spawnScatteredStones: (bp: WorldBlueprint) => void;
  spawnCatalogItemPickup: (
    x: number,
    z: number,
    itemId: ItemId,
    opts?: SpawnPickupOptions
  ) => {
    x: number;
    y: number;
    z: number;
    itemId: ItemId;
    entry: InteractiveEntry;
  };
}

export function createLooseProps(
  ctx: PropBuildContext,
  pickupItems: PlacedPropRecord[],
  woodHitProxyGeo: THREE.BufferGeometry,
  woodHitProxyMat: THREE.Material,
  barrelModel?: AuthoredModel
): LooseProps {
  const crateMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.plankWood,
    normalMap: ctx.textures.plankNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0x856a49,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.48,
  });
  const barrelFallback = barrelModel ? undefined : new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, BARREL_HEIGHT, 14),
    new THREE.MeshStandardMaterial({ color: 0x5c372a, roughness: 0.58, metalness: 0.45 })
  );
  if (barrelFallback) ctx.resources.own(barrelFallback.geometry, barrelFallback.material);
  const stonePropMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.boulderGranite,
    normalMap: ctx.textures.fieldstoneNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.86,
    metalness: 0.02,
  });
  ctx.resources.own(crateMat, stonePropMat);

  let outdoorCrateCounter = 0;

  function spawnCrate(
    x: number,
    z: number,
    sizeOrOpts?: number | SpawnCrateOptions
  ): InteractiveEntry {
    const opts = typeof sizeOrOpts === 'number' ? { size: sizeOrOpts } : (sizeOrOpts ?? {});
    const size = opts.size ?? 0.72;
    const baseY = opts.yOverride ?? getTerrainHeight(x, z);
    const y = baseY + size / 2;
    const container = createPropContainerState(
      `outdoor_crate_${outdoorCrateCounter++}`,
      t('prop.woodenCrate'),
      1.8,
      24,
      opts.items
    );
    const visual = buildWoodenCrateVisual(ctx, size, size, size, crateMat);
    visual.group.position.set(x, y, z);
    ctx.resources.add(visual.group);
    const entry = registerContainerCrate({
      ctx,
      visual,
      container,
      width: size,
      height: size,
      depth: size,
      getName: () => t('prop.woodenCrate'),
      getDesc: () => t('prop.woodenCrateDesc'),
    });
    ctx.markLightShadowsDirty();
    return entry;
  }

  function spawnBarrel(x: number, z: number): void {
    const yOffset = BARREL_HEIGHT / 2;
    const mesh = barrelFallback?.clone() ?? new THREE.Group();
    if (barrelModel) {
      mesh.add(barrelModel.place(ctx.resources, {
        castShadow: ctx.shadows,
        yOffset,
        scale: AUTHORED_BARREL_SCALE,
      }));
    }
    mesh.position.set(x, getTerrainHeight(x, z) + yOffset, z);
    mesh.castShadow = ctx.shadows;
    mesh.receiveShadow = true;
    ctx.resources.add(mesh);
    ctx.registerInteractive(mesh, {
      name: t('prop.oilDrum'),
      desc: t('prop.oilDrumDesc'),
      getName: () => t('prop.oilDrum'),
      getDesc: () => t('prop.oilDrumDesc'),
      carryable: false,
      kickable: true,
      isDynamic: true,
      resting: true,
      materialType: 'metal',
      radius: 0.42,
      mass: 2.5,
      onGroundYOffset: yOffset,
      rigidBodySpec: {
        shape: { kind: 'cylinder', halfHeight: BARREL_HEIGHT * 0.5, radius: 0.34, axis: 'y' },
        restitution: 0.18,
        friction: 0.68,
        linearDamping: 0.14,
        angularDamping: 0.35,
        groundLinearDamping: 1.2,
        groundAngularDamping: 2.6,
      },
    });
  }

  function spawnStone(x: number, z: number): void {
    const r = 0.18 + ctx.rand() * 0.12;
    const y = getTerrainHeight(x, z) + r;
    const stoneGeo = new THREE.DodecahedronGeometry(r, 0);
    ctx.resources.own(stoneGeo);
    const mesh = new THREE.Mesh(stoneGeo, stonePropMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = ctx.shadows;
    mesh.receiveShadow = true;
    ctx.resources.add(mesh);
    ctx.registerInteractive(mesh, {
      name: t('prop.fieldstoneName'),
      desc: t('prop.fieldstoneDesc'),
      getName: () => t('prop.fieldstoneName'),
      getDesc: () => t('prop.fieldstoneDesc'),
      carryable: true,
      kickable: true,
      isDynamic: true,
      resting: true,
      materialType: 'stone',
      radius: r,
      mass: 1.2,
      onGroundYOffset: r,
      rigidBodySpec: {
        shape: {
          kind: 'convexHull',
          vertices: extractGeometryVertices(stoneGeo),
          fallbackRadius: r,
        },
        restitution: 0.26,
        friction: 0.78,
        linearDamping: 0.08,
        angularDamping: 0.28,
        groundLinearDamping: 1.6,
        groundAngularDamping: 3.6,
        ccdEnabled: true,
      },
    });
  }

  function spawnScatteredStones(bp: WorldBlueprint): void {
    for (let i = 0; i < 48; i++) {
      const sx = (ctx.rand() - 0.5) * 900;
      const sz = (ctx.rand() - 0.5) * 900;
      const stoneRoad = distToRoadDetail(sx, sz, bp);
      if (canPlaceStoneAt(sx, sz, bp) && stoneRoad.dist > ROAD_STYLES[stoneRoad.kind].propClearance) {
        spawnStone(sx, sz);
      }
    }
  }

  function spawnCatalogItemPickup(
    x: number,
    z: number,
    itemId: ItemId,
    opts?: SpawnPickupOptions
  ): { x: number; y: number; z: number; itemId: ItemId; entry: InteractiveEntry } {
    const def = ITEM_CATALOG[itemId];
    const y = opts?.yOverride ?? getTerrainHeight(x, z) + 0.16;
    const itemGroup = new THREE.Group();
    itemGroup.position.set(x, y, z);
    itemGroup.rotation.y = ctx.rand() * Math.PI * 2;
    itemGroup.userData.debugLayer = 'pickup';
    itemGroup.userData.debugName = def.name;
    itemGroup.userData.debugMeta = { itemId, category: def.category, weightKg: def.weightKg };

    const catColor =
      def.category === 'water'
        ? 0x3b7699
        : def.category === 'food'
          ? 0x9c6538
          : def.category === 'clothing'
            ? 0x3c5942
            : def.category === 'camp'
              ? 0x5c6d45
              : def.category === 'navigation'
                ? 0xb58d46
                : 0x4f565d;
    const mat = new THREE.MeshStandardMaterial({
      color: catColor,
      roughness: def.category === 'water' ? 0.35 : 0.78,
      metalness: def.category === 'water' || def.category === 'gear' ? 0.25 : 0.04,
    });
    const bodyGeo =
      def.category === 'water'
        ? new THREE.CylinderGeometry(0.085, 0.085, 0.28, 12)
        : def.category === 'camp'
          ? new THREE.CylinderGeometry(0.14, 0.14, 0.42, 10)
          : new THREE.BoxGeometry(0.28, 0.16, 0.22);
    if (def.category === 'camp') {
      bodyGeo.rotateZ(Math.PI / 2);
    }
    const bodyMesh = new THREE.Mesh(bodyGeo, mat);
    bodyMesh.castShadow = ctx.shadows;
    bodyMesh.receiveShadow = true;
    const hitProxy = new THREE.Mesh(woodHitProxyGeo, woodHitProxyMat);
    itemGroup.add(bodyMesh, hitProxy);
    ctx.resources.add(itemGroup);
    ctx.resources.own(mat, bodyGeo);

    const itemMass = opts?.bottle ? Math.max(0.25, getBottleWeightKg(opts.bottle)) : Math.max(0.3, def.weightKg);
    const entry = ctx.registerInteractive(itemGroup, {
      name: getItemName(itemId),
      desc: def.description,
      getName: () => getItemName(itemId),
      getDesc: () => def.description,
      pickupItemId: itemId,
      pickupLabel: getItemName(itemId),
      getPickupLabel: () => getItemName(itemId),
      carryable: false,
      kickable: true,
      isDynamic: true,
      resting: opts?.resting ?? true,
      droppedBottle: opts?.bottle ? { ...opts.bottle } : undefined,
      radius: 0.2,
      mass: itemMass,
      onGroundYOffset: 0.14,
      rigidBodySpec: {
        shape:
          def.category === 'water'
            ? { kind: 'cylinder', halfHeight: 0.14, radius: 0.085, axis: 'y' }
            : def.category === 'camp'
              ? { kind: 'cylinder', halfHeight: 0.21, radius: 0.14, axis: 'x' }
              : { kind: 'cuboid', hx: 0.14, hy: 0.08, hz: 0.11 },
        restitution: def.category === 'water' ? 0.2 : 0.14,
        friction: 0.8,
        linearDamping: 0.12,
        angularDamping: 0.35,
        groundLinearDamping: 2.2,
        groundAngularDamping: 4.0,
        ccdEnabled: true,
      },
    });
    if (opts && (opts.vx !== undefined || opts.vy !== undefined || opts.vz !== undefined)) {
      entry.vel.set(opts.vx ?? 0, opts.vy ?? 0, opts.vz ?? 0);
      entry.resting = false;
    }
    pickupItems.push({ x, z, entry });
    ctx.markLightShadowsDirty();
    return { x, y, z, itemId, entry };
  }

  return {
    spawnCrate,
    spawnBarrel,
    spawnStone,
    spawnScatteredStones,
    spawnCatalogItemPickup,
  };
}
