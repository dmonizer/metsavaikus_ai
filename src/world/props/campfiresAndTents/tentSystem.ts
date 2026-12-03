import * as THREE from 'three';
import { t } from '../../../i18n/i18n';
import { containsFootprint } from '../../shelterGeometry';
import { BoxCollider } from '../../spatialPhysics';
import { SWAMP_WATER_Y, getTerrainHeight } from '../../terrainMath';
import { PropSharedAssets } from '../propMaterials';
import { CampfireInfo, PropBuildContext, TentEntry, TentInfo } from '../propTypes';
import { CampfiresSystem } from './campfireSystem';

export interface TentsSystem {
  tents: TentEntry[];
  placePlayerCampfire: (x: number, z: number) => { ok: boolean; campfire?: CampfireInfo; message: string };
  placePlayerTent: (x: number, z: number, yaw: number) => { ok: boolean; tent?: TentInfo; message: string };
  packUpPlayerTent: (tentId: string) => boolean;
  getTents: () => TentInfo[];
}

export function createTentsSystem(
  ctx: PropBuildContext,
  assets: PropSharedAssets,
  campfiresSys: CampfiresSystem
): TentsSystem {
  const tents: TentEntry[] = [];
  let tentCounter = 0;

  const tentRainflyMat = new THREE.MeshStandardMaterial({
    color: 0x4b6e47,
    emissive: 0x1b2b1a,
    emissiveIntensity: 0.65,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const tentInnerMat = new THREE.MeshStandardMaterial({
    color: 0x202b22,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const tentGroundsheetMat = new THREE.MeshStandardMaterial({
    color: 0x2a312c,
    roughness: 0.68,
    metalness: 0.06,
  });
  const tentPadMat = new THREE.MeshStandardMaterial({
    color: 0xc27b3c,
    roughness: 0.86,
    metalness: 0.0,
  });
  const tentPoleMat = new THREE.MeshStandardMaterial({
    color: 0xbac4c9,
    roughness: 0.28,
    metalness: 0.78,
  });
  const tentGuyLineMat = new THREE.MeshStandardMaterial({
    color: 0xd6c79c,
    roughness: 0.82,
    metalness: 0.05,
  });
  ctx.resources.own(
    tentRainflyMat,
    tentInnerMat,
    tentGroundsheetMat,
    tentPadMat,
    tentPoleMat,
    tentGuyLineMat
  );

  function packUpPlayerTent(tentId: string): boolean {
    const idx = tents.findIndex((tt) => tt.id === tentId);
    if (idx < 0) return false;
    const target = tents[idx];
    tents.splice(idx, 1);
    ctx.shelters.remove(tentId);
    ctx.markLightShadowsDirty();

    for (const col of target.colliders) {
      col.active = false;
      const cIdx = ctx.boxColliders.indexOf(col);
      if (cIdx >= 0) ctx.boxColliders.splice(cIdx, 1);
    }

    target.interactiveEntry.gathered = true;
    ctx.interactiveIndex.delete(target.interactiveEntry);
    ctx.resources.detach(target.group);

    const ioIdx = ctx.interactiveObjects.indexOf(target.interactiveEntry);
    if (ioIdx >= 0) ctx.interactiveObjects.splice(ioIdx, 1);
    const imIdx = ctx.interactiveMeshes.indexOf(target.group);
    if (imIdx >= 0) ctx.interactiveMeshes.splice(imIdx, 1);

    for (const geo of target.geometries) {
      geo.dispose();
    }
    return true;
  }

  function placePlayerTent(
    x: number,
    z: number,
    yaw: number
  ): { ok: boolean; tent?: TentInfo; message: string } {
    const groundY = getTerrainHeight(x, z);
    if (groundY <= SWAMP_WATER_Y + 0.14) {
      return { ok: false, message: t('prop.tentTooWet') };
    }
    if (ctx.shelters.footprints.some((area) => containsFootprint(area, x, z, 2.1))) {
      return { ok: false, message: t('prop.tentBlocked') };
    }
    for (let i = 0; i < ctx.boxColliders.length; i++) {
      const b = ctx.boxColliders[i];
      if (!b.active) continue;
      if (x >= b.minX - 1.15 && x <= b.maxX + 1.15 && z >= b.minZ - 1.15 && z <= b.maxZ + 1.15) {
        return { ok: false, message: t('prop.tentBlocked') };
      }
    }
    for (let i = 0; i < ctx.circleColliders.length; i++) {
      const c = ctx.circleColliders[i];
      const dx = x - c.x;
      const dz = z - c.z;
      const minR = c.r + 1.05;
      if (dx * dx + dz * dz < minR * minR) {
        return { ok: false, message: t('prop.tentBlocked') };
      }
    }
    for (let i = 0; i < campfiresSys.campfires.length; i++) {
      const dx = x - campfiresSys.campfires[i].x;
      const dz = z - campfiresSys.campfires[i].z;
      if (dx * dx + dz * dz < 2.2 * 2.2) {
        return { ok: false, message: t('prop.tentBlocked') };
      }
    }
    for (let i = 0; i < tents.length; i++) {
      const dx = x - tents[i].x;
      const dz = z - tents[i].z;
      if (dx * dx + dz * dz < 3.0 * 3.0) {
        return { ok: false, message: t('prop.tentBlocked') };
      }
    }

    const id = `tent_player_${++tentCounter}`;
    ctx.shelters.add({
      id,
      x,
      z,
      yaw,
      temporary: true,
      halfW: 1.06,
      halfD: 1.33,
      floorY: groundY + 0.08,
      shelter: { quality: 'tent', label: t('prop.tentSpotLabel') },
      roof: { eaveY: groundY + 0.08, rise: 1.3, axis: 'x' },
    });
    const tentGroup = new THREE.Group();
    tentGroup.position.set(x, groundY, z);
    tentGroup.rotation.y = yaw;
    const geos: THREE.BufferGeometry[] = [];

    const shadowGeo = new THREE.PlaneGeometry(3.2, 3.6);
    shadowGeo.rotateX(-Math.PI / 2);
    geos.push(shadowGeo);
    const shadowMesh = new THREE.Mesh(shadowGeo, assets.contactShadowMat);
    shadowMesh.position.y = 0.025;
    tentGroup.add(shadowMesh);

    const floorGeo = new THREE.BoxGeometry(1.92, 0.08, 2.48);
    geos.push(floorGeo);
    const floorMesh = new THREE.Mesh(floorGeo, tentGroundsheetMat);
    floorMesh.position.set(0, 0.04, 0);
    floorMesh.receiveShadow = true;
    tentGroup.add(floorMesh);

    const padGeo = new THREE.BoxGeometry(0.84, 0.055, 1.92);
    geos.push(padGeo);
    const padMesh = new THREE.Mesh(padGeo, tentPadMat);
    padMesh.position.set(-0.18, 0.1, -0.05);
    padMesh.receiveShadow = true;
    tentGroup.add(padMesh);

    const ridgeH = 1.38;
    const halfSpan = 1.06;
    const slopeLen = Math.hypot(halfSpan, ridgeH - 0.08);
    const slopeAngle = Math.atan2(halfSpan, ridgeH - 0.08);
    const flyLen = 2.66;

    const panelGeo = new THREE.BoxGeometry(slopeLen, 0.035, flyLen);
    geos.push(panelGeo);
    const leftFly = new THREE.Mesh(panelGeo, tentRainflyMat);
    leftFly.position.set(-halfSpan * 0.5, 0.08 + (ridgeH - 0.08) * 0.5, 0);
    leftFly.rotation.z = Math.PI * 0.5 - slopeAngle;
    leftFly.castShadow = ctx.shadows;
    leftFly.receiveShadow = true;

    const rightFly = new THREE.Mesh(panelGeo, tentRainflyMat);
    rightFly.position.set(halfSpan * 0.5, 0.08 + (ridgeH - 0.08) * 0.5, 0);
    rightFly.rotation.z = -(Math.PI * 0.5 - slopeAngle);
    rightFly.castShadow = ctx.shadows;
    rightFly.receiveShadow = true;
    tentGroup.add(leftFly, rightFly);

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-0.98, 0.06);
    gableShape.lineTo(0.98, 0.06);
    gableShape.lineTo(0, ridgeH - 0.02);
    gableShape.closePath();
    const gableGeo = new THREE.ShapeGeometry(gableShape);
    geos.push(gableGeo);

    const rearGable = new THREE.Mesh(gableGeo, tentRainflyMat);
    rearGable.position.set(0, 0, -1.24);
    rearGable.castShadow = ctx.shadows;
    rearGable.receiveShadow = true;
    tentGroup.add(rearGable);

    const innerBack = new THREE.Mesh(gableGeo, tentInnerMat);
    innerBack.position.set(0, 0, -1.2);
    tentGroup.add(innerBack);

    const frontPortalShape = new THREE.Shape();
    frontPortalShape.moveTo(-0.98, 0.06);
    frontPortalShape.lineTo(0.98, 0.06);
    frontPortalShape.lineTo(0, ridgeH - 0.02);
    frontPortalShape.closePath();
    const doorHole = new THREE.Path();
    doorHole.moveTo(-0.56, 0.08);
    doorHole.lineTo(0.56, 0.08);
    doorHole.lineTo(0, ridgeH - 0.24);
    doorHole.closePath();
    frontPortalShape.holes.push(doorHole);
    const frontPortalGeo = new THREE.ShapeGeometry(frontPortalShape);
    geos.push(frontPortalGeo);
    const frontPortal = new THREE.Mesh(frontPortalGeo, tentRainflyMat);
    frontPortal.position.set(0, 0, 1.24);
    frontPortal.castShadow = ctx.shadows;
    tentGroup.add(frontPortal);

    const flapGeo = new THREE.CylinderGeometry(0.065, 0.075, 1.18, 8);
    geos.push(flapGeo);
    const rolledFlap = new THREE.Mesh(flapGeo, tentRainflyMat);
    rolledFlap.position.set(0.32, 0.64, 1.27);
    rolledFlap.rotation.z = 0.48;
    tentGroup.add(rolledFlap);

    const ridgePoleGeo = new THREE.CylinderGeometry(0.024, 0.024, flyLen + 0.08, 8);
    ridgePoleGeo.rotateX(Math.PI / 2);
    geos.push(ridgePoleGeo);
    const ridgePole = new THREE.Mesh(ridgePoleGeo, tentPoleMat);
    ridgePole.position.set(0, ridgeH + 0.01, 0);
    tentGroup.add(ridgePole);

    const endPoleGeo = new THREE.CylinderGeometry(0.02, 0.022, ridgeH, 8);
    const doorPoleLen = Math.hypot(0.56, ridgeH - 0.16);
    const doorPoleGeo = new THREE.CylinderGeometry(0.017, 0.019, doorPoleLen, 8);
    geos.push(endPoleGeo, doorPoleGeo);
    const frontLeftPole = new THREE.Mesh(doorPoleGeo, tentPoleMat);
    frontLeftPole.position.set(-0.3, (ridgeH - 0.04) * 0.5, 1.27);
    frontLeftPole.rotation.z = -Math.atan2(0.56, ridgeH - 0.16);
    const frontRightPole = new THREE.Mesh(doorPoleGeo, tentPoleMat);
    frontRightPole.position.set(0.3, (ridgeH - 0.04) * 0.5, 1.27);
    frontRightPole.rotation.z = Math.atan2(0.56, ridgeH - 0.16);
    const rearPole = new THREE.Mesh(endPoleGeo, tentPoleMat);
    rearPole.position.set(0, ridgeH * 0.5, -1.29);
    tentGroup.add(frontLeftPole, frontRightPole, rearPole);

    const stakeGeo = new THREE.CylinderGeometry(0.015, 0.01, 0.24, 6);
    const guyGeo = new THREE.CylinderGeometry(0.008, 0.008, 1.18, 5);
    geos.push(stakeGeo, guyGeo);
    const corners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
    for (const [sx, sz] of corners) {
      const stake = new THREE.Mesh(stakeGeo, tentPoleMat);
      stake.position.set(sx * 1.48, 0.08, sz * 1.12);
      stake.rotation.z = sx * 0.28;
      tentGroup.add(stake);

      const guy = new THREE.Mesh(guyGeo, tentGuyLineMat);
      guy.position.set(sx * 1.12, 0.44, sz * 1.12);
      guy.rotation.z = sx * 0.72;
      tentGroup.add(guy);
    }

    ctx.resources.add(tentGroup);
    ctx.markLightShadowsDirty();

    const interactiveEntry = ctx.registerInteractive(tentGroup, {
      name: t('prop.tentName'),
      desc: t('prop.tentDesc'),
      getName: () => t('prop.tentName'),
      getDesc: () => t('prop.tentDesc'),
      getPickupLabel: () => t('prop.tentSleepAction'),
      getSecondaryActionLabel: () => t('prop.tentPackUpAction'),
      onUse: () => {
        if (ctx.handlers?.onOpenSleep) {
          ctx.handlers.onOpenSleep({
            kind: 'tent',
            label: t('prop.tentSpotLabel'),
            x,
            y: groundY + 0.15,
            z,
            shelter: 'tent',
            tentId: id,
          });
        }
      },
      onKick: () => {
        if (packUpPlayerTent(id)) {
          ctx.handlers?.onPackUpTent?.(id);
        }
      },
      onTouch: () => ctx.showToast(t('prop.tentTouch')),
    });

    const tentColliders: BoxCollider[] = [
      ctx.addLocalOrientedBoxCollider(
        x, groundY, z, yaw,
        -halfSpan * 0.5, 0.08 + (ridgeH - 0.08) * 0.5, 0,
        slopeLen, 0.06, flyLen,
        0, 0, Math.PI * 0.5 - slopeAngle, true
      ),
      ctx.addLocalOrientedBoxCollider(
        x, groundY, z, yaw,
        halfSpan * 0.5, 0.08 + (ridgeH - 0.08) * 0.5, 0,
        slopeLen, 0.06, flyLen,
        0, 0, -(Math.PI * 0.5 - slopeAngle), true
      ),
      ctx.addLocalOrientedBoxCollider(
        x, groundY, z, yaw,
        0, 0.06 + (ridgeH - 0.08) * 0.36, -1.24,
        1.15, (ridgeH - 0.08) * 0.72, 0.08,
        0, 0, 0, true
      ),
    ];

    tents.push({
      id,
      x,
      y: groundY,
      z,
      yaw,
      group: tentGroup,
      interactiveEntry,
      geometries: geos,
      colliders: tentColliders,
    });

    ctx.sound.playImpact(0.65);
    return {
      ok: true,
      tent: { id, x, y: groundY, z, yaw },
      message: t('prop.tentPitched'),
    };
  }

  return {
    tents,
    placePlayerCampfire: (x, z) => {
      const nearbyTent = tents
        .filter((tt) => Math.hypot(x - tt.x, z - tt.z) < 7)
        .sort((a, b) => Math.hypot(x - a.x, z - a.z) - Math.hypot(x - b.x, z - b.z))[0];
      if (nearbyTent) {
        x = nearbyTent.x + Math.sin(nearbyTent.yaw) * 3.8;
        z = nearbyTent.z + Math.cos(nearbyTent.yaw) * 3.8;
      }
      if (
        ctx.shelters.footprints.some((area) => !area.clearingOnly && containsFootprint(area, x, z, 0.9)) ||
        ctx.circleColliders.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.9)
      ) {
        return { ok: false, message: t('prop.campfireBlocked') };
      }
      const groundY = getTerrainHeight(x, z);
      if (groundY <= SWAMP_WATER_Y + 0.08) {
        return {
          ok: false,
          message: t('prop.campfireTooWet'),
        };
      }
      for (let i = 0; i < campfiresSys.campfires.length; i++) {
        const dx = campfiresSys.campfires[i].x - x;
        const dz = campfiresSys.campfires[i].z - z;
        if (dx * dx + dz * dz < 3.2 * 3.2) {
          return {
            ok: false,
            message: t('prop.campfireTooClose'),
          };
        }
      }
      const id = `fire_player_${campfiresSys.campfires.length + 1}`;
      const created = campfiresSys.buildCampfirePit(id, 'Wilderness', x, z, false);
      ctx.sound.playImpact(0.75);
      return {
        ok: true,
        campfire: {
          id: created.id,
          label: created.label,
          x: created.x,
          y: created.y,
          z: created.z,
          lit: created.lit,
        },
        message: t('prop.campfireStacked'),
      };
    },
    placePlayerTent,
    packUpPlayerTent,
    getTents: () =>
      tents.map((tt) => ({
        id: tt.id,
        x: tt.x,
        y: tt.y,
        z: tt.z,
        yaw: tt.yaw,
      })),
  };
}
