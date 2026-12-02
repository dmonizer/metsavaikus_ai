import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, smoothNoise } from '../terrainMath';
import { seededRand } from './botanicalRandom';

function buildSingleCleavedRock(
  seed: number,
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  planeCount: number,
  offsetX = 0,
  offsetY = 0,
  offsetZ = 0
): THREE.BufferGeometry {
  const rand = seededRand(seed);
  const g = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = g.attributes.position;

  const planes: Array<{ nx: number; ny: number; nz: number; d: number; bevel: number }> = [];
  for (let i = 0; i < planeCount; i++) {
    const u = (i + 0.5) / planeCount;
    const phi = Math.acos(1 - 2 * u);
    const theta = i * 2.39996 + (rand() - 0.5) * 0.55;
    let nx = Math.sin(phi) * Math.cos(theta);
    let ny = Math.cos(phi);
    let nz = Math.sin(phi) * Math.sin(theta);
    if (ny < -0.35) ny = -0.35 + rand() * 0.4;
    const inv = 1 / Math.hypot(nx, ny, nz);
    nx *= inv;
    ny *= inv;
    nz *= inv;
    planes.push({
      nx,
      ny,
      nz,
      d: 0.62 + rand() * 0.34,
      bevel: 0.04 + rand() * 0.06,
    });
  }

  for (let i = 0; i < pos.count; i++) {
    let vx = pos.getX(i);
    let vy = pos.getY(i);
    let vz = pos.getZ(i);

    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p];
      const dot = vx * pl.nx + vy * pl.ny + vz * pl.nz;
      if (dot > pl.d) {
        const excess = dot - pl.d;
        const push = excess * 0.88;
        vx -= pl.nx * push;
        vy -= pl.ny * push;
        vz -= pl.nz * push;
      }
    }

    const n1 = smoothNoise(vx * 2.4 + seed * 0.13, vz * 2.4 - vy * 1.9 + seed * 0.07) * 2 - 1;
    const n2 = smoothNoise(vx * 5.8 - vy * 4.2 + seed * 0.31, vz * 5.8 + seed * 0.23) * 2 - 1;
    const crag = 1.0 + n1 * 0.14 + n2 * 0.065;

    vx = vx * radiusX * crag;
    vy = vy * radiusY * crag;
    vz = vz * radiusZ * crag;

    if (vy < -radiusY * 0.18) {
      vy = -radiusY * 0.18 + (vy + radiusY * 0.18) * 0.45;
    }
    vy += radiusY * 0.22;

    pos.setXYZ(i, vx + offsetX, vy + offsetY, vz + offsetZ);
  }

  g.computeVertexNormals();
  const smoothGeo = g.index ? g.toNonIndexed() : g.clone();
  g.dispose();

  const pAttr = smoothGeo.attributes.position;
  const smoothNrm = smoothGeo.attributes.normal;
  const outNrms = new Float32Array(pAttr.count * 3);
  const outUvs = new Float32Array(pAttr.count * 2);
  const outCols = new Float32Array(pAttr.count * 3);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();

  for (let i = 0; i < pAttr.count; i += 3) {
    vA.fromBufferAttribute(pAttr, i);
    vB.fromBufferAttribute(pAttr, i + 1);
    vC.fromBufferAttribute(pAttr, i + 2);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    faceN.crossVectors(e1, e2).normalize();

    const ax = Math.abs(faceN.x);
    const ay = Math.abs(faceN.y);
    const az = Math.abs(faceN.z);

    for (let k = 0; k < 3; k++) {
      const vi = i + k;
      const vx = pAttr.getX(vi);
      const vy = pAttr.getY(vi);
      const vz = pAttr.getZ(vi);

      const nx = lerp(smoothNrm.getX(vi), faceN.x, 0.58);
      const ny = lerp(smoothNrm.getY(vi), faceN.y, 0.58);
      const nz = lerp(smoothNrm.getZ(vi), faceN.z, 0.58);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      outNrms[vi * 3] = nx / nLen;
      outNrms[vi * 3 + 1] = ny / nLen;
      outNrms[vi * 3 + 2] = nz / nLen;

      const uvScale = 0.82;
      if (ay >= ax && ay >= az) {
        outUvs[vi * 2] = vx * uvScale;
        outUvs[vi * 2 + 1] = vz * uvScale;
      } else if (ax >= az) {
        outUvs[vi * 2] = vz * uvScale;
        outUvs[vi * 2 + 1] = vy * uvScale;
      } else {
        outUvs[vi * 2] = vx * uvScale;
        outUvs[vi * 2 + 1] = vy * uvScale;
      }

      const baseAo = lerp(0.54, 1.0, Math.min(1, Math.max(0, (vy + 0.15) / Math.max(0.35, radiusY * 0.72))));
      outCols[vi * 3] = baseAo;
      outCols[vi * 3 + 1] = baseAo;
      outCols[vi * 3 + 2] = baseAo;
    }
  }

  smoothGeo.setAttribute('normal', new THREE.BufferAttribute(outNrms, 3));
  smoothGeo.setAttribute('uv', new THREE.BufferAttribute(outUvs, 2));
  smoothGeo.setAttribute('color', new THREE.BufferAttribute(outCols, 3));
  return smoothGeo;
}

export function buildErraticBoulderGeo(variant: 0 | 1): THREE.BufferGeometry {
  if (variant === 0) {
    const mainRock = buildSingleCleavedRock(701, 0.96, 0.74, 0.84, 13, -0.08, 0.0, 0.02);
    const companionRock = buildSingleCleavedRock(719, 0.48, 0.36, 0.44, 10, 0.74, -0.05, 0.28);
    return mergeGeometries([mainRock, companionRock])!;
  }
  const broadLedge = buildSingleCleavedRock(743, 1.18, 0.56, 0.86, 14, 0.0, -0.03, 0.0);
  const splitCap = buildSingleCleavedRock(757, 0.58, 0.44, 0.52, 11, -0.46, 0.06, -0.26);
  return mergeGeometries([broadLedge, splitCap])!;
}
