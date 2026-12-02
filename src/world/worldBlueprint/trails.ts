import {
  WORLD_HALF,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { makeRoadSegment, nearestPointOnSegments, randRange, subdivideCatmullRom } from './seededGeometry';
import { isInsideAnyLake, minDistToStreams } from './terrainSampling';
import type {
  LakeBlueprint,
  RoadKind,
  RoadSegmentBlueprint,
  StreamBlueprint,
  SwampIslandBlueprint,
  VillageBlueprint,
} from './types';

/**
 * Links a dry bog-edge trailhead to nearby bog islands (preferring large hut islands) via wooden boardwalks.
 */
export function generateBoardwalkLinks(
  bogCenterX: number,
  bogCenterZ: number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  swampIslands: readonly SwampIslandBlueprint[],
  roadSegments: RoadSegmentBlueprint[]
): Array<{ ax: number; az: number; bx: number; bz: number }> {
  const boardwalkLinks: Array<{ ax: number; az: number; bx: number; bz: number }> = [];
  if (swampIslands.length === 0) return boardwalkLinks;

  // Pick the bog island closest to any main gravel road to start the boardwalk
  let firstIsl = swampIslands[0];
  let bestRoadDist = Infinity;
  let bestRoadPt = { x: 0, z: 0 };

  for (const isl of swampIslands) {
    const np = nearestPointOnSegments(isl.x, isl.z, roadSegments, true);
    if (np.dist < bestRoadDist) {
      bestRoadDist = np.dist;
      firstIsl = isl;
      bestRoadPt = { x: np.x, z: np.z };
    }
  }

  // March from firstIsl toward the nearest main road until exiting the peat bog for the trailhead
  const dx = bestRoadPt.x - firstIsl.x;
  const dz = bestRoadPt.z - firstIsl.z;
  const totalD = Math.hypot(dx, dz) || 1;
  const ux = dx / totalD;
  const uz = dz / totalD;

  let trailheadX = firstIsl.x + ux * (firstIsl.radius + 32);
  let trailheadZ = firstIsl.z + uz * (firstIsl.radius + 32);
  for (let d = firstIsl.radius + 14; d <= Math.min(totalD, 260); d += 10) {
    const px = firstIsl.x + ux * d;
    const pz = firstIsl.z + uz * d;
    if (evaluateRawBogMask(px, pz, bogLobes, bogBounds) < 0.24) {
      trailheadX = px;
      trailheadZ = pz;
      break;
    }
  }

  const trailheadSpan = Math.hypot(trailheadX - bestRoadPt.x, trailheadZ - bestRoadPt.z);
  if (trailheadSpan >= 4 && trailheadSpan < 260) {
    const dirX = (trailheadX - bestRoadPt.x) / trailheadSpan;
    const dirZ = (trailheadZ - bestRoadPt.z) / trailheadSpan;
    const perpX = -dirZ;
    const perpZ = dirX;
    const wobble = Math.min(7, trailheadSpan * 0.08);
    const anchors =
      trailheadSpan > 34
        ? [
            { x: bestRoadPt.x, z: bestRoadPt.z },
            {
              x: bestRoadPt.x + dirX * trailheadSpan * 0.33 + perpX * wobble,
              z: bestRoadPt.z + dirZ * trailheadSpan * 0.33 + perpZ * wobble,
            },
            {
              x: bestRoadPt.x + dirX * trailheadSpan * 0.67 - perpX * wobble * 0.8,
              z: bestRoadPt.z + dirZ * trailheadSpan * 0.67 - perpZ * wobble * 0.8,
            },
            { x: trailheadX, z: trailheadZ },
          ]
        : [
            { x: bestRoadPt.x, z: bestRoadPt.z },
            {
              x: (bestRoadPt.x + trailheadX) * 0.5 + perpX * wobble * 0.5,
              z: (bestRoadPt.z + trailheadZ) * 0.5 + perpZ * wobble * 0.5,
            },
            { x: trailheadX, z: trailheadZ },
          ];
    const smooth = subdivideCatmullRom(anchors, 4);
    for (let i = 0; i < smooth.length - 1; i++) {
      const a = smooth[i];
      const b = smooth[i + 1];
      if (evaluateRawBogMask((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, bogLobes, bogBounds) > 0.28) continue;
      roadSegments.push(makeRoadSegment(a.x, a.z, b.x, b.z, 'single_track'));
    }
  }

  // Boardwalk from trailhead to first island, then chain 2-3 nearby islands (prioritizing hut islands)
  boardwalkLinks.push({
    ax: trailheadX,
    az: trailheadZ,
    bx: firstIsl.x,
    bz: firstIsl.z,
  });

  const visited = new Set<string>([firstIsl.id]);
  let current = firstIsl;
  for (let step = 0; step < 3; step++) {
    let bestNext: SwampIslandBlueprint | null = null;
    let bestScore = Infinity;
    for (const cand of swampIslands) {
      if (visited.has(cand.id)) continue;
      const d = Math.hypot(cand.x - current.x, cand.z - current.z);
      if (d > 220) continue;
      // Gently favor larger hut islands so boardwalk leads somewhere atmospheric
      const score = d - (cand.hut ? 45 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestNext = cand;
      }
    }
    if (!bestNext) break;
    visited.add(bestNext.id);
    boardwalkLinks.push({
      ax: current.x,
      az: current.z,
      bx: bestNext.x,
      bz: bestNext.z,
    });
    current = bestNext;
  }

  // Suppress unused variable warning while keeping signature clean
  void bogCenterX;
  void bogCenterZ;

  return boardwalkLinks;
}

export function generateWoodlandTracksAndFootpaths(
  seed: number,
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  streams: readonly StreamBlueprint[],
  villages: readonly VillageBlueprint[],
  roadSegments: RoadSegmentBlueprint[]
): void {
  const housePositions: Array<{ x: number; z: number }> = [];
  for (const v of villages) {
    for (const b of v.buildings) {
      housePositions.push({ x: v.x + b.offsetX, z: v.z + b.offsetZ });
    }
  }

  const isDryTrackPoint = (x: number, z: number, minHouseDist: number): boolean => {
    if (Math.abs(x) > WORLD_HALF - 58 || Math.abs(z) > WORLD_HALF - 58) return false;
    if (seed === 2026 && Math.hypot(x + 100, z + 100) < 34) return false;
    if (evaluateRawBogMask(x, z, bogLobes, bogBounds) > 0.14) return false;
    if (isInsideAnyLake(x, z, lakes, 10)) return false;
    if (minDistToStreams(x, z, streams) < 7.5) return false;
    for (let i = 0; i < housePositions.length; i++) {
      if (Math.hypot(x - housePositions[i].x, z - housePositions[i].z) < minHouseDist) return false;
    }
    return true;
  };

  const trySpawnBranch = (
    sourcePool: readonly RoadSegmentBlueprint[],
    kind: RoadKind,
    minLength: number,
    maxLength: number,
    anchorCount: number,
    maxTurnRad: number,
    minHouseDist: number
  ): boolean => {
    if (sourcePool.length === 0) return false;
    for (let attempt = 0; attempt < 36; attempt++) {
      const seg = sourcePool[Math.floor(rng() * sourcePool.length)];
      const t = randRange(rng, 0.2, 0.8);
      const startX = seg.ax + (seg.bx - seg.ax) * t;
      const startZ = seg.az + (seg.bz - seg.az) * t;
      if (evaluateRawBogMask(startX, startZ, bogLobes, bogBounds) > 0.1) continue;

      const segDx = seg.bx - seg.ax;
      const segDz = seg.bz - seg.az;
      const baseAngle = Math.atan2(segDz, segDx);
      const side = rng() < 0.5 ? 1 : -1;
      let heading = baseAngle + side * randRange(rng, Math.PI * 0.34, Math.PI * 0.66);

      const totalLength = randRange(rng, minLength, maxLength);
      const stepLength = totalLength / anchorCount;
      const anchors: Array<{ x: number; z: number }> = [{ x: startX, z: startZ }];
      let curX = startX;
      let curZ = startZ;
      let valid = true;

      for (let s = 0; s < anchorCount; s++) {
        heading += randRange(rng, -maxTurnRad, maxTurnRad);
        const nextX = curX + Math.cos(heading) * stepLength;
        const nextZ = curZ + Math.sin(heading) * stepLength;
        const midX = (curX + nextX) * 0.5;
        const midZ = (curZ + nextZ) * 0.5;
        if (!isDryTrackPoint(nextX, nextZ, minHouseDist) || !isDryTrackPoint(midX, midZ, minHouseDist)) {
          valid = false;
          break;
        }
        anchors.push({ x: nextX, z: nextZ });
        curX = nextX;
        curZ = nextZ;
      }

      if (!valid) continue;

      const smooth = subdivideCatmullRom(anchors, kind === 'single_track' ? 4 : 3);
      let pathClear = true;
      for (let i = 1; i < smooth.length; i++) {
        const pt = smooth[i];
        if (!isDryTrackPoint(pt.x, pt.z, minHouseDist * 0.82)) {
          pathClear = false;
          break;
        }
      }
      if (!pathClear) continue;

      for (let i = 0; i < smooth.length - 1; i++) {
        roadSegments.push(makeRoadSegment(smooth[i].x, smooth[i].z, smooth[i + 1].x, smooth[i + 1].z, kind));
      }
      return true;
    }
    return false;
  };

  const gravelPool = roadSegments.filter((s) => s.kind === 'gravel_road');
  const targetForestTracks = 2;
  for (let i = 0; i < targetForestTracks; i++) {
    trySpawnBranch(gravelPool, 'forest_track', 85, 165, 4, 0.38, 22);
  }

  const singleSourcePool = roadSegments.filter((s) => s.kind !== 'single_track');
  const targetSingleTracks = 3;
  for (let i = 0; i < targetSingleTracks; i++) {
    trySpawnBranch(singleSourcePool, 'single_track', 60, 130, 5, 0.62, 18);
  }
}
