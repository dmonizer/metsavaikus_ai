import {
  clamp,
  getActiveBlueprint,
  getThicketFactor,
  getWaterSurfaceAt,
  sampleTerrainSurface,
  SWAMP_WATER_Y,
  WORLD_HALF,
  WORLD_SIZE,
} from '../terrainMath';
import { WorldBlueprint } from '../worldBlueprint';

export const BASE_MAP_RASTER_PX = 960;

export function buildMinimapTerrainPixels(
  size: number,
  bp: WorldBlueprint = getActiveBlueprint()
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4);
  const stepMeters = WORLD_SIZE / size;

  const sampleRow = (
    heights: Float64Array,
    swamps: Float64Array,
    islands: Float64Array,
    py: number
  ) => {
    const z = -WORLD_HALF + (py + 0.5) * stepMeters;
    for (let px = 0; px < heights.length; px++) {
      const x = -WORLD_HALF + (px + 0.5) * stepMeters;
      const surf = sampleTerrainSurface(x, z, bp);
      heights[px] = surf.y;
      swamps[px] = surf.swamp;
      islands[px] = surf.islandMask;
    }
  };

  let curH = new Float64Array(size + 1);
  let curSwamp = new Float64Array(size + 1);
  let curIsland = new Float64Array(size + 1);
  let nextH = new Float64Array(size + 1);
  let nextSwamp = new Float64Array(size + 1);
  let nextIsland = new Float64Array(size + 1);
  sampleRow(curH, curSwamp, curIsland, 0);

  for (let py = 0; py < size; py++) {
    sampleRow(nextH, nextSwamp, nextIsland, py + 1);
    const wz = -WORLD_HALF + (py + 0.5) * stepMeters;
    for (let px = 0; px < size; px++) {
      const wx = -WORLD_HALF + (px + 0.5) * stepMeters;
      const h = curH[px];
      const hRight = curH[px + 1];
      const hDown = nextH[px];

      const slope = (h - hRight) * 0.42 + (h - hDown) * 0.42;
      const shade = clamp(1 + slope * 0.12, 0.7, 1.26);

      const onIsland = curIsland[px] > 0.38;
      const swamp = onIsland ? 0 : curSwamp[px];
      const water = getWaterSurfaceAt(wx, wz, bp, h);

      let r = 56;
      let g = 88;
      let b = 44;

      if (water.hasWater) {
        if (water.kind === 'lake') {
          if (water.depth <= 0.45) {
            const shallowT = clamp(water.depth / 0.45, 0, 1);
            r = 62 - shallowT * 16;
            g = 122 - shallowT * 10;
            b = 116 + shallowT * 22;
          } else {
            const depth = clamp(water.depth * 0.42, 0, 1);
            r = 46 - depth * 16;
            g = 112 - depth * 32;
            b = 138 - depth * 24;
          }
        } else if (water.kind === 'stream') {
          r = 56;
          g = 124;
          b = 148;
        } else {
          const depth = clamp((SWAMP_WATER_Y - h) * 1.6, 0, 1);
          r = 25 - depth * 7;
          g = 51 - depth * 11;
          b = 60 - depth * 8;
        }
      } else if (swamp > 0.35 && !onIsland) {
        r = 86 + swamp * 16;
        g = 86 - swamp * 3;
        b = 45;
      } else if (onIsland) {
        r = 70;
        g = 98;
        b = 49;
      } else {
        const thicket = getThicketFactor(wx, wz, bp);
        if (thicket > 0.56) {
          const t = clamp((thicket - 0.56) / 0.44, 0, 1);
          const elevLift = clamp((h - 4) * 0.45, 0, 14);
          r = 52 - t * 22 + elevLift * 0.65;
          g = 84 - t * 28 + elevLift * 0.7;
          b = 42 - t * 14 + elevLift * 0.4;
        } else {
          const elevBoost = clamp((h - 1.5) * 1.15, -6, 30);
          r = 58 + elevBoost * 0.95;
          g = 91 + elevBoost * 0.75;
          b = 46 + elevBoost * 0.42;
        }
      }

      let contourMult = 1.0;
      if (!water.hasWater && swamp < 0.35 && h > 1.5) {
        const band = Math.floor(h / 6);
        const bandRight = Math.floor(hRight / 6);
        const bandDown = Math.floor(hDown / 6);
        if (band !== bandRight || band !== bandDown) {
          contourMult = 0.84;
        }
      }

      const finalShade = water.hasWater ? 1.0 : shade * contourMult;
      const idx = (py * size + px) * 4;
      data[idx] = clamp(Math.round(r * finalShade), 0, 255);
      data[idx + 1] = clamp(Math.round(g * finalShade), 0, 255);
      data[idx + 2] = clamp(Math.round(b * finalShade), 0, 255);
      data[idx + 3] = 255;
    }
    const prevH = curH;
    curH = nextH;
    nextH = prevH;
    const prevS = curSwamp;
    curSwamp = nextSwamp;
    nextSwamp = prevS;
    const prevI = curIsland;
    curIsland = nextIsland;
    nextIsland = prevI;
  }

  return data;
}

export function createBaseMapRasterCanvas(bp: WorldBlueprint = getActiveBlueprint()): HTMLCanvasElement {
  const rasterCanvas = document.createElement('canvas');
  rasterCanvas.width = BASE_MAP_RASTER_PX;
  rasterCanvas.height = BASE_MAP_RASTER_PX;
  const ctx = rasterCanvas.getContext('2d')!;
  const pixels = buildMinimapTerrainPixels(BASE_MAP_RASTER_PX, bp);
  const imgData = ctx.createImageData(BASE_MAP_RASTER_PX, BASE_MAP_RASTER_PX);
  imgData.data.set(pixels);
  ctx.putImageData(imgData, 0, 0);
  return rasterCanvas;
}
