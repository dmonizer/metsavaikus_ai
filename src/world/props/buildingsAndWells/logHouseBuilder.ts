import * as THREE from 'three';
import { ItemId } from '../../../game/itemCatalog';
import { ShelterQuality } from '../../../game/survivalEngine';
import { t } from '../../../i18n/i18n';
import { buildPantry } from '../../pantry';
import { BoxCollider } from '../../spatialPhysics';
import { getTerrainHeight } from '../../terrainMath';
import { HutDecayState } from '../../worldBlueprint';
import { PropSharedAssets } from '../propMaterials';
import { PropBuildContext } from '../propTypes';
import { addLogHouseColliders, buildLogHouseShell, type LogHouseSpec } from './houseShell';

export interface LogHouseOptions {
  w?: number;
  d?: number;
  h?: number;
  roofStyle?: 'thatch' | 'shingle';
  warmWood?: boolean;
  abandoned?: boolean;
  decayState?: HutDecayState;
  porch?: boolean;
  name?: string;
  pantry?: boolean;
}

export interface LogHouseBuilder {
  buildEstonianLogHouse: (x: number, z: number, rotY: number, opts?: LogHouseOptions) => void;
}

export function createLogHouseBuilder(
  ctx: PropBuildContext,
  assets: PropSharedAssets
): LogHouseBuilder {
  let crateCounter = 0;

  function buildEstonianLogHouse(
    x: number,
    z: number,
    rotY: number,
    opts: LogHouseOptions = {}
  ): void {
    const w = opts.w ?? 8.4;
    const d = opts.d ?? 5.6;
    const h = opts.h ?? 2.75;
    const roofStyle = opts.roofStyle ?? 'thatch';
    const roofOverhang = 0.84;
    const roofH = roofStyle === 'thatch' ? 2.95 : 2.55;
    const wallMat = opts.warmWood ? assets.warmLogMat : assets.weatheredLogMat;
    const abandoned = !!opts.abandoned;
    const decay: HutDecayState = opts.decayState ?? 'intact';
    const name = opts.name ?? 'Rehemaja';

    const y = getTerrainHeight(x, z);
    const buildingId = `house_${x}_${z}`;
    let doorOpenRef = false;
    ctx.shelters.add({
      id: buildingId,
      x,
      z,
      yaw: rotY,
      halfW: w / 2,
      halfD: d / 2,
      floorY: y + 0.43,
      shelter:
        decay === 'intact' || decay === 'sagging'
          ? {
              quality: !abandoned && decay === 'intact' ? 'warm_house' : 'drafty_hut',
              label: name,
            }
          : undefined,
      roof:
        decay === 'intact'
          ? {
              eaveY: y + 0.4 + h - 0.16 + (roofH * roofOverhang) / (d / 2 + roofOverhang),
              rise: (roofH * (d / 2)) / (d / 2 + roofOverhang),
              axis: 'z',
            }
          : undefined,
    });
    if (decay === 'intact') {
      ctx.shelters.add({
        id: `${buildingId}_overhang`,
        x,
        z,
        yaw: rotY,
        halfW: w / 2 + roofOverhang * 0.95,
        halfD: d / 2 + roofOverhang,
        floorY: y + 0.43,
        roofOnly: true,
        roof: {
          eaveY: y + 0.4 + h - 0.16,
          rise: roofH,
          axis: 'z',
        },
      });
    }
    const drainageX = x + Math.cos(rotY) * (w / 2 + 0.4);
    const drainageZ = z - Math.sin(rotY) * (w / 2 + 0.4);
    ctx.structureMetas.push({
      id: buildingId,
      x,
      z,
      yaw: rotY,
      halfW: w / 2,
      halfD: d / 2,
      abandoned,
      decay,
      roofMaterial: roofStyle,
      wallMaterial: 'wood',
      hasDoor: decay !== 'ruins',
      getDoorOpen: () => doorOpenRef,
      roofDrainagePoint:
        decay === 'intact' || decay === 'sagging'
          ? { x: drainageX, y: y + 2.4, z: drainageZ }
          : undefined,
    });
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotY;
    group.userData.debugLayer = 'structure';
    group.userData.debugName = name;
    group.userData.debugMeta = { buildingId, decay, abandoned, roofStyle };
    ctx.resources.add(group);
    ctx.structureNodes.push({ obj: group, x, z, maxDistSq: 255 * 255 });

    const shadowGeo = new THREE.PlaneGeometry(w + 2.4, d + 2.4);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowQuad = new THREE.Mesh(shadowGeo, assets.contactShadowMat);
    shadowQuad.position.y = 0.03;
    group.add(shadowQuad);
    ctx.resources.own(shadowGeo);

    const logHouseSpec: LogHouseSpec = {
      group,
      x,
      z,
      y,
      rotY,
      w,
      d,
      h,
      roofOverhang,
      roofH,
      roofStyle,
      abandoned,
      decay,
      buildingId,
      wallMaterial: wallMat,
      porch: !!opts.porch,
    };
    const logHouseMetrics = buildLogHouseShell(ctx, assets, logHouseSpec);
    const { doorWidth, wallThick } = logHouseMetrics;

    let doorCollider: BoxCollider | null = null;
    if (decay !== 'ruins') {
      const doorPivot = new THREE.Group();
      doorPivot.position.set(-doorWidth / 2, 0.4, d / 2 - wallThick / 2);
      const doorMat = new THREE.MeshStandardMaterial({
        map: ctx.textures.plankWood,
        normalMap: ctx.textures.plankNormal,
        normalScale: new THREE.Vector2(0.9, 0.9),
        color: abandoned ? 0x544c42 : 0x6f5438,
        roughness: 0.9,
        metalness: 0.0,
        envMapIntensity: 0.45,
      });
      const doorGeo = new THREE.BoxGeometry(doorWidth - 0.04, h - 0.72, 0.1);
      ctx.resources.own(doorMat, doorGeo);
      const doorMesh = new THREE.Mesh(doorGeo, doorMat);
      doorMesh.position.set(doorWidth / 2, (h - 0.72) / 2, 0);
      doorMesh.castShadow = true;
      doorMesh.receiveShadow = true;
      doorPivot.add(doorMesh);
      group.add(doorPivot);

      let doorOpen = abandoned && ctx.rand() > 0.3;
      doorOpenRef = doorOpen;
      doorPivot.rotation.y = doorOpen ? -Math.PI * 0.58 : 0;

      const c = Math.cos(rotY);
      const s = Math.sin(rotY);
      const lx = 0;
      const lz = d / 2 - wallThick / 2;
      const wx = x + lx * c + lz * s;
      const wz = z - lx * s + lz * c;
      const ww = Math.abs(doorWidth * c) + Math.abs(wallThick * s);
      const wd = Math.abs(doorWidth * s) + Math.abs(wallThick * c);
      doorCollider = ctx.addBoxCollider(wx, wz, ww, wd, y + 0.4, h - 0.72, false);
      doorCollider.frame = { x: wx, z: wz, yaw: rotY, halfW: doorWidth / 2, halfD: wallThick / 2 };
      doorCollider.active = !doorOpen;

      const doorId = `door_${buildingId}`;
      doorMesh.userData.debugLayer = 'door';
      doorMesh.userData.debugName = abandoned ? 'Old Cabin Door' : `${name} Door`;
      doorMesh.userData.debugMeta = { doorId, buildingId, abandoned };
      ctx.registerInteractive(doorMesh, {
        name: abandoned ? t('prop.oldCabinDoor') : t('prop.namedDoor', { name }),
        desc: abandoned ? t('prop.doorDescAbandoned') : t('prop.doorDescIntact'),
        getName: () => (abandoned ? t('prop.oldCabinDoor') : t('prop.namedDoor', { name })),
        getDesc: () => (abandoned ? t('prop.doorDescAbandoned') : t('prop.doorDescIntact')),
        ownCollider: doorCollider ?? undefined,
        onUse: () => {
          doorOpen = !doorOpen;
          doorOpenRef = doorOpen;
          ctx.markLightShadowsDirty();
          if (doorCollider) doorCollider.active = !doorOpen;
          doorPivot.rotation.y = doorOpen ? -Math.PI * 0.58 : 0;
          if (ctx.handlers?.onDoorToggle) {
            ctx.handlers.onDoorToggle({
              doorId,
              buildingId,
              open: doorOpen,
              abandoned,
              x: wx,
              y: y + 1.25,
              z: wz,
            });
          } else {
            ctx.sound.playImpact(0.7);
          }
          ctx.showToast(doorOpen ? t('prop.doorOpened') : t('prop.doorClosed'));
        },
        onTouch: () =>
          ctx.showToast(abandoned ? t('prop.doorTouchAbandoned') : t('prop.doorTouchIntact')),
      });
    }

    if (opts.pantry && !abandoned && decay === 'intact') {
      buildPantry(group, w, d, ctx.registerInteractive, ctx.resources);
    }

    if (decay === 'intact' || decay === 'sagging') {
      const bedShelter: ShelterQuality =
        !abandoned && decay === 'intact' ? 'warm_house' : 'drafty_hut';
      const bedGroup = new THREE.Group();
      const bedLx = -w * 0.28;
      const bedLz = -d * 0.12;
      bedGroup.position.set(bedLx, 0.43, bedLz);

      const frameGeo = new THREE.BoxGeometry(1.05, 0.34, 1.95);
      const blanketGeo = new THREE.BoxGeometry(0.98, 0.16, 1.52);
      const pillowGeo = new THREE.BoxGeometry(0.76, 0.14, 0.36);
      ctx.resources.own(frameGeo, blanketGeo, pillowGeo);

      const frameMesh = new THREE.Mesh(frameGeo, assets.timberTrimMat);
      frameMesh.position.y = 0.17;
      const blanketMesh = new THREE.Mesh(blanketGeo, assets.bedWoolMat);
      blanketMesh.position.set(0, 0.39, 0.18);
      const pillowMesh = new THREE.Mesh(pillowGeo, assets.bedLinenMat);
      pillowMesh.position.set(0, 0.42, -0.72);
      bedGroup.add(frameMesh, blanketMesh, pillowMesh);
      group.add(bedGroup);

      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      const bedWorldX = x + bedLx * cosR + bedLz * sinR;
      const bedWorldZ = z - bedLx * sinR + bedLz * cosR;

      ctx.registerInteractive(bedGroup, {
        name: abandoned ? t('prop.bunkName', { name }) : t('prop.bedName', { name }),
        desc: bedShelter === 'warm_house' ? t('prop.bedDescWarm') : t('prop.bedDescDrafty'),
        getName: () => (abandoned ? t('prop.bunkName', { name }) : t('prop.bedName', { name })),
        getDesc: () =>
          bedShelter === 'warm_house' ? t('prop.bedDescWarm') : t('prop.bedDescDrafty'),
        onUse: () => {
          ctx.handlers?.onOpenSleep?.({
            kind: 'bed',
            label: abandoned ? t('prop.bunkName', { name }) : t('prop.bedSpotLabel', { name }),
            x: bedWorldX,
            y: y + 0.85,
            z: bedWorldZ,
            shelter: bedShelter,
          });
        },
        onTouch: () =>
          ctx.showToast(
            bedShelter === 'warm_house' ? t('prop.bedTouchWarm') : t('prop.bedTouchDrafty')
          ),
      });

      if (!abandoned || decay === 'intact') {
        const crateId = `crate_${crateCounter++}`;
        const crateLx = w * 0.27;
        const crateLz = -d * 0.24;
        const crateGeo = new THREE.BoxGeometry(0.74, 0.56, 0.54);
        ctx.resources.own(crateGeo);
        const crateMesh = new THREE.Mesh(crateGeo, assets.crateWoodMat);
        crateMesh.position.set(crateLx, 0.43 + 0.28, crateLz);
        group.add(crateMesh);

        const lootPool: Array<Array<{ itemId: ItemId; qty: number }>> = [
          [
            { itemId: 'rye_bread', qty: 1 },
            { itemId: 'smoked_sausage', qty: 1 },
            { itemId: 'matches', qty: 1 },
          ],
          [
            { itemId: 'raw_steak', qty: 1 },
            { itemId: 'chocolate_bar', qty: 1 },
            { itemId: 'extra_battery', qty: 1 },
          ],
          [
            { itemId: 'dried_berries', qty: 1 },
            { itemId: 'chocolate_bar', qty: 1 },
            { itemId: 'matches', qty: 1 },
          ],
          [
            { itemId: 'smoked_sausage', qty: 1 },
            { itemId: 'extra_battery', qty: 1 },
          ],
        ];
        const crateLoot = lootPool[crateCounter % lootPool.length];
        let looted = false;

        ctx.registerInteractive(crateMesh, {
          name: abandoned ? t('prop.oldSupplyBox') : t('prop.pantryCrate', { name }),
          desc: t('prop.crateDesc'),
          getName: () => (abandoned ? t('prop.oldSupplyBox') : t('prop.pantryCrate', { name })),
          getDesc: () => t('prop.crateDesc'),
          onUse: () => {
            if (looted) {
              ctx.showToast(t('prop.crateEmpty'));
              return;
            }
            looted = true;
            crateMesh.scale.y = 0.72;
            crateMesh.position.y = 0.43 + 0.2;
            ctx.sound.playImpact(0.5);
            ctx.handlers?.onLootCrate?.(
              crateId,
              abandoned ? t('prop.oldSupplyBox') : t('prop.pantryCrate', { name }),
              crateLoot
            );
          },
          onTouch: () =>
            ctx.showToast(looted ? t('prop.crateTouchEmpty') : t('prop.crateTouchFull')),
        });
      }
    }

    addLogHouseColliders(ctx, logHouseSpec, logHouseMetrics);
  }

  return { buildEstonianLogHouse };
}
