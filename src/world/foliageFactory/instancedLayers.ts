import * as THREE from 'three';
import {
  buildBirchGeometries,
  buildBogPineGeometries,
  buildErraticBoulderGeo,
  buildLoneSpruceGeometries,
  buildPineGeometries,
  buildSpruceGeometries,
  buildSpruceSaplingGeometries,
} from '../botanicalGeometry';
import { indexTreeGeometry } from '../indexTreeGeometry';
import type { WorldTextures } from '../proceduralTextures';
import type { WindUniformSet } from '../vegetation/foliageShaders';
import {
  buildBilberrySubShrubGeo,
  buildFallenLogGeo,
  buildGrassTuftGeo,
  buildHazelBushGeometries,
  buildJuniperBushGeo,
  buildMossCarpetGeo,
  buildMossHummockGeo,
  buildOpaqueReedClumpGeo,
  buildPhotoFernRosetteGeo,
  buildShortGrassGeo,
  buildTallUndergrowthGeo,
} from '../vegetation/understoryGeometry';
import {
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
} from '../vegetation/vegetationTypes';
import type { FoliageFadeUniforms } from './fadeUniforms';
import type { LayerResources } from './layerResources';
import type { TreeMaterials, TreeSpeciesMaterials } from './treeLayerMaterials';
import { buildTreeMaterials } from './treeLayerMaterials';
import type { UnderstoryMaterials } from './understoryLayerMaterials';
import { buildUnderstoryMaterials } from './understoryLayerMaterials';

export interface TreeLodGeometries {
  readonly trunkLod0: THREE.BufferGeometry;
  readonly crownLod0: THREE.BufferGeometry;
  readonly trunkLod1: THREE.BufferGeometry;
  readonly crownLod1: THREE.BufferGeometry;
  readonly trunkLod2: THREE.BufferGeometry;
  readonly crownLod2: THREE.BufferGeometry;
}

export interface TreeLodLayers {
  readonly trunk0: THREE.InstancedMesh;
  readonly crown0: THREE.InstancedMesh;
  readonly trunk1: THREE.InstancedMesh;
  readonly crown1: THREE.InstancedMesh;
  readonly trunk2: THREE.InstancedMesh;
  readonly crown2: THREE.InstancedMesh;
}

export interface GrassLayerCaps {
  readonly blade: number;
  readonly short: number;
  readonly moss: number;
  readonly tall: number;
}

export interface GrassLayers {
  readonly blade: THREE.InstancedMesh;
  readonly short: THREE.InstancedMesh;
  readonly moss: THREE.InstancedMesh;
  readonly tall: THREE.InstancedMesh;
}

export interface VegetationLayers {
  readonly birch: TreeLodLayers;
  readonly pine: TreeLodLayers;
  readonly spruce: TreeLodLayers;
  readonly loneSpruce: TreeLodLayers;
  readonly bogPine: { readonly trunk: THREE.InstancedMesh; readonly crown: THREE.InstancedMesh };
  readonly sapling: { readonly trunk: THREE.InstancedMesh; readonly foliage: THREE.InstancedMesh };
  readonly hazel: { readonly stems: THREE.InstancedMesh; readonly leaves: THREE.InstancedMesh };
  readonly juniper: THREE.InstancedMesh;
  readonly deadfall: THREE.InstancedMesh;
  readonly grass: GrassLayers;
  readonly fern: THREE.InstancedMesh;
  readonly shrub: THREE.InstancedMesh;
  readonly mossHummock: THREE.InstancedMesh;
  readonly reed: THREE.InstancedMesh;
  readonly boulder: THREE.InstancedMesh;
  readonly boulderOutcrop: THREE.InstancedMesh;
  readonly shelterExcluded: readonly THREE.InstancedMesh[];
}

function createTreeLodLayers(
  resources: LayerResources,
  geometry: TreeLodGeometries,
  materials: TreeSpeciesMaterials,
  castShadow: boolean
): TreeLodLayers {
  const trunk0 = resources.createInstanced(geometry.trunkLod0, materials.bark0, CAP_LOD0, castShadow, true);
  const crown0 = resources.createPairedFollower(trunk0, geometry.crownLod0, materials.leaf0, CAP_LOD0);
  const trunk1 = resources.createInstanced(geometry.trunkLod1, materials.bark1, CAP_LOD1, false, false);
  const crown1 = resources.createPairedFollower(trunk1, geometry.crownLod1, materials.leaf1, CAP_LOD1);
  const trunk2 = resources.createInstanced(geometry.trunkLod2, materials.bark2, CAP_LOD2, false, false);
  const crown2 = resources.createPairedFollower(trunk2, geometry.crownLod2, materials.leaf2, CAP_LOD2);
  return { trunk0, crown0, trunk1, crown1, trunk2, crown2 };
}

function createTreeLayers(
  resources: LayerResources,
  materials: TreeMaterials,
  castShadow: boolean
): Pick<VegetationLayers, 'birch' | 'pine' | 'spruce' | 'loneSpruce' | 'bogPine' | 'sapling'> {
  const birchGeometry = buildBirchGeometries();
  const pineGeometry = buildPineGeometries();
  const bogPineGeometry = buildBogPineGeometries();
  const spruceGeometry = buildSpruceGeometries();
  const loneSpruceGeometry = buildLoneSpruceGeometries();
  const saplingGeometry = buildSpruceSaplingGeometries();
  for (const tree of [birchGeometry, pineGeometry, bogPineGeometry, spruceGeometry, loneSpruceGeometry, saplingGeometry]) {
    for (const geometry of Object.values(tree)) indexTreeGeometry(geometry);
  }

  const birch = createTreeLodLayers(resources, birchGeometry, materials.birch, castShadow);
  const pine = createTreeLodLayers(resources, pineGeometry, materials.pine, castShadow);
  const bogPineTrunk = resources.createInstanced(
    bogPineGeometry.trunk,
    materials.bogPine.bark,
    CAP_BOG_PINE,
    castShadow,
    true
  );
  const bogPineCrown = resources.createPairedFollower(
    bogPineTrunk,
    bogPineGeometry.crown,
    materials.bogPine.leaf,
    CAP_BOG_PINE
  );

  const spruce = createTreeLodLayers(resources, spruceGeometry, materials.spruce, castShadow);
  const loneSpruce = createTreeLodLayers(resources, loneSpruceGeometry, materials.spruce, castShadow);

  const saplingTrunk = resources.createInstanced(
    saplingGeometry.trunk,
    materials.sapling.trunk,
    CAP_SAPLING,
    false,
    true
  );
  const saplingFoliage = resources.createPairedFollower(
    saplingTrunk,
    saplingGeometry.foliage,
    materials.sapling.leaf,
    CAP_SAPLING
  );

  return {
    birch,
    pine,
    bogPine: { trunk: bogPineTrunk, crown: bogPineCrown },
    spruce,
    loneSpruce,
    sapling: { trunk: saplingTrunk, foliage: saplingFoliage },
  };
}

function createIndexedGeo(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  indexTreeGeometry(geometry);
  return geometry;
}

function createUnderstoryLayers(
  resources: LayerResources,
  materials: UnderstoryMaterials,
  grassCaps: GrassLayerCaps,
  castShadow: boolean
): Pick<
  VegetationLayers,
  | 'hazel'
  | 'juniper'
  | 'deadfall'
  | 'grass'
  | 'fern'
  | 'shrub'
  | 'mossHummock'
  | 'reed'
  | 'boulder'
  | 'boulderOutcrop'
> {
  const deadfall = resources.createInstanced(
    createIndexedGeo(buildFallenLogGeo()),
    materials.deadfall,
    CAP_DEADFALL,
    false,
    true
  );

  const hazelGeometry = buildHazelBushGeometries();
  indexTreeGeometry(hazelGeometry.stems);
  indexTreeGeometry(hazelGeometry.leaves);
  const hazelStems = resources.createInstanced(hazelGeometry.stems, materials.hazel.stem, CAP_HAZEL, false, false);
  const hazelLeaves = resources.createPairedFollower(
    hazelStems,
    hazelGeometry.leaves,
    materials.hazel.leaf,
    CAP_HAZEL
  );
  const juniper = resources.createInstanced(
    createIndexedGeo(buildJuniperBushGeo()),
    materials.juniper,
    CAP_JUNIPER,
    false,
    false
  );

  const grass: GrassLayers = {
    blade: resources.createInstanced(
      createIndexedGeo(buildGrassTuftGeo()),
      materials.grass,
      grassCaps.blade,
      false,
      false,
      false
    ),
    short: resources.createInstanced(
      createIndexedGeo(buildShortGrassGeo()),
      materials.shortGrass,
      grassCaps.short,
      false,
      false,
      false
    ),
    moss: resources.createInstanced(
      createIndexedGeo(buildMossCarpetGeo()),
      materials.mossCarpet,
      grassCaps.moss,
      false,
      true,
      false
    ),
    tall: resources.createInstanced(
      createIndexedGeo(buildTallUndergrowthGeo()),
      materials.tallUndergrowth,
      grassCaps.tall,
      false,
      false,
      false
    ),
  };

  const fern = resources.createInstanced(
    createIndexedGeo(buildPhotoFernRosetteGeo()),
    materials.fern,
    CAP_FERN,
    false,
    false
  );
  const shrub = resources.createInstanced(
    createIndexedGeo(buildBilberrySubShrubGeo()),
    materials.shrub,
    CAP_SHRUB,
    false,
    false
  );
  const mossHummock = resources.createInstanced(
    createIndexedGeo(buildMossHummockGeo()),
    materials.mossHummock,
    CAP_MOSS,
    false,
    true
  );
  const reed = resources.createInstanced(
    createIndexedGeo(buildOpaqueReedClumpGeo()),
    materials.reed,
    CAP_REED,
    false,
    false
  );
  const boulder = resources.createInstanced(
    buildErraticBoulderGeo(0),
    materials.boulder,
    CAP_BOULDER,
    castShadow,
    true
  );
  const boulderOutcrop = resources.createInstanced(
    buildErraticBoulderGeo(1),
    materials.boulder,
    CAP_BOULDER,
    castShadow,
    true
  );

  return {
    hazel: { stems: hazelStems, leaves: hazelLeaves },
    juniper,
    deadfall,
    grass,
    fern,
    shrub,
    mossHummock,
    reed,
    boulder,
    boulderOutcrop,
  };
}

export function buildVegetationLayers(
  resources: LayerResources,
  textures: WorldTextures,
  wind: WindUniformSet,
  fades: FoliageFadeUniforms,
  grassCaps: GrassLayerCaps,
  isSoftwareGl: boolean
): VegetationLayers {
  const castShadow = !isSoftwareGl;
  const treeMaterials = buildTreeMaterials(textures, wind, fades);
  const understoryMaterials = buildUnderstoryMaterials(textures, wind, fades);
  const trees = createTreeLayers(resources, treeMaterials, castShadow);
  const understory = createUnderstoryLayers(resources, understoryMaterials, grassCaps, castShadow);
  return {
    birch: trees.birch,
    pine: trees.pine,
    bogPine: trees.bogPine,
    spruce: trees.spruce,
    loneSpruce: trees.loneSpruce,
    sapling: trees.sapling,
    hazel: understory.hazel,
    juniper: understory.juniper,
    deadfall: understory.deadfall,
    grass: understory.grass,
    fern: understory.fern,
    shrub: understory.shrub,
    mossHummock: understory.mossHummock,
    reed: understory.reed,
    boulder: understory.boulder,
    boulderOutcrop: understory.boulderOutcrop,
    shelterExcluded: [
      understory.grass.blade,
      understory.grass.short,
      understory.grass.moss,
      understory.grass.tall,
      understory.fern,
      understory.shrub,
      understory.mossHummock,
      understory.reed,
      understory.hazel.stems,
      understory.hazel.leaves,
      understory.juniper,
    ],
  };
}
