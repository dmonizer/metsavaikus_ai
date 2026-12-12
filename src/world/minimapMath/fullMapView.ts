import { drawCalibrationMapOverlay } from './calibrationMapOverlay';
import { clamp, WORLD_HALF, WORLD_SIZE } from '../terrainMath';
import { WorldBlueprint } from '../worldBlueprint';
import type { FogOfWarMap } from './fogOfWar';
import { drawCourseMapOverlay } from './courseMapOverlay';
import { drawFullMapLabels, type LabelRect } from './fullMapLabels';
import {
  drawArcadeNorthRose,
  drawCampfireAndTentMarkers,
  drawMapScaleBar,
  drawPinGlyph,
} from './fullMapOverlays';
import { drawMapVectors } from './mapVectorDraw';
import type { MapVectorBounds, MapVectorGeometry } from './mapVectors';
import {
  drawPencilAnnotations,
  drawRealisticGridEdgeLabels,
  drawRealisticNorthAndDeclination,
  drawRealisticPaperGrid,
} from './navMapSheet';
import type { FullMapDrawOptions, MapPin } from './types';

export const FULL_MAP_MAX_ZOOM = 14.4;

export interface FullMapViewportTransform {
  cssW: number;
  cssH: number;
  zoom: number;
  panX: number;
  panZ: number;
  rotationRad: number;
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
  panZInput: number,
  rotationRad = 0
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
    rotationRad: Number.isFinite(rotationRad) ? rotationRad : 0,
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
  const dx = (wx - vp.panX) * vp.pxPerMeter;
  const dz = (wz - vp.panZ) * vp.pxPerMeter;
  if (vp.rotationRad === 0) {
    return {
      sx: vp.cssW * 0.5 + dx,
      sy: vp.cssH * 0.5 + dz,
    };
  }
  const cosR = Math.cos(vp.rotationRad);
  const sinR = Math.sin(vp.rotationRad);
  return {
    sx: vp.cssW * 0.5 + dx * cosR - dz * sinR,
    sy: vp.cssH * 0.5 + dx * sinR + dz * cosR,
  };
}

export function fullMapScreenToWorld(
  vp: FullMapViewportTransform,
  sx: number,
  sy: number
): { x: number; z: number } {
  const vx = sx - vp.cssW * 0.5;
  const vy = sy - vp.cssH * 0.5;
  if (vp.rotationRad === 0) {
    return {
      x: clamp(vp.panX + vx / vp.pxPerMeter, -WORLD_HALF, WORLD_HALF),
      z: clamp(vp.panZ + vy / vp.pxPerMeter, -WORLD_HALF, WORLD_HALF),
    };
  }
  const cosR = Math.cos(vp.rotationRad);
  const sinR = Math.sin(vp.rotationRad);
  const dx = (vx * cosR + vy * sinR) / vp.pxPerMeter;
  const dz = (-vx * sinR + vy * cosR) / vp.pxPerMeter;
  return {
    x: clamp(vp.panX + dx, -WORLD_HALF, WORLD_HALF),
    z: clamp(vp.panZ + dz, -WORLD_HALF, WORLD_HALF),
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

  const isRealistic = opts.uiStyle === 'realistic';
  const rotationRad = isRealistic ? (opts.rotationRad ?? 0) : 0;
  const vp = computeFullMapViewport(cssW, cssH, opts.zoom, opts.panX, opts.panZ, rotationRad);
  const hasPaperMap = opts.mode === 'map' || opts.mode === 'both';
  const hasLivePos = !isRealistic && opts.mode === 'both';
  const showPrintedSheet = !isRealistic || hasPaperMap;
  const activeFog = isRealistic ? undefined : fogOfWar;
  const worldToScreen = (wx: number, wz: number) => fullMapWorldToScreen(vp, wx, wz);
  const unrotatedToScreen = (wx: number, wz: number) => ({
    sx: cssW * 0.5 + (wx - vp.panX) * vp.pxPerMeter,
    sy: cssH * 0.5 + (wz - vp.panZ) * vp.pxPerMeter,
  });

  const absCos = Math.abs(Math.cos(rotationRad));
  const absSin = Math.abs(Math.sin(rotationRad));
  const halfSpanXM = ((absCos * cssW + absSin * cssH) * 0.5) / vp.pxPerMeter;
  const halfSpanZM = ((absSin * cssW + absCos * cssH) * 0.5) / vp.pxPerMeter;
  const viewBounds: MapVectorBounds = {
    minX: Math.max(-WORLD_HALF, vp.panX - halfSpanXM),
    maxX: Math.min(WORLD_HALF, vp.panX + halfSpanXM),
    minZ: Math.max(-WORLD_HALF, vp.panZ - halfSpanZM),
    maxZ: Math.min(WORLD_HALF, vp.panZ + halfSpanZM),
  };

  vCtx.save();
  vCtx.setTransform(1, 0, 0, 1, 0, 0);
  vCtx.clearRect(0, 0, pxW, pxH);
  vCtx.scale(fullDpr, fullDpr);
  if (rotationRad !== 0) {
    vCtx.translate(cssW * 0.5, cssH * 0.5);
    vCtx.rotate(rotationRad);
    vCtx.translate(-cssW * 0.5, -cssH * 0.5);
  }

  vCtx.beginPath();
  vCtx.rect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
  vCtx.clip();

  if (showPrintedSheet) {
    vCtx.imageSmoothingEnabled = true;
    vCtx.drawImage(rasterCanvas, vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);

    vCtx.fillStyle = isRealistic ? 'rgba(232, 218, 184, 0.24)' : 'rgba(232, 218, 184, 0.2)';
    vCtx.fillRect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);

    if (isRealistic) {
      drawRealisticPaperGrid({
        ctx: vCtx,
        topLeftX: vp.topLeftX,
        topLeftY: vp.topLeftY,
        worldDrawSize: vp.worldDrawSize,
        pxPerMeter: vp.pxPerMeter,
        zoom: vp.zoom,
        viewBounds,
        unrotatedToScreen,
      });
    } else if (hasPaperMap) {
      if (vp.zoom >= 5.5) {
        vCtx.strokeStyle = 'rgba(228, 220, 194, 0.06)';
        vCtx.lineWidth = 0.8;
        for (let m = -WORLD_HALF + 100; m < WORLD_HALF; m += 100) {
          if (m % 400 === 0) continue;
          if (m >= viewBounds.minX && m <= viewBounds.maxX) {
            const vLine = unrotatedToScreen(m, -WORLD_HALF);
            vCtx.beginPath();
            vCtx.moveTo(vLine.sx, vp.topLeftY);
            vCtx.lineTo(vLine.sx, vp.topLeftY + vp.worldDrawSize);
            vCtx.stroke();
          }
          if (m >= viewBounds.minZ && m <= viewBounds.maxZ) {
            const hLine = unrotatedToScreen(-WORLD_HALF, m);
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
        const vLine = unrotatedToScreen(m, -WORLD_HALF);
        vCtx.beginPath();
        vCtx.moveTo(vLine.sx, vp.topLeftY);
        vCtx.lineTo(vLine.sx, vp.topLeftY + vp.worldDrawSize);
        vCtx.stroke();

        const hLine = unrotatedToScreen(-WORLD_HALF, m);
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
        const s = unrotatedToScreen(wx, wz);
        return { px: s.sx, pz: s.sy };
      },
      pxPerMeter: vp.pxPerMeter,
      lineScale: vectorScale,
      viewBounds,
      showWetMarkers: true,
      wetSymbolScale,
    });

    const fogMaskCanvas = activeFog ? getFogMaskCanvas() : null;
    if (fogMaskCanvas) {
      vCtx.globalCompositeOperation = 'destination-in';
      vCtx.imageSmoothingEnabled = true;
      vCtx.drawImage(fogMaskCanvas, vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
      vCtx.globalCompositeOperation = 'source-over';
    }
  }
  vCtx.restore();

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(fullDpr, fullDpr);

  ctx.fillStyle = isRealistic ? '#111613' : '#090e0b';
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.save();
  if (rotationRad !== 0) {
    ctx.translate(cssW * 0.5, cssH * 0.5);
    ctx.rotate(rotationRad);
    ctx.translate(-cssW * 0.5, -cssH * 0.5);
  }
  ctx.beginPath();
  ctx.rect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
  ctx.clip();

  if (showPrintedSheet && !isRealistic) {
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(unexploredCanvas, vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
  }
  ctx.restore();

  if (showPrintedSheet) {
    ctx.drawImage(vectorLayerCanvas, 0, 0, cssW, cssH);

    if (!hasPaperMap && !isRealistic) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
      ctx.clip();
      ctx.fillStyle = 'rgba(18, 25, 20, 0.34)';
      ctx.fillRect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
      ctx.restore();
    }
  }

  const roseX = cssW - 34;
  const roseY = 36;
  const targetBarMeters = vp.zoom >= 8.8 ? 50 : vp.zoom >= 5.6 ? 100 : vp.zoom >= 4 ? 200 : 400;
  const barPx = Math.round(targetBarMeters * vp.pxPerMeter);
  const sbX = cssW - 22 - barPx;
  const sbY = cssH - 22;

  const mapBounds: LabelRect =
    rotationRad === 0
      ? {
          x0: Math.max(8, vp.topLeftX + 6),
          y0: Math.max(8, vp.topLeftY + 6),
          x1: Math.min(cssW - 8, vp.topLeftX + vp.worldDrawSize - 6),
          y1: Math.min(cssH - 8, vp.topLeftY + vp.worldDrawSize - 6),
        }
      : {
          x0: 10,
          y0: 10,
          x1: cssW - 10,
          y1: cssH - 10,
        };

  const placedLabels: LabelRect[] = [
    { x0: roseX - 28, y0: roseY - 34, x1: roseX + 28, y1: roseY + 38 },
    { x0: sbX - 12, y0: sbY - 22, x1: sbX + barPx + 12, y1: sbY + 8 },
  ];

  const pins: readonly MapPin[] = isRealistic ? [] : (opts.pins ?? []);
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

  if (!isRealistic) {
    drawCampfireAndTentMarkers(ctx, opts.campfires, opts.tents, fogOfWar, worldToScreen);
  }

  for (const pin of pins) {
    const pt = worldToScreen(pin.x, pin.z);
    drawPinGlyph(ctx, pt.sx, pt.sy, pin.id === activePin?.id);
  }

  if (isRealistic && showPrintedSheet) {
    drawCalibrationMapOverlay(ctx, bp, worldToScreen);
    drawCourseMapOverlay(ctx, opts.courseOverlay, worldToScreen);
    drawPencilAnnotations(
      ctx,
      opts.pencilMarks ?? [],
      opts.pencilLines ?? [],
      opts.pencilDraftLine,
      worldToScreen
    );
  }

  if (showPrintedSheet) {
    drawFullMapLabels({
      ctx,
      bp,
      fogOfWar: activeFog,
      bogLabel: opts.bogLabel ?? 'Peat Bog',
      pins,
      activePinId: activePin?.id ?? null,
      pxPerMeter: vp.pxPerMeter,
      mapBounds,
      placedLabels,
      worldToScreen,
    });
  }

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

  if (showPrintedSheet) {
    ctx.save();
    if (rotationRad !== 0) {
      ctx.translate(cssW * 0.5, cssH * 0.5);
      ctx.rotate(rotationRad);
      ctx.translate(-cssW * 0.5, -cssH * 0.5);
    }
    ctx.strokeStyle = hasPaperMap
      ? 'rgba(222, 206, 170, 0.48)'
      : 'rgba(176, 192, 174, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vp.topLeftX, vp.topLeftY, vp.worldDrawSize, vp.worldDrawSize);
    ctx.restore();
  }

  if (isRealistic) {
    if (showPrintedSheet) {
      drawRealisticGridEdgeLabels({
        ctx,
        cssW,
        cssH,
        roseX,
        roseY,
        sbX,
        sbY,
        barPx,
        worldToScreen,
      });
      drawRealisticNorthAndDeclination(ctx, roseX, roseY, rotationRad, opts.declinationDeg ?? 8.5);
    }
  } else {
    drawArcadeNorthRose(ctx, roseX, roseY);
  }

  if (showPrintedSheet) {
    drawMapScaleBar(ctx, sbX, sbY, barPx, targetBarMeters);
  }

  ctx.restore();
}
