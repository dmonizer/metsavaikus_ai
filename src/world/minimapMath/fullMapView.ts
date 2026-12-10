import { clamp, WORLD_HALF, WORLD_SIZE } from '../terrainMath';
import { WorldBlueprint } from '../worldBlueprint';
import type { FogOfWarMap } from './fogOfWar';
import { drawFullMapLabels, type LabelRect } from './fullMapLabels';
import { drawMapVectors } from './mapVectorDraw';
import type { MapVectorBounds, MapVectorGeometry } from './mapVectors';
import type { FullMapDrawOptions, MapPin } from './types';

export const FULL_MAP_MAX_ZOOM = 14.4;

export interface FullMapViewportTransform {
  cssW: number;
  cssH: number;
  zoom: number;
  panX: number;
  panZ: number;
  pxPerMeter: number;
  worldDrawSize: number;
  topLeftX: number;
  topLeftY: number;
}

export function computeFullMapViewport(
  cssW: number,
  cssH: number,
  zoomInput: number,
  panXInput: number,
  panZInput: number
): FullMapViewportTransform {
  const safeW = Math.max(240, cssW);
  const safeH = Math.max(240, cssH);
  const zoom = clamp(zoomInput, 1, FULL_MAP_MAX_ZOOM);
  const pad = 28;
  const baseFitPx = Math.max(180, Math.min(safeW - pad * 2, safeH - pad * 2));
  const pxPerMeter = (baseFitPx * zoom) / WORLD_SIZE;
  const worldDrawSize = WORLD_SIZE * pxPerMeter;
  const maxPanM = WORLD_HALF * Math.max(0, 1 - 1 / zoom);
  const panX = clamp(panXInput, -maxPanM, maxPanM);
  const panZ = clamp(panZInput, -maxPanM, maxPanM);
  const topLeftX = safeW * 0.5 + (-WORLD_HALF - panX) * pxPerMeter;
  const topLeftY = safeH * 0.5 + (-WORLD_HALF - panZ) * pxPerMeter;
  return {
    cssW: safeW,
    cssH: safeH,
    zoom,
    panX,
    panZ,
    pxPerMeter,
    worldDrawSize,
    topLeftX,
    topLeftY,
  };
}

export function fullMapWorldToScreen(
  vp: FullMapViewportTransform,
  wx: number,
  wz: number
): { sx: number; sy: number } {
  return {
    sx: vp.cssW * 0.5 + (wx - vp.panX) * vp.pxPerMeter,
    sy: vp.cssH * 0.5 + (wz - vp.panZ) * vp.pxPerMeter,
  };
}

export function fullMapScreenToWorld(
  vp: FullMapViewportTransform,
  sx: number,
  sy: number
): { x: number; z: number } {
  return {
    x: clamp(vp.panX + (sx - vp.cssW * 0.5) / vp.pxPerMeter, -WORLD_HALF, WORLD_HALF),
    z: clamp(vp.panZ + (sy - vp.cssH * 0.5) / vp.pxPerMeter, -WORLD_HALF, WORLD_HALF),
  };
}

export interface FullMapViewInput {
  targetCanvas: HTMLCanvasElement;
  vectorLayerCanvas: HTMLCanvasElement;
  options: FullMapDrawOptions;
  bp: WorldBlueprint;
  vectors: MapVectorGeometry;
  rasterCanvas: HTMLCanvasElement;
  unexploredCanvas: HTMLCanvasElement;
  fogOfWar?: FogOfWarMap;
  getFogMaskCanvas(): HTMLCanvasElement | null;
}

function drawPinGlyph(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  isActive: boolean
): void {
  ctx.save();
  ctx.translate(sx, sy);

  if (isActive) {
    ctx.strokeStyle = 'rgba(248, 200, 92, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, -7, 10.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = isActive ? '#f4b942' : '#d6ccb4';
  ctx.strokeStyle = '#0e130f';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-5.5, -5.8, -6.4, -10.5, -6.4, -13.2);
  ctx.arc(0, -13.2, 6.4, Math.PI, 0, false);
  ctx.bezierCurveTo(6.4, -10.5, 5.5, -5.8, 0, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#111612';
  ctx.beginPath();
  ctx.arc(0, -13.2, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawFullMapView(view: FullMapViewInput): void {
  const {
    targetCanvas,
    vectorLayerCanvas,
    options: opts,
    bp,
    vectors,
    rasterCanvas,
    unexploredCanvas,
    fogOfWar,
    getFogMaskCanvas,
  } = view;
  const rect = targetCanvas.getBoundingClientRect();
  const cssW = Math.max(240, Math.round(rect.width || targetCanvas.clientWidth || 720));
  const cssH = Math.max(240, Math.round(rect.height || targetCanvas.clientHeight || 560));
  const fullDpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const pxW = Math.round(cssW * fullDpr);
  const pxH = Math.round(cssH * fullDpr);
  if (targetCanvas.width !== pxW || targetCanvas.height !== pxH) {
    targetCanvas.width = pxW;
    targetCanvas.height = pxH;
  }
  if (vectorLayerCanvas.width !== pxW || vectorLayerCanvas.height !== pxH) {
    vectorLayerCanvas.width = pxW;
    vectorLayerCanvas.height = pxH;
  }

  const ctx = targetCanvas.getContext('2d');
  const vCtx = vectorLayerCanvas.getContext('2d');
  if (!ctx || !vCtx) return;

  const vp = computeFullMapViewport(cssW, cssH, opts.zoom, opts.panX, opts.panZ);
  const hasPaperMap = opts.mode === 'map' || opts.mode === 'both';
  const hasLivePos = opts.mode === 'both';
  const worldToScreen = (wx: number, wz: number) => fullMapWorldToScreen(vp, wx, wz);

  const viewBounds: MapVectorBounds = {
    minX: Math.max(-WORLD_HALF, vp.panX - (cssW * 0.5) / vp.pxPerMeter),
    maxX: Math.min(WORLD_HALF, vp.panX + (cssW * 0.5) / vp.pxPerMeter),
    minZ: Math.max(-WORLD_HALF, vp.panZ - (cssH * 0.5) / vp.pxPerMeter),
    maxZ: Math.min(WORLD_HALF, vp.panZ + (cssH * 0.5) / vp.pxPerMeter),
  };

  vCtx.save();
  vCtx.setTransform(1, 0, 0, 1, 0, 0);
  vCtx.clearRect(0, 0, pxW, pxH);
  vCtx.scale(fullDpr, fullDpr);

  vCtx.beginPath();
  vCtx.rect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
  vCtx.clip();

  vCtx.imageSmoothingEnabled = true;
  vCtx.drawImage(rasterCanvas, vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);

  vCtx.fillStyle = 'rgba(232, 218, 184, 0.2)';
  vCtx.fillRect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);

  if (hasPaperMap) {
    if (vp.zoom >= 5.5) {
      vCtx.strokeStyle = 'rgba(228, 220, 194, 0.06)';
      vCtx.lineWidth = 0.8;
      for (let m = -WORLD_HALF + 100; m < WORLD_HALF; m += 100) {
        if (m % 400 === 0) continue;
        if (m >= viewBounds.minX && m <= viewBounds.maxX) {
          const vLine = worldToScreen(m, -WORLD_HALF);
          vCtx.beginPath();
          vCtx.moveTo(vLine.sx, vp.topLeftY);
          vCtx.lineTo(vLine.sx, vp.topLeftY + vp.worldDrawSize);
          vCtx.stroke();
        }
        if (m >= viewBounds.minZ && m <= viewBounds.maxZ) {
          const hLine = worldToScreen(-WORLD_HALF, m);
          vCtx.beginPath();
          vCtx.moveTo(vp.topLeftX, hLine.sy);
          vCtx.lineTo(vp.topLeftX + vp.worldDrawSize, hLine.sy);
          vCtx.stroke();
        }
      }
    }

    vCtx.strokeStyle = 'rgba(228, 220, 194, 0.14)';
    vCtx.lineWidth = 1;
    for (let m = -WORLD_HALF + 400; m < WORLD_HALF; m += 400) {
      const vLine = worldToScreen(m, -WORLD_HALF);
      vCtx.beginPath();
      vCtx.moveTo(vLine.sx, vp.topLeftY);
      vCtx.lineTo(vLine.sx, vp.topLeftY + vp.worldDrawSize);
      vCtx.stroke();

      const hLine = worldToScreen(-WORLD_HALF, m);
      vCtx.beginPath();
      vCtx.moveTo(vp.topLeftX, hLine.sy);
      vCtx.lineTo(vp.topLeftX + vp.worldDrawSize, hLine.sy);
      vCtx.stroke();
    }
  }

  const vectorScale = clamp(Math.sqrt(vp.zoom) * 0.88, 0.85, 2.45);
  const wetSymbolScale = clamp(Math.sqrt(vp.zoom) * 0.82, 0.72, 1.85);
  drawMapVectors(vCtx, {
    bp,
    vectors,
    project: (wx, wz) => {
      const s = worldToScreen(wx, wz);
      return { px: s.sx, pz: s.sy };
    },
    pxPerMeter: vp.pxPerMeter,
    lineScale: vectorScale,
    viewBounds,
    showWetMarkers: true,
    wetSymbolScale,
  });

  const fogMaskCanvas = fogOfWar ? getFogMaskCanvas() : null;
  if (fogMaskCanvas) {
    vCtx.globalCompositeOperation = 'destination-in';
    vCtx.imageSmoothingEnabled = true;
    vCtx.drawImage(fogMaskCanvas, vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
    vCtx.globalCompositeOperation = 'source-over';
  }
  vCtx.restore();

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(fullDpr, fullDpr);

  ctx.fillStyle = '#090e0b';
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
  ctx.clip();

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(unexploredCanvas, vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
  ctx.drawImage(vectorLayerCanvas, 0, 0, cssW, cssH);

  if (!hasPaperMap) {
    ctx.fillStyle = 'rgba(18, 25, 20, 0.34)';
    ctx.fillRect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
  }

  const roseX = cssW - 34;
  const roseY = 36;
  const targetBarMeters = vp.zoom >= 8.8 ? 50 : vp.zoom >= 5.6 ? 100 : vp.zoom >= 4 ? 200 : 400;
  const barPx = Math.round(targetBarMeters * vp.pxPerMeter);
  const sbX = cssW - 22 - barPx;
  const sbY = cssH - 22;

  const mapBounds: LabelRect = {
    x0: Math.max(8, vp.topLeftX + 6),
    y0: Math.max(8, vp.topLeftY + 6),
    x1: Math.min(cssW - 8, vp.topLeftX + vp.worldDrawSize - 6),
    y1: Math.min(cssH - 8, vp.topLeftY + vp.worldDrawSize - 6),
  };

  const placedLabels: LabelRect[] = [
    { x0: roseX - 24, y0: roseY - 34, x1: roseX + 24, y1: roseY + 24 },
    { x0: sbX - 12, y0: sbY - 22, x1: sbX + barPx + 12, y1: sbY + 8 },
  ];

  const pins: readonly MapPin[] = opts.pins ?? [];
  const activePin = opts.activePinId ? pins.find((p) => p.id === opts.activePinId) ?? null : null;

  if (hasLivePos && activePin) {
    const pp = worldToScreen(opts.playerX, opts.playerZ);
    const ap = worldToScreen(activePin.x, activePin.z);
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(244, 185, 66, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pp.sx, pp.sy);
    ctx.lineTo(ap.sx, ap.sy);
    ctx.stroke();
    ctx.restore();
  }

  if (opts.campfires) {
    for (const cf of opts.campfires) {
      if (fogOfWar && !fogOfWar.isExploredAt(cf.x, cf.z, 100)) continue;
      const cp = worldToScreen(cf.x, cf.z);
      if (cf.lit) {
        const glow = ctx.createRadialGradient(cp.sx, cp.sy, 1, cp.sx, cp.sy, 10);
        glow.addColorStop(0, 'rgba(255, 166, 76, 0.75)');
        glow.addColorStop(1, 'rgba(255, 120, 40, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cp.sx, cp.sy, 10, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = cf.lit ? '#ff9d47' : '#8c8a80';
      ctx.strokeStyle = '#121511';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cp.sx, cp.sy, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  if (opts.tents) {
    for (const tent of opts.tents) {
      if (fogOfWar && !fogOfWar.isExploredAt(tent.x, tent.z, 100)) continue;
      const tp = worldToScreen(tent.x, tent.z);
      ctx.save();
      ctx.translate(tp.sx, tp.sy);
      ctx.fillStyle = '#8ad192';
      ctx.strokeStyle = '#101712';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -6.4);
      ctx.lineTo(6.2, 4.4);
      ctx.lineTo(-6.2, 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#18241b';
      ctx.beginPath();
      ctx.moveTo(0, -1.2);
      ctx.lineTo(2.2, 4.4);
      ctx.lineTo(-2.2, 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  for (const pin of pins) {
    const pt = worldToScreen(pin.x, pin.z);
    drawPinGlyph(ctx, pt.sx, pt.sy, pin.id === activePin?.id);
  }

  drawFullMapLabels({
    ctx,
    bp,
    fogOfWar,
    bogLabel: opts.bogLabel ?? 'Peat Bog',
    pins,
    activePinId: activePin?.id ?? null,
    pxPerMeter: vp.pxPerMeter,
    mapBounds,
    placedLabels,
    worldToScreen,
  });

  if (hasLivePos) {
    const pp = worldToScreen(opts.playerX, opts.playerZ);
    const headingAngle = -Math.PI * 0.5 - opts.playerYaw;

    const coneR = Math.max(26, 56 * vp.pxPerMeter);
    const coneGrad = ctx.createRadialGradient(pp.sx, pp.sy, 4, pp.sx, pp.sy, coneR);
    coneGrad.addColorStop(0, 'rgba(248, 228, 168, 0.34)');
    coneGrad.addColorStop(1, 'rgba(248, 228, 168, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(pp.sx, pp.sy);
    ctx.arc(pp.sx, pp.sy, coneR, headingAngle - 0.44, headingAngle + 0.44);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 244, 210, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(pp.sx, pp.sy, 11, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(pp.sx, pp.sy);
    ctx.rotate(-opts.playerYaw);
    ctx.fillStyle = '#fff5d6';
    ctx.strokeStyle = '#111612';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -8.5);
    ctx.lineTo(6.2, 6.2);
    ctx.lineTo(0, 2.8);
    ctx.lineTo(-6.2, 6.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();

  ctx.strokeStyle = hasPaperMap
    ? 'rgba(222, 206, 170, 0.42)'
    : 'rgba(176, 192, 174, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);

  ctx.save();
  ctx.fillStyle = 'rgba(11, 17, 13, 0.86)';
  ctx.strokeStyle = 'rgba(210, 224, 202, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(roseX, roseY, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#c84b38';
  ctx.beginPath();
  ctx.moveTo(roseX, roseY - 13);
  ctx.lineTo(roseX + 4.5, roseY - 2);
  ctx.lineTo(roseX - 4.5, roseY - 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#cfd9cd';
  ctx.beginPath();
  ctx.moveTo(roseX, roseY + 12);
  ctx.lineTo(roseX + 3.8, roseY - 2);
  ctx.lineTo(roseX - 3.8, roseY - 2);
  ctx.closePath();
  ctx.fill();

  ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#f5e9cf';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', roseX, roseY - 26);
  ctx.restore();

  ctx.save();
  ctx.fillStyle = 'rgba(10, 15, 12, 0.84)';
  ctx.fillRect(sbX - 10, sbY - 19, barPx + 20, 28);
  ctx.strokeStyle = 'rgba(216, 228, 210, 0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(sbX - 10, sbY - 19, barPx + 20, 28);

  ctx.strokeStyle = '#e8dfc4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sbX, sbY - 4);
  ctx.lineTo(sbX, sbY);
  ctx.lineTo(sbX + barPx, sbY);
  ctx.lineTo(sbX + barPx, sbY - 4);
  ctx.stroke();

  ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#e8dfc4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`${targetBarMeters} m`, sbX + barPx * 0.5, sbY - 4);
  ctx.restore();

  ctx.restore();
}
