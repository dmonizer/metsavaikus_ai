import { WORLD_SIZE } from '../terrainMath';
import { WorldBlueprint } from '../worldBlueprint';
import { worldToBaseMapPixel } from './headingMath';
import type { MinimapBoardwalkRect } from './types';

export const BASE_MAP_PX = 1200;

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
  boardwalkZones: MinimapBoardwalkRect[]
): HTMLCanvasElement {
  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = BASE_MAP_PX;
  baseCanvas.height = BASE_MAP_PX;
  const bCtx = baseCanvas.getContext('2d')!;
  bCtx.imageSmoothingEnabled = true;
  bCtx.drawImage(rasterCanvas, 0, 0, BASE_MAP_PX, BASE_MAP_PX);

  bCtx.fillStyle = 'rgba(232, 218, 184, 0.22)';
  bCtx.fillRect(0, 0, BASE_MAP_PX, BASE_MAP_PX);
  bCtx.strokeStyle = 'rgba(240, 232, 206, 0.18)';
  bCtx.lineWidth = 1.4;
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

  bCtx.lineCap = 'round';
  bCtx.lineJoin = 'round';
  for (const stream of bp.streams) {
    if (stream.points.length < 2) continue;
    bCtx.strokeStyle = 'rgba(66, 152, 184, 0.88)';
    bCtx.lineWidth = 1.9;
    bCtx.beginPath();
    for (let i = 0; i < stream.points.length; i++) {
      const pt = worldToBaseMapPixel(stream.points[i].x, stream.points[i].z, BASE_MAP_PX);
      if (i === 0) bCtx.moveTo(pt.px, pt.pz);
      else bCtx.lineTo(pt.px, pt.pz);
    }
    bCtx.stroke();
  }

  bCtx.save();
  bCtx.setLineDash([4.2, 3.6]);
  bCtx.strokeStyle = '#8b6d47';
  bCtx.lineWidth = 1.9;
  for (const seg of bp.roadSegments) {
    if (seg.kind !== 'single_track') continue;
    const a = worldToBaseMapPixel(seg.ax, seg.az, BASE_MAP_PX);
    const b = worldToBaseMapPixel(seg.bx, seg.bz, BASE_MAP_PX);
    bCtx.beginPath();
    bCtx.moveTo(a.px, a.pz);
    bCtx.lineTo(b.px, b.pz);
    bCtx.stroke();
  }
  bCtx.restore();

  for (const seg of bp.roadSegments) {
    if (seg.kind !== 'forest_track') continue;
    const a = worldToBaseMapPixel(seg.ax, seg.az, BASE_MAP_PX);
    const b = worldToBaseMapPixel(seg.bx, seg.bz, BASE_MAP_PX);
    bCtx.strokeStyle = 'rgba(44, 34, 22, 0.34)';
    bCtx.lineWidth = 4.6;
    bCtx.beginPath();
    bCtx.moveTo(a.px, a.pz);
    bCtx.lineTo(b.px, b.pz);
    bCtx.stroke();
    bCtx.strokeStyle = '#bfa274';
    bCtx.lineWidth = 3.0;
    bCtx.beginPath();
    bCtx.moveTo(a.px, a.pz);
    bCtx.lineTo(b.px, b.pz);
    bCtx.stroke();
  }

  for (const seg of bp.roadSegments) {
    if (seg.kind !== 'gravel_road') continue;
    const a = worldToBaseMapPixel(seg.ax, seg.az, BASE_MAP_PX);
    const b = worldToBaseMapPixel(seg.bx, seg.bz, BASE_MAP_PX);
    bCtx.strokeStyle = 'rgba(34, 28, 20, 0.48)';
    bCtx.lineWidth = 8.8;
    bCtx.beginPath();
    bCtx.moveTo(a.px, a.pz);
    bCtx.lineTo(b.px, b.pz);
    bCtx.stroke();
    bCtx.strokeStyle = '#e2c892';
    bCtx.lineWidth = 6.4;
    bCtx.beginPath();
    bCtx.moveTo(a.px, a.pz);
    bCtx.lineTo(b.px, b.pz);
    bCtx.stroke();
  }

  bCtx.fillStyle = '#e5bd7c';
  for (const bw of boardwalkZones) {
    const minP = worldToBaseMapPixel(bw.minX, bw.minZ, BASE_MAP_PX);
    const maxP = worldToBaseMapPixel(bw.maxX, bw.maxZ, BASE_MAP_PX);
    bCtx.fillRect(
      minP.px,
      minP.pz,
      Math.max(2.6, maxP.px - minP.px),
      Math.max(2.6, maxP.pz - minP.pz)
    );
  }

  for (const v of bp.villages) {
    for (const bld of v.buildings) {
      const hx = v.x + bld.offsetX;
      const hz = v.z + bld.offsetZ;
      const bpPos = worldToBaseMapPixel(hx, hz, BASE_MAP_PX);
      const clearR = (bld.clearingRadius / WORLD_SIZE) * BASE_MAP_PX;
      bCtx.fillStyle = 'rgba(182, 192, 130, 0.34)';
      bCtx.beginPath();
      bCtx.arc(bpPos.px, bpPos.pz, clearR, 0, Math.PI * 2);
      bCtx.fill();

      const wPx = Math.max(5.0, (bld.w / WORLD_SIZE) * BASE_MAP_PX);
      const dPx = Math.max(4.0, (bld.d / WORLD_SIZE) * BASE_MAP_PX);
      bCtx.save();
      bCtx.translate(bpPos.px, bpPos.pz);
      bCtx.rotate(-bld.rotY);
      bCtx.fillStyle =
        bld.decayState === 'ruins'
          ? '#979488'
          : bld.abandoned
            ? '#bcb6a6'
            : '#f0ca8a';
      bCtx.strokeStyle = 'rgba(24, 22, 16, 0.88)';
      bCtx.lineWidth = 1.2;
      bCtx.fillRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
      bCtx.strokeRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
      bCtx.restore();
    }
  }

  for (const isl of bp.swampIslands) {
    if (!isl.hut) continue;
    const hp = worldToBaseMapPixel(isl.x, isl.z, BASE_MAP_PX);
    const wPx = Math.max(4.6, (isl.hut.w / WORLD_SIZE) * BASE_MAP_PX);
    const dPx = Math.max(3.8, (isl.hut.d / WORLD_SIZE) * BASE_MAP_PX);
    bCtx.save();
    bCtx.translate(hp.px, hp.pz);
    bCtx.rotate(-isl.hut.rotY);
    bCtx.fillStyle = isl.hut.decayState === 'ruins' ? '#a5a092' : '#ddb078';
    bCtx.strokeStyle = 'rgba(24, 22, 16, 0.8)';
    bCtx.lineWidth = 1;
    bCtx.fillRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    bCtx.strokeRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    bCtx.restore();
  }

  for (const fh of bp.forestHuts) {
    const fp = worldToBaseMapPixel(fh.x, fh.z, BASE_MAP_PX);
    const wPx = Math.max(4.4, (fh.w / WORLD_SIZE) * BASE_MAP_PX);
    const dPx = Math.max(3.6, (fh.d / WORLD_SIZE) * BASE_MAP_PX);
    bCtx.save();
    bCtx.translate(fp.px, fp.pz);
    bCtx.rotate(-fh.rotY);
    bCtx.fillStyle = fh.decayState === 'ruins' ? '#928d82' : '#baa88c';
    bCtx.strokeStyle = 'rgba(20, 18, 14, 0.85)';
    bCtx.lineWidth = 1.1;
    bCtx.fillRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    bCtx.strokeRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    bCtx.restore();
  }

  bCtx.strokeStyle = 'rgba(235, 210, 165, 0.38)';
  bCtx.lineWidth = 2.5;
  bCtx.strokeRect(2, 2, BASE_MAP_PX - 4, BASE_MAP_PX - 4);
  return baseCanvas;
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
  uCtx.lineWidth = 1.1;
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
  uCtx.lineWidth = 2;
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
