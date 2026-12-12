import type { FullMapCourseOverlay } from './types';

type ScreenProjector = (wx: number, wz: number) => { sx: number; sy: number };

const MAGENTA_ACTIVE = 'rgba(224, 58, 158, 0.92)';
const MAGENTA_MUTED = 'rgba(224, 58, 158, 0.46)';
const CONTROL_RADIUS_PX = 11.5;

function drawStartTriangle(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  strokeStyle: string
): void {
  const r = 10.5;
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const ang = -Math.PI * 0.5 + (i * Math.PI * 2) / 3;
    const vx = sx + Math.cos(ang) * r;
    const vy = sy + Math.sin(ang) * r;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawControlCircle(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  label: string,
  isFinish: boolean,
  isActive: boolean,
  strokeStyle: string
): void {
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = isActive ? 2.2 : 1.5;
  ctx.beginPath();
  ctx.arc(sx, sy, CONTROL_RADIUS_PX, 0, Math.PI * 2);
  ctx.stroke();

  if (isFinish) {
    ctx.beginPath();
    ctx.arc(sx, sy, CONTROL_RADIUS_PX - 3.8, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = strokeStyle;
  ctx.beginPath();
  ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  const tw = ctx.measureText(label).width + 8;
  const bx = sx + 14;
  const by = sy - 14;
  ctx.fillStyle = 'rgba(14, 18, 15, 0.84)';
  ctx.fillRect(bx - 4, by - 7.5, tw, 15);
  ctx.fillStyle = isActive ? '#ffc8eb' : '#e0a2c7';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx, by);
  ctx.restore();
}

function drawTrimmedLegLine(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  strokeStyle: string,
  lineWidth: number,
  dashed = false
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < CONTROL_RADIUS_PX * 2 + 2) return;
  const ux = dx / dist;
  const uy = dy / dist;
  const trim = CONTROL_RADIUS_PX + 1;
  ctx.save();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = lineWidth;
  if (dashed) ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(ax + ux * trim, ay + uy * trim);
  ctx.lineTo(bx - ux * trim, by - uy * trim);
  ctx.stroke();
  ctx.restore();
}

export function drawCourseMapOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: FullMapCourseOverlay | null | undefined,
  worldToScreen: ScreenProjector
): void {
  if (!overlay) return;

  if (overlay.debrief) {
    const db = overlay.debrief;
    const sp = worldToScreen(db.startX, db.startZ);
    const tp = worldToScreen(db.targetX, db.targetZ);

    drawStartTriangle(ctx, sp.sx, sp.sy, MAGENTA_ACTIVE);
    drawTrimmedLegLine(ctx, sp.sx, sp.sy, tp.sx, tp.sy, 'rgba(232, 92, 168, 0.82)', 1.9, true);
    drawControlCircle(
      ctx,
      tp.sx,
      tp.sy,
      `${db.legIndex + 1} · #${db.targetCode}`,
      db.legIndex === overlay.legs.length - 1,
      true,
      MAGENTA_ACTIVE
    );

    if (db.breadcrumbs.length >= 2) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      ctx.strokeStyle = 'rgba(8, 14, 14, 0.78)';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      for (let i = 0; i < db.breadcrumbs.length; i++) {
        const pt = worldToScreen(db.breadcrumbs[i].x, db.breadcrumbs[i].z);
        if (i === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.stroke();

      ctx.strokeStyle = '#53e3ff';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.strokeStyle = '#ffb454';
      for (let i = 1; i < db.breadcrumbs.length; i++) {
        const a = db.breadcrumbs[i - 1];
        const b = db.breadcrumbs[i];
        if (Math.abs((b.strideVeerRad ?? 0) - (a.strideVeerRad ?? 0)) < 0.0001) continue;
        const from = worldToScreen(a.x, a.z);
        const to = worldToScreen(b.x, b.z);
        ctx.beginPath();
        ctx.moveTo(from.sx, from.sy);
        ctx.lineTo(to.sx, to.sy);
        ctx.stroke();
      }
      const last = db.breadcrumbs[db.breadcrumbs.length - 1];
      const lp = worldToScreen(last.x, last.z);
      ctx.fillStyle = '#fff4c8';
      ctx.strokeStyle = '#091112';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(lp.sx, lp.sy, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  if (overlay.difficulty === 'manual' || overlay.legs.length === 0) {
    return;
  }

  if (overlay.difficulty === 'easy_plus') {
    const leg = overlay.legs[overlay.activeLegIndex];
    if (!leg) return;
    const tp = worldToScreen(leg.targetX, leg.targetZ);
    if (!leg.unknownStart) {
      const sp = worldToScreen(leg.startX, leg.startZ);
      drawStartTriangle(ctx, sp.sx, sp.sy, MAGENTA_ACTIVE);
      drawTrimmedLegLine(ctx, sp.sx, sp.sy, tp.sx, tp.sy, MAGENTA_ACTIVE, 2.2);
    }
    drawControlCircle(
      ctx,
      tp.sx,
      tp.sy,
      `${leg.index + 1} · #${leg.targetCode}`,
      leg.index === overlay.legs.length - 1,
      true,
      MAGENTA_ACTIVE
    );
    return;
  }

  const activeLeg = overlay.legs[overlay.activeLegIndex];
  const leg0 = overlay.legs[0];
  if (leg0 && !activeLeg?.unknownStart) {
    const s0 = worldToScreen(leg0.startX, leg0.startZ);
    drawStartTriangle(
      ctx,
      s0.sx,
      s0.sy,
      overlay.activeLegIndex === 0 ? MAGENTA_ACTIVE : MAGENTA_MUTED
    );
  }

  for (let i = 0; i < overlay.legs.length; i++) {
    const leg = overlay.legs[i];
    const isActive = i === overlay.activeLegIndex;
    const color = isActive ? MAGENTA_ACTIVE : MAGENTA_MUTED;
    const tp = worldToScreen(leg.targetX, leg.targetZ);
    if (!leg.unknownStart) {
      const sp = worldToScreen(leg.startX, leg.startZ);
      drawTrimmedLegLine(ctx, sp.sx, sp.sy, tp.sx, tp.sy, color, isActive ? 2.2 : 1.45);
    }
    drawControlCircle(
      ctx,
      tp.sx,
      tp.sy,
      `${leg.index + 1} · #${leg.targetCode}`,
      i === overlay.legs.length - 1,
      isActive,
      color
    );
  }
}
