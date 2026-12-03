import * as THREE from 'three';
import { t } from '../../../i18n/i18n';
import { getTerrainHeight } from '../../terrainMath';
import { freezeStaticObject } from '../../staticTransforms';
import { PropSharedAssets } from '../propMaterials';
import { PropBuildContext } from '../propTypes';

export function buildWaterWell(
  ctx: PropBuildContext,
  assets: PropSharedAssets,
  wx: number,
  wz: number,
  label: string,
  stale: boolean
): void {
  const wy = getTerrainHeight(wx, wz);
  const wellGroup = new THREE.Group();
  wellGroup.position.set(wx, wy, wz);
  wellGroup.userData.debugLayer = 'well';
  wellGroup.userData.debugName = stale ? `Decrepit Well (${label})` : `Spring Well (${label})`;
  wellGroup.userData.debugMeta = { stale, label };

  const wellShadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
  wellShadowGeo.rotateX(-Math.PI / 2);
  const wellShadow = new THREE.Mesh(wellShadowGeo, assets.contactShadowMat);
  wellShadow.position.y = 0.03;
  wellGroup.add(wellShadow);
  ctx.resources.own(wellShadowGeo);

  const stoneGeo = new THREE.CylinderGeometry(0.92, 1.04, stale ? 0.84 : 1.0, 12);
  const stoneCyl = new THREE.Mesh(stoneGeo, assets.stonePlinthMat);
  stoneCyl.position.y = stale ? 0.42 : 0.5;
  if (stale) stoneCyl.rotation.z = 0.07;
  stoneCyl.castShadow = ctx.shadows;
  stoneCyl.receiveShadow = true;
  wellGroup.add(stoneCyl);
  ctx.resources.own(stoneGeo);

  const waterDiscGeo = new THREE.CircleGeometry(0.76, 12);
  waterDiscGeo.rotateX(-Math.PI / 2);
  const waterDisc = new THREE.Mesh(
    waterDiscGeo,
    stale ? assets.staleWellWaterMat : assets.cleanWellWaterMat
  );
  waterDisc.position.y = stale ? 0.72 : 0.84;
  wellGroup.add(waterDisc);
  ctx.resources.own(waterDiscGeo);

  if (!stale) {
    const postGeo = new THREE.BoxGeometry(0.14, 2.0, 0.14);
    const roofGeo = new THREE.ConeGeometry(1.42, 0.96, 4);
    ctx.resources.own(postGeo, roofGeo);
    [-0.85, 0.85].forEach((px) => {
      const post = new THREE.Mesh(postGeo, assets.timberTrimMat);
      post.position.set(px, 1.5, 0);
      post.castShadow = ctx.shadows;
      wellGroup.add(post);
    });
    const wellRoof = new THREE.Mesh(roofGeo, assets.shingleMat);
    wellRoof.position.y = 2.85;
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.castShadow = ctx.shadows;
    wellGroup.add(wellRoof);
    ctx.shelters.add({
      id: `well_roof_${wx.toFixed(1)}_${wz.toFixed(1)}`,
      x: wx,
      z: wz,
      yaw: 0,
      halfW: 1.38,
      halfD: 1.38,
      floorY: wy,
      shape: 'circle',
      roofOnly: true,
      roof: { eaveY: wy + 2.37, rise: 0.96, axis: 'x' },
    });
    const wellRoofCol = ctx.addBoxCollider(wx, wz, 1.9, 1.9, wy + 2.37, 0.96, false);
    wellRoofCol.overhead = true;
  } else {
    const brokenPostGeo = new THREE.BoxGeometry(0.13, 1.25, 0.13);
    ctx.resources.own(brokenPostGeo);
    const post = new THREE.Mesh(brokenPostGeo, assets.timberTrimMat);
    post.position.set(-0.82, 1.0, 0);
    post.rotation.z = 0.22;
    wellGroup.add(post);
  }

  ctx.resources.add(wellGroup);
  freezeStaticObject(wellGroup);
  ctx.structureNodes.push({ obj: wellGroup, x: wx, z: wz, maxDistSq: 220 * 220 });
  ctx.circleColliders.push({ x: wx, z: wz, r: 1.1 });

  ctx.registerInteractive(stoneCyl, {
    name: stale ? t('prop.wellDecrepitName', { label }) : t('prop.wellCleanName', { label }),
    desc: stale ? t('prop.wellDecrepitDesc') : t('prop.wellCleanDesc'),
    getName: () =>
      stale ? t('prop.wellDecrepitName', { label }) : t('prop.wellCleanName', { label }),
    getDesc: () => (stale ? t('prop.wellDecrepitDesc') : t('prop.wellCleanDesc')),
    onUse: () => {
      if (ctx.handlers?.onRefillWell) {
        ctx.handlers.onRefillWell(stale ? 'stale_well' : 'clean_well', { x: wx, y: wy, z: wz });
      } else {
        ctx.sound.playFootstep('water');
        ctx.showToast(stale ? t('prop.wellDecrepitUse') : t('prop.wellCleanUse'));
      }
    },
    onTouch: () => ctx.showToast(stale ? t('prop.wellDecrepitTouch') : t('prop.wellCleanTouch')),
  });
}
