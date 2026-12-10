import { clamp, WORLD_SIZE } from '../terrainMath';
import type { WorldBlueprint } from '../worldBlueprint';
import type { MapPoint2D, MapVectorBounds, MapVectorGeometry } from './mapVectors';

function boundsOverlap(a: MapVectorBounds, b: MapVectorBounds, pad = 0): boolean {
  return (
    a.maxX >= b.minX - pad &&
    a.minX <= b.maxX + pad &&
    a.maxZ >= b.minZ - pad &&
    a.minZ <= b.maxZ + pad
  );
}

export function drawTopoWetSymbol(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  scale: number,
  variant: 'flooded' | 'bog'
): void {
  if (variant === 'flooded') {
    const hw = 4.6 * scale;
    const h = 3.8 * scale;
    ctx.strokeStyle = 'rgba(10, 26, 30, 0.55)';
    ctx.lineWidth = Math.max(1.2, 1.4 * scale);
    ctx.beginPath();
    ctx.moveTo(sx - hw, sy + 0.5);
    ctx.lineTo(sx + hw, sy + 0.5);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(164, 228, 244, 0.92)';
    ctx.lineWidth = Math.max(0.85, 1.05 * scale);
    ctx.beginPath();
    ctx.moveTo(sx - hw, sy);
    ctx.lineTo(sx + hw, sy);
    ctx.moveTo(sx - hw * 0.45, sy);
    ctx.lineTo(sx - hw * 0.65, sy - h * 0.85);
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, sy - h);
    ctx.moveTo(sx + hw * 0.45, sy);
    ctx.lineTo(sx + hw * 0.65, sy - h * 0.85);
    ctx.stroke();
    return;
  }

  const hw = 4.8 * scale;
  const dy = 1.6 * scale;
  ctx.strokeStyle = 'rgba(126, 198, 214, 0.62)';
  ctx.lineWidth = Math.max(0.75, 0.9 * scale);
  ctx.beginPath();
  ctx.moveTo(sx - hw, sy - dy);
  ctx.lineTo(sx + hw * 0.55, sy - dy);
  ctx.moveTo(sx - hw * 0.45, sy + dy);
  ctx.lineTo(sx + hw, sy + dy);
  ctx.stroke();
}

function strokePolyline(
  ctx: CanvasRenderingContext2D,
  points: readonly MapPoint2D[],
  project: (wx: number, wz: number) => { px: number; pz: number }
): void {
  if (points.length < 2) return;
  ctx.beginPath();
  for (let i = 0; i < points.length; i++) {
    const p = project(points[i].x, points[i].z);
    if (i === 0) ctx.moveTo(p.px, p.pz);
    else ctx.lineTo(p.px, p.pz);
  }
  ctx.stroke();
}

export interface DrawMapVectorsOptions {
  bp: WorldBlueprint;
  vectors: MapVectorGeometry;
  project: (wx: number, wz: number) => { px: number; pz: number };
  pxPerMeter: number;
  lineScale: number;
  viewBounds?: MapVectorBounds;
  showWetMarkers: boolean;
  wetSymbolScale: number;
}

export function drawMapVectors(
  ctx: CanvasRenderingContext2D,
  opts: DrawMapVectorsOptions
): void {
  const { bp, vectors, project, pxPerMeter, lineScale, viewBounds, showWetMarkers, wetSymbolScale } =
    opts;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (showWetMarkers) {
    for (let i = 0; i < vectors.wetMarkers.length; i++) {
      const m = vectors.wetMarkers[i];
      if (
        viewBounds &&
        (m.x < viewBounds.minX - 18 ||
          m.x > viewBounds.maxX + 18 ||
          m.z < viewBounds.minZ - 18 ||
          m.z > viewBounds.maxZ + 18)
      ) {
        continue;
      }
      const p = project(m.x, m.z);
      drawTopoWetSymbol(ctx, p.px, p.pz, wetSymbolScale, m.variant);
    }
  }

  ctx.strokeStyle = 'rgba(66, 152, 184, 0.88)';
  ctx.lineWidth = clamp(1.9 * lineScale, 1.1, 4.4);
  for (const stream of vectors.streams) {
    if (viewBounds && !boundsOverlap(stream, viewBounds, 12)) continue;
    strokePolyline(ctx, stream.points, project);
  }

  ctx.save();
  ctx.setLineDash([4.6 * lineScale, 3.8 * lineScale]);
  ctx.strokeStyle = '#8b6d47';
  ctx.lineWidth = clamp(1.9 * lineScale, 1.1, 3.6);
  for (const poly of vectors.roads) {
    if (poly.kind !== 'single_track') continue;
    if (viewBounds && !boundsOverlap(poly, viewBounds, 16)) continue;
    strokePolyline(ctx, poly.points, project);
  }
  ctx.restore();

  const forestPolys = vectors.roads.filter(
    (p) => p.kind === 'forest_track' && (!viewBounds || boundsOverlap(p, viewBounds, 16))
  );
  if (forestPolys.length > 0) {
    ctx.strokeStyle = 'rgba(44, 34, 22, 0.36)';
    ctx.lineWidth = clamp(4.6 * lineScale, 2.2, 8.2);
    for (const poly of forestPolys) strokePolyline(ctx, poly.points, project);
    ctx.strokeStyle = '#bfa274';
    ctx.lineWidth = clamp(3.0 * lineScale, 1.4, 5.4);
    for (const poly of forestPolys) strokePolyline(ctx, poly.points, project);
  }

  const gravelPolys = vectors.roads.filter(
    (p) => p.kind === 'gravel_road' && (!viewBounds || boundsOverlap(p, viewBounds, 20))
  );
  if (gravelPolys.length > 0) {
    ctx.strokeStyle = 'rgba(34, 28, 20, 0.5)';
    ctx.lineWidth = clamp(8.2 * lineScale, 3.4, 13.5);
    for (const poly of gravelPolys) strokePolyline(ctx, poly.points, project);
    ctx.strokeStyle = '#e2c892';
    ctx.lineWidth = clamp(5.8 * lineScale, 2.4, 9.6);
    for (const poly of gravelPolys) strokePolyline(ctx, poly.points, project);
  }

  ctx.save();
  ctx.setLineDash([4.2 * lineScale, 4.2 * lineScale]);
  ctx.strokeStyle = 'rgba(218, 198, 156, 0.86)';
  ctx.lineWidth = clamp(1.6 * lineScale, 1.0, 3.0);
  for (const bw of vectors.boardwalks) {
    if (viewBounds && !boundsOverlap(bw, viewBounds, 12)) continue;
    strokePolyline(ctx, bw.points, project);
  }
  ctx.restore();

  const minBuildingPx = Math.max(3.6, 2.8 * lineScale);
  for (const v of bp.villages) {
    if (
      viewBounds &&
      (v.x < viewBounds.minX - 180 ||
        v.x > viewBounds.maxX + 180 ||
        v.z < viewBounds.minZ - 180 ||
        v.z > viewBounds.maxZ + 180)
    ) {
      continue;
    }
    for (const bld of v.buildings) {
      const hx = v.x + bld.offsetX;
      const hz = v.z + bld.offsetZ;
      const bpPos = project(hx, hz);
      const clearR = bld.clearingRadius * pxPerMeter;
      ctx.fillStyle = 'rgba(182, 192, 130, 0.3)';
      ctx.beginPath();
      ctx.arc(bpPos.px, bpPos.pz, clearR, 0, Math.PI * 2);
      ctx.fill();

      const wPx = Math.max(minBuildingPx, bld.w * pxPerMeter);
      const dPx = Math.max(minBuildingPx * 0.82, bld.d * pxPerMeter);
      ctx.save();
      ctx.translate(bpPos.px, bpPos.pz);
      ctx.rotate(-bld.rotY);
      ctx.fillStyle =
        bld.decayState === 'ruins'
          ? '#979488'
          : bld.abandoned
            ? '#bcb6a6'
            : '#f0ca8a';
      ctx.strokeStyle = 'rgba(24, 22, 16, 0.88)';
      ctx.lineWidth = clamp(1.1 * lineScale, 0.8, 2.0);
      ctx.fillRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
      ctx.strokeRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
      ctx.restore();
    }
  }

  for (const isl of bp.swampIslands) {
    if (!isl.hut) continue;
    if (
      viewBounds &&
      (isl.x < viewBounds.minX - 40 ||
        isl.x > viewBounds.maxX + 40 ||
        isl.z < viewBounds.minZ - 40 ||
        isl.z > viewBounds.maxZ + 40)
    ) {
      continue;
    }
    const hp = project(isl.x, isl.z);
    const wPx = Math.max(minBuildingPx * 0.92, isl.hut.w * pxPerMeter);
    const dPx = Math.max(minBuildingPx * 0.78, isl.hut.d * pxPerMeter);
    ctx.save();
    ctx.translate(hp.px, hp.pz);
    ctx.rotate(-isl.hut.rotY);
    ctx.fillStyle = isl.hut.decayState === 'ruins' ? '#a5a092' : '#ddb078';
    ctx.strokeStyle = 'rgba(24, 22, 16, 0.8)';
    ctx.lineWidth = clamp(1.0 * lineScale, 0.8, 1.8);
    ctx.fillRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    ctx.strokeRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    ctx.restore();
  }

  for (const fh of bp.forestHuts) {
    if (
      viewBounds &&
      (fh.x < viewBounds.minX - 40 ||
        fh.x > viewBounds.maxX + 40 ||
        fh.z < viewBounds.minZ - 40 ||
        fh.z > viewBounds.maxZ + 40)
    ) {
      continue;
    }
    const fp = project(fh.x, fh.z);
    const wPx = Math.max(minBuildingPx * 0.88, fh.w * pxPerMeter);
    const dPx = Math.max(minBuildingPx * 0.74, fh.d * pxPerMeter);
    ctx.save();
    ctx.translate(fp.px, fp.pz);
    ctx.rotate(-fh.rotY);
    ctx.fillStyle = fh.decayState === 'ruins' ? '#928d82' : '#baa88c';
    ctx.strokeStyle = 'rgba(20, 18, 14, 0.85)';
    ctx.lineWidth = clamp(1.0 * lineScale, 0.8, 1.8);
    ctx.fillRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    ctx.strokeRect(-wPx * 0.5, -dPx * 0.5, wPx, dPx);
    ctx.restore();
  }

  ctx.restore();
  void WORLD_SIZE;
}
