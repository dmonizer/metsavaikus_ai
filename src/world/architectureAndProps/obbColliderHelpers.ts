import * as THREE from 'three';
import type { BoxCollider } from '../spatialPhysics';
import type { PropBuildContext } from '../props/propTypes';

const _obbGroupMat = new THREE.Matrix4();
const _obbLocalMat = new THREE.Matrix4();
const _obbTransMat = new THREE.Matrix4();
const _obbRotMat = new THREE.Matrix4();
const _obbWorldMat = new THREE.Matrix4();

export interface ArchitectureColliderRegistrar {
  addBoxCollider: PropBuildContext['addBoxCollider'];
  addLocalOrientedBoxCollider: PropBuildContext['addLocalOrientedBoxCollider'];
}

export function createArchitectureColliderRegistrar(
  boxColliders: BoxCollider[]
): ArchitectureColliderRegistrar {
  function addBoxCollider(
    cx: number,
    cz: number,
    w: number,
    d: number,
    groundY: number,
    heightAboveGround: number,
    jumpable = false
  ): BoxCollider {
    const box: BoxCollider = {
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      groundY,
      heightAboveGround,
      jumpable,
      active: true,
    };
    boxColliders.push(box);
    return box;
  }

  function addLocalOrientedBoxCollider(
    groupX: number,
    groupY: number,
    groupZ: number,
    groupYaw: number,
    lx: number,
    ly: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
    overhead = true
  ): BoxCollider {
    _obbGroupMat.makeRotationY(groupYaw).setPosition(groupX, groupY, groupZ);
    _obbLocalMat.makeRotationX(rx);
    if (ry) {
      _obbRotMat.makeRotationY(ry);
      _obbLocalMat.premultiply(_obbRotMat);
    }
    if (rz) {
      _obbRotMat.makeRotationZ(rz);
      _obbLocalMat.premultiply(_obbRotMat);
    }
    _obbTransMat.makeTranslation(lx, ly, lz);
    _obbLocalMat.premultiply(_obbTransMat);
    _obbWorldMat.multiplyMatrices(_obbGroupMat, _obbLocalMat);
    const e = _obbWorldMat.elements;
    const cx = e[12];
    const cy = e[13];
    const cz = e[14];
    const hw = w * 0.5;
    const hh = h * 0.5;
    const hd = d * 0.5;
    const extentX = Math.abs(e[0]) * hw + Math.abs(e[4]) * hh + Math.abs(e[8]) * hd;
    const extentY = Math.abs(e[1]) * hw + Math.abs(e[5]) * hh + Math.abs(e[9]) * hd;
    const extentZ = Math.abs(e[2]) * hw + Math.abs(e[6]) * hh + Math.abs(e[10]) * hd;
    const box: BoxCollider = {
      minX: cx - extentX,
      maxX: cx + extentX,
      minZ: cz - extentZ,
      maxZ: cz + extentZ,
      groundY: cy - extentY,
      heightAboveGround: extentY * 2,
      jumpable: false,
      active: true,
      overhead,
      obb: {
        cx,
        cy,
        cz,
        invBasis: [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]],
        halfW: hw,
        halfH: hh,
        halfD: hd,
      },
    };
    boxColliders.push(box);
    return box;
  }

  return { addBoxCollider, addLocalOrientedBoxCollider };
}
