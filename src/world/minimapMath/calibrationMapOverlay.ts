import { findCalibrationStretch } from '../../game/navigationCalibration';
import { t } from '../../i18n/i18n';
import type { WorldBlueprint } from '../worldBlueprint';

export function drawCalibrationMapOverlay(
  ctx: CanvasRenderingContext2D,
  bp: WorldBlueprint,
  worldToScreen: (x: number, z: number) => { sx: number; sy: number }
): void {
  const stretch = findCalibrationStretch(bp);
  if (!stretch) return;
  const a = worldToScreen(stretch.startX, stretch.startZ);
  const b = worldToScreen(stretch.endX, stretch.endZ);
  ctx.save();
  ctx.strokeStyle = '#d5b14c';
  ctx.fillStyle = '#ffe4a0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(a.sx, a.sy);
  ctx.lineTo(b.sx, b.sy);
  ctx.stroke();
  ctx.font = '600 10px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.strokeStyle = '#18221b';
  ctx.lineWidth = 3;
  const label = t('pace.calibrationMap');
  ctx.strokeText(label, a.sx + 7, a.sy - 8);
  ctx.fillText(label, a.sx + 7, a.sy - 8);
  for (const point of [a, b]) {
    ctx.beginPath();
    ctx.arc(point.sx, point.sy, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
