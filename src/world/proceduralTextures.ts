import logWeatheredUrl from '../assets/textures/log_weathered.jpg';
import logWarmUrl from '../assets/textures/log_warm.jpg';
import gableBoardsUrl from '../assets/textures/gable_boards.jpg';
import thatchMossyUrl from '../assets/textures/thatch_mossy.jpg';
import roofShingleUrl from '../assets/textures/roof_shingle.jpg';
import fieldstoneUrl from '../assets/textures/fieldstone.jpg';
import pineBarkUrl from '../assets/textures/pine_bark.jpg';
import plankWoodUrl from '../assets/textures/plank_wood.jpg';
import forestFloorUrl from '../assets/textures/forest_floor.jpg';
import trailNeedlesUrl from '../assets/textures/trail_needles.jpg';
import boleteCapUrl from '../assets/textures/bolete_cap.jpg';
import boleteStemUrl from '../assets/textures/bolete_stem.jpg';
import meadowGrassUrl from '../assets/textures/meadow_grass.jpg';
import leafPatchUrl from '../assets/textures/leaf_patch.jpg';
import spruceFoliageUrl from '../assets/textures/spruce_foliage.jpg';

import { loadGlbModel, type WorldPropModels } from './props/authoredModel';
import { createTextureFactoryScope, loadImage } from './textures/textureUtils';
import { createArchitectureTextures, type ArchitectureTextures } from './textures/architectureTextures';
import {
  createTerrainAndStoneTextures,
  type TerrainAndStoneTextures,
} from './textures/terrainAndStoneTextures';
import { createMushroomTextures, type MushroomTextures } from './textures/mushroomTextures';
import {
  createBarkTextures,
  createFoliageCardTextures,
  type BarkTextures,
  type FoliageCardTextures,
} from './textures/barkAndFoliageTextures';

export interface WorldTextures
  extends BarkTextures,
    ArchitectureTextures,
    TerrainAndStoneTextures,
    MushroomTextures,
    FoliageCardTextures {
  propModels?: WorldPropModels;
  dispose: () => void;
}

const lampPath = '/src/assets/3d/lamp/lamp.glb';
const barrelPath = '/src/assets/3d/barrel/barrel_rusty.glb';
const modelUrls = import.meta.glob<string>([
  '/src/assets/3d/lamp/lamp.glb',
  '/src/assets/3d/barrel/barrel_rusty.glb',
], {
  eager: true,
  query: '?url',
  import: 'default',
});

export async function createWorldTextures(maxAnisotropy: number): Promise<WorldTextures> {
  const lampUrl = modelUrls[lampPath];
  const barrelUrl = modelUrls[barrelPath];
  const [textures, lamp, barrel] = await Promise.allSettled([
    loadWorldTextures(maxAnisotropy),
    lampUrl ? loadGlbModel(lampUrl) : undefined,
    barrelUrl ? loadGlbModel(barrelUrl) : undefined,
  ]);

  if (textures.status === 'fulfilled' && lamp.status === 'fulfilled' && barrel.status === 'fulfilled') {
    const propModels = { lamp: lamp.value, barrel: barrel.value };
    return {
      ...textures.value,
      propModels,
      dispose: () => {
        propModels.lamp?.dispose();
        propModels.barrel?.dispose();
        textures.value.dispose();
      },
    };
  }

  const resources = [textures, lamp, barrel];
  for (const resource of resources) {
    if (resource.status === 'fulfilled') resource.value?.dispose();
  }
  throw resources.find((resource) => resource.status === 'rejected')?.reason;
}

async function loadWorldTextures(maxAnisotropy: number): Promise<WorldTextures> {
  const [
    imgLogWeathered,
    imgLogWarm,
    imgGableBoards,
    imgThatchMossy,
    imgRoofShingle,
    imgFieldstone,
    imgPineBark,
    imgPlankWood,
    imgForestFloor,
    imgTrailNeedles,
    imgBoleteCap,
    imgBoleteStem,
    imgMeadowGrass,
    imgLeafPatch,
    imgSpruceFoliage,
  ] = await Promise.all([
    loadImage(logWeatheredUrl),
    loadImage(logWarmUrl),
    loadImage(gableBoardsUrl),
    loadImage(thatchMossyUrl),
    loadImage(roofShingleUrl),
    loadImage(fieldstoneUrl),
    loadImage(pineBarkUrl),
    loadImage(plankWoodUrl),
    loadImage(forestFloorUrl),
    loadImage(trailNeedlesUrl),
    loadImage(boleteCapUrl),
    loadImage(boleteStemUrl),
    loadImage(meadowGrassUrl),
    loadImage(leafPatchUrl),
    loadImage(spruceFoliageUrl),
  ]);

  const scope = createTextureFactoryScope(maxAnisotropy);
  try {
    const bark = createBarkTextures(scope, imgPineBark);
    const architecture = createArchitectureTextures(scope, {
      imgLogWeathered,
      imgLogWarm,
      imgGableBoards,
      imgThatchMossy,
      imgRoofShingle,
      imgFieldstone,
      imgPlankWood,
    });
    const terrainAndStone = createTerrainAndStoneTextures(scope, {
      imgForestFloor,
      imgTrailNeedles,
      imgMeadowGrass,
      imgFieldstone,
    });
    const mushrooms = createMushroomTextures(scope, {
      imgBoleteCap,
      imgBoleteStem,
    });
    const foliageCards = createFoliageCardTextures(scope, {
      imgLeafPatch,
      imgSpruceFoliage,
      imgMeadowGrass,
      imgForestFloor,
    });
    const cardAniso = Math.min(2, scope.aniso);
    foliageCards.birchLeafCard.anisotropy = cardAniso;
    foliageCards.bushLeafCard.anisotropy = cardAniso;
    foliageCards.pineNeedleCard.anisotropy = cardAniso;
    foliageCards.spruceBoughCard.anisotropy = cardAniso;
    foliageCards.fernFrondCard.anisotropy = cardAniso;
    foliageCards.grassClumpCard.anisotropy = 1;
    foliageCards.shortGrassCard.anisotropy = 1;
    foliageCards.tallUndergrowthCard.anisotropy = 1;

    return {
      ...bark,
      ...architecture,
      ...terrainAndStone,
      ...mushrooms,
      ...foliageCards,
      dispose: () => {
        scope.disposeAll();
      },
    };
  } catch (err) {
    scope.disposeAll();
    throw err;
  }
}
