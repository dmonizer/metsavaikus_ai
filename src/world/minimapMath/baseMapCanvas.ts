import { WORLD_SIZE } from '../terrainMath';
import { WorldBlueprint } from '../worldBlueprint';
import { worldToBaseMapPixel } from './headingMath';
import { drawMapVectors } from './mapVectorDraw';
import type { MapVectorGeometry } from './mapVectors';

export const BASE_MAP_PX = 2048;

const UNEXPLORED_MIST_PX = 160;

function fogNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => {
    let v = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ 0x27d4eb2d;
    v = Math.imul(v ^ (v >>> 13), 1274126177);
    return ((v ^ (v >>> 16)) >>> 0) / 4294967296;
  };
  const n00 = h(ix, iy);
  const n10 = h(ix + 1, iy);
  const n01 = h(ix, iy + 1);
  const n11 = h(ix + 1, iy + 1);
  return n00 + (n10 - n00) * ux + (n01 - n00) * uy + (n00 - n10 - n01 + n11) * ux * uy;
}

export function createBaseMapCanvas(
  bp: WorldBlueprint,
  rasterCanvas: HTMLCanvasElement,
  vectors: MapVectorGeometry
): HTMLCanvasElement {
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = BASE_MAP_PX;
  baseCanvas.height = BASE_MAP_PX;
  const bCtx = baseCanvas.getContext('2d')!;
  bCtx.imageSmoothingEnabled = true;
  bCtx.drawImage(rasterCanvas, 0, 0, BASE_MAP_PX, BASE_MAP_PX);

  bCtx.fillStyle = 'rgba(232, 218, 184, 0.2)';
  bCtx.fillRect(0, 0, BASE_MAP_PX, BASE_MAP_PX);
  bCtx.strokeStyle = 'rgba(240, 232, 206, 0.18)';
  bCtx.lineWidth = 2.0;
  for (let meters = 400; meters < WORLD_SIZE; meters += 400) {
    const pos = (meters / WORLD_SIZE) * BASE_MAP_PX;
    bCtx.beginPath();
    bCtx.moveTo(pos, 0);
    bCtx.lineTo(pos, BASE_MAP_PX);
    bCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, pos);
    bCtx.lineTo(BASE_MAP_PX, pos);
    bCtx.stroke();
  }

  const pxPerMeter = BASE_MAP_PX / WORLD_SIZE;
  drawMapVectors(bCtx, {
    bp,
    vectors,
    project: (wx, wz) => worldToBaseMapPixel(wx, wz, BASE_MAP_PX),
    pxPerMeter,
    lineScale: BASE_MAP_PX / 1200,
    showWetMarkers: true,
    wetSymbolScale: BASE_MAP_PX / 1450,
  });

  bCtx.strokeStyle = 'rgba(235, 210, 165, 0.38)';
  bCtx.lineWidth = 3.5;
  bCtx.strokeRect(2, 2, BASE_MAP_PX - 4, BASE_MAP_PX - 4);
  return baseCanvas;
}

export function createMonochromeMapCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const monoCanvas = document.createElement('canvas');
  monoCanvas.width = source.width;
  monoCanvas.height = source.height;
  const mCtx = monoCanvas.getContext('2d')!;
  mCtx.drawImage(source, 0, 0);
  const img = mCtx.getImageData(0, 0, monoCanvas.width, monoCanvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
    const boosted = Math.max(0, Math.min(255, Math.round((lum - 128) * 1.12 + 128)));
    d[i] = boosted;
    d[i + 1] = boosted;
    d[i + 2] = boosted;
  }
  mCtx.putImageData(img, 0, 0);
  return monoCanvas;
}

export interface UnexploredMapCanvas {
  readonly canvas: HTMLCanvasElement;
  dispose(): void;
}

export function createUnexploredMapCanvas(): UnexploredMapCanvas {
  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = UNEXPLORED_MIST_PX;
  mistCanvas.height = UNEXPLORED_MIST_PX;
  const mistCtx = mistCanvas.getContext('2d')!;
  const mistData = mistCtx.createImageData(UNEXPLORED_MIST_PX, UNEXPLORED_MIST_PX);
  for (let py = 0; py < UNEXPLORED_MIST_PX; py++) {
    for (let px = 0; px < UNEXPLORED_MIST_PX; px++) {
      const n1 = fogNoise2D(px * 0.075, py * 0.075);
      const n2 = fogNoise2D(px * 0.19 + 17.3, py * 0.19 - 11.7);
      const mist = n1 * 0.68 + n2 * 0.32;
      const idx = (py * UNEXPLORED_MIST_PX + px) * 4;
      mistData.data[idx] = Math.round(13 + mist * 11);
      mistData.data[idx + 1] = Math.round(20 + mist * 14);
      mistData.data[idx + 2] = Math.round(16 + mist * 11);
      mistData.data[idx + 3] = 255;
    }
  }
  mistCtx.putImageData(mistData, 0, 0);

  const unexploredCanvas = document.createElement('canvas');
  unexploredCanvas.width = BASE_MAP_PX;
  unexploredCanvas.height = BASE_MAP_PX;
  const uCtx = unexploredCanvas.getContext('2d')!;
  uCtx.imageSmoothingEnabled = true;
  uCtx.drawImage(mistCanvas, 0, 0, BASE_MAP_PX, BASE_MAP_PX);

  uCtx.strokeStyle = 'rgba(182, 204, 178, 0.08)';
  uCtx.lineWidth = 1.6;
  for (let meters = 400; meters < WORLD_SIZE; meters += 400) {
    const pos = (meters / WORLD_SIZE) * BASE_MAP_PX;
    uCtx.beginPath();
    uCtx.moveTo(pos, 0);
    uCtx.lineTo(pos, BASE_MAP_PX);
    uCtx.stroke();
    uCtx.beginPath();
    uCtx.moveTo(0, pos);
    uCtx.lineTo(BASE_MAP_PX, pos);
    uCtx.stroke();
  }
  uCtx.strokeStyle = 'rgba(186, 202, 180, 0.16)';
  uCtx.lineWidth = 3;
  uCtx.strokeRect(2, 2, BASE_MAP_PX - 4, BASE_MAP_PX - 4);
  return {
    canvas: unexploredCanvas,
    dispose(): void {
      mistCanvas.width = 0;
      mistCanvas.height = 0;
      unexploredCanvas.width = 0;
      unexploredCanvas.height = 0;
    },
  };
}
