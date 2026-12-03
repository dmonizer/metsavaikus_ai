import * as THREE from 'three';
import {
  CHUNK_COUNT,
  getActiveBlueprint,
  worldToVirtualChunk,
} from './terrainMath';
import { ComputeEngine } from './wasmCompute';
import { freezeStaticObject } from './staticTransforms';
import { buildTerrainChunk } from './terrainChunkGeometry';
import { TerrainChunkPrefetch } from './terrainChunkPrefetch';
import { TerrainChunkIndices } from './terrainChunkManager/gridIndices';
import { TerrainChunkGeometryCache } from './terrainChunkManager/geometryCache';
import {
  layoutChunkWindow,
  planPrefetchJobs,
  type ActiveChunkSlot,
  type TerrainWindowLayout,
} from './terrainChunkManager/windowPlanning';
import { TerrainRoadField } from './terrainChunkManager/roadField';
import { TerrainChunkMaterial } from './terrainChunkManager/terrainMaterial';

export type { ActiveChunkSlot };

export interface ChunkVisibilityStats {
  visibleChunks: number;
  lod0: number;
  lod1: number;
  lod2: number;
}

export class TerrainChunkManager {
  readonly group = new THREE.Group();
  readonly chunkSpheres = new Float32Array(CHUNK_COUNT * 4);
  readonly chunkLods = new Int32Array(CHUNK_COUNT);
  readonly activeSlots: ActiveChunkSlot[] = [];
  private readonly windowLayout: TerrainWindowLayout = {
    slots: this.activeSlots,
    spheres: this.chunkSpheres,
    lods: this.chunkLods,
  };

  private readonly meshes: THREE.Mesh[] = [];
  private readonly indices: TerrainChunkIndices;
  private readonly geometryCache: TerrainChunkGeometryCache;
  private readonly terrainMaterial: TerrainChunkMaterial;
  private readonly roadField: TerrainRoadField;
  private readonly compute: ComputeEngine;
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMatrix = new THREE.Matrix4();
  readonly frustumPlanes = new Float32Array(24);

  private prefetch: TerrainChunkPrefetch | null = null;
  private plannedX = Infinity;
  private plannedZ = Infinity;
  private plannedRange = Infinity;
  private plannedLod0 = Infinity;
  private plannedLod1 = Infinity;

  private centerVcx = 99999;
  private centerVcz = 99999;
  onMeasuredBuild?: (key: string, source: 'main' | 'worker', buildMs: number, vertices: number) => void;
  private diagRecenters = 0;

  constructor(
    compute: ComputeEngine,
    groundDetailTex: THREE.Texture,
    groundNormalTex?: THREE.Texture,
    splatTextures?: {
      forestTex: THREE.Texture;
      meadowTex: THREE.Texture;
      roadTex: THREE.Texture;
      trackTex?: THREE.Texture;
      mossTex?: THREE.Texture;
    }
  ) {
    this.compute = compute;
    this.indices = new TerrainChunkIndices();
    this.geometryCache = new TerrainChunkGeometryCache({
      indices: this.indices,
      build: (request) => buildTerrainChunk(this.compute, request),
      isInUse: (geometry) => this.meshes.some((mesh) => mesh.geometry === geometry),
      onBuilt: (built) => this.onMeasuredBuild?.(built.key, built.source, built.buildMs, built.vertices),
    });

    this.roadField = new TerrainRoadField();

    const initBp = getActiveBlueprint();
    this.roadField.sync(initBp.spawnX, initBp.spawnZ);

    this.terrainMaterial = new TerrainChunkMaterial({
      groundDetailTex,
      groundNormalTex,
      splatTextures,
      roadField: this.roadField,
      bogMask: {
        centerX: initBp.bogCenterX,
        centerZ: initBp.bogCenterZ,
        maskRadius: initBp.bogRadius + 28,
      },
    });

    this.group.userData.debugLayer = 'terrain';
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.terrainMaterial.material);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.userData.debugLayer = 'terrain';
      mesh.userData.debugName = 'Procedural Terrain';
      this.meshes.push(mesh);
      this.group.add(mesh);
      this.activeSlots.push({
        slotIdx: i,
        vcx: 0,
        vcz: 0,
        centerX: 0,
        centerZ: 0,
      });
    }

    freezeStaticObject(this.group);
    this.recenterWindow(0, 0);
  }

  private recenterWindow(pcx: number, pcz: number): void {
    if (pcx === this.centerVcx && pcz === this.centerVcz) return;
    this.centerVcx = pcx;
    this.centerVcz = pcz;
    this.diagRecenters++;
    layoutChunkWindow(pcx, pcz, this.windowLayout);
  }

  private planTerrain(x: number, z: number, range: number, lod0: number, lod1: number): void {
    if (!this.prefetch?.available) return;
    if (Math.hypot(x - this.plannedX, z - this.plannedZ) < 8 &&
        Math.abs(range - this.plannedRange) < 8 && Math.abs(lod0 - this.plannedLod0) < 4 &&
        Math.abs(lod1 - this.plannedLod1) < 4) return;
    this.plannedX = x;
    this.plannedZ = z;
    this.plannedRange = range;
    this.plannedLod0 = lod0;
    this.plannedLod1 = lod1;

    this.prefetch.schedule(
      planPrefetchJobs(x, z, range, lod0, lod1, (key) => this.geometryCache.has(key))
    );
  }

  async prewarmAround(x: number, z: number, range = 225, lod0 = 58, lod1 = 118): Promise<void> {
    this.roadField.sync(x, z);
    this.prefetch ??= new TerrainChunkPrefetch(
      getActiveBlueprint().seed, this.compute.isWasmActive,
      key => this.geometryCache.has(key),
      (job, data) => this.geometryCache.insert(job.key, job.lod, data, 'worker')
    );
    if (this.prefetch.available) {
      this.planTerrain(x, z, range, lod0, lod1);
      await this.prefetch.whenIdle();
      if (!this.prefetch || this.prefetch.available) return;
    }
    // Worker unavailable: retain the original synchronous startup coverage.
    const { vcx, vcz } = worldToVirtualChunk(x, z);
    this.recenterWindow(vcx, vcz);
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const slot = this.activeSlots[i];
      const d = Math.hypot(slot.centerX - x, slot.centerZ - z);
      if (d < 56) this.geometryCache.acquire({ vcx: slot.vcx, vcz: slot.vcz, lod: 0 });
      else if (d < 96) this.geometryCache.acquire({ vcx: slot.vcx, vcz: slot.vcz, lod: 1 });
    }
  }

  setBogShoreDepthMap(
    texture: THREE.DataTexture,
    centerX: number,
    centerZ: number,
    radius: number
  ): void {
    this.terrainMaterial.setBogShoreDepth(texture, centerX, centerZ, radius);
  }

  setLightingState(
    dayFactor: number,
    elapsed: number,
    windStrength = 0.25,
    skyHorizon?: THREE.Color
  ): void {
    this.terrainMaterial.setLighting(dayFactor, elapsed, windStrength, skyHorizon);
  }

  update(
    camera: THREE.PerspectiveCamera,
    stats?: ChunkVisibilityStats,
    maxRenderDist = 225,
    lod0Dist = 58,
    lod1Dist = 118
  ): void {
    this.roadField.sync(camera.position.x, camera.position.z);
    const { vcx, vcz } = worldToVirtualChunk(camera.position.x, camera.position.z);
    this.recenterWindow(vcx, vcz);

    camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    for (let p = 0; p < 6; p++) {
      const pl = this.frustum.planes[p];
      const pb = p * 4;
      this.frustumPlanes[pb] = pl.normal.x;
      this.frustumPlanes[pb + 1] = pl.normal.y;
      this.frustumPlanes[pb + 2] = pl.normal.z;
      this.frustumPlanes[pb + 3] = pl.constant;
    }

    const clampedMax = Math.max(72, Math.min(264, maxRenderDist));
    this.planTerrain(camera.position.x, camera.position.z, clampedMax, lod0Dist, lod1Dist);
    const effectiveFadeMax = Math.min(clampedMax, 238);
    this.terrainMaterial.setHorizonFade(effectiveFadeMax);
    const vis = this.compute.cullChunks(
      this.chunkSpheres,
      CHUNK_COUNT,
      this.frustumPlanes,
      camera.position.x,
      camera.position.y,
      camera.position.z,
      clampedMax * clampedMax,
      lod0Dist * lod0Dist,
      lod1Dist * lod1Dist,
      this.chunkLods
    );

    let lod0 = 0;
    let lod1 = 0;
    let lod2 = 0;
    let finalVis = vis;

    const px = camera.position.x;
    const pz = camera.position.z;

    for (let i = 0; i < CHUNK_COUNT; i++) {
      const sb = i * 4;
      if (this.chunkSpheres[sb + 1] > 9000) {
        this.meshes[i].visible = false;
        this.chunkLods[i] = -1;
        continue;
      }

      const dx = this.chunkSpheres[sb] - px;
      const dz = this.chunkSpheres[sb + 2] - pz;
      // Only keep the immediate underfoot terrain chunk forced visible (26m) so behind-camera chunks stay culled
      const nearPlayer = dx * dx + dz * dz < 26 * 26;

      let lod = this.chunkLods[i];
      if (nearPlayer) {
        if (lod < 0) finalVis++;
        lod = 0;
        this.chunkLods[i] = 0;
      }

      const mesh = this.meshes[i];
      if (lod < 0) {
        mesh.visible = false;
        continue;
      }

      mesh.visible = true;
      const typedLod = lod as 0 | 1 | 2;
      if (typedLod === 0) lod0++;
      else if (typedLod === 1) lod1++;
      else lod2++;

      const slot = this.activeSlots[i];
      const targetGeo = this.geometryCache.acquire({ vcx: slot.vcx, vcz: slot.vcz, lod: typedLod });
      if (mesh.geometry !== targetGeo) {
        mesh.geometry = targetGeo;
      }
    }

    if (stats) {
      stats.visibleChunks = finalVis;
      stats.lod0 = lod0;
      stats.lod1 = lod1;
      stats.lod2 = lod2;
    }
  }

  consumeDiagnostics(): {
    cacheSize: number;
    geoBuilds: number;
    workerBuilds: number;
    geoEvictions: number;
    recenters: number;
    centerVcx: number;
    centerVcz: number;
  } {
    const counters = this.geometryCache.consumeCounters();
    const out = {
      cacheSize: this.geometryCache.size,
      geoBuilds: counters.geoBuilds,
      workerBuilds: counters.workerBuilds,
      geoEvictions: counters.geoEvictions,
      recenters: this.diagRecenters,
      centerVcx: this.centerVcx,
      centerVcz: this.centerVcz,
    };
    this.diagRecenters = 0;
    return out;
  }

  dispose(): void {
    this.prefetch?.dispose();
    this.prefetch = null;
    this.roadField.dispose();
    this.terrainMaterial.dispose();
    this.geometryCache.disposeAll();
  }
}
