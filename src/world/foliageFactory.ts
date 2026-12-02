import * as THREE from 'three';
import {
  buildConnectedTube,
  createBogPineSegments,
  ConnectedTubeSegment,
  TreeTopologyReport,
} from './botanicalGeometry';
import type { CircleCollider } from './architectureAndProps';
import { computeTreeLodFadeBands } from '../game/qualityGovernor';
import {
  classifySphereFrustum,
  commitCompactedInstancedMesh,
  FrustumCullStatus,
  sphereIntersectsFrustum,
} from './forestFrustumCuller';
import { containsFootprint, excludeShelterVegetation, ShelterGeometry } from './shelterGeometry';
import {
  CHUNK_COUNT,
  CHUNK_SIZE,
  getActiveBlueprint,
  getTerrainHeight,
} from './terrainMath';
import type { ActiveChunkSlot } from './terrainChunkManager';
import type { WorldTextures } from './proceduralTextures';
import { FoliageFadeUniforms } from './foliageFactory/fadeUniforms';
import {
  buildVegetationLayers,
  GrassLayerCaps,
  VegetationLayers,
} from './foliageFactory/instancedLayers';
import { LayerResources } from './foliageFactory/layerResources';
import type { WindUniformSet } from './vegetation/foliageShaders';
import { GrassTilePrefetch } from './vegetation/grassTilePrefetch';
import { appendShuffledSlab, bakeGrassTile } from './vegetation/grassTileStreamer';
import { bakeVegetationChunk } from './vegetation/vegetationChunkBaker';
import {
  BakedSlab,
  CAP_BOG_PINE,
  CAP_BOULDER,
  CAP_DEADFALL,
  CAP_FERN,
  CAP_HAZEL,
  CAP_JUNIPER,
  CAP_LOD0,
  CAP_LOD1,
  CAP_LOD2,
  CAP_MOSS,
  CAP_REED,
  CAP_SAPLING,
  CAP_SHRUB,
  ChunkBucketBaked,
  COLLIDER_CELL_SIZE,
  DeadfallLogTarget,
  DynamicFloraKind,
  GRASS_BLADE_CAP,
  GRASS_TILE_RADIUS,
  GRASS_TILE_SIZE,
  GrassTileBaked,
  MAX_CHUNK_CACHE,
  MAX_GRASS_TILE_CACHE,
  MOSS_CARPET_CAP,
  SHORT_GRASS_CAP,
  TALL_UNDERGROWTH_CAP,
  VegetationQualityOptions,
  VegetationStats,
} from './vegetation/vegetationTypes';

export { buildConnectedTube, createBogPineSegments };
export type {
  ConnectedTubeSegment,
  DeadfallLogTarget,
  DynamicFloraKind,
  TreeTopologyReport,
  VegetationQualityOptions,
  VegetationStats,
};

const _bakeDummy = new THREE.Object3D();

export class WorldVegetationSystem {
  readonly group = new THREE.Group();
  readonly windTimeUniform = { value: 0 };
  readonly windStrengthUniform = { value: 0.9 };
  readonly windDirUniform = { value: new THREE.Vector2(0.86, 0.51) };
  readonly sunDirUniform = { value: new THREE.Vector3(0.5, 0.6, 0.35).normalize() };
  readonly sunColorUniform = { value: new THREE.Color(0xfff1d6) };

  readonly dynamicPropsGroup = new THREE.Group();
  readonly inspectableMeshes: THREE.Object3D[] = [];

  private readonly wind: WindUniformSet = {
    time: this.windTimeUniform,
    strength: this.windStrengthUniform,
    dir: this.windDirUniform,
    sunDir: this.sunDirUniform,
    sunColor: this.sunColorUniform,
  };
  private readonly fades = new FoliageFadeUniforms();
  private readonly resources = new LayerResources(this.group);
  private readonly layers: VegetationLayers;
  private readonly grassCaps: GrassLayerCaps;

  private readonly chunkCache = new Map<string, ChunkBucketBaked>();
  private readonly grassPrefetch: GrassTilePrefetch;
  private disposed = false;
  private readonly grassTileCache = new Map<string, GrassTileBaked>();
  private readonly indexedColliderChunks = new Set<string>();
  private readonly colliderGrid = new Map<string, CircleCollider[]>();
  private readonly dynamicMaterialDisposables: Array<{ dispose: () => void }> = [];
  private lastVisibilitySig = '';
  private lastCullCamX = 999999;
  private lastCullCamZ = 999999;
  private lastCullFwdX = 0;
  private lastCullFwdZ = 0;
  private lastFogCullDist = 225;
  private lastQualitySig = '';
  private lastGrassTileX = 999999;
  private lastGrassTileZ = 999999;
  private lastGrassFwdX = 0;
  private lastGrassFwdZ = 0;
  private lastGrassQualitySig = '';
  private grassHasPendingTiles = true;
  private readonly brokenDeadfallIds = new Set<string>();
  private readonly deadfallKicksRemaining = new Map<string, number>();
  private forceVisRebuild = false;

  private cachedTreesCount = 0;
  private cachedFoliageCount = 0;
  private cachedCulledCount = 0;
  private cachedCandidateCount = 0;
  private diagChunkBakes = 0;
  private diagChunkEvictions = 0;
  private diagVisRebuilds = 0;
  private diagGrassRebuilds = 0;
  private grassMetrics = { grassWorkerBakes: 0, grassMainBakes: 0, grassMainBakeMs: 0, grassPackMs: 0, grassDeferredTiles: 0 };

  private readonly dynamicPropMaterials = new Map<string, THREE.Material>();
  private dynamicPropCounter = 0;

  private readonly isLowPowerGpu: boolean;
  private readonly isSoftwareGl: boolean;
  private lastGrassMaxRing = GRASS_TILE_RADIUS;
  private readonly grassRingSortBuf: Array<{ tx: number; tz: number; dSq: number }> = [];

  constructor(
    textures: WorldTextures,
    isSoftwareGl: boolean,
    isLowPowerGpu: boolean,
    private readonly shelters: ShelterGeometry
  ) {
    this.isLowPowerGpu = isLowPowerGpu;
    this.isSoftwareGl = isSoftwareGl;
    this.grassCaps = {
      blade: isSoftwareGl ? 2200 : isLowPowerGpu ? 9500 : GRASS_BLADE_CAP,
      short: isSoftwareGl ? 3200 : isLowPowerGpu ? 13000 : SHORT_GRASS_CAP,
      moss: isSoftwareGl ? 1800 : isLowPowerGpu ? 7000 : MOSS_CARPET_CAP,
      tall: isSoftwareGl ? 750 : isLowPowerGpu ? 3400 : TALL_UNDERGROWTH_CAP,
    };
    this.group.userData.debugLayer = 'foliage';
    this.dynamicPropsGroup.userData.debugLayer = 'foliage';
    this.layers = buildVegetationLayers(this.resources, textures, this.wind, this.fades, this.grassCaps, isSoftwareGl);
    this.group.add(this.dynamicPropsGroup);
    this.tagInspectableLayers();
    this.group.traverse((node) => {
      if (node instanceof THREE.InstancedMesh) node.receiveShadow = true;
    });
    for (const mesh of this.layers.shelterExcluded) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        excludeShelterVegetation(material, shelters);
      }
    }
    this.grassPrefetch = new GrassTilePrefetch(getActiveBlueprint().seed, shelters.footprints,
      key => this.grassTileCache.has(key), (job, tile) => {
        this.cacheGrassTile(job.key, tile);
        this.grassMetrics.grassWorkerBakes++;
      });
  }

  private tagInspectableLayers(): void {
    const tag = (mesh: THREE.Object3D, debugName: string, species: string) => {
      mesh.userData.debugLayer = 'foliage';
      mesh.userData.debugName = debugName;
      mesh.userData.debugMeta = { species };
      this.inspectableMeshes.push(mesh);
    };
    tag(this.layers.birch.trunk0, 'Silver Birch (Arukask)', 'birch');
    tag(this.layers.birch.crown0, 'Silver Birch Canopy', 'birch');
    tag(this.layers.birch.trunk1, 'Silver Birch (LOD1)', 'birch');
    tag(this.layers.birch.crown1, 'Silver Birch Canopy (LOD1)', 'birch');
    tag(this.layers.pine.trunk0, 'Scots Pine (Harilik mänd)', 'pine');
    tag(this.layers.pine.crown0, 'Scots Pine Canopy', 'pine');
    tag(this.layers.pine.trunk1, 'Scots Pine (LOD1)', 'pine');
    tag(this.layers.pine.crown1, 'Scots Pine Canopy (LOD1)', 'pine');
    tag(this.layers.spruce.trunk0, 'Norway Spruce (Kuusk)', 'spruce');
    tag(this.layers.spruce.crown0, 'Norway Spruce Canopy', 'spruce');
    tag(this.layers.spruce.trunk1, 'Norway Spruce (LOD1)', 'spruce');
    tag(this.layers.spruce.crown1, 'Norway Spruce Canopy (LOD1)', 'spruce');
    tag(this.layers.loneSpruce.trunk0, 'Lone Norway Spruce', 'lone_spruce');
    tag(this.layers.loneSpruce.crown0, 'Lone Norway Spruce Canopy', 'lone_spruce');
    tag(this.layers.loneSpruce.trunk1, 'Lone Norway Spruce (LOD1)', 'lone_spruce');
    tag(this.layers.loneSpruce.crown1, 'Lone Norway Spruce Canopy (LOD1)', 'lone_spruce');
    tag(this.layers.bogPine.trunk, 'Bog Pine (Rabamänd)', 'bog_pine');
    tag(this.layers.bogPine.crown, 'Bog Pine Canopy', 'bog_pine');
    tag(this.layers.sapling.trunk, 'Spruce Sapling', 'spruce_sapling');
    tag(this.layers.sapling.foliage, 'Spruce Sapling Boughs', 'spruce_sapling');
    tag(this.layers.deadfall, 'Fallen Log (Lamav palk)', 'deadfall');
    tag(this.layers.hazel.stems, 'Hazel Bush (Sarapuu)', 'hazel');
    tag(this.layers.hazel.leaves, 'Hazel Bush Foliage', 'hazel');
    tag(this.layers.juniper, 'Juniper (Kadakas)', 'juniper');
    tag(this.layers.fern, 'Forest Fern (Sõnajalg)', 'fern');
    tag(this.layers.shrub, 'Bilberry Shrub (Mustikas)', 'shrub');
    tag(this.layers.mossHummock, 'Moss Hummock', 'moss');
    tag(this.layers.reed, 'Bog Reeds (Pilliroog)', 'reed');
    tag(this.layers.boulder, 'Glacial Boulder (Rändrahn)', 'boulder');
    tag(this.layers.boulderOutcrop, 'Granite Outcrop', 'boulder');
    this.inspectableMeshes.push(this.dynamicPropsGroup);
  }

  private getOrCloneDynamicMaterial(key: string, src: THREE.Material): THREE.Material {
    const existing = this.dynamicPropMaterials.get(key);
    if (existing) return existing;
    let mat: THREE.Material;
    if (src instanceof THREE.MeshStandardMaterial) {
      mat = new THREE.MeshStandardMaterial({
        map: src.map,
        normalMap: src.normalMap,
        normalScale: src.normalScale.clone(),
        roughness: src.roughness,
        metalness: src.metalness,
        envMapIntensity: src.envMapIntensity,
        vertexColors: src.vertexColors,
        alphaTest: src.alphaTest,
        side: src.side,
      });
    } else if (src instanceof THREE.MeshLambertMaterial) {
      mat = new THREE.MeshLambertMaterial({
        map: src.map,
        alphaTest: src.alphaTest,
        vertexColors: src.vertexColors,
        side: src.side,
      });
    } else {
      mat = src.clone();
    }
    this.dynamicPropMaterials.set(key, mat);
    this.dynamicMaterialDisposables.push(mat);
    return mat;
  }

  spawnDynamicProp(
    kind: DynamicFloraKind,
    x: number,
    z: number,
    scale?: number,
    rotY?: number
  ): { id: string; kind: DynamicFloraKind; x: number; y: number; z: number; radius: number } {
    const id = `dyn_${kind}_${++this.dynamicPropCounter}`;
    const y = getTerrainHeight(x, z) - (kind === 'boulder' ? 0.05 : 0.08);
    const yaw = rotY ?? Math.random() * Math.PI * 2;
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = yaw;
    const shadows = !this.isSoftwareGl;

    let propScale = scale ?? 1;
    let radius = 0.3;
    let label: string = kind;

    if (kind === 'boulder') {
      propScale = scale ?? 0.95;
      radius = propScale * 0.78;
      label = 'Glacial Boulder (Spawned)';
      const mat = this.getOrCloneDynamicMaterial('boulder', this.layers.boulder.material as THREE.Material);
      const mesh = new THREE.Mesh(this.layers.boulder.geometry, mat);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      grp.add(mesh);
    } else {
      let trunkSrc: THREE.InstancedMesh = this.layers.spruce.trunk0;
      let crownSrc: THREE.InstancedMesh = this.layers.spruce.crown0;
      if (kind === 'spruce') {
        propScale = scale ?? 1.0;
        radius = 0.34 * propScale;
        label = 'Norway Spruce (Spawned)';
        trunkSrc = this.layers.spruce.trunk0;
        crownSrc = this.layers.spruce.crown0;
      } else if (kind === 'lone_spruce') {
        propScale = scale ?? 1.0;
        radius = 0.38 * propScale;
        label = 'Lone Norway Spruce (Spawned)';
        trunkSrc = this.layers.loneSpruce.trunk0;
        crownSrc = this.layers.loneSpruce.crown0;
      } else if (kind === 'spruce_sapling') {
        propScale = scale ?? 1.0;
        radius = 0.25 * propScale;
        label = 'Spruce Sapling (Spawned)';
        trunkSrc = this.layers.sapling.trunk;
        crownSrc = this.layers.sapling.foliage;
      } else if (kind === 'pine') {
        propScale = scale ?? 1.0;
        radius = 0.34 * propScale;
        label = 'Scots Pine (Spawned)';
        trunkSrc = this.layers.pine.trunk0;
        crownSrc = this.layers.pine.crown0;
      } else if (kind === 'birch') {
        propScale = scale ?? 1.0;
        radius = 0.3 * propScale;
        label = 'Silver Birch (Spawned)';
        trunkSrc = this.layers.birch.trunk0;
        crownSrc = this.layers.birch.crown0;
      } else if (kind === 'bog_pine') {
        propScale = scale ?? 1.0;
        radius = 0.24 * propScale;
        label = 'Bog Pine (Spawned)';
        trunkSrc = this.layers.bogPine.trunk;
        crownSrc = this.layers.bogPine.crown;
      }
      const trunkMat = this.getOrCloneDynamicMaterial(`${kind}_trunk`, trunkSrc.material as THREE.Material);
      const crownMat = this.getOrCloneDynamicMaterial(`${kind}_crown`, crownSrc.material as THREE.Material);
      const trunkMesh = new THREE.Mesh(trunkSrc.geometry, trunkMat);
      trunkMesh.castShadow = shadows;
      trunkMesh.receiveShadow = true;
      const crownMesh = new THREE.Mesh(crownSrc.geometry, crownMat);
      crownMesh.castShadow = false;
      crownMesh.receiveShadow = true;
      grp.add(trunkMesh, crownMesh);
    }

    grp.scale.setScalar(propScale);
    const meta = { id, kind, scale: Math.round(propScale * 100) / 100, spawned: true };
    grp.userData.debugLayer = 'foliage';
    grp.userData.debugName = label;
    grp.userData.debugMeta = meta;
    grp.traverse((child) => {
      child.userData.debugLayer = 'foliage';
      child.userData.debugName = label;
      child.userData.debugMeta = meta;
    });
    this.dynamicPropsGroup.add(grp);
    this.indexChunkColliders([{ x, z, r: radius }]);
    return { id, kind, x, y, z, radius };
  }

  private readonly isInsideBuilding = (x: number, z: number): boolean =>
    this.shelters.footprints.some(
      (area) => !area.temporary && !area.clearingOnly && containsFootprint(area, x, z, 1.2)
    );

  private indexChunkColliders(colliders: CircleCollider[]): void {
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      const gx = Math.floor(c.x / COLLIDER_CELL_SIZE);
      const gz = Math.floor(c.z / COLLIDER_CELL_SIZE);
      const key = `${gx}_${gz}`;
      let list = this.colliderGrid.get(key);
      if (!list) {
        list = [];
        this.colliderGrid.set(key, list);
      }
      if (!list.some((ex) => Math.abs(ex.x - c.x) < 0.05 && Math.abs(ex.z - c.z) < 0.05)) {
        list.push(c);
      }
    }
  }

  queryNearbyColliders(x: number, z: number, out: CircleCollider[]): void {
    out.length = 0;
    const cx = Math.floor(x / COLLIDER_CELL_SIZE);
    const cz = Math.floor(z / COLLIDER_CELL_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = this.colliderGrid.get(`${cx + dx}_${cz + dz}`);
        if (list) {
          for (let i = 0; i < list.length; i++) out.push(list[i]);
        }
      }
    }
  }

  private getOrBakeChunk(vcx: number, vcz: number): ChunkBucketBaked {
    const key = `${vcx}_${vcz}`;
    const cached = this.chunkCache.get(key);
    if (cached) {
      this.chunkCache.delete(key);
      this.chunkCache.set(key, cached);
      return cached;
    }

    const baked = bakeVegetationChunk(
      vcx,
      vcz,
      this.isInsideBuilding,
      this.brokenDeadfallIds,
      this.deadfallKicksRemaining
    );

    if (!this.indexedColliderChunks.has(key) && baked.colliders.length > 0) {
      this.indexedColliderChunks.add(key);
      this.indexChunkColliders(baked.colliders);
    }
    this.chunkCache.set(key, baked);
    if (baked.cells.length > 0) this.diagChunkBakes++;
    if (this.chunkCache.size > MAX_CHUNK_CACHE) {
      const oldestKey = this.chunkCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.chunkCache.delete(oldestKey);
        this.diagChunkEvictions++;
      }
    }

    return baked;
  }
  private cacheGrassTile(key: string, tile: GrassTileBaked): void {
    this.grassTileCache.set(key, tile);
    if (this.grassTileCache.size > MAX_GRASS_TILE_CACHE) {
      const oldest = this.grassTileCache.keys().next().value;
      if (oldest !== undefined) this.grassTileCache.delete(oldest);
    }
  }

  private updateGrassCarpet(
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
      ptx !== this.lastGrassTileX ||
      ptz !== this.lastGrassTileZ ||
      maxRing !== this.lastGrassMaxRing ||
      grassQualitySig !== this.lastGrassQualitySig;

    let rotChanged = false;
    if (camForward) {
      const fl = Math.hypot(camForward.x, camForward.z) || 1;
      const fx = camForward.x / fl;
      const fz = camForward.z / fl;
      const dot = fx * this.lastGrassFwdX + fz * this.lastGrassFwdZ;
      if (dot < 0.996) {
        rotChanged = true;
        this.lastGrassFwdX = fx;
        this.lastGrassFwdZ = fz;
      }
    }

    if (tileMoved) this.grassPrefetch.around(ptx, ptz, maxRing);
    if (!tileMoved && !rotChanged && !this.grassHasPendingTiles) return;

    this.lastGrassTileX = ptx;
    this.lastGrassTileZ = ptz;
    this.lastGrassMaxRing = maxRing;
    this.lastGrassQualitySig = grassQualitySig;

    const packStart = performance.now();
    let bakeMs = 0;
    let bakedThisCall = 0;
    let missingTiles = 0;
    const matArr = this.layers.grass.blade.instanceMatrix.array as Float32Array;
    const colArr = this.layers.grass.blade.instanceColor!.array as Float32Array;
    const shortMatArr = this.layers.grass.short.instanceMatrix.array as Float32Array;
    const shortColArr = this.layers.grass.short.instanceColor!.array as Float32Array;
    const mossMatArr = this.layers.grass.moss.instanceMatrix.array as Float32Array;
    const mossColArr = this.layers.grass.moss.instanceColor!.array as Float32Array;
    const tallMatArr = this.layers.grass.tall.instanceMatrix.array as Float32Array;
    const tallColArr = this.layers.grass.tall.instanceColor!.array as Float32Array;
    const grassCap = this.grassCaps.blade;
    const shortGrassCap = this.grassCaps.short;
    const mossCarpetCap = this.grassCaps.moss;
    const tallCap = this.grassCaps.tall;
    const sortBuf = this.grassRingSortBuf;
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
          const cached = this.grassTileCache.get(`${tx}_${tz}`);
          const cy = cached ? cached.cy : getTerrainHeight(tileCx, tileCz) + 0.5;
          const r = (cached ? cached.r : 11.8) + 3.4;
          if (!sphereIntersectsFrustum(frustumPlanes, tileCx, cy, tileCz, r)) continue;
        }

        const key = `${tx}_${tz}`;
        let tile = this.grassTileCache.get(key);
        if (tile) {
          this.grassTileCache.delete(key);
          this.grassTileCache.set(key, tile);
        } else if (bakedThisCall < bakeBudget) {
          const start = performance.now();
          tile = bakeGrassTile(tx, tz, this.shelters);
          bakeMs += performance.now() - start;
          this.cacheGrassTile(key, tile);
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

    this.grassHasPendingTiles = missingTiles > 0;
    this.diagGrassRebuilds++;
    this.layers.grass.blade.count = count;
    commitCompactedInstancedMesh(this.layers.grass.blade);
    this.layers.grass.short.count = shortCount;
    commitCompactedInstancedMesh(this.layers.grass.short);
    this.layers.grass.moss.count = mossCount;
    commitCompactedInstancedMesh(this.layers.grass.moss);
    this.layers.grass.tall.count = tallCount;
    commitCompactedInstancedMesh(this.layers.grass.tall);
    this.grassMetrics.grassMainBakes += bakedThisCall;
    this.grassMetrics.grassMainBakeMs += bakeMs;
    this.grassMetrics.grassPackMs += performance.now() - packStart - bakeMs;
    this.grassMetrics.grassDeferredTiles += missingTiles;
  }

  private appendSlabBulk(slab: BakedSlab, primary: THREE.InstancedMesh, maxCap: number): number {
    const n = slab.count;
    if (n === 0) return 0;
    const avail = maxCap - primary.count;
    if (avail <= 0) return 0;
    const take = n <= avail ? n : avail;
    const matSrc = take === n ? slab.matrices : slab.matrices.subarray(0, take * 16);
    const colSrc = take === n ? slab.colors : slab.colors.subarray(0, take * 3);

    const matArr = primary.instanceMatrix.array as Float32Array;
    matArr.set(matSrc, primary.count * 16);
    const colArr = primary.instanceColor!.array as Float32Array;
    colArr.set(colSrc, primary.count * 3);
    primary.count += take;
    return take;
  }

  private appendSlabCulled(
    slab: BakedSlab,
    primary: THREE.InstancedMesh,
    maxCap: number,
    frustumPlanes: Float32Array,
    margin = 6.5
  ): number {
    const n = slab.count;
    if (n === 0) return 0;
    let dst = primary.count;
    if (dst >= maxCap) return 0;

    const bounds = slab.bounds;
    const srcMat = slab.matrices;
    const srcCol = slab.colors;
    const dstMat = primary.instanceMatrix.array as Float32Array;
    const dstCol = primary.instanceColor!.array as Float32Array;
    let added = 0;

    for (let i = 0; i < n; i++) {
      const bOff = i * 4;
      if (!sphereIntersectsFrustum(frustumPlanes, bounds[bOff], bounds[bOff + 1], bounds[bOff + 2], bounds[bOff + 3] + margin)) {
        continue;
      }
      const sm = i * 16;
      const dm = dst * 16;
      for (let k = 0; k < 16; k++) dstMat[dm + k] = srcMat[sm + k];

      const sc = i * 3;
      const dc = dst * 3;
      dstCol[dc] = srcCol[sc];
      dstCol[dc + 1] = srcCol[sc + 1];
      dstCol[dc + 2] = srcCol[sc + 2];

      dst++;
      added++;
      if (dst >= maxCap) break;
    }
    primary.count = dst;
    return added;
  }

  private appendSlabSmart(
    slab: BakedSlab,
    primary: THREE.InstancedMesh,
    maxCap: number,
    cellStatus: FrustumCullStatus,
    frustumPlanes?: Float32Array
  ): number {
    if (slab.count === 0) return 0;
    if (cellStatus === FrustumCullStatus.INSIDE || !frustumPlanes) {
      return this.appendSlabBulk(slab, primary, maxCap);
    }
    return this.appendSlabCulled(slab, primary, maxCap, frustumPlanes);
  }

  setShaderCompilePreview(enabled: boolean): void {
    const apply = (mesh: THREE.InstancedMesh) => {
      if (enabled) {
        mesh.userData._prevVis = mesh.visible;
        mesh.userData._prevCount = mesh.count;
        mesh.visible = true;
        if (mesh.count === 0) mesh.count = 1;
      } else {
        mesh.visible = Boolean(mesh.userData._prevVis);
        mesh.count = Number(mesh.userData._prevCount ?? 0);
      }
    };
    for (let i = 0; i < this.resources.primaryChunkMeshes.length; i++) apply(this.resources.primaryChunkMeshes[i]);
    for (let i = 0; i < this.resources.pairedFollowers.length; i++) apply(this.resources.pairedFollowers[i].follower);
    apply(this.layers.grass.blade);
    apply(this.layers.grass.short);
    apply(this.layers.grass.moss);
    apply(this.layers.grass.tall);
  }

  async prewarmAround(x: number, z: number, qualityOpts?: VegetationQualityOptions): Promise<void> {
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        this.getOrBakeChunk(pcx + dx, pcz + dz);
      }
    }
    this.grassPrefetch.around(Math.floor(x / GRASS_TILE_SIZE), Math.floor(z / GRASS_TILE_SIZE),
      qualityOpts?.grassMaxRing ?? GRASS_TILE_RADIUS);
    await this.grassPrefetch.whenIdle();
    if (!this.disposed) this.updateGrassCarpet(x, z, undefined, undefined, 25, 225, qualityOpts);
  }

  update(
    activeSlots: ActiveChunkSlot[],
    chunkLods: Int32Array,
    chunkSpheres: Float32Array,
    camPos: THREE.Vector3,
    elapsedTime: number,
    windStrength = 0.9,
    stats?: VegetationStats,
    sunDir?: THREE.Vector3,
    sunColor?: THREE.Color,
    frustumPlanes?: Float32Array,
    camForward?: THREE.Vector3,
    maxRenderDist = 225,
    qualityOpts?: VegetationQualityOptions
  ): void {
    this.windTimeUniform.value = elapsedTime;
    this.windStrengthUniform.value = windStrength;
    if (sunDir) this.sunDirUniform.value.copy(sunDir);
    if (sunColor) this.sunColorUniform.value.copy(sunColor);

    void chunkLods;
    const grassBudget = (qualityOpts?.grassMaxRing ?? 2) >= 3 ? 10 : 5;
    this.updateGrassCarpet(camPos.x, camPos.z, frustumPlanes, camForward, grassBudget, maxRenderDist, qualityOpts);

    const fogDist = Math.max(72, Math.min(264, maxRenderDist));
    const fogChunkCutoffSq = (fogDist + 36) * (fogDist + 36);

    const lod0Dist = qualityOpts?.lod0Dist ?? (this.isLowPowerGpu ? 28 : 36);
    const lod1Dist = qualityOpts?.lod1Dist ?? (this.isLowPowerGpu ? 74 : 92);
    const bushDist = Math.min(qualityOpts?.bushDist ?? 124, fogDist);
    const understoryDist = Math.min(qualityOpts?.understoryDist ?? 86, fogDist);
    const boulderDist = Math.min(qualityOpts?.boulderDist ?? 146, fogDist);
    const bogDist = Math.min(qualityOpts?.bogDist ?? 150, fogDist);

    const bands = computeTreeLodFadeBands(lod0Dist, lod1Dist, fogDist);
    this.fades.lod0In.start.value = bands.lod0InStart;
    this.fades.lod0In.end.value = bands.lod0InEnd;
    this.fades.lod0Out.start.value = bands.lod0OutStart;
    this.fades.lod0Out.end.value = bands.lod0OutEnd;
    this.fades.lod1In.start.value = bands.lod1InStart;
    this.fades.lod1In.end.value = bands.lod1InEnd;
    this.fades.lod1Out.start.value = bands.lod1OutStart;
    this.fades.lod1Out.end.value = bands.lod1OutEnd;
    this.fades.tree.start.value = bands.treeFadeStart;
    this.fades.tree.end.value = bands.treeFadeEnd;

    const treeFadeEnd = bands.treeFadeEnd;
    const bogFadeEnd = Math.min(bogDist, treeFadeEnd);
    this.fades.bog.end.value = bogFadeEnd;
    this.fades.bog.start.value = Math.max(24, bogFadeEnd - 36);

    const bushFadeEnd = Math.min(bushDist, treeFadeEnd);
    this.fades.bush.end.value = bushFadeEnd;
    this.fades.bush.start.value = Math.max(20, bushFadeEnd - 36);

    const underFadeEnd = Math.min(understoryDist, treeFadeEnd);
    this.fades.understory.end.value = underFadeEnd;
    this.fades.understory.start.value = Math.max(16, underFadeEnd - 32);

    const boulderFadeEnd = Math.min(boulderDist, treeFadeEnd);
    this.fades.boulder.end.value = boulderFadeEnd;
    this.fades.boulder.start.value = Math.max(22, boulderFadeEnd - 34);

    const qualitySig = `${Math.round(lod0Dist)}_${Math.round(lod1Dist)}_${Math.round(bushDist)}_${Math.round(understoryDist)}_${Math.round(boulderDist)}_${Math.round(bogDist)}`;

    let sig = '';
    for (let c = 0; c < CHUNK_COUNT; c++) {
      const sb = c * 4;
      if (chunkSpheres[sb + 1] > 9000) continue;
      const dx = chunkSpheres[sb] - camPos.x;
      const dz = chunkSpheres[sb + 2] - camPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > fogChunkCutoffSq) continue;
      const slot = activeSlots[c];
      sig += `${slot.vcx},${slot.vcz};`;
    }

    let fwdX = this.lastCullFwdX;
    let fwdZ = this.lastCullFwdZ;
    let rotDirty = false;
    if (camForward) {
      const fl = Math.hypot(camForward.x, camForward.z) || 1;
      fwdX = camForward.x / fl;
      fwdZ = camForward.z / fl;
      rotDirty = fwdX * this.lastCullFwdX + fwdZ * this.lastCullFwdZ < 0.9992;
    }
    const moveSq =
      (camPos.x - this.lastCullCamX) * (camPos.x - this.lastCullCamX) +
      (camPos.z - this.lastCullCamZ) * (camPos.z - this.lastCullCamZ);
    const fogDirty = Math.abs(fogDist - this.lastFogCullDist) > 4;
    const qualityDirty = qualitySig !== this.lastQualitySig;

    if (
      !this.forceVisRebuild &&
      sig === this.lastVisibilitySig &&
      moveSq < 0.5 &&
      !rotDirty &&
      !fogDirty &&
      !qualityDirty
    ) {
      if (stats) {
        stats.treesRendered = this.cachedTreesCount;
        stats.foliageRendered =
          this.cachedFoliageCount +
          this.layers.grass.blade.count +
          this.layers.grass.short.count +
          this.layers.grass.moss.count +
          this.layers.grass.tall.count;
        stats.culledInstances = this.cachedCulledCount;
        stats.candidateInstances = this.cachedCandidateCount;
      }
      return;
    }

    this.forceVisRebuild = false;
    this.lastVisibilitySig = sig;
    this.lastCullCamX = camPos.x;
    this.lastCullCamZ = camPos.z;
    this.lastCullFwdX = fwdX;
    this.lastCullFwdZ = fwdZ;
    this.lastFogCullDist = fogDist;
    this.lastQualitySig = qualitySig;
    this.diagVisRebuilds++;

    for (let i = 0; i < this.resources.primaryChunkMeshes.length; i++) {
      this.resources.primaryChunkMeshes[i].count = 0;
    }

    const lod0MaxDist = bands.lod0OutEnd + 22;
    const lod0MaxSq = lod0MaxDist * lod0MaxDist;
    const lod1MinDist = Math.max(0, bands.lod0InStart - 22);
    const lod1MinSq = lod1MinDist * lod1MinDist;
    const lod1MaxDist = bands.lod1OutEnd + 22;
    const lod1MaxSq = lod1MaxDist * lod1MaxDist;
    const lod2MinDist = Math.max(0, bands.lod1InStart - 22);
    const lod2MinSq = lod2MinDist * lod2MinDist;

    const fogCellSq = (treeFadeEnd + 22) * (treeFadeEnd + 22);
    const bogDistSq = (bogFadeEnd + 22) * (bogFadeEnd + 22);
    const bushDistSq = (bushFadeEnd + 22) * (bushFadeEnd + 22);
    const underDistSq = (underFadeEnd + 22) * (underFadeEnd + 22);
    const boulderDistSq = (boulderFadeEnd + 22) * (boulderFadeEnd + 22);

    let candidateInstances = 0;
    let renderedInstances = 0;

    for (let c = 0; c < CHUNK_COUNT; c++) {
      const sb = c * 4;
      if (chunkSpheres[sb + 1] > 9000) continue;

      const cdx = chunkSpheres[sb] - camPos.x;
      const cdz = chunkSpheres[sb + 2] - camPos.z;
      if (cdx * cdx + cdz * cdz > fogChunkCutoffSq) continue;

      if (
        frustumPlanes &&
        !sphereIntersectsFrustum(
          frustumPlanes,
          chunkSpheres[sb],
          chunkSpheres[sb + 1] + 6.5,
          chunkSpheres[sb + 2],
          chunkSpheres[sb + 3] + 10.5
        )
      ) {
        continue;
      }

      const slot = activeSlots[c];
      const bucket = this.getOrBakeChunk(slot.vcx, slot.vcz);
      const cells = bucket.cells;

      for (let qi = 0; qi < cells.length; qi++) {
        const cell = cells[qi];
        candidateInstances += cell.totalInstances;

        const dx = cell.cx - camPos.x;
        const dz = cell.cz - camPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > fogCellSq) continue;

        let cellStatus = FrustumCullStatus.INSIDE;
        if (frustumPlanes) {
          cellStatus = classifySphereFrustum(
            frustumPlanes,
            cell.cx,
            cell.cy,
            cell.cz,
            cell.r + 6.5
          );
          if (cellStatus === FrustumCullStatus.OUTSIDE) continue;
        }

        if (dSq <= lod0MaxSq) {
          renderedInstances += this.appendSlabSmart(cell.birch, this.layers.birch.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.pine, this.layers.pine.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.spruce, this.layers.spruce.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.loneSpruce, this.layers.loneSpruce.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
        }
        if (dSq >= lod1MinSq && dSq <= lod1MaxSq) {
          renderedInstances += this.appendSlabSmart(cell.birch, this.layers.birch.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.pine, this.layers.pine.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.spruce, this.layers.spruce.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.loneSpruce, this.layers.loneSpruce.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
        }
        if (dSq >= lod2MinSq) {
          renderedInstances += this.appendSlabSmart(cell.birch, this.layers.birch.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.pine, this.layers.pine.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.spruce, this.layers.spruce.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.loneSpruce, this.layers.loneSpruce.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
        }

        if (dSq < bogDistSq) {
          renderedInstances += this.appendSlabSmart(cell.bogPine, this.layers.bogPine.trunk, CAP_BOG_PINE, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.reed, this.layers.reed, CAP_REED, cellStatus, frustumPlanes);
        }
        if (dSq < bushDistSq) {
          renderedInstances += this.appendSlabSmart(cell.hazelBush, this.layers.hazel.stems, CAP_HAZEL, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.juniperBush, this.layers.juniper, CAP_JUNIPER, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.sapling, this.layers.sapling.trunk, CAP_SAPLING, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.deadfall, this.layers.deadfall, CAP_DEADFALL, cellStatus, frustumPlanes);
        }
        if (dSq < underDistSq) {
          renderedInstances += this.appendSlabSmart(cell.mossHummock, this.layers.mossHummock, CAP_MOSS, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.fern, this.layers.fern, CAP_FERN, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.shrub, this.layers.shrub, CAP_SHRUB, cellStatus, frustumPlanes);
        }
        if (dSq < boulderDistSq) {
          renderedInstances += this.appendSlabSmart(cell.boulder, this.layers.boulder, CAP_BOULDER, cellStatus, frustumPlanes);
          renderedInstances += this.appendSlabSmart(cell.boulderOutcrop, this.layers.boulderOutcrop, CAP_BOULDER, cellStatus, frustumPlanes);
        }
      }
    }

    for (let i = 0; i < this.resources.primaryChunkMeshes.length; i++) {
      commitCompactedInstancedMesh(this.resources.primaryChunkMeshes[i], false);
    }
    for (let i = 0; i < this.resources.pairedFollowers.length; i++) {
      const pair = this.resources.pairedFollowers[i];
      pair.follower.count = pair.primary.count;
      pair.follower.visible = pair.primary.count > 0;
    }

    this.cachedTreesCount =
      this.layers.birch.trunk0.count +
      this.layers.birch.trunk1.count +
      this.layers.birch.trunk2.count +
      this.layers.pine.trunk0.count +
      this.layers.pine.trunk1.count +
      this.layers.pine.trunk2.count +
      this.layers.bogPine.trunk.count +
      this.layers.spruce.trunk0.count +
      this.layers.spruce.trunk1.count +
      this.layers.spruce.trunk2.count +
      this.layers.loneSpruce.trunk0.count +
      this.layers.loneSpruce.trunk1.count +
      this.layers.loneSpruce.trunk2.count +
      this.layers.sapling.trunk.count +
      this.layers.hazel.stems.count +
      this.layers.juniper.count;

    this.cachedFoliageCount =
      this.layers.fern.count +
      this.layers.shrub.count +
      this.layers.mossHummock.count +
      this.layers.reed.count +
      this.layers.boulder.count +
      this.layers.boulderOutcrop.count +
      this.layers.deadfall.count;

    this.cachedCandidateCount = candidateInstances;
    this.cachedCulledCount = Math.max(0, candidateInstances - renderedInstances);

    if (stats) {
      stats.treesRendered = this.cachedTreesCount;
      stats.foliageRendered =
        this.cachedFoliageCount +
        this.layers.grass.blade.count +
        this.layers.grass.short.count +
        this.layers.grass.moss.count +
        this.layers.grass.tall.count;
      stats.culledInstances = this.cachedCulledCount;
      stats.candidateInstances = this.cachedCandidateCount;
    }
  }

  findTargetDeadfall(
    camPos: THREE.Vector3,
    camDir: THREE.Vector3,
    maxDist = 4.8,
    isObstructed?: (hitDist: number) => boolean
  ): DeadfallLogTarget | null {
    const baseVcx = Math.floor(camPos.x / CHUNK_SIZE);
    const baseVcz = Math.floor(camPos.z / CHUNK_SIZE);
    let best: DeadfallLogTarget | null = null;
    let bestProj = maxDist + 1;

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = this.chunkCache.get(`${baseVcx + dx}_${baseVcz + dz}`);
        if (!bucket || bucket.deadfallLogs.length === 0) continue;
        const logs = bucket.deadfallLogs;
        for (let i = 0; i < logs.length; i++) {
          const log = logs[i];
          if (log.broken) continue;
          const approxDx = log.x - camPos.x;
          const approxDz = log.z - camPos.z;
          const reach = maxDist + 2.4 * log.scale;
          if (approxDx * approxDx + approxDz * approxDz > reach * reach) continue;

          const ax = Math.cos(log.rotY) * 2.1 * log.scale;
          const az = -Math.sin(log.rotY) * 2.1 * log.scale;
          const ly = log.y + 0.2 * log.scale;
          const hitRadiusSq = (0.64 * log.scale) * (0.64 * log.scale);

          for (let s = -2; s <= 2; s++) {
            const frac = s * 0.45;
            const px = log.x + ax * frac;
            const pz = log.z + az * frac;
            const vx = px - camPos.x;
            const vy = ly - camPos.y;
            const vz = pz - camPos.z;
            const proj = vx * camDir.x + vy * camDir.y + vz * camDir.z;
            if (proj < 0.25 || proj > maxDist || proj >= bestProj) continue;
            const rx = vx - camDir.x * proj;
            const ry = vy - camDir.y * proj;
            const rz = vz - camDir.z * proj;
            if (rx * rx + ry * ry + rz * rz <= hitRadiusSq) {
              if (isObstructed && isObstructed(proj)) continue;
              bestProj = proj;
              best = log;
            }
          }
        }
      }
    }
    return best;
  }

  getNearestDeadfall(px: number, pz: number): DeadfallLogTarget | null {
    const baseVcx = Math.floor(px / CHUNK_SIZE);
    const baseVcz = Math.floor(pz / CHUNK_SIZE);
    let best: DeadfallLogTarget | null = null;
    let bestSq = Infinity;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const bucket = this.getOrBakeChunk(baseVcx + dx, baseVcz + dz);
        for (let i = 0; i < bucket.deadfallLogs.length; i++) {
          const log = bucket.deadfallLogs[i];
          if (log.broken) continue;
          const dSq = (log.x - px) * (log.x - px) + (log.z - pz) * (log.z - pz);
          if (dSq < bestSq) {
            bestSq = dSq;
            best = log;
          }
        }
      }
    }
    return best;
  }

  kickDeadfall(
    id: string
  ): { hit: boolean; broken: boolean; x: number; y: number; z: number; rotY: number; scale: number } | null {
    const parts = id.split('_');
    if (parts.length < 3) return null;
    const key = `${parts[0]}_${parts[1]}`;
    const bucket = this.chunkCache.get(key);
    if (!bucket) return null;
    const log = bucket.deadfallLogs.find((l) => l.id === id);
    if (!log || log.broken) return null;

    log.kicksRemaining -= 1;
    this.deadfallKicksRemaining.set(id, log.kicksRemaining);
    const slab = bucket.cells[log.cellIdx]?.deadfall;

    if (log.kicksRemaining > 0) {
      log.rotY += 0.12;
      if (slab && log.slabIdx < slab.count) {
        _bakeDummy.position.set(log.x, log.y + 0.03, log.z);
        _bakeDummy.rotation.set(0.06, log.rotY, 0.1);
        _bakeDummy.scale.setScalar(log.scale);
        _bakeDummy.updateMatrix();
        _bakeDummy.matrix.toArray(slab.matrices, log.slabIdx * 16);
      }
      this.forceVisRebuild = true;
      return {
        hit: true,
        broken: false,
        x: log.x,
        y: log.y,
        z: log.z,
        rotY: log.rotY,
        scale: log.scale,
      };
    }

    log.broken = true;
    this.brokenDeadfallIds.add(id);
    this.deadfallKicksRemaining.delete(id);
    if (slab && log.slabIdx < slab.count) {
      const mOff = log.slabIdx * 16;
      for (let k = 0; k < 16; k++) slab.matrices[mOff + k] = 0;
      slab.bounds[log.slabIdx * 4 + 3] = 0;
    }
    this.forceVisRebuild = true;
    return {
      hit: true,
      broken: true,
      x: log.x,
      y: log.y,
      z: log.z,
      rotY: log.rotY,
      scale: log.scale,
    };
  }

  get grassCount(): number {
    return this.layers.grass.blade.count + this.layers.grass.short.count +
      this.layers.grass.moss.count + this.layers.grass.tall.count;
  }

  consumeDiagnostics() {
    const out = {
      chunkCacheSize: this.chunkCache.size,
      chunkBakes: this.diagChunkBakes,
      chunkEvictions: this.diagChunkEvictions,
      visRebuilds: this.diagVisRebuilds,
      grassRebuilds: this.diagGrassRebuilds,
      ...this.grassMetrics,
      grassCount: this.grassCount,
      colliderCells: this.colliderGrid.size,
    };
    this.diagChunkBakes = 0;
    this.diagChunkEvictions = 0;
    this.diagVisRebuilds = 0;
    this.diagGrassRebuilds = 0;
    this.grassMetrics.grassWorkerBakes = 0;
    this.grassMetrics.grassMainBakes = 0;
    this.grassMetrics.grassMainBakeMs = 0;
    this.grassMetrics.grassPackMs = 0;
    this.grassMetrics.grassDeferredTiles = 0;
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this.grassPrefetch.dispose();
    this.chunkCache.clear();
    this.grassTileCache.clear();
    this.colliderGrid.clear();
    this.resources.dispose();
    for (const material of this.dynamicMaterialDisposables) material.dispose();
    this.dynamicMaterialDisposables.length = 0;
  }
}
