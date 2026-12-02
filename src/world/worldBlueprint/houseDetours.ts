import {
  clampWorld,
  distToSegment2D,
  makeRoadSegment,
  nearestPointOnSegments,
  subdivideCatmullRom,
} from './seededGeometry';
import type { RoadSegmentBlueprint } from './types';

export interface HouseObstacle {
  x: number;
  z: number;
  w: number;
  d: number;
  rotY: number;
}

export function relocateHouseOffRoad(
  house: HouseObstacle,
  roadSegments: readonly RoadSegmentBlueprint[]
): HouseObstacle & { moved: boolean } {
  const gravelOnly = roadSegments.filter((s) => s.kind === 'gravel_road');
  const nearest = nearestPointOnSegments(house.x, house.z, gravelOnly, true);
  const minClear = Math.hypot(house.w * 0.5, house.d * 0.5) + 5.8;
  if (nearest.dist >= minClear || !Number.isFinite(nearest.dist)) {
    return { ...house, moved: false };
  }
  let dx = house.x - nearest.x;
  let dz = house.z - nearest.z;
  let len = Math.hypot(dx, dz);
  if (len < 1e-3) {
    dx = Math.cos(house.rotY);
    dz = -Math.sin(house.rotY);
    len = Math.hypot(dx, dz) || 1;
  }
  const targetDist = minClear + 3.5;
  const nx = clampWorld(nearest.x + (dx / len) * targetDist, 65);
  const nz = clampWorld(nearest.z + (dz / len) * targetDist, 65);
  const facingRotY = Math.atan2(nearest.x - nx, nearest.z - nz);
  return {
    ...house,
    x: nx,
    z: nz,
    rotY: facingRotY,
    moved: true,
  };
}

export function detourTracksAroundHouses(
  roadSegments: RoadSegmentBlueprint[],
  houses: readonly HouseObstacle[]
): RoadSegmentBlueprint[] {
  if (houses.length === 0 || roadSegments.length === 0) return roadSegments;

  let current = roadSegments;
  for (const house of houses) {
    const houseRadius = Math.hypot(house.w * 0.5, house.d * 0.5);
    const fwdX = Math.sin(house.rotY);
    const fwdZ = Math.cos(house.rotY);
    const rightX = Math.cos(house.rotY);
    const rightZ = -Math.sin(house.rotY);

    const next: RoadSegmentBlueprint[] = [];
    let i = 0;
    while (i < current.length) {
      const seg = current[i];
      if (seg.kind === 'gravel_road') {
        next.push(seg);
        i++;
        continue;
      }

      const clearR = houseRadius + (seg.kind === 'forest_track' ? 3.2 : 1.9);
      if (distToSegment2D(house.x, house.z, seg.ax, seg.az, seg.bx, seg.bz) >= clearR) {
        next.push(seg);
        i++;
        continue;
      }

      const kind = seg.kind;
      let j = i;
      while (j + 1 < current.length) {
        const cur = current[j];
        const nxt = current[j + 1];
        if (nxt.kind !== kind) break;
        if (Math.hypot(cur.bx - nxt.ax, cur.bz - nxt.az) > 0.25) break;
        if (distToSegment2D(house.x, house.z, nxt.ax, nxt.az, nxt.bx, nxt.bz) >= clearR) break;
        j++;
      }

      const startPt = { x: current[i].ax, z: current[i].az };
      const endPt = { x: current[j].bx, z: current[j].bz };
      const startInside = Math.hypot(startPt.x - house.x, startPt.z - house.z) < clearR;
      const endInside = Math.hypot(endPt.x - house.x, endPt.z - house.z) < clearR;

      const frontPassDist = Math.max(clearR + 0.8, house.d * 0.5 + (kind === 'forest_track' ? 6.5 : 4.8));
      const sidePassDist = Math.max(clearR + 0.8, house.w * 0.5 + (kind === 'forest_track' ? 6.0 : 4.4));
      const frontPt = {
        x: house.x + fwdX * frontPassDist,
        z: house.z + fwdZ * frontPassDist,
      };

      const pushDetour = (anchors: Array<{ x: number; z: number }>) => {
        if (anchors.length < 2) return;
        const smooth = subdivideCatmullRom(anchors, 3);
        for (let k = 0; k < smooth.length - 1; k++) {
          const a = smooth[k];
          const b = smooth[k + 1];
          if (Math.hypot(b.x - a.x, b.z - a.z) < 0.25) continue;
          next.push(makeRoadSegment(a.x, a.z, b.x, b.z, kind));
        }
      };

      const sideWaypointFor = (pt: { x: number; z: number }) => {
        const dx = pt.x - house.x;
        const dz = pt.z - house.z;
        const sideSign = dx * rightX + dz * rightZ >= 0 ? 1 : -1;
        return {
          x: house.x + rightX * sidePassDist * sideSign + fwdX * (house.d * 0.3),
          z: house.z + rightZ * sidePassDist * sideSign + fwdZ * (house.d * 0.3),
        };
      };

      if (startInside && endInside) {
        i = j + 1;
        continue;
      }

      if (startInside) {
        const endDot = (endPt.x - house.x) * fwdX + (endPt.z - house.z) * fwdZ;
        const anchors = endDot < 0 ? [frontPt, sideWaypointFor(endPt), endPt] : [frontPt, endPt];
        pushDetour(anchors);
      } else if (endInside) {
        const startDot = (startPt.x - house.x) * fwdX + (startPt.z - house.z) * fwdZ;
        const anchors = startDot < 0 ? [startPt, sideWaypointFor(startPt), frontPt] : [startPt, frontPt];
        pushDetour(anchors);
      } else {
        const startDot = (startPt.x - house.x) * fwdX + (startPt.z - house.z) * fwdZ;
        const endDot = (endPt.x - house.x) * fwdX + (endPt.z - house.z) * fwdZ;
        const anchors: Array<{ x: number; z: number }> = [startPt];
        if (startDot < house.d * 0.15) anchors.push(sideWaypointFor(startPt));
        anchors.push(frontPt);
        if (endDot < house.d * 0.15) anchors.push(sideWaypointFor(endPt));
        anchors.push(endPt);
        pushDetour(anchors);
      }

      i = j + 1;
    }
    current = next;
  }

  return current;
}
