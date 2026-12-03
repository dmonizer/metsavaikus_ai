import * as THREE from 'three';
import {
  buildConnectedTube,
  createBogPineSegments,
  ConnectedTubeSegment,
  TreeTopologyReport,
} from './botanicalGeometry';
import type { CircleCollider } from './architectureAndProps';
import { computeTreeLodFadeBands } from '../game/qualityGovernor';
import { containsFootprint, excludeShelterVegetation, ShelterGeometry } from './shelterGeometry';
import { CHUNK_COUNT, CHUNK_SIZE, getActiveBlueprint } from './terrainMath';
import type { ActiveChunkSlot } from './terrainChunkManager';
import type { WorldTextures } from './proceduralTextures';
import { FoliageFadeUniforms } from './foliageFactory/fadeUniforms';
import {
  buildVegetationLayers,
  GrassLayerCaps,
  VegetationLayers,
} from './foliageFactory/instancedLayers';
import { VegetationChunkCache } from './foliageFactory/chunkCache';
import { TREE_REBUILD_FOG_DELTA, TREE_REBUILD_MOVE_SQ } from './foliageFactory/treeLodDrawRange';
import { layerSlabRanges, uploadVisibleSlabs } from './foliageFactory/chunkSlabUpload';
import { DeadfallField, DeadfallState, DeadfallKick } from './foliageFactory/deadfall';
import { DynamicFloraProps, SpawnedFlora } from './foliageFactory/dynamicFloraProps';
import { extractFrustumPlanes } from './forestFrustumCuller';
import { GrassCarpet } from './foliageFactory/grassCarpet';
import { LayerResources } from './foliageFactory/layerResources';
import type { WindUniformSet } from './vegetation/foliageShaders';
import {
  DeadfallLogTarget,
  DynamicFloraKind,
  GRASS_BLADE_CAP,
  GRASS_TILE_RADIUS,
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

export class WorldVegetationSystem {
  readonly group = new THREE.Group();
  readonly windTimeUniform = { value: 0 };
  readonly windStrengthUniform = { value: 0.9 };
  readonly windDirUniform = { value: new THREE.Vector2(0.86, 0.51) };
  readonly sunDirUniform = { value: new THREE.Vector3(0.5, 0.6, 0.35).normalize() };
  readonly sunColorUniform = { value: new THREE.Color(0xfff1d6) };
  readonly envIntensityUniform = { value: 0.44 };

  readonly inspectableMeshes: THREE.Object3D[] = [];

  private readonly wind: WindUniformSet = {
    time: this.windTimeUniform,
    strength: this.windStrengthUniform,
    dir: this.windDirUniform,
    sunDir: this.sunDirUniform,
    sunColor: this.sunColorUniform,
    envIntensity: this.envIntensityUniform,
  };
  private readonly fades = new FoliageFadeUniforms();
  private readonly resources = new LayerResources(this.group);
  private readonly layers: VegetationLayers;

  private readonly deadfallState = new DeadfallState();
  private readonly chunks: VegetationChunkCache;
  private readonly deadfall: DeadfallField;
  private readonly dynamicProps: DynamicFloraProps;
  private readonly grass: GrassCarpet;
  private readonly grassPlanes = new Float32Array(24);
  private readonly reflectionHidden: THREE.Object3D[] = [];
  private readonly restoreReflectionHidden = (): void => {
    for (let i = 0; i < this.reflectionHidden.length; i++) {
      this.reflectionHidden[i].visible = true;
    }
    this.reflectionHidden.length = 0;
  };
  private disposed = false;
  private lastVisibilitySig = '';
  private lastCullCamX = 999999;
  private lastCullCamZ = 999999;
  private lastCullFwdX = 0;
  private lastCullFwdZ = 0;
  private lastFogCullDist = 225;
  private lastQualitySig = '';
  private forceVisRebuild = false;

  private cachedTreesCount = 0;
  private cachedFoliageCount = 0;
  private cachedCulledCount = 0;
  private cachedCandidateCount = 0;
  private diagVisRebuilds = 0;

  private readonly isLowPowerGpu: boolean;

  constructor(
    textures: WorldTextures,
    isSoftwareGl: boolean,
    isLowPowerGpu: boolean,
    private readonly shelters: ShelterGeometry
  ) {
    this.isLowPowerGpu = isLowPowerGpu;
    const grassCaps: GrassLayerCaps = {
      blade: isSoftwareGl ? 2200 : isLowPowerGpu ? 9500 : GRASS_BLADE_CAP,
      short: isSoftwareGl ? 3200 : isLowPowerGpu ? 13000 : SHORT_GRASS_CAP,
      moss: isSoftwareGl ? 1800 : isLowPowerGpu ? 7000 : MOSS_CARPET_CAP,
      tall: isSoftwareGl ? 750 : isLowPowerGpu ? 3400 : TALL_UNDERGROWTH_CAP,
    };
    this.chunks = new VegetationChunkCache(this.isInsideBuilding, this.deadfallState);
    this.deadfall = new DeadfallField(this.chunks, this.deadfallState);
    this.group.userData.debugLayer = 'foliage';
    this.layers = buildVegetationLayers(this.resources, textures, this.wind, this.fades, grassCaps, isSoftwareGl);
    this.dynamicProps = new DynamicFloraProps(
      {
        boulder: this.layers.boulder,
        spruce: { trunk: this.layers.spruce.trunk0, crown: this.layers.spruce.crown0 },
        lone_spruce: { trunk: this.layers.loneSpruce.trunk0, crown: this.layers.loneSpruce.crown0 },
        spruce_sapling: { trunk: this.layers.sapling.trunk, crown: this.layers.sapling.foliage },
        pine: { trunk: this.layers.pine.trunk0, crown: this.layers.pine.crown0 },
        birch: { trunk: this.layers.birch.trunk0, crown: this.layers.birch.crown0 },
        bog_pine: { trunk: this.layers.bogPine.trunk, crown: this.layers.bogPine.crown },
      },
      isSoftwareGl,
      (collider) => this.chunks.indexColliders([collider])
    );
    this.group.add(this.dynamicProps.group);
    this.tagInspectableLayers();
    this.group.traverse((node) => {
      if (node instanceof THREE.InstancedMesh) node.receiveShadow = true;
    });
    for (const mesh of this.layers.shelterExcluded) {
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        excludeShelterVegetation(material, shelters);
      }
    }
    this.grass = new GrassCarpet(
      this.layers.grass,
      grassCaps,
      this.fades,
      shelters,
      isLowPowerGpu,
      getActiveBlueprint().seed
    );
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
    this.inspectableMeshes.push(this.dynamicProps.group);
  }

  spawnDynamicProp(
    kind: DynamicFloraKind,
    x: number,
    z: number,
    scale?: number,
    rotY?: number
  ): SpawnedFlora {
    return this.dynamicProps.spawn(kind, x, z, scale, rotY);
  }

  private readonly isInsideBuilding = (x: number, z: number): boolean =>
    this.shelters.footprints.some(
      (area) => !area.temporary && !area.clearingOnly && containsFootprint(area, x, z, 1.2)
    );

  queryNearbyColliders(x: number, z: number, out: CircleCollider[]): void {
    this.chunks.queryNearby(x, z, out);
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
        this.chunks.bake(pcx + dx, pcz + dz);
      }
    }
    await this.grass.prefetchAround(x, z, qualityOpts?.grassMaxRing ?? GRASS_TILE_RADIUS);
    if (!this.disposed) this.grass.update(x, z, undefined, undefined, 25, 225, qualityOpts);
  }

  refreshGrassView(camera: THREE.PerspectiveCamera): void {
    this.grass.refreshView(camera.position.x, camera.position.z, extractFrustumPlanes(camera, this.grassPlanes));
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
    const parentScene = this.group.parent as THREE.Scene | null;
    this.envIntensityUniform.value =
      this.isLowPowerGpu || !parentScene?.environment ? 0 : parentScene.environmentIntensity;

    void chunkLods;
    const grassBudget = (qualityOpts?.grassMaxRing ?? 2) >= 3 ? 10 : 5;
    this.grass.update(camPos.x, camPos.z, frustumPlanes, camForward, grassBudget, maxRenderDist, qualityOpts);

    const fogDist = Math.max(72, Math.min(264, maxRenderDist));
    const fogChunkCutoffSq = (fogDist + 36) * (fogDist + 36);

    const lod0Dist = qualityOpts?.lod0Dist ?? (this.isLowPowerGpu ? 28 : 36);
    const lod1Dist = qualityOpts?.lod1Dist ?? (this.isLowPowerGpu ? 74 : 92);
    const bushDist = Math.min(qualityOpts?.bushDist ?? 124, fogDist);
    const understoryDist = Math.min(qualityOpts?.understoryDist ?? 86, fogDist);
    const boulderDist = Math.min(qualityOpts?.boulderDist ?? 146, fogDist);
    const bogDist = Math.min(qualityOpts?.bogDist ?? 150, fogDist);

    const bands = computeTreeLodFadeBands(lod0Dist, lod1Dist, fogDist);
    const fadeEnds = this.fades.applyTreeLodBands(bands, {
      bog: bogDist,
      bush: bushDist,
      understory: understoryDist,
      boulder: boulderDist,
    });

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
    const fogDirty = Math.abs(fogDist - this.lastFogCullDist) > TREE_REBUILD_FOG_DELTA;
    const qualityDirty = qualitySig !== this.lastQualitySig;

    if (
      !this.forceVisRebuild &&
      sig === this.lastVisibilitySig &&
      moveSq < TREE_REBUILD_MOVE_SQ &&
      !rotDirty &&
      !fogDirty &&
      !qualityDirty
    ) {
      this.applyStats(stats);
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

    const uploaded = uploadVisibleSlabs({
      chunks: this.chunks,
      resources: this.resources,
      layers: this.layers,
      camPos,
      activeSlots,
      chunkSpheres,
      ranges: layerSlabRanges(bands, fadeEnds, fogChunkCutoffSq),
      frustumPlanes,
    });

    this.cachedTreesCount = uploaded.treesRendered;
    this.cachedFoliageCount = uploaded.foliageRendered;
    this.cachedCandidateCount = uploaded.candidateInstances;
    this.cachedCulledCount = Math.max(0, uploaded.candidateInstances - uploaded.renderedInstances);

    this.applyStats(stats);
  }

  private applyStats(stats?: VegetationStats): void {
    if (!stats) return;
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

  findTargetDeadfall(
    camPos: THREE.Vector3,
    camDir: THREE.Vector3,
    maxDist = 4.8,
    isObstructed?: (hitDist: number) => boolean
  ): DeadfallLogTarget | null {
    return this.deadfall.findTarget(camPos, camDir, maxDist, isObstructed);
  }

  getNearestDeadfall(px: number, pz: number): DeadfallLogTarget | null {
    return this.deadfall.nearest(px, pz);
  }

  kickDeadfall(id: string): DeadfallKick | null {
    const result = this.deadfall.kick(id);
    if (result) this.forceVisRebuild = true;
    return result;
  }

  beginReflectionPass(edgeDist: number): () => void {
    this.reflectionHidden.length = 0;
    if (edgeDist <= 4) return this.restoreReflectionHidden;
    const hideIfBeyond = (mesh: THREE.Object3D, fadeEnd: number) => {
      if (mesh.visible && edgeDist > fadeEnd + 2) {
        mesh.visible = false;
        this.reflectionHidden.push(mesh);
      }
    };
    hideIfBeyond(this.layers.grass.blade, this.fades.grass.end.value);
    hideIfBeyond(this.layers.grass.short, this.fades.shortGrass.end.value);
    hideIfBeyond(this.layers.grass.moss, this.fades.mossCarpet.end.value);
    hideIfBeyond(this.layers.grass.tall, this.fades.tallGrass.end.value);
    const understoryEnd = this.fades.understory.end.value;
    hideIfBeyond(this.layers.fern, understoryEnd);
    hideIfBeyond(this.layers.shrub, understoryEnd);
    hideIfBeyond(this.layers.mossHummock, understoryEnd);
    const bushEnd = this.fades.bush.end.value;
    hideIfBeyond(this.layers.hazel.stems, bushEnd);
    hideIfBeyond(this.layers.hazel.leaves, bushEnd);
    hideIfBeyond(this.layers.juniper, bushEnd);
    hideIfBeyond(this.layers.deadfall, bushEnd);
    hideIfBeyond(this.layers.sapling.trunk, bushEnd);
    hideIfBeyond(this.layers.sapling.foliage, bushEnd);
    const boulderEnd = this.fades.boulder.end.value;
    hideIfBeyond(this.layers.boulder, boulderEnd);
    hideIfBeyond(this.layers.boulderOutcrop, boulderEnd);
    const bogEnd = this.fades.bog.end.value;
    hideIfBeyond(this.layers.bogPine.trunk, bogEnd);
    hideIfBeyond(this.layers.bogPine.crown, bogEnd);
    hideIfBeyond(this.layers.reed, bogEnd);
    const lod0End = this.fades.lod0Out.end.value;
    const lod1End = this.fades.lod1Out.end.value;
    for (const tree of [this.layers.birch, this.layers.pine, this.layers.spruce, this.layers.loneSpruce]) {
      hideIfBeyond(tree.trunk0, lod0End);
      hideIfBeyond(tree.crown0, lod0End);
      hideIfBeyond(tree.trunk1, lod1End);
      hideIfBeyond(tree.crown1, lod1End);
    }
    return this.restoreReflectionHidden;
  }

  get grassCount(): number {
    return this.grass.count;
  }

  consumeDiagnostics() {
    const chunks = this.chunks.consumeDiagnostics();
    const grass = this.grass.consumeDiagnostics();
    const out = {
      chunkCacheSize: chunks.chunkCacheSize,
      chunkBakes: chunks.chunkBakes,
      chunkEvictions: chunks.chunkEvictions,
      visRebuilds: this.diagVisRebuilds,
      grassRebuilds: grass.grassRebuilds,
      grassWorkerBakes: grass.grassWorkerBakes,
      grassMainBakes: grass.grassMainBakes,
      grassMainBakeMs: grass.grassMainBakeMs,
      grassPackMs: grass.grassPackMs,
      grassDeferredTiles: grass.grassDeferredTiles,
      grassCount: this.grass.count,
      colliderCells: chunks.colliderCells,
    };
    this.diagVisRebuilds = 0;
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this.grass.dispose();
    this.chunks.clear();
    this.dynamicProps.dispose();
    this.resources.dispose();
  }
}
