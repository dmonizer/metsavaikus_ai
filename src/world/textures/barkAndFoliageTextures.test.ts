import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import type * as THREE from 'three';
import type { CanvasTexOptions, TextureFactoryScope } from './textureUtils';
import { createBarkTextures, createFoliageCardTextures } from './barkAndFoliageTextures';

type Operation = Array<string | number | boolean | null>;

const BARK_CANVAS_GOLDEN: CanvasGolden[] = [
  ['birchBark', 1024, 1024, '3e726a44e7e5bc3a4bd55732e0692396d36117ad9a03864c7f9a5a4635327bd1'],
  ['birchNormal', 512, 512, 'ea44f1ef9838295987c6096404eeb98a7d1f99daadd4af775deca6508a694abf'],
  ['birchBarkBase', 512, 512, '72fd2e096de0b8d5f68cb95c483f34ada886aaf588d9e12332e9e739571cc367'],
  ['pineBark', 1024, 1024, '4eb67f598b3d5389fb2fe55101f36bc5c93f805c1bcd656e21cf7961976716b3'],
  ['pineNormal', 512, 512, 'a77cca05ea383d3ae51351b03a861e6625c9013edd527fed1f5a5e4fc1140656'],
  ['pineBarkUpper', 512, 512, '614f571be1b919b7d8beca177fdda0b9920585d4689c7d79deb4b1a72e232995'],
  ['spruceBark', 1024, 1024, '18bccfccb9924f3b7faa94cf1edc65dbce595b3a9dbbeead481707a876d1acac'],
  ['spruceNormal', 512, 512, 'dbc001e338783f4d801cdcfc3ac5ae86bdb51c520209bc22f84354b8f851cc2a'],
];

const FOLIAGE_CANVAS_GOLDEN: CanvasGolden[] = [
  ['birchLeafCard', 1024, 1024, '1ad04385f0545ad2d6bc579f8354a96327dfb00165411b277943b4a75ad7c52f'],
  ['bushLeafCard', 512, 512, '800b9f81100b2d7e439e834ba458944b809b8288f786c11a0cd72f0218271231'],
  ['pineNeedleCard', 1024, 1024, 'fcbb6b0f7b0e670438f692c9c7e3cdc74f289237381ddce7e0ea93bc214af0a7'],
  ['spruceBoughCard', 1024, 1024, '326d75dc1128ea65f507e30d6c9b904533665e8c3bbf2b07a5a0e5e1db734473'],
  ['fernFrondCard', 256, 512, 'f673a6a1286b4c8448f80e63f670f8d1127492afe9ab3b62cf694ace7f0a9691'],
  ['grassClumpCard', 512, 512, '03fd521c27cf29799f2be67967331e7740605483dd53177b500172e35b38b93a'],
  ['shortGrassCard', 512, 512, '0afe9b0e9f94a376e4225b95e7364514c505d6d70d70bcee940bd3f2fae834ff'],
  ['mossCarpetTex', 512, 512, '933d21bac76c0483e955d1e7a59971e0d7e54d6246355c6758b636b165760ac2'],
  ['mossNormal', 256, 256, '003c0d2dc0f949e8a9a6acddb547d8eaff097b43138bfaa6774ace2ae2f72ee6'],
  ['tallUndergrowthCard', 512, 512, 'd471427cc6639dc74795a041e2804d0c9d6ce8b75df2e96c02674ec2210023e5'],
];

const CANVAS_METHODS = [
  'beginPath',
  'closePath',
  'moveTo',
  'lineTo',
  'quadraticCurveTo',
  'bezierCurveTo',
  'arc',
  'arcTo',
  'ellipse',
  'rect',
  'roundRect',
  'fill',
  'stroke',
  'clearRect',
  'fillRect',
  'strokeRect',
  'save',
  'restore',
  'translate',
  'rotate',
  'scale',
  'clip',
  'drawImage',
  'setTransform',
];

type CanvasGolden = [name: string, width: number, height: number, drawDigest: string];

interface PaintedCanvas {
  width: number;
  height: number;
  drawDigest: string;
}

interface ImageStubs {
  imgPineBark: HTMLImageElement;
  imgLeafPatch: HTMLImageElement;
  imgSpruceFoliage: HTMLImageElement;
  imgMeadowGrass: HTMLImageElement;
  imgForestFloor: HTMLImageElement;
}

function tokenOf(value: unknown): string | number | boolean | null {
  if (value === null) return null;
  const type = typeof value;
  if (type === 'string' || type === 'number' || type === 'boolean') {
    return value as string | number | boolean;
  }
  const label = (value as { label?: string }).label;
  return label === undefined ? '<object>' : `<${label}>`;
}

function createRecordingContext(): { ctx: CanvasRenderingContext2D; ops: Operation[] } {
  const ops: Operation[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      ops.push([name, ...args.map(tokenOf)]);
    };
  const gradient = (name: string) => (...args: unknown[]) => {
    ops.push([name, ...args.map(tokenOf)]);
    return { label: 'gradient', addColorStop: record('addColorStop') };
  };
  const target: Record<string, unknown> = {};
  for (const name of CANVAS_METHODS) target[name] = record(name);
  target.createLinearGradient = gradient('createLinearGradient');
  target.createRadialGradient = gradient('createRadialGradient');
  target.createPattern = (source: unknown, repetition: unknown) => {
    ops.push(['createPattern', tokenOf(source), tokenOf(repetition)]);
    return { label: 'pattern' };
  };
  const ctx = new Proxy(target, {
    set(_target, property, value) {
      ops.push([`assign ${String(property)}`, tokenOf(value)]);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

function digestOf(width: number, height: number, options: unknown, ops: Operation[]): string {
  return createHash('sha256').update(JSON.stringify({ width, height, options, ops })).digest('hex');
}

function createRecordingScope(): { scope: TextureFactoryScope; canvases: PaintedCanvas[] } {
  const canvases: PaintedCanvas[] = [];
  const paint = (
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    options: unknown
  ): THREE.CanvasTexture => {
    const { ctx, ops } = createRecordingContext();
    draw(ctx, width, height);
    canvases.push({ width, height, drawDigest: digestOf(width, height, options, ops) });
    return { image: { label: 'canvas' } } as unknown as THREE.CanvasTexture;
  };
  return {
    canvases,
    scope: {
      aniso: 8,
      makeCanvasTex: (w, h, drawFn, opts: CanvasTexOptions = {}) => paint(w, h, drawFn, opts),
      makePhotoTex: () => {
        throw new Error('photo textures are not part of the bark and foliage painters');
      },
      makeSobelNormalTex: (source, w, h, strength, opts = {}) =>
        paint(w, h, (ctx) => ctx.drawImage(source as CanvasImageSource, 0, 0, w, h), {
          strength,
          ...opts,
        }),
      disposeAll: () => {},
    },
  };
}

function createImageStubs(): ImageStubs {
  const stub = (label: string) => ({ label }) as unknown as HTMLImageElement;
  return {
    imgPineBark: stub('imgPineBark'),
    imgLeafPatch: stub('imgLeafPatch'),
    imgSpruceFoliage: stub('imgSpruceFoliage'),
    imgMeadowGrass: stub('imgMeadowGrass'),
    imgForestFloor: stub('imgForestFloor'),
  };
}

function withPatternCanvasDocument(run: () => void): void {
  const holder = globalThis as { document?: unknown };
  const previous = holder.document;
  holder.document = {
    createElement: () => ({
      label: 'patternCanvas',
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: () => {} }),
    }),
  };
  try {
    run();
  } finally {
    if (previous === undefined) {
      delete holder.document;
    } else {
      holder.document = previous;
    }
  }
}

function assertCanvasGoldens(label: string, golden: CanvasGolden[], canvases: PaintedCanvas[]): void {
  assert.equal(canvases.length, golden.length, `${label} canvas count`);
  golden.forEach(([name, width, height, drawDigest], index) => {
    const canvas = canvases[index];
    assert.equal(canvas.width, width, `${name} width`);
    assert.equal(canvas.height, height, `${name} height`);
    assert.equal(canvas.drawDigest, drawDigest, `${name} draw sequence`);
  });
}

describe('bark and foliage canvas painters', () => {
  it('keeps every bark canvas size and seeded draw sequence', () => {
    const { scope, canvases } = createRecordingScope();
    createBarkTextures(scope, createImageStubs().imgPineBark);
    assertCanvasGoldens('bark', BARK_CANVAS_GOLDEN, canvases);
  });

  it('keeps every foliage card canvas size and seeded draw sequence', () => {
    const { scope, canvases } = createRecordingScope();
    withPatternCanvasDocument(() => createFoliageCardTextures(scope, createImageStubs()));
    assertCanvasGoldens('foliage', FOLIAGE_CANVAS_GOLDEN, canvases);
  });
});
