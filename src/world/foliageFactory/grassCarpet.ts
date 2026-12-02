import * as THREE from 'three';
import { sphereIntersectsFrustum } from '../forestFrustumCuller';
import type { ShelterGeometry } from '../shelterGeometry';
import { getTerrainHeight } from '../terrainMath';
import type { FoliageFadeUniforms } from './fadeUniforms';
import type { GrassLayerCaps, GrassLayers } from './instancedLayers';
import { GrassDrawSource, GrassDrawWindow } from './grassDrawWindow';
import { GrassTilePrefetch } from '../vegetation/grassTilePrefetch';
import { appendShuffledSlab, bakeGrassTile } from '../vegetation/grassTileStreamer';
import {
  GRASS_TILE_RADIUS,
  GRASS_TILE_SIZE,
  GrassTileBaked,
  MAX_GRASS_TILE_CACHE,
  VegetationQualityOptions,
} from '../vegetation/vegetationTypes';

export interface GrassCarpetDiagnostics {
  readonly grassRebuilds: number;
  readonly grassWorkerBakes: number;
  readonly grassMainBakes: number;
  readonly grassMainBakeMs: number;
  readonly grassPackMs: number;
  readonly grassDeferredTiles: number;
}

export class GrassCarpet {
  private readonly drawWindow = new GrassDrawWindow();
  private readonly selected: Record<keyof GrassLayers, GrassDrawSource>;
  private readonly tileCache = new Map<string, GrassTileBaked>();
  private readonly prefetch: GrassTilePrefetch;
  private readonly sortBuf: Array<{ tx: number; tz: number; dSq: number }> = [];
  private readonly metrics = { grassWorkerBakes: 0, grassMainBakes: 0, grassMainBakeMs: 0, grassPackMs: 0, grassDeferredTiles: 0 };
  private diagRebuilds = 0;
  private lastTileX = 999999;
  private lastTileZ = 999999;
  private lastFwdX = 0;
  private lastFwdZ = 0;
  private lastQualitySig = '';
  private maxRing = GRASS_TILE_RADIUS;
  private hasPendingTiles = true;

  constructor(
    private readonly meshes: GrassLayers,
    private readonly caps: GrassLayerCaps,
    private readonly fades: FoliageFadeUniforms,
    private readonly shelters: ShelterGeometry,
    private readonly isLowPowerGpu: boolean,
    worldSeed: number
  ) {
    this.selected = {
      blade: new GrassDrawSource(caps.blade), short: new GrassDrawSource(caps.short),
      moss: new GrassDrawSource(caps.moss), tall: new GrassDrawSource(caps.tall),
    };
    this.prefetch = new GrassTilePrefetch(worldSeed, shelters.footprints,
      key => this.tileCache.has(key), (job, tile) => {
        this.cacheTile(job.key, tile);
        this.metrics.grassWorkerBakes++;
      });
  }

  get count(): number {
    return this.meshes.blade.count + this.meshes.short.count +
      this.meshes.moss.count + this.meshes.tall.count;
  }

  async prefetchAround(x: number, z: number, visibleRings: number): Promise<void> {
    this.prefetch.around(Math.floor(x / GRASS_TILE_SIZE), Math.floor(z / GRASS_TILE_SIZE), visibleRings);
    await this.prefetch.whenIdle();
  }

  consumeDiagnostics(): GrassCarpetDiagnostics {
    const out = {
      grassRebuilds: this.diagRebuilds,
      ...this.metrics,
    };
    this.diagRebuilds = 0;
    this.metrics.grassWorkerBakes = 0;
    this.metrics.grassMainBakes = 0;
    this.metrics.grassMainBakeMs = 0;
    this.metrics.grassPackMs = 0;
    this.metrics.grassDeferredTiles = 0;
    return out;
  }

  dispose(): void {
    this.prefetch.dispose();
    this.tileCache.clear();
  }

  private cacheTile(key: string, tile: GrassTileBaked): void {
    this.tileCache.set(key, tile);
    if (this.tileCache.size > MAX_GRASS_TILE_CACHE) {
      const oldest = this.tileCache.keys().next().value;
      if (oldest !== undefined) this.tileCache.delete(oldest);
    }
  }

  update(
    camX: number,
    camZ: number,
    frustumPlanes?: Float32Array,
    camForward?: THREE.Vector3,
    bakeBudget = 2,
    maxRenderDist = 225,
    qualityOpts?: VegetationQualityOptions
  ): void {
    const ptx = Math.floor(camX / GRASS_TILE_SIZE);
    const ptz = Math.floor(camZ / GRASS_TILE_SIZE);
    const fallbackRing: 1 | 2 = this.isLowPowerGpu && maxRenderDist < 115 ? 1 : GRASS_TILE_RADIUS;
    const maxRing = qualityOpts?.grassMaxRing ?? fallbackRing;
    const ring1Step = qualityOpts?.grassRing1Step ?? (this.isLowPowerGpu ? 2 : 1);
    const ring2Step = qualityOpts?.grassRing2Step ?? (this.isLowPowerGpu ? 3 : 2);
    const ring3Step = qualityOpts?.grassRing3Step ?? 2;
    const ring4Step = qualityOpts?.grassRing4Step ?? 2;
    const grassEnd = Math.max(14, maxRing * GRASS_TILE_SIZE - 2);
    this.fades.grass.end.value = grassEnd;
    this.fades.grass.start.value = Math.max(6, grassEnd * 0.54);
    const shortEnd = Math.max(12, grassEnd * 0.84);
    this.fades.shortGrass.end.value = shortEnd;
    this.fades.shortGrass.start.value = Math.max(5, shortEnd * 0.52);
    const mossEnd = Math.max(14, grassEnd * 0.9);
    this.fades.mossCarpet.end.value = mossEnd;
    this.fades.mossCarpet.start.value = Math.max(6, mossEnd * 0.56);
    const tallEnd = grassEnd + 10;
    this.fades.tallGrass.end.value = tallEnd;
    this.fades.tallGrass.start.value = Math.max(10, tallEnd * 0.56);
    const grassQualitySig = `${maxRing}_${ring1Step}_${ring2Step}_${ring3Step}_${ring4Step}`;

    const tileMoved =
      ptx !== this.lastTileX ||
      ptz !== this.lastTileZ ||
      maxRing !== this.maxRing ||
      grassQualitySig !== this.lastQualitySig;

    let rotChanged = false;
    if (camForward) {
      const fl = Math.hypot(camForward.x, camForward.z) || 1;
      const fx = camForward.x / fl;
      const fz = camForward.z / fl;
      const dot = fx * this.lastFwdX + fz * this.lastFwdZ;
      if (dot < 0.996) {
        rotChanged = true;
        this.lastFwdX = fx;
        this.lastFwdZ = fz;
      }
    }

    if (tileMoved) this.prefetch.around(ptx, ptz, maxRing);
    const viewChanged = this.drawWindow.update(camX, camZ, frustumPlanes);
    if (!tileMoved && !rotChanged && !this.hasPendingTiles) {
      if (viewChanged) this.updateDrawBuffers();
      return;
    }

    this.lastTileX = ptx;
    this.lastTileZ = ptz;
    this.maxRing = maxRing;
    this.lastQualitySig = grassQualitySig;

    const packStart = performance.now();
    let bakeMs = 0;
    let bakedThisCall = 0;
    let missingTiles = 0;
    const matArr = this.selected.blade.matrices;
    const colArr = this.selected.blade.colors;
    const shortMatArr = this.selected.short.matrices;
    const shortColArr = this.selected.short.colors;
    const mossMatArr = this.selected.moss.matrices;
    const mossColArr = this.selected.moss.colors;
    const tallMatArr = this.selected.tall.matrices;
    const tallColArr = this.selected.tall.colors;
    const grassCap = this.caps.blade;
    const shortGrassCap = this.caps.short;
    const mossCarpetCap = this.caps.moss;
    const tallCap = this.caps.tall;
    const sortBuf = this.sortBuf;
    let count = 0;
    let shortCount = 0;
    let mossCount = 0;
    let tallCount = 0;

    for (let ring = 0; ring <= maxRing; ring++) {
      sortBuf.length = 0;
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const tx = ptx + dx;
          const tz = ptz + dz;
          const tileCx = (tx + 0.5) * GRASS_TILE_SIZE;
          const tileCz = (tz + 0.5) * GRASS_TILE_SIZE;
          const dSq = (tileCx - camX) * (tileCx - camX) + (tileCz - camZ) * (tileCz - camZ);
          sortBuf.push({ tx, tz, dSq });
        }
      }
      if (sortBuf.length > 1) sortBuf.sort((a, b) => a.dSq - b.dSq);

      const ringStep =
        ring === 0
          ? 1
          : ring === 1
            ? ring1Step
            : ring === 2
              ? ring2Step
              : ring === 3
                ? ring3Step
                : ring4Step;
      const fillerStep = ring <= 1 ? ringStep : Math.min(4, ringStep + 1);

      for (let s = 0; s < sortBuf.length; s++) {
        const tx = sortBuf[s].tx;
        const tz = sortBuf[s].tz;
        const tileCx = (tx + 0.5) * GRASS_TILE_SIZE;
        const tileCz = (tz + 0.5) * GRASS_TILE_SIZE;

        if (ring > 0 && frustumPlanes) {
          const cached = this.tileCache.get(`${tx}_${tz}`);
          const cy = cached ? cached.cy : getTerrainHeight(tileCx, tileCz) + 0.5;
          const r = (cached ? cached.r : 11.8) + 3.4;
          if (!sphereIntersectsFrustum(frustumPlanes, tileCx, cy, tileCz, r)) continue;
        }

        const key = `${tx}_${tz}`;
        let tile = this.tileCache.get(key);
        if (tile) {
          this.tileCache.delete(key);
          this.tileCache.set(key, tile);
        } else if (bakedThisCall < bakeBudget) {
          const start = performance.now();
          tile = bakeGrassTile(tx, tz, this.shelters);
          bakeMs += performance.now() - start;
          this.cacheTile(key, tile);
          bakedThisCall++;
        } else {
          missingTiles++;
          continue;
        }

        count = appendShuffledSlab(tile.slab, matArr, colArr, count, grassCap, ring, ringStep, camX, camZ, camForward);
        shortCount = appendShuffledSlab(tile.shortSlab, shortMatArr, shortColArr, shortCount, shortGrassCap, ring, fillerStep, camX, camZ, camForward);
        mossCount = appendShuffledSlab(tile.mossSlab, mossMatArr, mossColArr, mossCount, mossCarpetCap, ring, fillerStep, camX, camZ, camForward);
        tallCount = appendShuffledSlab(tile.tallSlab, tallMatArr, tallColArr, tallCount, tallCap, ring, ringStep, camX, camZ, camForward);
      }
    }

    this.hasPendingTiles = missingTiles > 0;
    this.diagRebuilds++;
    this.selected.blade.count = count;
    this.selected.short.count = shortCount;
    this.selected.moss.count = mossCount;
    this.selected.tall.count = tallCount;
    this.metrics.grassMainBakes += bakedThisCall;
    this.metrics.grassMainBakeMs += bakeMs;
    this.metrics.grassPackMs += performance.now() - packStart - bakeMs;
    this.metrics.grassDeferredTiles += missingTiles;
    this.updateDrawBuffers();
  }

  refreshView(x: number, z: number, planes: Float32Array): void {
    if (this.drawWindow.update(x, z, planes)) this.updateDrawBuffers();
  }

  private updateDrawBuffers(): void {
    const start = performance.now();
    this.drawWindow.draw(this.meshes.blade, this.selected.blade, this.fades.grass.end.value);
    this.drawWindow.draw(this.meshes.short, this.selected.short, this.fades.shortGrass.end.value);
    this.drawWindow.draw(this.meshes.moss, this.selected.moss, this.fades.mossCarpet.end.value);
    this.drawWindow.draw(this.meshes.tall, this.selected.tall, this.fades.tallGrass.end.value);
    this.metrics.grassPackMs += performance.now() - start;
  }
}
