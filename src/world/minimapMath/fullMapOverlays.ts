import type { FogOfWarMap } from './fogOfWar';
import type { FullMapCampfireMarker } from './types';

export function drawPinGlyph(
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

export function drawCampfireAndTentMarkers(
  ctx: CanvasRenderingContext2D,
  campfires: readonly FullMapCampfireMarker[] | undefined,
  tents: ReadonlyArray<{ x: number; z: number }> | undefined,
  fogOfWar: FogOfWarMap | undefined,
  worldToScreen: (wx: number, wz: number) => { sx: number; sy: number }
): void {
  if (campfires) {
    for (const cf of campfires) {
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

  if (tents) {
    for (const tent of tents) {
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
}

export function drawArcadeNorthRose(
  ctx: CanvasRenderingContext2D,
  roseX: number,
  roseY: number
): void {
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
}

export function drawMapScaleBar(
  ctx: CanvasRenderingContext2D,
  sbX: number,
  sbY: number,
  barPx: number,
  targetBarMeters: number
): void {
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
}
