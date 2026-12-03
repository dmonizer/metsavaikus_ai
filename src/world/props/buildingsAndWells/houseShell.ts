import * as THREE from 'three';
import type { HutDecayState } from '../../worldBlueprint';
import {
  PropSharedAssets,
  addBatchedMesh,
  makeBoxPart,
  makeCylPart,
  prepNonIndexed,
} from '../propMaterials';
import { PropBuildContext } from '../propTypes';

export interface LogHouseSpec {
  group: THREE.Group;
  x: number;
  z: number;
  y: number;
  rotY: number;
  w: number;
  d: number;
  h: number;
  roofOverhang: number;
  roofH: number;
  roofStyle: 'thatch' | 'shingle';
  abandoned: boolean;
  decay: HutDecayState;
  buildingId: string;
  wallMaterial: THREE.Material;
  porch: boolean;
}

export interface LogHouseShellMetrics {
  wallThick: number;
  doorWidth: number;
  sideSegW: number;
  hBack: number;
  hLeft: number;
  hRight: number;
  hFrontL: number;
  hFrontR: number;
  slopeRun: number;
  slopeLen: number;
  slopeAngle: number;
  roofThick: number;
}

export function buildLogHouseShell(
  ctx: PropBuildContext,
  assets: PropSharedAssets,
  spec: LogHouseSpec
): LogHouseShellMetrics {
  const {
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
    porch,
  } = spec;

  const plinthParts: THREE.BufferGeometry[] = [];
  const wallParts: THREE.BufferGeometry[] = [];
  const roofParts: THREE.BufferGeometry[] = [];
  const gableParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const interiorParts: THREE.BufferGeometry[] = [];
  const winParts: THREE.BufferGeometry[] = [];
  const chimneyParts: THREE.BufferGeometry[] = [];

  plinthParts.push(makeBoxPart(w + 0.22, 0.46, d + 0.22, 0, 0.16, 0));
  const frontStoneCount = Math.max(5, Math.floor(w / 1.15));
  for (let i = 0; i <= frontStoneCount; i++) {
    const sx = -w * 0.5 + (i / frontStoneCount) * w;
    for (const sz of [-d * 0.5 - 0.06, d * 0.5 + 0.06]) {
      const sr = 0.2 + (i % 3) * 0.04;
      const sb = new THREE.DodecahedronGeometry(sr, 0);
      sb.scale(1.25, 0.72, 0.95);
      sb.rotateY(i * 1.1);
      sb.translate(sx, 0.12, sz);
      plinthParts.push(prepNonIndexed(sb));
    }
  }
  const sideStoneCount = Math.max(3, Math.floor(d / 1.15));
  for (let i = 1; i < sideStoneCount; i++) {
    const sz = -d * 0.5 + (i / sideStoneCount) * d;
    for (const sx of [-w * 0.5 - 0.06, w * 0.5 + 0.06]) {
      const sr = 0.2 + (i % 2) * 0.05;
      const sb = new THREE.DodecahedronGeometry(sr, 0);
      sb.scale(0.95, 0.72, 1.25);
      sb.rotateY(i * 0.9);
      sb.translate(sx, 0.12, sz);
      plinthParts.push(prepNonIndexed(sb));
    }
  }

  interiorParts.push(makeBoxPart(w - 0.2, 0.14, d - 0.2, 0, 0.36, 0));

  const wallThick = 0.28;
  const doorWidth = 1.25;
  const sideSegW = (w - doorWidth) / 2;

  const hBack = decay === 'ruins' ? h * 0.52 : decay === 'roofless' ? h * 0.88 : h;
  const hLeft = decay === 'ruins' ? h * 0.72 : h;
  const hRight = decay === 'ruins' ? h * 0.42 : decay === 'roofless' ? h * 0.84 : h;
  const hFrontL = decay === 'ruins' ? h * 0.62 : h;
  const hFrontR = decay === 'ruins' ? h * 0.55 : h;

  wallParts.push(makeBoxPart(w, hBack, wallThick, 0, 0.4 + hBack / 2, -d / 2 + wallThick / 2));
  wallParts.push(makeBoxPart(wallThick, hLeft, d, -w / 2 + wallThick / 2, 0.4 + hLeft / 2, 0));
  wallParts.push(makeBoxPart(wallThick, hRight, d, w / 2 - wallThick / 2, 0.4 + hRight / 2, 0));
  wallParts.push(
    makeBoxPart(sideSegW, hFrontL, wallThick, -w / 2 + sideSegW / 2, 0.4 + hFrontL / 2, d / 2 - wallThick / 2)
  );
  wallParts.push(
    makeBoxPart(sideSegW, hFrontR, wallThick, w / 2 - sideSegW / 2, 0.4 + hFrontR / 2, d / 2 - wallThick / 2)
  );

  if (decay !== 'ruins') {
    wallParts.push(makeBoxPart(doorWidth, 0.62, wallThick, 0, 0.4 + h - 0.31, d / 2 - wallThick / 2));
  }

  const maxWallH = decay === 'ruins' ? h * 0.55 : h;
  const logCourses = decay === 'ruins' ? 4 : 8;
  for (let c = 0; c < logCourses; c++) {
    const ly = 0.52 + (c / logCourses) * (maxWallH - 0.16);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        wallParts.push(
          makeCylPart(
            0.11,
            0.115,
            0.46,
            7,
            sx * (w / 2 + 0.11),
            ly,
            sz * (d / 2 - wallThick / 2),
            0,
            0,
            Math.PI / 2
          )
        );
        wallParts.push(
          makeCylPart(
            0.11,
            0.115,
            0.46,
            7,
            sx * (w / 2 - wallThick / 2),
            ly + 0.085,
            sz * (d / 2 + 0.11),
            Math.PI / 2,
            0,
            0
          )
        );
      }
    }
  }

  const slopeRun = d / 2 + roofOverhang;
  const slopeLen = Math.hypot(slopeRun, roofH);
  const slopeAngle = Math.atan2(roofH, slopeRun);
  const roofThick = roofStyle === 'thatch' ? 0.34 : 0.18;

  if (decay === 'intact' || decay === 'sagging') {
    const sagAngle = decay === 'sagging' ? 0.09 : 0;
    const frontRoofW = w + roofOverhang * 1.95;
    roofParts.push(
      makeBoxPart(
        frontRoofW,
        roofThick,
        slopeLen,
        0,
        0.4 + h + roofH / 2 - 0.16,
        slopeRun / 2,
        slopeAngle,
        0,
        sagAngle
      )
    );
    const backW = decay === 'sagging' ? frontRoofW * 0.58 : frontRoofW;
    const backShiftX = decay === 'sagging' ? -frontRoofW * 0.2 : 0;
    roofParts.push(
      makeBoxPart(
        backW,
        roofThick,
        slopeLen,
        backShiftX,
        0.4 + h + roofH / 2 - 0.16,
        -slopeRun / 2,
        -slopeAngle,
        0,
        -sagAngle * 0.8
      )
    );

    const eaveCount = Math.max(5, Math.floor(w / 1.35));
    for (let i = 0; i < eaveCount; i++) {
      const ex = -w * 0.46 + (i / (eaveCount - 1)) * w * 0.92;
      trimParts.push(makeBoxPart(0.11, 0.12, 0.95, ex, 0.4 + h - 0.04, d / 2 + 0.32, 0.24, 0, 0));
      trimParts.push(makeBoxPart(0.11, 0.12, 0.95, ex, 0.4 + h - 0.04, -d / 2 - 0.32, -0.24, 0, 0));
    }

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-d / 2, 0);
    gableShape.lineTo(d / 2, 0);
    gableShape.lineTo(0, roofH * 0.88);
    gableShape.closePath();

    const makeGableGeo = (xPos: number) => {
      const geo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.22, bevelEnabled: false });
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * 0.34, uv.getY(i) * 0.34);
      }
      geo.rotateY(Math.PI / 2);
      geo.translate(xPos, 0.4 + h, 0);
      return prepNonIndexed(geo);
    };
    gableParts.push(makeGableGeo(-w / 2));
    if (decay === 'intact') {
      gableParts.push(makeGableGeo(w / 2 - 0.22));
    }

    if (roofStyle === 'thatch') {
      const poleCount = Math.max(6, Math.floor(w / 0.85));
      const nx = Math.sin(slopeAngle) * 0.22;
      const ny = Math.cos(slopeAngle) * 0.22;
      for (let i = 0; i < poleCount; i++) {
        if (decay === 'sagging' && i > poleCount * 0.6) continue;
        const px = -w * 0.46 + (i / (poleCount - 1)) * w * 0.92;
        trimParts.push(
          makeCylPart(
            0.036,
            0.048,
            slopeLen + 0.62,
            5,
            px - 0.045,
            0.4 + h + roofH * 0.56 + ny,
            slopeRun * 0.44 + nx,
            Math.PI * 0.5 + slopeAngle,
            0,
            0
          )
        );
        trimParts.push(
          makeCylPart(
            0.036,
            0.048,
            slopeLen + 0.62,
            5,
            px + 0.045,
            0.4 + h + roofH * 0.56 + ny,
            -(slopeRun * 0.44 + nx),
            Math.PI * 0.5 - slopeAngle,
            0,
            0
          )
        );
      }
      trimParts.push(
        makeCylPart(0.06, 0.06, frontRoofW * 0.94, 6, 0, 0.4 + h + roofH + 0.06, 0, 0, 0, Math.PI / 2)
      );
    } else if (decay === 'intact') {
      chimneyParts.push(makeBoxPart(0.72, 1.55, 0.72, -w * 0.22, 0.4 + h + roofH - 0.16, -0.35));
      trimParts.push(makeBoxPart(0.84, 0.14, 0.84, -w * 0.22, 0.4 + h + roofH + 0.62, -0.35));
    }
  } else if (decay === 'roofless') {
    trimParts.push(makeCylPart(0.08, 0.09, w * 0.86, 5, -w * 0.04, 0.4 + h + 0.04, 0, 0, 0, Math.PI / 2 + 0.04));
    const rafterCount = 4;
    for (let i = 0; i < rafterCount; i++) {
      const rxPos = -w * 0.35 + (i / (rafterCount - 1)) * w * 0.7;
      trimParts.push(
        makeCylPart(
          0.055,
          0.065,
          slopeLen * (0.45 + (i % 2) * 0.25),
          5,
          rxPos,
          0.4 + h + 0.55,
          d * 0.26,
          Math.PI * 0.5 + slopeAngle - (i % 2) * 0.14,
          0,
          0.08 * (i % 2 ? 1 : -1)
        )
      );
      if (i !== 2) {
        trimParts.push(
          makeCylPart(
            0.055,
            0.065,
            slopeLen * 0.52,
            5,
            rxPos,
            0.4 + h + 0.5,
            -d * 0.26,
            Math.PI * 0.5 - slopeAngle,
            0,
            -0.06
          )
        );
      }
    }
    trimParts.push(makeCylPart(0.08, 0.095, w * 0.75, 5, 0.15, 0.62, -0.35, 0.18, 0.42, Math.PI / 2 - 0.14));
  } else if (decay === 'ruins') {
    trimParts.push(makeCylPart(0.09, 0.1, w * 0.72, 5, -0.2, 0.58, 0.2, 0.1, -0.35, Math.PI / 2 - 0.08));
    trimParts.push(makeCylPart(0.08, 0.09, d * 0.85, 5, 0.65, 0.64, -0.1, Math.PI / 2 - 0.12, 0.4, 0));
  }

  if (decay !== 'ruins') {
    const doorFz = d / 2 - wallThick / 2 + 0.04;
    trimParts.push(makeBoxPart(0.11, h - 0.65, 0.32, -doorWidth / 2 - 0.05, 0.4 + (h - 0.65) / 2, doorFz));
    trimParts.push(makeBoxPart(0.11, h - 0.65, 0.32, doorWidth / 2 + 0.05, 0.4 + (h - 0.65) / 2, doorFz));
    trimParts.push(makeBoxPart(doorWidth + 0.22, 0.11, 0.32, 0, 0.4 + h - 0.66, doorFz));

    for (const wx of [-w * 0.28, w * 0.28]) {
      const wy = 0.4 + 1.42;
      const wz = d / 2 - wallThick / 2;
      winParts.push(makeBoxPart(0.86, 0.86, 0.24, wx, wy, wz - 0.02));
      trimParts.push(makeBoxPart(1.04, 0.09, 0.36, wx, wy + 0.45, wz + 0.02));
      trimParts.push(makeBoxPart(1.08, 0.1, 0.4, wx, wy - 0.45, wz + 0.04));
      trimParts.push(makeBoxPart(0.09, 0.9, 0.36, wx - 0.46, wy, wz + 0.02));
      trimParts.push(makeBoxPart(0.09, 0.9, 0.36, wx + 0.46, wy, wz + 0.02));
      trimParts.push(makeBoxPart(0.05, 0.86, 0.32, wx, wy, wz + 0.02));
      trimParts.push(makeBoxPart(0.86, 0.05, 0.32, wx, wy, wz + 0.02));
    }

    if (porch) {
      trimParts.push(makeBoxPart(w * 0.68, 0.16, 1.2, 0, 0.32, d / 2 + 0.58));
      trimParts.push(makeBoxPart(1.9, 0.1, 0.38, -w * 0.16, 0.72, d / 2 + 0.54));
      trimParts.push(makeBoxPart(1.18, 0.12, 0.32, 0, 0.16, d / 2 + 1.15));
      const porchLocalZ = d / 2 + 0.58;
      ctx.shelters.add({
        id: `${buildingId}_porch`,
        x: x + Math.sin(rotY) * porchLocalZ,
        z: z + Math.cos(rotY) * porchLocalZ,
        yaw: rotY,
        halfW: w * 0.34,
        halfD: 0.6,
        floorY: y + 0.4,
        vegetationMargin: 0.25,
      });
    }

    interiorParts.push(makeBoxPart(1.4, 0.76, 0.82, 0, 0.4 + 0.38, -0.5));
  }

  addBatchedMesh(ctx.resources, group, plinthParts, assets.stonePlinthMat, true);
  addBatchedMesh(ctx.resources, group, wallParts, wallMat, true, { baseY: 0.4, topY: 0.4 + h });
  addBatchedMesh(ctx.resources, group, roofParts, roofStyle === 'thatch' ? assets.thatchMat : assets.shingleMat, true);
  addBatchedMesh(ctx.resources, group, gableParts, assets.gableMat, true);
  addBatchedMesh(ctx.resources, group, trimParts, assets.timberTrimMat, ctx.shadows);
  addBatchedMesh(ctx.resources, group, interiorParts, assets.darkInteriorMat, true);
  addBatchedMesh(ctx.resources, group, winParts, abandoned ? assets.darkWinMat : assets.activeWinMat, false);
  addBatchedMesh(ctx.resources, group, chimneyParts, assets.chimneyWhiteMat, ctx.shadows);

  return {
    wallThick,
    doorWidth,
    sideSegW,
    hBack,
    hLeft,
    hRight,
    hFrontL,
    hFrontR,
    slopeRun,
    slopeLen,
    slopeAngle,
    roofThick,
  };
}

export function addLogHouseColliders(
  ctx: PropBuildContext,
  spec: LogHouseSpec,
  metrics: LogHouseShellMetrics
): void {
  const { x, z, y, rotY, w, d, h, decay, roofOverhang, roofH } = spec;
  const {
    wallThick,
    doorWidth,
    sideSegW,
    hBack,
    hLeft,
    hRight,
    hFrontL,
    hFrontR,
    slopeRun,
    slopeLen,
    slopeAngle,
    roofThick,
  } = metrics;

  function addLocalWallCollider(
    lx: number,
    lz: number,
    lw: number,
    ld: number,
    wallHeight: number,
    bottom = 0.4
  ): void {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const wx = x + lx * c + lz * s;
    const wz = z - lx * s + lz * c;
    const ww = Math.abs(lw * c) + Math.abs(ld * s);
    const wd = Math.abs(lw * s) + Math.abs(ld * c);
    const collider = ctx.addBoxCollider(wx, wz, ww, wd, y + bottom, wallHeight, false);
    collider.frame = { x: wx, z: wz, yaw: rotY, halfW: lw / 2, halfD: ld / 2 };
  }

  addLocalWallCollider(0, -d / 2 + wallThick / 2, w, wallThick, hBack);
  addLocalWallCollider(-w / 2 + wallThick / 2, 0, wallThick, d, hLeft);
  addLocalWallCollider(w / 2 - wallThick / 2, 0, wallThick, d, hRight);
  addLocalWallCollider(-w / 2 + sideSegW / 2, d / 2 - wallThick / 2, sideSegW, wallThick, hFrontL);
  addLocalWallCollider(w / 2 - sideSegW / 2, d / 2 - wallThick / 2, sideSegW, wallThick, hFrontR);
  if (decay !== 'ruins') {
    addLocalWallCollider(0, d / 2 - wallThick / 2, doorWidth, wallThick, 0.62, 0.4 + h - 0.62);
  }

  if (decay === 'intact' || decay === 'sagging') {
    const sagAngle = decay === 'sagging' ? 0.09 : 0;
    const frontRoofW = w + roofOverhang * 1.95;
    ctx.addLocalOrientedBoxCollider(
      x, y, z, rotY,
      0, 0.4 + h + roofH / 2 - 0.16, slopeRun / 2,
      frontRoofW, roofThick, slopeLen,
      slopeAngle, 0, sagAngle, true
    );
    const backW = decay === 'sagging' ? frontRoofW * 0.58 : frontRoofW;
    const backShiftX = decay === 'sagging' ? -frontRoofW * 0.2 : 0;
    ctx.addLocalOrientedBoxCollider(
      x, y, z, rotY,
      backShiftX, 0.4 + h + roofH / 2 - 0.16, -slopeRun / 2,
      backW, roofThick, slopeLen,
      -slopeAngle, 0, -sagAngle * 0.8, true
    );
    const gableBaseY = 0.4 + h;
    const gableBand1H = roofH * 0.42;
    const gableBand2H = roofH * 0.36;
    ctx.addLocalOrientedBoxCollider(
      x, y, z, rotY,
      -w / 2 + 0.11, gableBaseY + gableBand1H * 0.5, 0,
      0.22, gableBand1H, d * 0.72, 0, 0, 0, true
    );
    ctx.addLocalOrientedBoxCollider(
      x, y, z, rotY,
      -w / 2 + 0.11, gableBaseY + gableBand1H + gableBand2H * 0.5, 0,
      0.22, gableBand2H, d * 0.36, 0, 0, 0, true
    );
    if (decay === 'intact') {
      ctx.addLocalOrientedBoxCollider(
        x, y, z, rotY,
        w / 2 - 0.11, gableBaseY + gableBand1H * 0.5, 0,
        0.22, gableBand1H, d * 0.72, 0, 0, 0, true
      );
      ctx.addLocalOrientedBoxCollider(
        x, y, z, rotY,
        w / 2 - 0.11, gableBaseY + gableBand1H + gableBand2H * 0.5, 0,
        0.22, gableBand2H, d * 0.36, 0, 0, 0, true
      );
      ctx.addLocalOrientedBoxCollider(
        x, y, z, rotY,
        -w * 0.22, 0.4 + h + roofH - 0.16, -0.35,
        0.72, 1.55, 0.72, 0, 0, 0, true
      );
    }
  }
}
