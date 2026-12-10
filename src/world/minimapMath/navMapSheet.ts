import { WORLD_HALF } from '../terrainMath';
import { drawCompassRing } from './compassRing';
import type { MapVectorBounds } from './mapVectors';
import type { PencilLine, PencilMark } from './types';

export interface PaperGridInput {
  ctx: CanvasRenderingContext2D;
  topLeftX: number;
  topLeftY: number;
  worldDrawSize: number;
  pxPerMeter: number;
  zoom: number;
  viewBounds: MapVectorBounds;
  unrotatedToScreen: (wx: number, wz: number) => { sx: number; sy: number };
}

const GRID_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

export function drawRealisticPaperGrid(input: PaperGridInput): void {
  const {
    ctx,
    topLeftX,
    topLeftY,
    worldDrawSize,
    zoom,
    viewBounds,
    unrotatedToScreen,
  } = input;

  if (zoom >= 3.5) {
    ctx.strokeStyle = 'rgba(232, 224, 198, 0.08)';
    ctx.lineWidth = 0.75;
    for (let m = -WORLD_HALF + 100; m < WORLD_HALF; m += 100) {
      if ((m + WORLD_HALF) % 500 === 0) continue;
      if (m >= viewBounds.minX && m <= viewBounds.maxX) {
        const pt = unrotatedToScreen(m, -WORLD_HALF);
        ctx.beginPath();
        ctx.moveTo(pt.sx, topLeftY);
        ctx.lineTo(pt.sx, topLeftY + worldDrawSize);
        ctx.stroke();
      }
      if (m >= viewBounds.minZ && m <= viewBounds.maxZ) {
        const pt = unrotatedToScreen(-WORLD_HALF, m);
        ctx.beginPath();
        ctx.moveTo(topLeftX, pt.sy);
        ctx.lineTo(topLeftX + worldDrawSize, pt.sy);
        ctx.stroke();
      }
    }
  }

  ctx.strokeStyle = 'rgba(222, 232, 226, 0.24)';
  ctx.lineWidth = 1.05;
  ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = 'rgba(240, 234, 214, 0.72)';

  for (let offset = 500, idx = 0; offset < WORLD_HALF * 2; offset += 500, idx++) {
    const m = -WORLD_HALF + offset;
    const vPt = unrotatedToScreen(m, -WORLD_HALF);
    ctx.beginPath();
    ctx.moveTo(vPt.sx, topLeftY);
    ctx.lineTo(vPt.sx, topLeftY + worldDrawSize);
    ctx.stroke();

    const hPt = unrotatedToScreen(-WORLD_HALF, m);
    ctx.beginPath();
    ctx.moveTo(topLeftX, hPt.sy);
    ctx.lineTo(topLeftX + worldDrawSize, hPt.sy);
    ctx.stroke();

    const cellPrevX = unrotatedToScreen(m - 250, -WORLD_HALF).sx;
    const topLabelY = Math.max(18, topLeftY + 11);
    if (cellPrevX > topLeftX + 8 && cellPrevX < topLeftX + worldDrawSize - 8) {
      const letter = GRID_LETTERS[idx] ?? String(idx + 1);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(letter, cellPrevX, topLabelY);
    }

    const cellPrevY = unrotatedToScreen(-WORLD_HALF, m - 250).sy;
    const leftLabelX = Math.max(16, topLeftX + 12);
    if (cellPrevY > topLeftY + 10 && cellPrevY < topLeftY + worldDrawSize - 10) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(idx + 1), leftLabelX, cellPrevY);
    }
  }
}

export function drawRealisticNorthAndDeclination(
  ctx: CanvasRenderingContext2D,
  roseX: number,
  roseY: number,
  rotationRad: number,
  declinationDeg = 8.5
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(11, 17, 13, 0.88)';
  ctx.strokeStyle = 'rgba(216, 224, 206, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(roseX, roseY, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.translate(roseX, roseY);
  ctx.rotate(rotationRad);

  ctx.fillStyle = '#c84b38';
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(4.2, -2);
  ctx.lineTo(-4.2, -2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#cfd9cd';
  ctx.beginPath();
  ctx.moveTo(0, 12);
  ctx.lineTo(3.6, -2);
  ctx.lineTo(-3.6, -2);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.rotate((declinationDeg * Math.PI) / 180);
  ctx.strokeStyle = 'rgba(154, 210, 232, 0.85)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.lineTo(0, -15.5);
  ctx.lineTo(3.2, -10.5);
  ctx.stroke();
  ctx.restore();

  ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#f5e9cf';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 0, -18.2);
  ctx.restore();

  ctx.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#a7d6e6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`MN +${declinationDeg.toFixed(1)}°`, roseX, roseY + 25);
  ctx.restore();
}

export function drawPencilAnnotations(
  ctx: CanvasRenderingContext2D,
  marks: readonly PencilMark[],
  lines: readonly PencilLine[],
  draftLine: { x0: number; z0: number; x1: number; z1: number } | null | undefined,
  worldToScreen: (wx: number, wz: number) => { sx: number; sy: number }
): void {
  const drawSingleLine = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    isDraft: boolean
  ): void => {
    const p0 = worldToScreen(x0, z0);
    const p1 = worldToScreen(x1, z1);
    const lenScreen = Math.hypot(p1.sx - p0.sx, p1.sy - p0.sy);
    if (lenScreen < 3) return;
    ctx.save();
    ctx.setLineDash(isDraft ? [5, 4] : [8, 3]);
    ctx.strokeStyle = isDraft ? 'rgba(244, 234, 198, 0.92)' : 'rgba(232, 224, 198, 0.84)';
    ctx.lineWidth = isDraft ? 1.8 : 1.5;
    ctx.beginPath();
    ctx.moveTo(p0.sx, p0.sy);
    ctx.lineTo(p1.sx, p1.sy);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = '#ece3c8';
    ctx.beginPath();
    ctx.arc(p0.sx, p0.sy, 2.4, 0, Math.PI * 2);
    ctx.arc(p1.sx, p1.sy, 2.4, 0, Math.PI * 2);
    ctx.fill();

    if (lenScreen >= 34) {
      const distM = Math.round(Math.hypot(x1 - x0, z1 - z0));
      const mx = (p0.sx + p1.sx) * 0.5;
      const my = (p0.sy + p1.sy) * 0.5;
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      const txt = `${distM} m`;
      const tw = ctx.measureText(txt).width + 8;
      ctx.fillStyle = 'rgba(13, 18, 15, 0.78)';
      ctx.fillRect(mx - tw * 0.5, my - 8, tw, 15);
      ctx.fillStyle = '#ede4c6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, mx, my - 0.5);
    }
    ctx.restore();
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    drawSingleLine(l.x0, l.z0, l.x1, l.z1, false);
  }
  if (draftLine) {
    drawSingleLine(draftLine.x0, draftLine.z0, draftLine.x1, draftLine.z1, true);
  }

  for (let i = 0; i < marks.length; i++) {
    const mk = marks[i];
    const pt = worldToScreen(mk.x, mk.z);
    ctx.save();
    ctx.strokeStyle = 'rgba(240, 232, 202, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(pt.sx, pt.sy, 7.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pt.sx - 4, pt.sy - 4);
    ctx.lineTo(pt.sx + 4, pt.sy + 4);
    ctx.moveTo(pt.sx + 4, pt.sy - 4);
    ctx.lineTo(pt.sx - 4, pt.sy + 4);
    ctx.stroke();

    if (mk.label) {
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      const tw = ctx.measureText(mk.label).width + 8;
      ctx.fillStyle = 'rgba(12, 16, 13, 0.82)';
      ctx.fillRect(pt.sx - tw * 0.5, pt.sy - 24, tw, 14);
      ctx.fillStyle = '#f3ebd0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mk.label, pt.sx, pt.sy - 17);
    }
    ctx.restore();
  }
}

export function drawRealisticTabletopCompass(
  ctx: CanvasRenderingContext2D,
  cssSize: number,
  dpr: number,
  playerYaw: number,
  declinationDeg = 0
): void {
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssSize, cssSize);

  const cx = cssSize * 0.5;
  const cy = cssSize * 0.56;
  const plateW = cssSize * 0.72;
  const plateH = cssSize * 0.88;
  const plateX = cx - plateW * 0.5;
  const plateY = cssSize * 0.5 - plateH * 0.5;

  ctx.fillStyle = 'rgba(218, 228, 222, 0.08)';
  ctx.strokeStyle = 'rgba(220, 230, 222, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(plateX, plateY, plateW, plateH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(226, 234, 228, 0.25)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 7; i++) {
    const ry = plateY + (plateH * i) / 8;
    ctx.beginPath();
    ctx.moveTo(plateX + 2, ry);
    ctx.lineTo(plateX + (i % 2 === 0 ? 7 : 4.5), ry);
    ctx.stroke();
  }

  ctx.strokeStyle = '#e5ece6';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx, plateY + 18);
  ctx.lineTo(cx, plateY + 5);
  ctx.moveTo(cx - 4, plateY + 10);
  ctx.lineTo(cx, plateY + 5);
  ctx.lineTo(cx + 4, plateY + 10);
  ctx.stroke();

  const housingR = plateW * 0.44;
  const dialR = housingR - 12;

  ctx.fillStyle = '#0d110e';
  ctx.beginPath();
  ctx.arc(cx, cy, housingR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(212, 222, 214, 0.32)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, dialR);
  grad.addColorStop(0, '#1d231f');
  grad.addColorStop(1, '#0b0e0c');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(216, 108, 92, 0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - dialR + 2);
  ctx.lineTo(cx, cy - dialR * 0.35);
  ctx.stroke();

  const magAngle = -Math.PI * 0.5 + playerYaw + (declinationDeg * Math.PI) / 180;
  const needleLen = dialR * 0.72;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(magAngle + Math.PI * 0.5);

  ctx.fillStyle = '#d94d3f';
  ctx.beginPath();
  ctx.moveTo(0, -needleLen);
  ctx.lineTo(5.2, 0);
  ctx.lineTo(-5.2, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#d6dcd8';
  ctx.beginPath();
  ctx.moveTo(0, needleLen * 0.8);
  ctx.lineTo(4.4, 0);
  ctx.lineTo(-4.4, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1b201d';
  ctx.strokeStyle = '#d6dcd8';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(218, 226, 220, 0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.stroke();

  drawCompassRing(ctx, cx, cy, dialR, playerYaw);
  ctx.restore();
}
