import * as THREE from 'three';
import { lerp } from '../terrainMath';
import { prepGeo } from './geometryAttributes';

const _upVec = new THREE.Vector3(0, 1, 0);
const _tmpDir = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();

export interface ConnectedTubeSegment {
  start: THREE.Vector3;
  end: THREE.Vector3;
  rBot: number;
  rTop: number;
  radialSegs: number;
  overlapStart?: number;
  overlapEnd?: number;
  colorStart?: THREE.Color;
  colorEnd?: THREE.Color;
}

export function buildConnectedTube(seg: ConnectedTubeSegment): THREE.BufferGeometry {
  _tmpDir.subVectors(seg.end, seg.start);
  const exactLen = _tmpDir.length();
  const unitDir = exactLen > 1e-5 ? _tmpDir.clone().divideScalar(exactLen) : _upVec.clone();
  const overlapStart = seg.overlapStart ?? 0.045;
  const overlapEnd = seg.overlapEnd ?? 0.025;
  const totalLen = exactLen + overlapStart + overlapEnd;
  const g = new THREE.CylinderGeometry(seg.rTop, seg.rBot, totalLen, seg.radialSegs, 1);
  const uv = g.attributes.uv;
  const vScale = Math.max(0.35, totalLen * 0.28);
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, uv.getY(i) * vScale);
  }
  g.translate(0, exactLen * 0.5 + (overlapEnd - overlapStart) * 0.5, 0);

  const nonIdx = g.toNonIndexed();
  g.dispose();
  if (seg.colorStart || seg.colorEnd) {
    const c0 = seg.colorStart ?? new THREE.Color(0xffffff);
    const c1 = seg.colorEnd ?? c0;
    const pos = nonIdx.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const invL = 1 / Math.max(0.05, exactLen);
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.max(0, pos.getY(i) * invL));
      cols[i * 3] = lerp(c0.r, c1.r, t);
      cols[i * 3 + 1] = lerp(c0.g, c1.g, t);
      cols[i * 3 + 2] = lerp(c0.b, c1.b, t);
    }
    nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  }

  _tmpQuat.setFromUnitVectors(_upVec, unitDir);
  nonIdx.applyQuaternion(_tmpQuat);
  nonIdx.translate(seg.start.x, seg.start.y, seg.start.z);
  return prepGeo(nonIdx);
}

export interface ButtressedTrunkOpts {
  radialSegs: number;
  rootCount: number;
  rootFlare: number;
  flareHeight: number;
  rootPhase?: number;
  uvYScale?: number;
  colRoot?: THREE.Color;
  colTrunk?: THREE.Color;
}

export function buildButtressedTrunk(
  spine: THREE.Vector3[],
  radii: number[],
  opts: ButtressedTrunkOpts
): THREE.BufferGeometry {
  const ringCount = spine.length;
  const segs = Math.max(4, opts.radialSegs);
  const colsPerRing = segs + 1;
  const vertCount = ringCount * colsPerRing;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);

  const rootPhase = opts.rootPhase ?? 0.4;
  const uvYScale = opts.uvYScale ?? 0.28;
  const colRoot = opts.colRoot ?? new THREE.Color(0x88847c);
  const colTrunk = opts.colTrunk ?? new THREE.Color(0xffffff);

  const tangent = new THREE.Vector3();
  const sideA = new THREE.Vector3();
  const sideB = new THREE.Vector3();
  const refVec = new THREE.Vector3(1, 0, 0);

  let cumLen = 0;
  for (let r = 0; r < ringCount; r++) {
    const p = spine[r];
    if (r > 0) cumLen += p.distanceTo(spine[r - 1]);

    if (r === 0) {
      tangent.subVectors(spine[1], spine[0]).normalize();
    } else if (r === ringCount - 1) {
      tangent.subVectors(spine[r], spine[r - 1]).normalize();
    } else {
      tangent.subVectors(spine[r + 1], spine[r - 1]).normalize();
    }

    sideB.crossVectors(tangent, refVec).normalize();
    sideA.crossVectors(sideB, tangent).normalize();

    const baseRad = radii[r];
    const hAboveBase = Math.max(0, p.y);
    const flareT =
      p.y <= 0
        ? 1.0
        : Math.pow(Math.max(0, 1 - hAboveBase / Math.max(0.2, opts.flareHeight)), 1.9);
    const rootColorT = Math.min(1, Math.max(0, (p.y + 0.1) / Math.max(0.35, opts.flareHeight * 0.85)));

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2;
      const primaryLobe = Math.pow(0.5 + 0.5 * Math.cos(theta * opts.rootCount + rootPhase), 1.65);
      const secondaryLobe = 0.5 + 0.5 * Math.sin(theta * (opts.rootCount - 1) - rootPhase * 1.4);
      const rootFactor = 1.0 + flareT * opts.rootFlare * (0.32 + 0.68 * primaryLobe + 0.14 * secondaryLobe);
      const trunkOrganic = 1.0 + 0.045 * Math.sin(theta * 2 + r * 0.7) * (1 - flareT * 0.5);
      const rad = baseRad * rootFactor * trunkOrganic;

      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const vx = p.x + (sideA.x * cosT + sideB.x * sinT) * rad;
      const vy = p.y + (sideA.y * cosT + sideB.y * sinT) * rad;
      const vz = p.z + (sideA.z * cosT + sideB.z * sinT) * rad;

      const vi = r * colsPerRing + s;
      positions[vi * 3] = vx;
      positions[vi * 3 + 1] = vy;
      positions[vi * 3 + 2] = vz;

      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = cumLen * uvYScale;

      const fluteAo = 1.0 - flareT * (1.0 - primaryLobe) * 0.22;
      colors[vi * 3] = lerp(colRoot.r, colTrunk.r, rootColorT) * fluteAo;
      colors[vi * 3 + 1] = lerp(colRoot.g, colTrunk.g, rootColorT) * fluteAo;
      colors[vi * 3 + 2] = lerp(colRoot.b, colTrunk.b, rootColorT) * fluteAo;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * colsPerRing + s;
      const b = a + 1;
      const c = (r + 1) * colsPerRing + s;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const nonIdx = g.toNonIndexed();
  g.dispose();
  return nonIdx;
}
