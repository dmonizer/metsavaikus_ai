import type {
  BuildingPadBlueprint,
  UniformSpatialGrid,
  VillageBlueprint,
  WorldBlueprint,
} from '../worldBlueprint';
import { evalMainRoadX } from '../worldBlueprint';
import type { RoadKind } from '../roadStyles';
import { getGridCell, pointToSegmentDistance } from './blueprintGrid';

export interface RoadDistanceInfo {
  dist: number;
  isTrail: boolean;
  kind: RoadKind;
}

export function roadCenterX(z: number, bp: WorldBlueprint): number {
  return evalMainRoadX(z, bp);
}

export function distToRoadDetail(x: number, z: number, bp: WorldBlueprint): RoadDistanceInfo {
  const cell = getGridCell(bp.roadGrid, x, z);
  if (!cell || cell.length === 0) {
    return { dist: 999, isTrail: false, kind: 'gravel_road' };
  }

  let minGravel = 999;
  let minTrack = 999;
  let minSingle = 999;
  const segs = bp.roadSegments;

  for (let i = 0; i < cell.length; i++) {
    const seg = segs[cell[i]];
    if (seg.kind === 'gravel_road') {
      if (
        x < seg.minX - minGravel ||
        x > seg.maxX + minGravel ||
        z < seg.minZ - minGravel ||
        z > seg.maxZ + minGravel
      ) {
        continue;
      }
      const d = pointToSegmentDistance(x, z, seg.ax, seg.az, seg.bx, seg.bz);
      if (d < minGravel) minGravel = d;
    } else if (seg.kind === 'forest_track') {
      if (
        x < seg.minX - minTrack ||
        x > seg.maxX + minTrack ||
        z < seg.minZ - minTrack ||
        z > seg.maxZ + minTrack
      ) {
        continue;
      }
      const d = pointToSegmentDistance(x, z, seg.ax, seg.az, seg.bx, seg.bz);
      if (d < minTrack) minTrack = d;
    } else {
      if (
        x < seg.minX - minSingle ||
        x > seg.maxX + minSingle ||
        z < seg.minZ - minSingle ||
        z > seg.maxZ + minSingle
      ) {
        continue;
      }
      const d = pointToSegmentDistance(x, z, seg.ax, seg.az, seg.bx, seg.bz);
      if (d < minSingle) minSingle = d;
    }
  }

  if (minGravel <= 3.6 || (minGravel <= minTrack + 1.2 && minGravel <= minSingle + 2.0)) {
    return { dist: minGravel, isTrail: false, kind: 'gravel_road' };
  }
  if (minTrack <= 1.85 || minTrack <= minSingle + 0.7) {
    return { dist: minTrack, isTrail: true, kind: 'forest_track' };
  }
  if (minSingle < 999) {
    return { dist: minSingle, isTrail: true, kind: 'single_track' };
  }
  return { dist: 999, isTrail: false, kind: 'gravel_road' };
}

export function distToRoad(x: number, z: number, bp: WorldBlueprint): number {
  return distToRoadDetail(x, z, bp).dist;
}

export function getNearestBuildingPad(
  x: number,
  z: number,
  bp: WorldBlueprint
): { pad: BuildingPadBlueprint | null; dist: number } {
  const cell = getGridCell(bp.buildingPadGrid, x, z);
  if (!cell || cell.length === 0) {
    return { pad: null, dist: 999 };
  }
  let best: BuildingPadBlueprint | null = null;
  let bestDist = 999;
  const pads = bp.buildingPads;
  for (let i = 0; i < cell.length; i++) {
    const p = pads[cell[i]];
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return { pad: best, dist: bestDist };
}

export function getDistanceToNearestVillage(
  x: number,
  z: number,
  bp: WorldBlueprint
): { village: VillageBlueprint | null; dist: number; clearingRadius: number } {
  const cell = getGridCell(bp.buildingPadGrid, x, z);
  let bestV: VillageBlueprint | null = null;
  let bestDist = 999;
  let bestClearR = 0;

  if (cell && cell.length > 0) {
    const pads = bp.buildingPads;
    for (let i = 0; i < cell.length; i++) {
      const p = pads[cell[i]];
      if (p.villageIndex < 0) continue;
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < bestDist) {
        bestDist = d;
        bestV = bp.villages[p.villageIndex];
        bestClearR = p.clearingRadius;
      }
    }
  }

  if (bestV) {
    return { village: bestV, dist: bestDist, clearingRadius: bestClearR };
  }

  for (let i = 0; i < bp.villages.length; i++) {
    const v = bp.villages[i];
    const d = Math.hypot(x - v.x, z - v.z);
    if (d < bestDist) {
      bestDist = d;
      bestV = v;
      bestClearR = v.clearingRadius;
    }
  }
  return { village: bestV, dist: bestDist, clearingRadius: bestClearR };
}
