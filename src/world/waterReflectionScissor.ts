import * as THREE from 'three';

export interface ReflectionDisc {
  centerX: number;
  centerZ: number;
  radius: number;
}

export interface ReflectionPassScope {
  edgeDist: number;
  waterY: number;
  horizon: number;
}

export interface ReflectionScissorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function isHorizontalDiscInFrustum(
  frustum: THREE.Frustum,
  centerX: number,
  waterY: number,
  centerZ: number,
  radius: number,
  scratchCenter: THREE.Vector3
): boolean {
  scratchCenter.set(centerX, waterY, centerZ);
  const paddedRadiusSq = (radius + 0.001) * (radius + 0.001);
  for (let i = 0; i < frustum.planes.length; i++) {
    const plane = frustum.planes[i];
    const distance = plane.distanceToPoint(scratchCenter) + 0.001;
    const { x, z } = plane.normal;
    if (distance < 0 && distance * distance > paddedRadiusSq * (x * x + z * z)) {
      return false;
    }
  }
  return true;
}

const OCTAGON_SCALE = 1 / Math.cos(Math.PI / 8) + 0.02;
const OCTAGON_COS = Array.from({ length: 8 }, (_, i) => Math.cos((i * Math.PI) / 4));
const OCTAGON_SIN = Array.from({ length: 8 }, (_, i) => Math.sin((i * Math.PI) / 4));

const scissorPolyIn = Array.from({ length: 8 }, () => new THREE.Vector3());
const scissorPolyOut = Array.from({ length: 16 }, () => new THREE.Vector3());

function projectDiscToUvBounds(
  disc: ReflectionDisc,
  waterY: number,
  nearZ: number,
  viewMatrix: THREE.Matrix4,
  projMatrix: THREE.Matrix4,
  bounds: [number, number, number, number]
): boolean {
  const r = disc.radius * OCTAGON_SCALE;
  for (let i = 0; i < 8; i++) {
    scissorPolyIn[i]
      .set(disc.centerX + OCTAGON_COS[i] * r, waterY, disc.centerZ + OCTAGON_SIN[i] * r)
      .applyMatrix4(viewMatrix);
  }
  let outCount = 0;
  for (let i = 0; i < 8; i++) {
    const a = scissorPolyIn[i];
    const b = scissorPolyIn[(i + 1) & 7];
    const aIn = a.z <= nearZ;
    const bIn = b.z <= nearZ;
    if (aIn !== bIn) {
      const t = (nearZ - a.z) / (b.z - a.z);
      scissorPolyOut[outCount++].set(
        a.x + (b.x - a.x) * t,
        a.y + (b.y - a.y) * t,
        nearZ
      );
    }
    if (bIn) {
      scissorPolyOut[outCount++].copy(b);
    }
  }
  if (outCount === 0) return false;
  const pe = projMatrix.elements;
  for (let i = 0; i < outCount; i++) {
    const p = scissorPolyOut[i];
    const w = p.x * pe[3] + p.y * pe[7] + p.z * pe[11] + pe[15];
    if (w <= 1e-6) continue;
    const invW = 0.5 / w;
    const u = (p.x * pe[0] + p.y * pe[4] + p.z * pe[8] + pe[12]) * invW + 0.5;
    const v = (p.x * pe[1] + p.y * pe[5] + p.z * pe[9] + pe[13]) * invW + 0.5;
    if (u < bounds[0]) bounds[0] = u;
    if (u > bounds[1]) bounds[1] = u;
    if (v < bounds[2]) bounds[2] = v;
    if (v > bounds[3]) bounds[3] = v;
  }
  return bounds[0] <= bounds[1] && bounds[2] <= bounds[3];
}

export function computeReflectionScissorRect(
  discs: readonly ReflectionDisc[],
  waterY: number,
  reflectionCamera: THREE.PerspectiveCamera,
  rtWidth: number,
  rtHeight: number,
  uvPad: number,
  out: ReflectionScissorRect
): boolean {
  const bounds: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
  const nearZ = -Math.max(0.05, reflectionCamera.near);
  let any = false;
  for (let i = 0; i < discs.length; i++) {
    if (
      projectDiscToUvBounds(
        discs[i],
        waterY,
        nearZ,
        reflectionCamera.matrixWorldInverse,
        reflectionCamera.projectionMatrix,
        bounds
      )
    ) {
      any = true;
    }
  }
  if (!any) {
    out.x = 0;
    out.y = 0;
    out.width = 0;
    out.height = 0;
    return false;
  }
  const u0 = Math.max(0, bounds[0] - uvPad);
  const u1 = Math.min(1, bounds[1] + uvPad);
  const v0 = Math.max(0, bounds[2] - uvPad);
  const v1 = Math.min(1, bounds[3] + uvPad);
  const x = Math.floor(u0 * rtWidth);
  const y = Math.floor(v0 * rtHeight);
  const width = Math.min(rtWidth - x, Math.ceil(u1 * rtWidth) - x);
  const height = Math.min(rtHeight - y, Math.ceil(v1 * rtHeight) - y);
  out.x = x;
  out.y = y;
  out.width = Math.max(0, width);
  out.height = Math.max(0, height);
  return out.width > 0 && out.height > 0;
}
