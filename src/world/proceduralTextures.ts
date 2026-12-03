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

import { loadGlbModel, type AuthoredModel } from './props/authoredModel';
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
  lampModel?: AuthoredModel;
  dispose: () => void;
}

const modelUrls = import.meta.glob<string>('/src/assets/3d/lamp/lamp.glb', {
  eager: true,
  query: '?url',
  import: 'default',
});

export async function createWorldTextures(maxAnisotropy: number): Promise<WorldTextures> {
  const lampUrl = modelUrls['/src/assets/3d/lamp/lamp.glb'];
  const [textures, lamp] = await Promise.allSettled([
    loadWorldTextures(maxAnisotropy),
    lampUrl ? loadGlbModel(lampUrl) : undefined,
  ]);
  if (textures.status === 'rejected') {
    if (lamp.status === 'fulfilled') lamp.value?.dispose();
    throw textures.reason;
  }
  if (lamp.status === 'rejected') {
    textures.value.dispose();
    throw lamp.reason;
  }
  const lampModel = lamp.value;
  return {
    ...textures.value,
    lampModel,
    dispose: () => {
      lampModel?.dispose();
      textures.value.dispose();
    },
  };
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
