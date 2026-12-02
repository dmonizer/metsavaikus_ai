import type * as THREE from 'three';
import type { TextureFactoryScope } from './textureUtils';
import {
  paintBirchBark,
  paintBirchBarkBase,
  paintPineBark,
  paintPineBarkUpper,
  paintSpruceBark,
} from './barkPainters';

export interface BarkTextures {
  birchBark: THREE.CanvasTexture;
  birchBarkBase: THREE.CanvasTexture;
  birchNormal: THREE.CanvasTexture;
  pineBark: THREE.CanvasTexture;
  pineBarkUpper: THREE.CanvasTexture;
  pineNormal: THREE.CanvasTexture;
  spruceBark: THREE.CanvasTexture;
  spruceNormal: THREE.CanvasTexture;
}

export function createBarkTextures(
  scope: TextureFactoryScope,
  imgPineBark: HTMLImageElement
): BarkTextures {
  const { aniso, makeCanvasTex, makeSobelNormalTex } = scope;

  const birchBark = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => paintBirchBark(ctx, w, h),
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );
  const birchNormal = makeSobelNormalTex(birchBark.image as HTMLCanvasElement, 512, 512, 2.4, {
    repeatX: 1,
    repeatY: 3,
  });

  const birchBarkBase = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => paintBirchBarkBase(ctx, w, h),
    { repeatX: 2, repeatY: 2, anisotropy: aniso }
  );

  const pineBark = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => paintPineBark(ctx, w, h, imgPineBark),
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );
  const pineNormal = makeSobelNormalTex(pineBark.image as HTMLCanvasElement, 512, 512, 3.6, {
    repeatX: 1,
    repeatY: 3,
  });

  const pineBarkUpper = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => paintPineBarkUpper(ctx, w, h, imgPineBark),
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );

  const spruceBark = makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => paintSpruceBark(ctx, w, h, imgPineBark),
    { repeatX: 1, repeatY: 3, anisotropy: aniso }
  );
  const spruceNormal = makeSobelNormalTex(spruceBark.image as HTMLCanvasElement, 512, 512, 3.1, {
    repeatX: 1,
    repeatY: 3,
  });

  return {
    birchBark,
    birchBarkBase,
    birchNormal,
    pineBark,
    pineBarkUpper,
    pineNormal,
    spruceBark,
    spruceNormal,
  };
}
