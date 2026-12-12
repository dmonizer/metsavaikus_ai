import { findCalibrationStretch } from '../../game/navigationCalibration';
import { createCalibrationPosts } from './calibrationPosts';
import * as THREE from 'three';
import type { OrienteeringLeg } from '../../game/navigationCourse';
import { t } from '../../i18n/i18n';
import { freezeStaticObject } from '../staticTransforms';
import { getActiveBlueprint, getTerrainHeight } from '../terrainMath';
import type { CircleCollider, InteractiveEntry, PropBuildContext } from './propTypes';

export interface NavigationPropsSystem {
  setVisible: (visible: boolean) => void;
  setLegs: (legs: OrienteeringLeg[]) => void;
  getInteractiveEntries: () => InteractiveEntry[];
}

function createPrismFaceTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const border = x < 2 || y < 2 || x >= size - 2 || y >= size - 2;
      const isOrange = x + y < size;
      if (border) {
        data[idx] = 175;
        data[idx + 1] = 152;
        data[idx + 2] = 132;
      } else if (isOrange) {
        data[idx] = 235;
        data[idx + 1] = 72;
        data[idx + 2] = 30;
      } else {
        data[idx] = 245;
        data[idx + 1] = 241;
        data[idx + 2] = 230;
      }
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createCodePlateTexture(code: string): THREE.Texture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([242, 237, 224, 255]), 1, 1, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2ede0';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#202621';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#191d1a';
    ctx.font = '700 34px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(code, w * 0.5, h * 0.52);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  return tex;
}

export function createNavigationPropsSystem(
  ctx: PropBuildContext,
  timberMat: THREE.Material
): NavigationPropsSystem {
  const bp = getActiveBlueprint();

  const root = new THREE.Group();
  root.visible = false;
  const calibration = findCalibrationStretch(bp);
  if (calibration) ctx.resources.add(createCalibrationPosts(ctx, timberMat, calibration));

  const prismTex = createPrismFaceTexture();
  const prismMat = new THREE.MeshStandardMaterial({
    map: prismTex,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const punchMat = new THREE.MeshStandardMaterial({
    color: 0x1d2320,
    roughness: 0.52,
    metalness: 0.35,
  });

  const postGeo = new THREE.BoxGeometry(0.055, 1.24, 0.055);
  const prismGeo = new THREE.CylinderGeometry(0.172, 0.172, 0.30, 3, 1, true);
  const crossArmGeo = new THREE.BoxGeometry(0.24, 0.032, 0.032);
  const punchBoxGeo = new THREE.BoxGeometry(0.085, 0.055, 0.06);
  const plaqueGeo = new THREE.BoxGeometry(0.14, 0.072, 0.016);
  const plaqueBackMat = new THREE.MeshStandardMaterial({
    color: 0xd9d2be,
    roughness: 0.78,
  });

  ctx.resources.own(
    prismTex,
    prismMat,
    punchMat,
    plaqueBackMat,
    postGeo,
    prismGeo,
    crossArmGeo,
    punchBoxGeo,
    plaqueGeo
  );

  interface SpawnedControl {
    group: THREE.Group;
    collider: CircleCollider;
    entry: InteractiveEntry;
    plateTex: THREE.Texture;
    plateMat: THREE.MeshStandardMaterial;
  }

  let controls: SpawnedControl[] = [];
  let isVisible = false;

  const clearControls = (): void => {
    for (let i = 0; i < controls.length; i++) {
      const ctrl = controls[i];
      ctrl.entry.gathered = true;
      ctx.updateInteractivePosition(ctrl.entry);
      const objIdx = ctx.interactiveObjects.indexOf(ctrl.entry);
      if (objIdx >= 0) ctx.interactiveObjects.splice(objIdx, 1);
      const meshIdx = ctx.interactiveMeshes.indexOf(ctrl.entry.mesh);
      if (meshIdx >= 0) ctx.interactiveMeshes.splice(meshIdx, 1);
      const colIdx = ctx.circleColliders.indexOf(ctrl.collider);
      if (colIdx >= 0) ctx.circleColliders.splice(colIdx, 1);
      root.remove(ctrl.group);
      ctrl.plateTex.dispose();
      ctrl.plateMat.dispose();
    }
    controls = [];
  };

  const spawnControl = (code: string, x: number, z: number): void => {
    const groundY = getTerrainHeight(x, z, bp);
    const yaw = ((Number(code) || 17) * 1.13) % (Math.PI * 2);

    const g = new THREE.Group();
    g.position.set(x, groundY, z);
    g.rotation.y = yaw;
    g.visible = isVisible;

    const post = new THREE.Mesh(postGeo, timberMat);
    post.position.y = 0.52;
    post.castShadow = ctx.shadows;
    post.receiveShadow = true;

    const arm = new THREE.Mesh(crossArmGeo, timberMat);
    arm.position.set(0.07, 1.07, 0);
    arm.castShadow = ctx.shadows;

    const prism = new THREE.Mesh(prismGeo, prismMat);
    prism.position.set(0.12, 0.88, 0);
    prism.castShadow = ctx.shadows;
    prism.receiveShadow = true;

    const punchUnit = new THREE.Mesh(punchBoxGeo, punchMat);
    punchUnit.position.set(0, 1.15, 0);
    punchUnit.castShadow = ctx.shadows;

    const plateTex = createCodePlateTexture(code);
    const plateMat = new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.65,
      metalness: 0.05,
    });

    const plaque = new THREE.Mesh(plaqueGeo, [
      plaqueBackMat,
      plaqueBackMat,
      plaqueBackMat,
      plaqueBackMat,
      plateMat,
      plateMat,
    ]);
    plaque.position.set(0, 1.01, 0.036);
    plaque.castShadow = ctx.shadows;

    g.add(post, arm, prism, punchUnit, plaque);
    root.add(g);
    freezeStaticObject(g);

    const collider: CircleCollider = { x, z, r: 0.14 };
    if (isVisible) {
      ctx.circleColliders.push(collider);
    }

    const entry = ctx.registerInteractive(prism, {
      name: t('navCourse.controlName', { code }),
      desc: t('navCourse.controlDesc'),
      getName: () => t('navCourse.controlName', { code }),
      getDesc: () => t('navCourse.controlDesc'),
      getPickupLabel: () => t('navCourse.controlPunchAction'),
      onUse: () => ctx.handlers?.onPunchOrienteeringControl?.(code, x, z),
    });
    prism.visible = isVisible;
    entry.radius = 0.45;

    controls.push({ group: g, collider, entry, plateTex, plateMat });
  };

  const populateLegs = (legs: readonly OrienteeringLeg[]): void => {
    clearControls();
    for (let i = 0; i < legs.length; i++) {
      const leg = legs[i];
      spawnControl(leg.targetCode, leg.targetX, leg.targetZ);
      if (leg.decoy) {
        spawnControl(leg.decoy.code, leg.decoy.x, leg.decoy.z);
      }
    }
    ctx.markLightShadowsDirty();
  };

  ctx.resources.addComposite(root, {
    dispose: () => {
      clearControls();
    },
  });

  return {
    setVisible: (visible: boolean) => {
      if (isVisible === visible) return;
      isVisible = visible;
      root.visible = visible;
      for (let i = 0; i < controls.length; i++) {
        const ctrl = controls[i];
        ctrl.group.visible = visible;
        ctrl.entry.mesh.visible = visible;
        if (visible) {
          if (!ctx.circleColliders.includes(ctrl.collider)) {
            ctx.circleColliders.push(ctrl.collider);
          }
        } else {
          const idx = ctx.circleColliders.indexOf(ctrl.collider);
          if (idx >= 0) ctx.circleColliders.splice(idx, 1);
        }
      }
      ctx.markLightShadowsDirty();
    },
    setLegs: (legs: OrienteeringLeg[]) => {
      populateLegs(legs);
    },
    getInteractiveEntries: () => controls.map((c) => c.entry),
  };
}
