import type { InstancedMesh } from 'three';
import { commitCompactedInstancedMesh } from '../forestFrustumCuller';

const POSITION_STEP = 6;
const ANGLE_STEP = Math.PI / 18;
const POSITION_MARGIN = POSITION_STEP * Math.SQRT1_2;
const WIND_PADDED_CLUMP_RADIUS = 6;

export class GrassDrawWindow {
  private centerX = NaN;
  private centerZ = NaN;
  private heading = NaN;
  private aperture = NaN;
  private leftX = 0;
  private leftZ = 0;
  private rightX = 0;
  private rightZ = 0;

  update(x: number, z: number, planes?: Float32Array): boolean {
    const centerX = POSITION_STEP * Math.round(x / POSITION_STEP);
    const centerZ = POSITION_STEP * Math.round(z / POSITION_STEP);
    let heading = 0;
    let aperture = Math.PI;
    if (planes) {
      const fx = planes[20], fy = planes[21], fz = planes[22];
      const sideNormalDot = fx * planes[0] + fy * planes[1] + fz * planes[2];
      const topNormalDot = fx * planes[12] + fy * planes[13] + fz * planes[14];
      const horizontalSinSq = sideNormalDot * sideNormalDot;
      const verticalSinSq = topNormalDot * topNormalDot;
      const diagonalSq = horizontalSinSq / (1 - horizontalSinSq) + verticalSinSq / (1 - verticalSinSq);
      const sine = Math.sqrt(diagonalSq / (1 + diagonalSq)) / Math.hypot(fx, fz);
      if (sine >= 0 && sine < 1) {
        heading = ANGLE_STEP * Math.round(Math.atan2(fz, fx) / ANGLE_STEP);
        aperture = ANGLE_STEP * Math.ceil(Math.asin(sine) / ANGLE_STEP + 0.5);
      }
    }
    if (centerX === this.centerX && centerZ === this.centerZ &&
        heading === this.heading && aperture === this.aperture) return false;
    this.centerX = centerX;
    this.centerZ = centerZ;
    this.heading = heading;
    this.aperture = aperture;
    const directional = aperture < Math.PI / 2;
    this.leftX = directional ? -Math.sin(heading - aperture) : 0;
    this.leftZ = directional ? Math.cos(heading - aperture) : 0;
    this.rightX = directional ? Math.sin(heading + aperture) : 0;
    this.rightZ = directional ? -Math.cos(heading + aperture) : 0;
    return true;
  }

  draw(mesh: InstancedMesh, source: GrassDrawSource, fadeEnd: number): void {
    const maxDistanceSq = (fadeEnd + POSITION_MARGIN + 0.01) ** 2;
    const edge = -(POSITION_MARGIN + WIND_PADDED_CLUMP_RADIUS);
    const matrices = mesh.instanceMatrix.array;
    const colors = mesh.instanceColor!.array;
    let count = 0;
    for (let i = 0; i < source.count; i++) {
      const offset = i * 16;
      const dx = source.matrices[offset + 12] - this.centerX;
      const dz = source.matrices[offset + 14] - this.centerZ;
      if (dx * dx + dz * dz > maxDistanceSq ||
          dx * this.leftX + dz * this.leftZ < edge ||
          dx * this.rightX + dz * this.rightZ < edge) continue;
      for (let k = 0; k < 16; k++) matrices[count * 16 + k] = source.matrices[offset + k];
      for (let k = 0; k < 3; k++) colors[count * 3 + k] = source.colors[i * 3 + k];
      count++;
    }
    mesh.count = count;
    commitCompactedInstancedMesh(mesh);
  }
}

export class GrassDrawSource {
  readonly matrices: Float32Array;
  readonly colors: Float32Array;
  count = 0;

  constructor(capacity: number) {
    this.matrices = new Float32Array(capacity * 16);
    this.colors = new Float32Array(capacity * 3);
  }
}
