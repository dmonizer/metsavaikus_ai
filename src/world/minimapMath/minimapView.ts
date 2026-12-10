import { WORLD_HALF, WORLD_SIZE } from '../terrainMath';
import { BASE_MAP_PX } from './baseMapCanvas';
import { drawCompassRing } from './compassRing';
import { projectPointOnHeadingMinimap, worldToBaseMapPixel } from './headingMath';
import type { MapPin, MinimapMode, NavigationUiStyle } from './types';

export interface MinimapViewInput {
  cssSize: number;
  dpr: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  mode: MinimapMode;
  uiStyle?: NavigationUiStyle;
  alwaysShowCompass?: boolean;
  activePin?: MapPin | null;
  pins?: readonly MapPin[];
  getMapSource(): HTMLCanvasElement;
}

function drawMinimapPinMarker(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  active: boolean
): void {
  ctx.save();
  ctx.fillStyle = active ? '#ffffff' : '#c6cbc7';
  ctx.strokeStyle = '#0c0e0d';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, y, active ? 3.8 : 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (active) {
    ctx.fillStyle = '#111412';
    ctx.beginPath();
    ctx.arc(x, y, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawRimNavigationArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rimRadius: number,
  screenAngle: number
): void {
  const anchorR = rimRadius - 1.5;
  const ax = cx + Math.cos(screenAngle) * anchorR;
  const ay = cy + Math.sin(screenAngle) * anchorR;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(screenAngle + Math.PI * 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#090b0a';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -3.4);
  ctx.lineTo(4.2, 4.4);
  ctx.lineTo(0, 2.0);
  ctx.lineTo(-4.2, 4.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawRealisticCompassDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  playerYaw: number,
  hasMap: boolean
): void {
  const dialR = outerR - 14;
  ctx.fillStyle = '#0e110f';
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(208, 218, 210, 0.24)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, outerR - 1.5, 0, Math.PI * 2);
  ctx.stroke();

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, dialR);
  grad.addColorStop(0, '#1e2420');
  grad.addColorStop(1, '#0b0e0c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(210, 218, 212, 0.14)';
  ctx.lineWidth = 0.85;
  for (let i = -2; i <= 2; i++) {
    const offset = i * (dialR * 0.24);
    const halfSpan = Math.sqrt(Math.max(0, dialR * dialR * 0.72 - offset * offset));
    ctx.beginPath();
    ctx.moveTo(cx + offset, cy - halfSpan);
    ctx.lineTo(cx + offset, cy + halfSpan);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(225, 114, 96, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - dialR + 3);
  ctx.lineTo(cx, cy - dialR * 0.42);
  ctx.stroke();

  const northAngle = -Math.PI * 0.5 + playerYaw;
  const needleLen = dialR * 0.74;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(northAngle + Math.PI * 0.5);

  ctx.fillStyle = '#d94d3f';
  ctx.beginPath();
  ctx.moveTo(0, -needleLen);
  ctx.lineTo(5.6, 0);
  ctx.lineTo(-5.6, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d4dbd6';
  ctx.beginPath();
  ctx.moveTo(0, needleLen * 0.82);
  ctx.lineTo(4.8, 0);
  ctx.lineTo(-4.8, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1b201d';
  ctx.strokeStyle = '#d4dad6';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(216, 222, 218, 0.34)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.stroke();

  drawCompassRing(ctx, cx, cy, dialR, playerYaw);

  if (hasMap) {
    ctx.fillStyle = 'rgba(18, 24, 20, 0.92)';
    ctx.strokeStyle = 'rgba(205, 218, 206, 0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx - 12, cy + dialR * 0.32, 24, 15, 3);
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 8px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#dce6dd';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('M', cx, cy + dialR * 0.32 + 7.8);
  }
}

function drawRealisticPaperMapDial(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number
): void {
  const mapR = outerR - 3;
  ctx.fillStyle = '#121714';
  ctx.beginPath();
  ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
  ctx.fill();

  const w = mapR * 0.86;
  const h = mapR * 0.98;
  ctx.fillStyle = '#242b24';
  ctx.strokeStyle = 'rgba(214, 222, 215, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cx - w * 0.5, cy - h * 0.5, w, h, 4);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(208, 218, 208, 0.2)';
  ctx.lineWidth = 0.9;
  for (let i = -1; i <= 1; i++) {
    const gx = cx + i * (w * 0.25);
    const gy = cy + i * (h * 0.22);
    ctx.beginPath();
    ctx.moveTo(gx, cy - h * 0.44);
    ctx.lineTo(gx, cy + h * 0.44);
    ctx.moveTo(cx - w * 0.42, gy);
    ctx.lineTo(cx + w * 0.42, gy);
    ctx.stroke();
  }

  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#e5ece6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('[M]', cx, cy);

  ctx.strokeStyle = 'rgba(214, 218, 215, 0.36)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawMinimapView(ctx: CanvasRenderingContext2D, view: MinimapViewInput): void {
  const {
    cssSize,
    dpr,
    playerX,
    playerZ,
    playerYaw,
    mode,
    uiStyle = 'arcade',
    alwaysShowCompass = true,
    activePin,
    pins,
    getMapSource,
  } = view;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssSize, cssSize);

  if (mode === 'none') {
    ctx.restore();
    return;
  }

  const cx = cssSize * 0.5;
  const cy = cssSize * 0.5;
  const outerR = cssSize * 0.5 - 2;

  if (uiStyle === 'realistic') {
    if (mode === 'map' || (!alwaysShowCompass && mode === 'both')) {
      drawRealisticPaperMapDial(ctx, cx, cy, outerR);
    } else if (!alwaysShowCompass && mode === 'compass') {
      ctx.restore();
      return;
    } else {
      drawRealisticCompassDial(ctx, cx, cy, outerR, playerYaw, mode === 'both');
    }
    ctx.restore();
    return;
  }

  if (mode === 'compass') {
    const dialR = outerR - 14;
    ctx.fillStyle = '#0e100f';
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, dialR);
    grad.addColorStop(0, '#1e2220');
    grad.addColorStop(1, '#0c0e0d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(210, 216, 212, 0.16)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(cx, cy, dialR * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - dialR * 0.8, cy);
    ctx.lineTo(cx + dialR * 0.8, cy);
    ctx.moveTo(cx, cy - dialR * 0.8);
    ctx.lineTo(cx, cy + dialR * 0.8);
    ctx.stroke();

    const northAngle = -Math.PI * 0.5 + playerYaw;
    const needleLen = dialR * 0.72;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(northAngle + Math.PI * 0.5);

    ctx.fillStyle = '#f2f5f3';
    ctx.beginPath();
    ctx.moveTo(0, -needleLen);
    ctx.lineTo(5.2, 0);
    ctx.lineTo(-5.2, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#7b827d';
    ctx.beginPath();
    ctx.moveTo(0, needleLen * 0.82);
    ctx.lineTo(4.6, 0);
    ctx.lineTo(-4.6, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d4dad6';
    ctx.beginPath();
    ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(216, 222, 218, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
    ctx.stroke();

    drawCompassRing(ctx, cx, cy, dialR, playerYaw);
    ctx.restore();
    return;
  }

  const mapSource = getMapSource();

  if (mode === 'map') {
    const mapR = outerR - 3;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
    ctx.clip();

    ctx.drawImage(mapSource, cx - mapR, cy - mapR, mapR * 2, mapR * 2);

    if (pins && pins.length > 0) {
      for (const pin of pins) {
        const px = cx + (pin.x / WORLD_HALF) * mapR;
        const py = cy + (pin.z / WORLD_HALF) * mapR;
        drawMinimapPinMarker(ctx, px, py, pin.id === activePin?.id);
      }
    }

    const vig = ctx.createRadialGradient(cx, cy, mapR * 0.65, cx, cy, mapR);
    vig.addColorStop(0, 'rgba(12, 14, 13, 0)');
    vig.addColorStop(1, 'rgba(10, 12, 11, 0.5)');
    ctx.fillStyle = vig;
    ctx.beginPath();
    ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(16, 18, 17, 0.84)';
    ctx.beginPath();
    ctx.arc(cx, cy - mapR + 12, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#eceeed';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, cy - mapR + 12.4);

    ctx.restore();

    ctx.strokeStyle = 'rgba(214, 218, 215, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
    return;
  }

  const mapR = outerR - 14;
  const viewRadiusMeters = 210;
  const pxPerMeter = mapR / viewRadiusMeters;
  const basePxPerMeter = BASE_MAP_PX / WORLD_SIZE;
  const drawScale = pxPerMeter / basePxPerMeter;
  const playerBase = worldToBaseMapPixel(playerX, playerZ, BASE_MAP_PX);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = '#101211';
  ctx.fillRect(cx - mapR, cy - mapR, mapR * 2, mapR * 2);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(playerYaw);
  ctx.scale(drawScale, drawScale);
  ctx.drawImage(mapSource, -playerBase.px, -playerBase.pz);
  ctx.restore();

  const coneGrad = ctx.createRadialGradient(cx, cy, 3, cx, cy, mapR * 0.56);
  coneGrad.addColorStop(0, 'rgba(238, 242, 239, 0.2)');
  coneGrad.addColorStop(1, 'rgba(238, 242, 239, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, mapR * 0.56, -Math.PI * 0.5 - 0.46, -Math.PI * 0.5 + 0.46);
  ctx.closePath();
  ctx.fill();

  if (pins && pins.length > 0) {
    for (const pin of pins) {
      const projected = projectPointOnHeadingMinimap(
        pin.x,
        pin.z,
        playerX,
        playerZ,
        playerYaw,
        mapR,
        viewRadiusMeters
      );
      const rx = projected.x - mapR;
      const ry = projected.y - mapR;
      if (Math.hypot(rx, ry) < mapR - 5) {
        drawMinimapPinMarker(ctx, cx + rx, cy + ry, pin.id === activePin?.id);
      }
    }
  }

  const vig = ctx.createRadialGradient(cx, cy, mapR * 0.62, cx, cy, mapR);
  vig.addColorStop(0, 'rgba(10, 11, 10, 0)');
  vig.addColorStop(1, 'rgba(10, 11, 10, 0.52)');
  ctx.fillStyle = vig;
  ctx.beginPath();
  ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#f2f4f2';
  ctx.strokeStyle = '#111312';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -7.2);
  ctx.lineTo(5.2, 5.2);
  ctx.lineTo(0, 2.5);
  ctx.lineTo(-5.2, 5.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  ctx.strokeStyle = 'rgba(216, 222, 218, 0.36)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
  ctx.stroke();

  drawCompassRing(ctx, cx, cy, mapR, playerYaw);

  if (activePin) {
    const projected = projectPointOnHeadingMinimap(
      activePin.x,
      activePin.z,
      playerX,
      playerZ,
      playerYaw,
      mapR,
      viewRadiusMeters
    );
    const rx = projected.x - mapR;
    const ry = projected.y - mapR;
    if (rx * rx + ry * ry > 4) {
      drawRimNavigationArrow(ctx, cx, cy, mapR, Math.atan2(ry, rx));
    }
  }

  ctx.restore();
}
