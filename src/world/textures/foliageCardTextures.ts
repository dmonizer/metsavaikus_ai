import type * as THREE from 'three';
import type { TextureFactoryScope } from './textureUtils';
import { paintBirchLeafCard, paintBushLeafCard } from './foliageBroadleafCards';
import { paintPineNeedleCard, paintSpruceBoughCard } from './foliageConiferCards';
import { paintGrassClumpCard, paintShortGrassCard } from './foliageGrassCards';
import { paintFernFrondCard, paintTallUndergrowthCard } from './foliageUnderstoryCards';
import { paintMossCarpet } from './foliageMossCarpetCard';

export interface FoliageCardTextures {
  birchLeafCard: THREE.CanvasTexture;
  bushLeafCard: THREE.CanvasTexture;
  pineNeedleCard: THREE.CanvasTexture;
  spruceBoughCard: THREE.CanvasTexture;
  fernFrondCard: THREE.CanvasTexture;
  grassClumpCard: THREE.CanvasTexture;
  shortGrassCard: THREE.CanvasTexture;
  mossCarpetTex: THREE.CanvasTexture;
  mossNormal: THREE.CanvasTexture;
  tallUndergrowthCard: THREE.CanvasTexture;
}

const PATTERN_CANVAS_SIZE = 256;

function createPatternCanvas(image: CanvasImageSource): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PATTERN_CANVAS_SIZE;
  canvas.height = PATTERN_CANVAS_SIZE;
  canvas.getContext('2d')!.drawImage(image, 0, 0, PATTERN_CANVAS_SIZE, PATTERN_CANVAS_SIZE);
  return canvas;
}

export function createFoliageCardTextures(
  scope: TextureFactoryScope,
  imgs: {
    imgLeafPatch: HTMLImageElement;
    imgSpruceFoliage: HTMLImageElement;
    imgMeadowGrass: HTMLImageElement;
    imgForestFloor: HTMLImageElement;
  }
): FoliageCardTextures {
  const { aniso, makeCanvasTex, makeSobelNormalTex } = scope;

  const leafPatternCanvas = createPatternCanvas(imgs.imgLeafPatch);
  const sprucePatternCanvas = createPatternCanvas(imgs.imgSpruceFoliage);
  const grassPatternCanvas = createPatternCanvas(imgs.imgMeadowGrass);

  const birchLeafCard = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => paintBirchLeafCard(ctx, w, h, leafPatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [86, 126, 48] }
  );

  const bushLeafCard = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => paintBushLeafCard(ctx, w, h, leafPatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [62, 98, 34] }
  );

  const pineNeedleCard = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => paintPineNeedleCard(ctx, w, h, sprucePatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [64, 102, 52] }
  );

  const spruceBoughCard = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => paintSpruceBoughCard(ctx, w, h, sprucePatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [38, 68, 28] }
  );

  const fernFrondCard = makeCanvasTex(
    256,
    512,
    (ctx, w, h) => paintFernFrondCard(ctx, w, h, grassPatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [68, 108, 36] }
  );

  const grassClumpCard = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => paintGrassClumpCard(ctx, w, h, grassPatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [72, 108, 38] }
  );

  const shortGrassCard = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => paintShortGrassCard(ctx, w, h, grassPatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [64, 102, 34] }
  );

  const mossCarpetTex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => paintMossCarpet(ctx, w, h, imgs.imgForestFloor, imgs.imgMeadowGrass),
    { repeatX: 2, repeatY: 2, anisotropy: aniso }
  );
  const mossNormal = makeSobelNormalTex(mossCarpetTex.image as HTMLCanvasElement, 256, 256, 3.4, {
    repeatX: 2,
    repeatY: 2,
  });

  const tallUndergrowthCard = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => paintTallUndergrowthCard(ctx, w, h, grassPatternCanvas),
    { clamp: true, anisotropy: aniso, bleedRgb: [72, 108, 38] }
  );

  return {
    birchLeafCard,
    bushLeafCard,
    pineNeedleCard,
    spruceBoughCard,
    fernFrondCard,
    grassClumpCard,
    shortGrassCard,
    mossCarpetTex,
    mossNormal,
    tallUndergrowthCard,
  };
}
