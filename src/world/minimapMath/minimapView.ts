import { WORLD_SIZE } from '../terrainMath';
import { BASE_MAP_PX } from './baseMapCanvas';
import { drawCompassRing } from './compassRing';
import { worldToBaseMapPixel } from './headingMath';
import type { MinimapMode } from './types';

export interface MinimapViewInput {
  cssSize: number;
  dpr: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  mode: MinimapMode;
  getMapSource(): HTMLCanvasElement;
}

export function drawMinimapView(ctx: CanvasRenderingContext2D, view: MinimapViewInput): void {
  const { cssSize, dpr, playerX, playerZ, playerYaw, mode, getMapSource } = view;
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

  if (mode === 'compass') {
    const dialR = outerR - 14;
    ctx.fillStyle = '#0d1410';
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, dialR);
    grad.addColorStop(0, '#18241c');
    grad.addColorStop(1, '#0b110d');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(186, 206, 180, 0.14)';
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

    ctx.fillStyle = '#c84b38';
    ctx.beginPath();
    ctx.moveTo(0, -needleLen);
    ctx.lineTo(5.2, 0);
    ctx.lineTo(-5.2, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#cfd9cd';
    ctx.beginPath();
    ctx.moveTo(0, needleLen * 0.82);
    ctx.lineTo(4.6, 0);
    ctx.lineTo(-4.6, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e5c685';
    ctx.beginPath();
    ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(210, 224, 200, 0.3)';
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

    const vig = ctx.createRadialGradient(cx, cy, mapR * 0.65, cx, cy, mapR);
    vig.addColorStop(0, 'rgba(12, 16, 12, 0)');
    vig.addColorStop(1, 'rgba(10, 14, 10, 0.5)');
    ctx.fillStyle = vig;
    ctx.beginPath();
    ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(16, 22, 17, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy - mapR + 12, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#e9dec2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', cx, cy - mapR + 12.4);

    ctx.restore();

    ctx.strokeStyle = 'rgba(222, 208, 176, 0.42)';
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

  ctx.fillStyle = '#0e1611';
  ctx.fillRect(cx - mapR, cy - mapR, mapR * 2, mapR * 2);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(playerYaw);
  ctx.scale(drawScale, drawScale);
  ctx.drawImage(mapSource, -playerBase.px, -playerBase.pz);
  ctx.restore();

  const coneGrad = ctx.createRadialGradient(cx, cy, 3, cx, cy, mapR * 0.56);
  coneGrad.addColorStop(0, 'rgba(248, 228, 168, 0.24)');
  coneGrad.addColorStop(1, 'rgba(248, 228, 168, 0)');
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.arc(cx, cy, mapR * 0.56, -Math.PI * 0.5 - 0.46, -Math.PI * 0.5 + 0.46);
  ctx.closePath();
  ctx.fill();

  const vig = ctx.createRadialGradient(cx, cy, mapR * 0.62, cx, cy, mapR);
  vig.addColorStop(0, 'rgba(8, 12, 9, 0)');
  vig.addColorStop(1, 'rgba(8, 12, 9, 0.52)');
  ctx.fillStyle = vig;
  ctx.beginPath();
  ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#fff5d6';
  ctx.strokeStyle = '#111612';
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

  ctx.strokeStyle = 'rgba(210, 224, 200, 0.34)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, mapR, 0, Math.PI * 2);
  ctx.stroke();

  drawCompassRing(ctx, cx, cy, mapR, playerYaw);

  ctx.restore();
}
