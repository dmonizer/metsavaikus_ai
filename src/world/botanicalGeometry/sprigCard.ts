import * as THREE from 'three';
import { lerp } from '../terrainMath';

export type AtlasQuad = 0 | 1 | 2 | 3;

export function makeArchedSprigCard(
  width: number,
  length: number,
  arch: number,
  px: number,
  py: number,
  pz: number,
  rx: number,
  ry: number,
  rz: number,
  colBase: THREE.Color,
  colTip: THREE.Color,
  crownCenterY?: number,
  atlasQuad?: AtlasQuad
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const midY = length * 0.52;
  const midZ = arch * 0.55;
  const tipZ = -arch * 0.65;

  let u0 = 0;
  let u1 = 1;
  let v0 = 0;
  let v1 = 1;
  if (atlasQuad !== undefined) {
    const pad = 0.008;
    const col = atlasQuad & 1;
    const isTopCanvas = atlasQuad < 2;
    u0 = col * 0.5 + pad;
    u1 = col * 0.5 + 0.5 - pad;
    v0 = (isTopCanvas ? 0.5 : 0.0) + pad;
    v1 = (isTopCanvas ? 1.0 : 0.5) - pad;
  }
  const vMid = lerp(v0, v1, 0.52);

  const positions = new Float32Array([
    -hw * 0.85, 0, 0,
     hw * 0.85, 0, 0,
    -hw,        midY, midZ,
     hw,        midY, midZ,
    -hw * 0.88, length, tipZ,
     hw * 0.88, length, tipZ,
  ]);
  const uvs = new Float32Array([
    u0, v0,
    u1, v0,
    u0, vMid,
    u1, vMid,
    u0, v1,
    u1, v1,
  ]);
  const localVs = [0, 0, 0.52, 0.52, 1, 1];
  const idx = [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4];

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.rotateX(rx);
  g.rotateZ(rz);
  g.rotateY(ry);
  g.translate(px, py, pz);

  const nonIdx = g.toNonIndexed();
  g.dispose();
  const pos = nonIdx.attributes.position;
  const nrm = nonIdx.attributes.normal;
  const cols = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const lv = localVs[idx[i]];
    cols[i * 3] = lerp(colBase.r, colTip.r, lv);
    cols[i * 3 + 1] = lerp(colBase.g, colTip.g, lv);
    cols[i * 3 + 2] = lerp(colBase.b, colTip.b, lv);

    if (crownCenterY !== undefined) {
      const vx = pos.getX(i);
      const vy = pos.getY(i) - crownCenterY;
      const vz = pos.getZ(i);
      const len = Math.hypot(vx, vy + 1.2, vz) || 1;
      const sx = vx / len;
      const sy = (vy + 1.2) / len;
      const sz = vz / len;
      const nx = lerp(nrm.getX(i), sx, 0.66);
      const ny = lerp(nrm.getY(i), sy, 0.66);
      const nz = lerp(nrm.getZ(i), sz, 0.66);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(i, nx / nLen, ny / nLen, nz / nLen);
    }
  }
  nonIdx.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return nonIdx;
}
