import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { t } from '../../../i18n/i18n';
import { getTerrainHeight } from '../../terrainMath';
import type {
  ForestHutBlueprint,
  SwampIslandBlueprint,
  VillageBlueprint,
} from '../../worldBlueprint/types';
import type { AuthoredModel } from '../authoredModel';
import { makeCylPart, prepNonIndexed } from '../propMaterials';
import type { PropBuildContext } from '../propTypes';

const AUTHORED_LANTERN_SCALE = 2;

export interface HouseLanternAnchor {
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
  hasPorch: boolean;
  wallVariant: number;
}

export function computeHouseLanternPlacement(anchor: HouseLanternAnchor): {
  x: number;
  z: number;
  onPorch: boolean;
} {
  let localX: number;
  let localZ: number;
  if (anchor.hasPorch) {
    const porchMaxX = Math.max(0.8, anchor.w * 0.34 - 0.34);
    localX = Math.min(porchMaxX, Math.max(1.05, anchor.w * 0.22));
    localZ = anchor.d * 0.5 + 0.62;
  } else {
    const side = ((anchor.wallVariant % 3) + 3) % 3;
    if (side === 0) {
      localX = Math.max(1.1, anchor.w * 0.28);
      localZ = anchor.d * 0.5 + 0.68;
    } else if (side === 1) {
      localX = anchor.w * 0.5 + 0.68;
      localZ = anchor.d * 0.14;
    } else {
      localX = -(anchor.w * 0.5 + 0.68);
      localZ = anchor.d * 0.14;
    }
  }
  const cos = Math.cos(anchor.rotY);
  const sin = Math.sin(anchor.rotY);
  return {
    x: anchor.x + localX * cos + localZ * sin,
    z: anchor.z - localX * sin + localZ * cos,
    onPorch: anchor.hasPorch,
  };
}

export interface HouseLanternProps {
  placeVillageHouseLantern: (village: VillageBlueprint, villageIndex: number) => void;
  placeSwampIslandHutLantern: (island: SwampIslandBlueprint, islandIndex: number) => void;
  placeForestHutLantern: (hut: ForestHutBlueprint, hutIndex: number) => void;
}

export function createHouseLanternProps(ctx: PropBuildContext, model?: AuthoredModel): HouseLanternProps {
  const lanternMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c1e,
    metalness: 0.78,
    roughness: 0.38,
    envMapIntensity: 1.1,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdce4e6,
    roughness: 0.08,
    metalness: 0.12,
    envMapIntensity: 1.4,
    transparent: true,
    opacity: 0.45,
  });
  ctx.resources.own(lanternMetalMat, lanternGlassMat);

  const lanternMetalGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    parts.push(makeCylPart(0.115, 0.135, 0.075, 14, 0, -0.145, 0));
    parts.push(makeCylPart(0.08, 0.115, 0.035, 14, 0, -0.09, 0));
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.11, -0.1, 0),
        new THREE.Vector3(side * 0.14, 0.02, 0),
        new THREE.Vector3(side * 0.11, 0.15, 0),
        new THREE.Vector3(side * 0.045, 0.19, 0),
      ]);
      parts.push(prepNonIndexed(new THREE.TubeGeometry(curve, 8, 0.012, 5, false)));
    }
    const wireRing1 = new THREE.TorusGeometry(0.095, 0.004, 4, 14);
    wireRing1.rotateX(Math.PI / 2);
    wireRing1.translate(0, 0.02, 0);
    parts.push(prepNonIndexed(wireRing1));
    parts.push(makeCylPart(0.06, 0.085, 0.055, 12, 0, 0.145, 0));
    parts.push(makeCylPart(0.045, 0.065, 0.04, 12, 0, 0.185, 0));
    parts.push(makeCylPart(0.09, 0.09, 0.012, 12, 0, 0.21, 0));
    const bailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.125, 0.06, 0),
      new THREE.Vector3(-0.12, 0.29, 0),
      new THREE.Vector3(0, 0.36, 0),
      new THREE.Vector3(0.12, 0.29, 0),
      new THREE.Vector3(0.125, 0.06, 0),
    ]);
    parts.push(prepNonIndexed(new THREE.TubeGeometry(bailCurve, 12, 0.005, 4, false)));
    return mergeGeometries(parts)!;
  })();
  const lanternGlobeGeo = new THREE.CylinderGeometry(0.072, 0.086, 0.17, 12);
  const lanternFlameGeo = new THREE.ConeGeometry(0.024, 0.065, 6);
  ctx.resources.own(lanternMetalGeo, lanternGlobeGeo, lanternFlameGeo);

  function spawnLantern(x: number, z: number, initiallyLit = true): void {
    const surfaceY = ctx.shelters.floorHeight(x, z, getTerrainHeight(x, z));
    const y = surfaceY + 0.18;
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const chassis = new THREE.Mesh(lanternMetalGeo, lanternMetalMat);
    chassis.castShadow = ctx.shadows;
    const globe = new THREE.Mesh(lanternGlobeGeo, lanternGlassMat);
    globe.position.y = 0.02;

    const flameMat = new THREE.MeshBasicMaterial({ color: 0xffba49 });
    ctx.resources.own(flameMat);
    const flame = new THREE.Mesh(lanternFlameGeo, flameMat);
    flame.position.y = -0.02;
    flame.visible = initiallyLit;

    if (model) {
      group.add(model.place(ctx.resources, {
        castShadow: ctx.shadows,
        yOffset: 0.18,
        scale: AUTHORED_LANTERN_SCALE,
      }));
    } else {
      group.add(chassis, globe);
    }
    group.add(flame);
    ctx.resources.add(group);

    let lit = initiallyLit;
    let shattered = false;
    ctx.virtualPointLights.push({
      anchor: group,
      yOffset: 0.04,
      colorHex: 0xffaa44,
      baseIntensity: 1.85,
      distance: 16,
      decay: 1.5,
      flicker: false,
      isLit: () => lit,
    });

    const entry = ctx.registerInteractive(group, {
      name: t('prop.lanternName'),
      desc: t('prop.lanternDesc'),
      getName: () => t('prop.lanternName'),
      getDesc: () => (shattered ? t('prop.lanternShatteredDesc') : t('prop.lanternDesc')),
      carryable: true,
      kickable: true,
      breakable: true,
      breakSpeedThreshold: 4.8,
      isDynamic: true,
      resting: true,
      radius: 0.22,
      mass: 0.7,
      onGroundYOffset: 0.18,
      materialType: 'metal',
      onWaterSubmerge: () => {
        if (!lit) return;
        lit = false;
        flame.visible = false;
        ctx.markLightShadowsDirty();
        ctx.showToast(t('prop.lanternExtinguished'));
      },
      onBreakImpact: () => {
        if (shattered) return false;
        shattered = true;
        lit = false;
        flame.visible = false;
        globe.visible = false;
        entry.breakable = false;
        ctx.markLightShadowsDirty();
        ctx.showToast(t('prop.lanternShattered'));
        return true;
      },
      rigidBodySpec: {
        shape: {
          kind: 'compound',
          parts: [
            {
              offset: [0, -0.125, 0],
              shape: { kind: 'cylinder', halfHeight: 0.055, radius: 0.125, axis: 'y' },
              densityScale: 4.0,
            },
            {
              offset: [0, 0.055, 0],
              shape: { kind: 'cylinder', halfHeight: 0.125, radius: 0.09, axis: 'y' },
              densityScale: 0.5,
            },
          ],
        },
        restitution: 0.14,
        friction: 0.78,
        linearDamping: 0.12,
        angularDamping: 0.35,
        groundLinearDamping: 2.0,
        groundAngularDamping: 3.5,
      },
      onTouch: () => {
        if (shattered) {
          ctx.showToast(t('prop.lanternShatteredDesc'));
          return;
        }
        lit = !lit;
        flame.visible = lit;
        ctx.showToast(lit ? t('prop.lanternLit') : t('prop.lanternDimmed'));
      },
    });
  }

  function placeVillageHouseLantern(village: VillageBlueprint, villageIndex: number): void {
    const anchorHouse = village.buildings[0];
    if (anchorHouse) {
      const hasPorch = !anchorHouse.abandoned && anchorHouse.decayState === 'intact';
      const lanternPos = computeHouseLanternPlacement({
        x: village.x + anchorHouse.offsetX,
        z: village.z + anchorHouse.offsetZ,
        w: anchorHouse.w,
        d: anchorHouse.d,
        rotY: anchorHouse.rotY,
        hasPorch,
        wallVariant: villageIndex,
      });
      spawnLantern(lanternPos.x, lanternPos.z, !village.abandoned);
    } else {
      spawnLantern(village.x + 2.4, village.z + 4.4, !village.abandoned);
    }
  }

  function placeSwampIslandHutLantern(island: SwampIslandBlueprint, islandIndex: number): void {
    const hut = island.hut;
    if (!hut || hut.decayState === 'ruins') return;
    const lanternPos = computeHouseLanternPlacement({
      x: island.x,
      z: island.z,
      w: hut.w,
      d: hut.d,
      rotY: hut.rotY,
      hasPorch: hut.decayState === 'intact',
      wallVariant: islandIndex + 1,
    });
    spawnLantern(lanternPos.x, lanternPos.z, false);
  }

  function placeForestHutLantern(hut: ForestHutBlueprint, hutIndex: number): void {
    if (hut.decayState === 'ruins') return;
    const lanternPos = computeHouseLanternPlacement({
      x: hut.x,
      z: hut.z,
      w: hut.w,
      d: hut.d,
      rotY: hut.rotY,
      hasPorch: false,
      wallVariant: hutIndex,
    });
    spawnLantern(lanternPos.x, lanternPos.z, false);
  }

  return {
    placeVillageHouseLantern,
    placeSwampIslandHutLantern,
    placeForestHutLantern,
  };
}
