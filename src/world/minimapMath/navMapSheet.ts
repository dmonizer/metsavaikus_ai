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

export interface GridEdgeLabelsInput {
  ctx: CanvasRenderingContext2D;
  cssW: number;
  cssH: number;
  roseX: number;
  roseY: number;
  sbX: number;
  sbY: number;
  barPx: number;
  worldToScreen: (wx: number, wz: number) => { sx: number; sy: number };
}

const GRID_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

function clipSegmentToRect(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): { sx: number; sy: number; dirX: number; dirY: number } | null {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;

  const clipTest = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  if (
    !clipTest(-dx, x0 - minX) ||
    !clipTest(dx, maxX - x0) ||
    !clipTest(-dy, y0 - minY) ||
    !clipTest(dy, maxY - y0)
  ) {
    return null;
  }

  const len = Math.hypot(dx, dy);
  if (len < 12) return null;
  return {
    sx: x0 + t0 * dx,
    sy: y0 + t0 * dy,
    dirX: dx / len,
    dirY: dy / len,
  };
}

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

  for (let offset = 500; offset < WORLD_HALF * 2; offset += 500) {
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
  }
}

export function drawRealisticGridEdgeLabels(input: GridEdgeLabelsInput): void {
  const { ctx, cssW, cssH, roseX, roseY, sbX, sbY, barPx, worldToScreen } = input;
  const pad = 10;
  const inset = 11;

  const drawBadge = (x: number, y: number, label: string): void => {
    if (Math.hypot(x - roseX, y - roseY) < 34) return;
    if (x >= sbX - 18 && x <= sbX + barPx + 18 && y >= sbY - 26 && y <= sbY + 14) return;
    ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    const w = Math.max(17, ctx.measureText(label).width + 8);
    ctx.fillStyle = 'rgba(13, 19, 15, 0.84)';
    ctx.strokeStyle = 'rgba(222, 230, 218, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.roundRect(x - w * 0.5, y - 8, w, 16, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#efe6cb';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
  };

  ctx.save();
  for (let idx = 0; idx < 10; idx++) {
    const start = -WORLD_HALF + idx * 500;
    const end = Math.min(WORLD_HALF, start + 500);
    const mid = (start + end) * 0.5;

    const colTop = worldToScreen(mid, -WORLD_HALF);
    const colBot = worldToScreen(mid, WORLD_HALF);
    const colEdge = clipSegmentToRect(
      colTop.sx,
      colTop.sy,
      colBot.sx,
      colBot.sy,
      pad,
      pad,
      cssW - pad,
      cssH - pad
    );
    if (colEdge) {
      drawBadge(
        colEdge.sx + colEdge.dirX * inset,
        colEdge.sy + colEdge.dirY * inset,
        GRID_LETTERS[idx] ?? String(idx + 1)
      );
    }

    const rowLeft = worldToScreen(-WORLD_HALF, mid);
    const rowRight = worldToScreen(WORLD_HALF, mid);
    const rowEdge = clipSegmentToRect(
      rowLeft.sx,
      rowLeft.sy,
      rowRight.sx,
      rowRight.sy,
      pad,
      pad,
      cssW - pad,
      cssH - pad
    );
    if (rowEdge) {
      drawBadge(
        rowEdge.sx + rowEdge.dirX * inset,
        rowEdge.sy + rowEdge.dirY * inset,
        String(idx + 1)
      );
    }
  }
  ctx.restore();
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
  const baseSize = 126;
  const unitScale = cssSize / baseSize;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssSize, cssSize);
  ctx.scale(unitScale, unitScale);

  const cx = baseSize * 0.5;
  const cy = baseSize * 0.56;
  const plateW = baseSize * 0.72;
  const plateH = baseSize * 0.88;
  const plateX = cx - plateW * 0.5;
  const plateY = baseSize * 0.5 - plateH * 0.5;

  ctx.fillStyle = 'rgba(226, 236, 230, 0.05)';
  ctx.strokeStyle = 'rgba(228, 238, 230, 0.56)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(plateX, plateY, plateW, plateH, 8);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = 'rgba(232, 240, 234, 0.42)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 7; i++) {
    const ry = plateY + (plateH * i) / 8;
    ctx.beginPath();
    ctx.moveTo(plateX + 2, ry);
    ctx.lineTo(plateX + (i % 2 === 0 ? 7 : 4.5), ry);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(242, 248, 244, 0.88)';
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

  ctx.fillStyle = 'rgba(10, 14, 12, 0.08)';
  ctx.beginPath();
  ctx.arc(cx, cy, housingR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(224, 234, 226, 0.54)';
  ctx.lineWidth = 1.15;
  ctx.stroke();

  ctx.fillStyle = 'rgba(12, 16, 14, 0.06)';
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(228, 102, 86, 0.42)';
  ctx.lineWidth = 0.85;
  for (let i = -2; i <= 2; i++) {
    const mx = cx + i * (dialR * 0.28);
    const halfSpan = Math.sqrt(Math.max(0, dialR * dialR * 0.78 - (i * dialR * 0.28) ** 2));
    ctx.beginPath();
    ctx.moveTo(mx, cy - halfSpan);
    ctx.lineTo(mx, cy + halfSpan);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(224, 92, 76, 0.72)';
  ctx.lineWidth = 1.35;
  ctx.beginPath();
  ctx.moveTo(cx, cy - dialR + 2);
  ctx.lineTo(cx, cy - dialR * 0.35);
  ctx.stroke();

  const magAngle = -Math.PI * 0.5 + playerYaw + (declinationDeg * Math.PI) / 180;
  const needleLen = dialR * 0.74;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(magAngle + Math.PI * 0.5);

  ctx.strokeStyle = 'rgba(10, 14, 12, 0.72)';
  ctx.lineWidth = 1;

  ctx.fillStyle = '#d94d3f';
  ctx.beginPath();
  ctx.moveTo(0, -needleLen);
  ctx.lineTo(4.2, 0);
  ctx.lineTo(-4.2, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e8eeea';
  ctx.beginPath();
  ctx.moveTo(0, needleLen * 0.82);
  ctx.lineTo(3.6, 0);
  ctx.lineTo(-3.6, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#1b201d';
  ctx.strokeStyle = '#e5ebe7';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(224, 234, 226, 0.5)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.stroke();

  drawCompassRing(ctx, cx, cy, dialR, playerYaw);
  ctx.restore();
}
