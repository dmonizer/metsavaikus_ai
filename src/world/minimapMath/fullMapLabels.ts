import { clamp } from '../terrainMath';
import type { WorldBlueprint } from '../worldBlueprint';
import type { FogOfWarMap } from './fogOfWar';
import type { MapPin } from './types';

export interface LabelRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function overlapsLabelRect(rects: readonly LabelRect[], r: LabelRect): boolean {
  for (let i = 0; i < rects.length; i++) {
    const b = rects[i];
    if (r.x0 < b.x1 && r.x1 > b.x0 && r.y0 < b.y1 && r.y1 > b.y0) return true;
  }
  return false;
}

export function clampLabelPosition(
  anchorX: number,
  candidateBottomYs: readonly number[],
  boxW: number,
  boxH: number,
  bounds: LabelRect,
  placed: LabelRect[],
  allowFallbackOverlap = false
): { cx: number; bottomY: number } | null {
  const availW = bounds.x1 - bounds.x0;
  const availH = bounds.y1 - bounds.y0;
  if (availW < boxW || availH < boxH) return null;
  if (
    anchorX < bounds.x0 - 24 ||
    anchorX > bounds.x1 + 24 ||
    candidateBottomYs[0] < bounds.y0 - 24 ||
    candidateBottomYs[0] - boxH > bounds.y1 + 24
  ) {
    return null;
  }

  const cx = clamp(anchorX, bounds.x0 + boxW * 0.5, bounds.x1 - boxW * 0.5);
  let fallback: { cx: number; bottomY: number; rect: LabelRect } | null = null;

  for (let i = 0; i < candidateBottomYs.length; i++) {
    const bottomY = clamp(candidateBottomYs[i], bounds.y0 + boxH, bounds.y1);
    const rect: LabelRect = {
      x0: cx - boxW * 0.5 - 2,
      y0: bottomY - boxH - 1,
      x1: cx + boxW * 0.5 + 2,
      y1: bottomY + 2,
    };
    if (!fallback) fallback = { cx, bottomY, rect };
    if (!overlapsLabelRect(placed, rect)) {
      placed.push(rect);
      return { cx, bottomY };
    }
  }

  if (allowFallbackOverlap && fallback) {
    placed.push(fallback.rect);
    return { cx: fallback.cx, bottomY: fallback.bottomY };
  }
  return null;
}

export interface DrawFullMapLabelsInput {
  ctx: CanvasRenderingContext2D;
  bp: WorldBlueprint;
  fogOfWar?: FogOfWarMap;
  bogLabel: string;
  pins: readonly MapPin[];
  activePinId: string | null;
  pxPerMeter: number;
  mapBounds: LabelRect;
  placedLabels: LabelRect[];
  worldToScreen: (wx: number, wz: number) => { sx: number; sy: number };
}

export function drawFullMapLabels(input: DrawFullMapLabelsInput): void {
  const {
    ctx,
    bp,
    fogOfWar,
    bogLabel,
    pins,
    activePinId,
    pxPerMeter,
    mapBounds,
    placedLabels,
    worldToScreen,
  } = input;

  const activePin = activePinId ? pins.find((p) => p.id === activePinId) ?? null : null;
  const orderedPins = activePin
    ? [activePin, ...pins.filter((p) => p.id !== activePin.id)]
    : pins;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const pin of orderedPins) {
    const isActive = pin.id === activePin?.id;
    const pt = worldToScreen(pin.x, pin.z);
    ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(pin.label).width;
    const boxW = textW + 10;
    const boxH = 16;
    const pos = clampLabelPosition(
      pt.sx,
      [pt.sy - 21, pt.sy + 18, pt.sy - 38],
      boxW,
      boxH,
      mapBounds,
      placedLabels,
      isActive
    );
    if (!pos) continue;
    ctx.fillStyle = isActive ? 'rgba(34, 24, 10, 0.88)' : 'rgba(14, 18, 15, 0.82)';
    ctx.fillRect(pos.cx - boxW * 0.5, pos.bottomY - boxH, boxW, boxH);
    ctx.strokeStyle = isActive ? 'rgba(244, 185, 66, 0.8)' : 'rgba(214, 204, 180, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pos.cx - boxW * 0.5, pos.bottomY - boxH, boxW, boxH);
    ctx.fillStyle = isActive ? '#fde4a6' : '#e8e0cc';
    ctx.fillText(pin.label, pos.cx, pos.bottomY - 2);
  }

  if (!fogOfWar || fogOfWar.isExploredAt(bp.bogCenterX, bp.bogCenterZ, 95)) {
    const bogPt = worldToScreen(bp.bogCenterX, bp.bogCenterZ);
    ctx.save();
    ctx.font = 'italic 600 12px Georgia, "Times New Roman", serif';
    const bw = ctx.measureText(bogLabel).width + 8;
    const pos = clampLabelPosition(
      bogPt.sx,
      [bogPt.sy + 7, bogPt.sy - 8],
      bw,
      15,
      mapBounds,
      placedLabels,
      true
    );
    if (pos) {
      ctx.fillStyle = 'rgba(8, 14, 14, 0.72)';
      ctx.fillText(bogLabel, pos.cx + 1, pos.bottomY - 1);
      ctx.fillStyle = 'rgba(166, 208, 218, 0.85)';
      ctx.fillText(bogLabel, pos.cx, pos.bottomY - 2);
    }
    ctx.restore();
  }

  for (const v of bp.villages) {
    const revealed = !fogOfWar || fogOfWar.isExploredAt(v.x, v.z, 110);
    if (!revealed) continue;
    const pt = worldToScreen(v.x, v.z);
    const baseOffset = Math.max(10, v.clearingRadius * 0.45 * pxPerMeter);

    ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(v.name).width;
    const boxW = textW + 10;
    const boxH = 16;
    const pos = clampLabelPosition(
      pt.sx,
      [
        pt.sy - baseOffset,
        pt.sy + baseOffset + boxH,
        pt.sy - baseOffset - boxH - 3,
        pt.sy + baseOffset + boxH * 2 + 3,
      ],
      boxW,
      boxH,
      mapBounds,
      placedLabels,
      true
    );
    if (!pos) continue;

    ctx.fillStyle = 'rgba(10, 15, 11, 0.78)';
    ctx.fillRect(pos.cx - boxW * 0.5, pos.bottomY - boxH, boxW, boxH);
    ctx.strokeStyle = v.abandoned
      ? 'rgba(182, 178, 162, 0.35)'
      : 'rgba(235, 200, 132, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(pos.cx - boxW * 0.5, pos.bottomY - boxH, boxW, boxH);

    ctx.fillStyle = v.abandoned ? '#d4d0c2' : '#f4ddb0';
    ctx.fillText(v.name, pos.cx, pos.bottomY - 2);
  }

  for (const lk of bp.lakes) {
    const revealed = !fogOfWar || fogOfWar.isExploredAt(lk.x, lk.z, 100);
    if (!revealed) continue;
    const lp = worldToScreen(lk.x, lk.z);
    ctx.save();
    ctx.font = 'italic 600 11px Georgia, "Times New Roman", serif';
    const lw = ctx.measureText(lk.name).width + 6;
    const pos = clampLabelPosition(
      lp.sx,
      [lp.sy + 7, lp.sy + 21, lp.sy - 8],
      lw,
      14,
      mapBounds,
      placedLabels
    );
    if (pos) {
      ctx.fillStyle = 'rgba(8, 16, 20, 0.78)';
      ctx.fillText(lk.name, pos.cx + 1, pos.bottomY - 1);
      ctx.fillStyle = '#9dd4e4';
      ctx.fillText(lk.name, pos.cx, pos.bottomY - 2);
    }
    ctx.restore();
  }

  const sortedIslands = [...bp.swampIslands].sort((a, b) => {
    if (Boolean(a.hut) !== Boolean(b.hut)) return a.hut ? -1 : 1;
    return b.radius - a.radius;
  });
  for (const isl of sortedIslands) {
    if (!isl.hut && isl.radius < 22) continue;
    const revealed = !fogOfWar || fogOfWar.isExploredAt(isl.x, isl.z, 110);
    if (!revealed) continue;
    const ip = worldToScreen(isl.x, isl.z);
    const shortName = isl.name.split(' (')[0];
    ctx.font = '500 10px ui-sans-serif, system-ui, -apple-system, sans-serif';
    const iw = ctx.measureText(shortName).width + 6;
    const pos = clampLabelPosition(
      ip.sx,
      [ip.sy - 8, ip.sy + 14],
      iw,
      13,
      mapBounds,
      placedLabels
    );
    if (!pos) continue;
    ctx.fillStyle = 'rgba(10, 15, 11, 0.72)';
    ctx.fillText(shortName, pos.cx + 1, pos.bottomY - 1);
    ctx.fillStyle = '#c5d9bd';
    ctx.fillText(shortName, pos.cx, pos.bottomY - 2);
  }
}
