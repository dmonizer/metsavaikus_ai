import { clamp, WORLD_HALF, WORLD_SIZE } from '../terrainMath';

export const FOG_GRID_SIZE = Math.ceil(WORLD_SIZE / 7.5);
export const DEFAULT_FOG_REVEAL_RADIUS_M = 84;
export const DEFAULT_FOG_FEATHER_M = 28;

export class FogOfWarMap {
  readonly gridSize: number;
  readonly cells: Uint8Array;
  private _version = 0;
  private revealedWeightSum = 0;

  constructor(gridSize = FOG_GRID_SIZE) {
    this.gridSize = gridSize;
    this.cells = new Uint8Array(gridSize * gridSize);
  }

  get version(): number {
    return this._version;
  }

  revealAt(
    worldX: number,
    worldZ: number,
    radiusMeters = DEFAULT_FOG_REVEAL_RADIUS_M,
    featherMeters = DEFAULT_FOG_FEATHER_M
  ): boolean {
    const size = this.gridSize;
    const cellMeters = WORLD_SIZE / size;
    const innerR = Math.max(0, radiusMeters - featherMeters);
    const featherSpan = Math.max(0.001, radiusMeters - innerR);

    const minGx = clamp(
      Math.floor(((worldX - radiusMeters + WORLD_HALF) / WORLD_SIZE) * size),
      0,
      size - 1
    );
    const maxGx = clamp(
      Math.ceil(((worldX + radiusMeters + WORLD_HALF) / WORLD_SIZE) * size),
      0,
      size - 1
    );
    const minGz = clamp(
      Math.floor(((worldZ - radiusMeters + WORLD_HALF) / WORLD_SIZE) * size),
      0,
      size - 1
    );
    const maxGz = clamp(
      Math.ceil(((worldZ + radiusMeters + WORLD_HALF) / WORLD_SIZE) * size),
      0,
      size - 1
    );

    const rSq = radiusMeters * radiusMeters;
    let changed = false;

    for (let gz = minGz; gz <= maxGz; gz++) {
      const wz = -WORLD_HALF + (gz + 0.5) * cellMeters;
      const dz = wz - worldZ;
      const dzSq = dz * dz;
      const rowOffset = gz * size;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const wx = -WORLD_HALF + (gx + 0.5) * cellMeters;
        const dx = wx - worldX;
        const distSq = dx * dx + dzSq;
        if (distSq >= rSq) continue;

        const dist = Math.sqrt(distSq);
        let alpha = 255;
        if (dist > innerR) {
          const t = clamp(1 - (dist - innerR) / featherSpan, 0, 1);
          const smooth = t * t * (3 - 2 * t);
          alpha = Math.round(smooth * 255);
        }

        const idx = rowOffset + gx;
        const prev = this.cells[idx];
        if (alpha > prev) {
          this.cells[idx] = alpha;
          this.revealedWeightSum += alpha - prev;
          changed = true;
        }
      }
    }

    if (changed) this._version++;
    return changed;
  }

  getAlphaAt(worldX: number, worldZ: number): number {
    const gx = clamp(
      Math.floor(((worldX + WORLD_HALF) / WORLD_SIZE) * this.gridSize),
      0,
      this.gridSize - 1
    );
    const gz = clamp(
      Math.floor(((worldZ + WORLD_HALF) / WORLD_SIZE) * this.gridSize),
      0,
      this.gridSize - 1
    );
    return this.cells[gz * this.gridSize + gx];
  }

  isExploredAt(worldX: number, worldZ: number, threshold = 110): boolean {
    return this.getAlphaAt(worldX, worldZ) >= threshold;
  }

  getExploredPercent(): number {
    if (this.revealedWeightSum <= 0) return 0;
    const raw = (this.revealedWeightSum / (this.cells.length * 255)) * 100;
    return clamp(Math.max(1, Math.round(raw)), 0, 100);
  }

  revealAll(): void {
    this.cells.fill(255);
    this.revealedWeightSum = this.cells.length * 255;
    this._version++;
  }

  reset(): void {
    this.cells.fill(0);
    this.revealedWeightSum = 0;
    this._version++;
  }
}
