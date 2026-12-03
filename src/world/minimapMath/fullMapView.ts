import { clamp, WORLD_HALF, WORLD_SIZE } from '../terrainMath';
import { WorldBlueprint } from '../worldBlueprint';
import type { FogOfWarMap } from './fogOfWar';
import type { FullMapDrawOptions } from './types';

export const FULL_MAP_MAX_ZOOM = 14.4;

export interface FullMapViewInput {
  targetCanvas: HTMLCanvasElement;
  options: FullMapDrawOptions;
  bp: WorldBlueprint;
  fogOfWar?: FogOfWarMap;
  getMapSource(): HTMLCanvasElement;
}

export function drawFullMapView(view: FullMapViewInput): void {
  const { targetCanvas, options: opts, bp, fogOfWar, getMapSource } = view;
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

  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const mapSource = getMapSource();
  const hasPaperMap = opts.mode === 'map' || opts.mode === 'both';
  const hasLivePos = opts.mode === 'both';
  const zoom = clamp(opts.zoom, 1, FULL_MAP_MAX_ZOOM);

  const pad = 28;
  const baseFitPx = Math.max(180, Math.min(cssW - pad * 2, cssH - pad * 2));
  const pxPerMeter = (baseFitPx * zoom) / WORLD_SIZE;
  const worldDrawSize = WORLD_SIZE * pxPerMeter;

  const maxPanM = WORLD_HALF * Math.max(0, 1 - 1 / zoom);
  const panX = clamp(opts.panX, -maxPanM, maxPanM);
  const panZ = clamp(opts.panZ, -maxPanM, maxPanM);

  const centerX = cssW * 0.5;
  const centerY = cssH * 0.5;
  const worldToScreen = (wx: number, wz: number) => ({
    sx: centerX + (wx - panX) * pxPerMeter,
    sy: centerY + (wz - panZ) * pxPerMeter,
  });

  ctx.save();
  ctx.scale(fullDpr, fullDpr);

  ctx.fillStyle = '#090e0b';
  ctx.fillRect(0, 0, cssW, cssH);

  const topLeft = worldToScreen(-WORLD_HALF, -WORLD_HALF);

  ctx.save();
  ctx.beginPath();
  ctx.rect(topLeft.sx, topLeft.sy, worldDrawSize, worldDrawSize);
  ctx.clip();

  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(mapSource, topLeft.sx, topLeft.sy, worldDrawSize, worldDrawSize);

  if (!hasPaperMap) {
    ctx.fillStyle = 'rgba(18, 25, 20, 0.38)';
    ctx.fillRect(topLeft.sx, topLeft.sy, worldDrawSize, worldDrawSize);
  }

  if (hasPaperMap) {
    ctx.strokeStyle = 'rgba(228, 220, 194, 0.11)';
    ctx.lineWidth = 1;
    for (let m = -WORLD_HALF + 400; m < WORLD_HALF; m += 400) {
      const vLine = worldToScreen(m, -WORLD_HALF);
      ctx.beginPath();
      ctx.moveTo(vLine.sx, topLeft.sy);
      ctx.lineTo(vLine.sx, topLeft.sy + worldDrawSize);
      ctx.stroke();

      const hLine = worldToScreen(-WORLD_HALF, m);
      ctx.beginPath();
      ctx.moveTo(topLeft.sx, hLine.sy);
      ctx.lineTo(topLeft.sx + worldDrawSize, hLine.sy);
      ctx.stroke();
    }
  }

  if (!fogOfWar || fogOfWar.isExploredAt(bp.bogCenterX, bp.bogCenterZ, 95)) {
    const bogPt = worldToScreen(bp.bogCenterX, bp.bogCenterZ);
    ctx.save();
    ctx.font = 'italic 600 12px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(8, 14, 14, 0.72)';
    const label = opts.bogLabel ?? 'Peat Bog';
    ctx.fillText(label, bogPt.sx + 1, bogPt.sy + 1);
    ctx.fillStyle = 'rgba(166, 208, 218, 0.85)';
    ctx.fillText(label, bogPt.sx, bogPt.sy);
    ctx.restore();
  }

  const placedLabels: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  const overlapsLabel = (x0: number, y0: number, x1: number, y1: number): boolean => {
    for (let i = 0; i < placedLabels.length; i++) {
      const b = placedLabels[i];
      if (x0 < b.x1 && x1 > b.x0 && y0 < b.y1 && y1 > b.y0) return true;
    }
    return false;
  };

  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (const v of bp.villages) {
    const revealed = !fogOfWar || fogOfWar.isExploredAt(v.x, v.z, 110);
    if (!revealed) continue;
    const vp = worldToScreen(v.x, v.z);
    const baseOffset = Math.max(10, v.clearingRadius * 0.45 * pxPerMeter);

    ctx.font = '600 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(v.name).width;
    const boxW = textW + 10;
    const boxH = 16;
    const candidateYs = [
      vp.sy - baseOffset,
      vp.sy + baseOffset + boxH,
      vp.sy - baseOffset - boxH - 3,
      vp.sy + baseOffset + boxH * 2 + 3,
    ];
    let labelY = candidateYs[0];
    for (const cy of candidateYs) {
      if (!overlapsLabel(vp.sx - boxW * 0.5 - 2, cy - boxH - 1, vp.sx + boxW * 0.5 + 2, cy + 3)) {
        labelY = cy;
        break;
      }
    }
    placedLabels.push({
      x0: vp.sx - boxW * 0.5 - 2,
      y0: labelY - boxH - 1,
      x1: vp.sx + boxW * 0.5 + 2,
      y1: labelY + 3,
    });

    ctx.fillStyle = 'rgba(10, 15, 11, 0.78)';
    ctx.fillRect(vp.sx - boxW * 0.5, labelY - 14, boxW, boxH);
    ctx.strokeStyle = v.abandoned
      ? 'rgba(182, 178, 162, 0.35)'
      : 'rgba(235, 200, 132, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(vp.sx - boxW * 0.5, labelY - 14, boxW, boxH);

    ctx.fillStyle = v.abandoned ? '#d4d0c2' : '#f4ddb0';
    ctx.fillText(v.name, vp.sx, labelY - 2);
  }

  for (const lk of bp.lakes) {
    const revealed = !fogOfWar || fogOfWar.isExploredAt(lk.x, lk.z, 100);
    if (!revealed) continue;
    const lp = worldToScreen(lk.x, lk.z);
    ctx.save();
    ctx.font = 'italic 600 11px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const lw = ctx.measureText(lk.name).width + 6;
    const ly = overlapsLabel(lp.sx - lw * 0.5, lp.sy - 8, lp.sx + lw * 0.5, lp.sy + 8)
      ? lp.sy + 14
      : lp.sy;
    placedLabels.push({ x0: lp.sx - lw * 0.5, y0: ly - 8, x1: lp.sx + lw * 0.5, y1: ly + 8 });
    ctx.fillStyle = 'rgba(8, 16, 20, 0.78)';
    ctx.fillText(lk.name, lp.sx + 1, ly + 1);
    ctx.fillStyle = '#9dd4e4';
    ctx.fillText(lk.name, lp.sx, ly);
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
    let labelY = ip.sy - 8;
    if (overlapsLabel(ip.sx - iw * 0.5, labelY - 11, ip.sx + iw * 0.5, labelY + 2)) {
      labelY = ip.sy + 14;
      if (overlapsLabel(ip.sx - iw * 0.5, labelY - 11, ip.sx + iw * 0.5, labelY + 2)) {
        continue;
      }
    }
    placedLabels.push({
      x0: ip.sx - iw * 0.5,
      y0: labelY - 11,
      x1: ip.sx + iw * 0.5,
      y1: labelY + 2,
    });
    ctx.fillStyle = 'rgba(10, 15, 11, 0.72)';
    ctx.fillText(shortName, ip.sx + 1, labelY + 1);
    ctx.fillStyle = '#c5d9bd';
    ctx.fillText(shortName, ip.sx, labelY);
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

  if (hasLivePos) {
    const pp = worldToScreen(opts.playerX, opts.playerZ);
    const headingAngle = -Math.PI * 0.5 - opts.playerYaw;

    const coneR = Math.max(26, 56 * pxPerMeter);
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
  ctx.strokeRect(topLeft.sx, topLeft.sy, worldDrawSize, worldDrawSize);

  const roseX = cssW - 34;
  const roseY = 36;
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

  const targetBarMeters = zoom >= 8.8 ? 50 : zoom >= 5.6 ? 100 : zoom >= 4 ? 200 : 400;
  const barPx = Math.round(targetBarMeters * pxPerMeter);
  const sbX = cssW - 22 - barPx;
  const sbY = cssH - 22;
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
