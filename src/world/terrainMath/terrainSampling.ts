import type { BuildingPadBlueprint, LakeBlueprint, WorldBlueprint } from '../worldBlueprint';
import {
  FOREST_TRACK_RUT_OFFSET,
  ROAD_HILLSIDE_GRAVEL_MAX_REACH,
  ROAD_HILLSIDE_TRACK_MAX_REACH,
  ROAD_STYLES,
  evaluateRoadHillsideCut,
  type RoadKind,
} from '../roadStyles';
import {
  evaluateBaseDryLandFromNoise,
  evaluateBogPoolMask,
  evaluateRawBogMask,
  fbm,
  smoothNoise,
  smoothstep,
  SWAMP_WATER_Y,
} from '../terrainRelief';
import { getGridCell } from './blueprintGrid';
import {
  applyBogShoreDropOff,
  getLakeSampleAt,
  getNearestSwampIsland,
  getStreamSampleAt,
} from './hydrography';
import { distToRoadDetail } from './roadQueries';

export interface TerrainSurfaceSample {
  y: number;
  swamp: number;
  islandMask: number;
}

function evaluatePreRoadTerrainFromNoise(
  x: number,
  z: number,
  nBase4: number,
  nDetail2: number,
  nBog: number,
  roadDist: number,
  roadKind: RoadKind,
  bp: WorldBlueprint
): { y: number; swamp: number; islandMask: number; rawBog: number; inLake: boolean; nearStream: boolean } {
  const rawBog = evaluateRawBogMask(x, z, bp.bogLobes, bp.bogBounds);
  let swamp = 0;
  let islandMask = 0;

  const hillIndices = getGridCell(bp.hillGrid, x, z) ?? undefined;
  let h = evaluateBaseDryLandFromNoise(x, z, nBase4, nDetail2, bp.hillMassifs, rawBog, hillIndices);

  if (rawBog > 0.001) {
    const isl = getNearestSwampIsland(x, z, bp);
    islandMask = isl.islandMask;
    swamp = rawBog * (1 - islandMask * 0.96);

    let bogH = SWAMP_WATER_Y + 0.25 + (nBog - 0.5) * 0.24 + nDetail2 * 0.09;

    const pool = evaluateBogPoolMask(x, z, bp.bogPools);
    if (pool.mask > 0.001 && islandMask < 0.25) {
      const poolWeight = pool.mask * (1 - smoothstep(0.05, 0.25, islandMask));
      const poolBedH = SWAMP_WATER_Y - 0.15 - pool.maxDepth * Math.pow(poolWeight, 0.85);
      const rimCarve = smoothstep(0.08, 0.58, poolWeight);
      bogH = bogH * (1 - rimCarve) + poolBedH * rimCarve;
    }

    const bogBlend = smoothstep(0.0, 0.68, swamp);
    h = h * (1 - bogBlend) + bogH * bogBlend;

    if (isl.island && islandMask > 0.001) {
      const islandCrownH =
        SWAMP_WATER_Y +
        0.55 +
        isl.island.peakHeight * Math.pow(islandMask, 0.78) +
        nDetail2 * 0.22;
      const targetIslandH =
        isl.island.hut && islandMask > 0.72
          ? SWAMP_WATER_Y + 0.55 + isl.island.peakHeight * 0.86
          : islandCrownH;
      const islBlend = smoothstep(0.02, 0.72, islandMask);
      h = h * (1 - islBlend) + Math.max(h, targetIslandH) * islBlend;
    }

    h = applyBogShoreDropOff(h, swamp, roadDist);
  }

  let lakeSampleAtPos: { lake: LakeBlueprint; normDist: number } | null = null;
  let inLake = false;
  if (rawBog < 0.08 && bp.lakes.length > 0) {
    lakeSampleAtPos = getLakeSampleAt(x, z, bp);
    if (lakeSampleAtPos) {
      const { lake, normDist } = lakeSampleAtPos;
      if (normDist < 1.15) inLake = true;
      if (normDist < 1.0) {
        const depthProfile = Math.pow(1 - normDist * normDist, 0.82);
        const bedH = lake.waterY - 0.08 - lake.maxDepth * depthProfile;
        const shoreBlend = smoothstep(1.0, 0.86, normDist);
        const rimBase = Math.max(h, lake.waterY + 0.38);
        h = rimBase * (1 - shoreBlend) + bedH * shoreBlend;
      } else if (normDist < 1.54) {
        const rimT = 1 - smoothstep(1.0, 1.54, normDist);
        const minShoreH = lake.waterY + 0.42 + (normDist - 1.0) * 0.55;
        if (h < minShoreH) {
          h = h + (minShoreH - h) * rimT;
        }
      }
    }
  }

  let nearStream = false;
  if (bp.streams.length > 0) {
    const st = getStreamSampleAt(x, z, bp);
    if (st) {
      const bankSpan = 3.8;
      const bankOuter = st.halfWidth + bankSpan;
      if (st.dist < bankOuter) {
        nearStream = true;
        const roadStyle = ROAD_STYLES[roadKind];
        const roadDeckHalf = roadStyle.culvertDeckHalf;
        const roadShoulderOuter = roadDeckHalf + 1.95;
        const culvertMask =
          roadDist < roadShoulderOuter ? 1 - smoothstep(roadDeckHalf, roadShoulderOuter, roadDist) : 0;
        const carveWeight = 1 - culvertMask;

        if (carveWeight > 0.005) {
          const nearTargetLake =
            lakeSampleAtPos !== null && lakeSampleAtPos.normDist < 1.22 && st.progress > 0.82;
          const mouthT = st.progress > 0.88 ? smoothstep(0.88, 1.0, st.progress) : 0;
          const channelCarveW = Math.max(st.halfWidth * 1.65, 1.05);
          if (st.dist <= channelCarveW) {
            const u = st.dist / Math.max(0.18, channelCarveW);
            const bedDip = st.depth + 0.14 + mouthT * 0.16;
            const channelBed = st.waterY - bedDip * (1 - u * u * 0.72);
            if (h > channelBed) {
              h = h + (channelBed - h) * carveWeight;
            } else if (!nearTargetLake && st.progress < 0.88 && rawBog < 0.18) {
              h = h + (channelBed - h) * (0.75 * carveWeight);
            }
          } else {
            const bankT = (st.dist - channelCarveW) / Math.max(0.5, bankOuter - channelCarveW);
            const smoothBank = bankT * bankT * (3 - 2 * bankT);
            const slopeFactor = smoothstep(0.018, 0.08, st.slope);
            const bankRise = 0.04 + slopeFactor * 0.14 + smoothBank * (0.48 + slopeFactor * 0.52);
            const bankTarget = st.waterY + bankRise;
            const blend = (1 - smoothBank) * (nearTargetLake ? 0.65 : 0.88) * carveWeight;
            if (h > bankTarget) {
              h = h + (bankTarget - h) * blend;
            }
            const minBankY = st.waterY + 0.07 + smoothBank * 0.18;
            if (!nearTargetLake && st.progress < 0.86 && rawBog < 0.16 && h < minBankY) {
              h = h + (minBankY - h) * (1 - smoothBank) * 0.82 * carveWeight;
            }
          }
        }

        if (culvertMask > 0.02 && st.dist < st.halfWidth + 2.4) {
          const alongRoadCover = 1 - smoothstep(st.halfWidth + 0.4, st.halfWidth + 2.4, st.dist);
          const minCoverY = st.waterY + roadStyle.culvertMinCover;
          if (h < minCoverY) {
            h = h + (minCoverY - h) * culvertMask * alongRoadCover;
          }
        }
      }
    }
  }

  const padCell = getGridCell(bp.buildingPadGrid, x, z);
  if (padCell && padCell.length > 0) {
    let bestPad: BuildingPadBlueprint | null = null;
    let bestPadDistSq = Infinity;
    const pads = bp.buildingPads;
    for (let i = 0; i < padCell.length; i++) {
      const p = pads[padCell[i]];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestPadDistSq) {
        bestPadDistSq = dSq;
        bestPad = p;
      }
    }
    if (bestPad) {
      const flatOuter = bestPad.clearingRadius + 10;
      if (bestPadDistSq < flatOuter * flatOuter) {
        const t = 1 - smoothstep(bestPad.clearingRadius * 0.48, flatOuter, Math.sqrt(bestPadDistSq));
        h = h * (1 - t) + bestPad.flattenHeight * t;
      }
    }
  }

  return { y: h, swamp, islandMask, rawBog, inLake, nearStream };
}

function samplePreRoadHeightAt(x: number, z: number, roadKind: RoadKind, bp: WorldBlueprint): number {
  const nBase4 = fbm(x * 0.008, z * 0.008, 4);
  const nDetail2 = fbm(x * 0.03, z * 0.03, 2);
  const nBog = smoothNoise(x * 0.09, z * 0.09);
  return evaluatePreRoadTerrainFromNoise(x, z, nBase4, nDetail2, nBog, 0, roadKind, bp).y;
}

function applyRoadHillsideCarving(
  x: number,
  z: number,
  baseH: number,
  roadCell: Int32Array,
  bp: WorldBlueprint
): number {
  let minDistG = ROAD_HILLSIDE_GRAVEL_MAX_REACH;
  let cxG = 0;
  let czG = 0;
  let cantG = 0;

  let minDistT = ROAD_HILLSIDE_TRACK_MAX_REACH;
  let cxT = 0;
  let czT = 0;
  let cantT = 0;

  const segs = bp.roadSegments;
  for (let i = 0; i < roadCell.length; i++) {
    const seg = segs[roadCell[i]];
    if (seg.kind === 'single_track') continue;
    const isGravel = seg.kind === 'gravel_road';
    const curMin = isGravel ? minDistG : minDistT;
    if (
      x < seg.minX - curMin ||
      x > seg.maxX + curMin ||
      z < seg.minZ - curMin ||
      z > seg.maxZ + curMin
    ) {
      continue;
    }
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const lenSq = dx * dx + dz * dz;
    let t = lenSq > 1e-6 ? ((x - seg.ax) * dx + (z - seg.az) * dz) / lenSq : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = seg.ax + dx * t;
    const cz = seg.az + dz * t;
    const d = Math.hypot(x - cx, z - cz);
    if (d >= curMin) continue;

    const segCant = (seg.aCant ?? 0) + ((seg.bCant ?? 0) - (seg.aCant ?? 0)) * t;
    if (isGravel) {
      minDistG = d;
      cxG = cx;
      czG = cz;
      cantG = segCant;
    } else {
      minDistT = d;
      cxT = cx;
      czT = cz;
      cantT = segCant;
    }
  }

  let wG = 0;
  let hG = baseH;
  if (minDistG < ROAD_HILLSIDE_GRAVEL_MAX_REACH) {
    const centerHG = samplePreRoadHeightAt(cxG, czG, 'gravel_road', bp);
    const localCantG = minDistG > 0.35 ? Math.abs(baseH - centerHG) / minDistG : 0;
    const effCantG = Math.max(cantG, localCantG);
    if (effCantG > 0.008) {
      const resG = evaluateRoadHillsideCut(baseH, centerHG, minDistG, effCantG, 'gravel_road');
      wG = resG.weight;
      hG = resG.height;
    }
  }

  let wT = 0;
  let hT = baseH;
  if (minDistT < ROAD_HILLSIDE_TRACK_MAX_REACH) {
    const centerHT = samplePreRoadHeightAt(cxT, czT, 'forest_track', bp);
    const localCantT = minDistT > 0.35 ? Math.abs(baseH - centerHT) / minDistT : 0;
    const effCantT = Math.max(cantT, localCantT);
    if (effCantT > 0.008) {
      const resT = evaluateRoadHillsideCut(baseH, centerHT, minDistT, effCantT, 'forest_track');
      wT = resT.weight;
      hT = resT.height;
    }
  }

  if (wG > 0 && wT > 0) {
    const gravelPriority = 1 - smoothstep(3.2, 6.2, minDistG);
    const trackBlend = wT * (1 - gravelPriority);
    const sum = wG + trackBlend;
    return sum > 1e-4 ? (hG * wG + hT * trackBlend) / sum : baseH;
  }
  if (wG > 0) return hG;
  if (wT > 0) return hT;
  return baseH;
}

export function evaluateTerrainFromNoise(
  x: number,
  z: number,
  nBase4: number,
  nDetail2: number,
  nBog: number,
  bp: WorldBlueprint
): TerrainSurfaceSample {
  let roadDist = 999;
  let roadKind: RoadKind = 'gravel_road';
  const roadCell = getGridCell(bp.roadGrid, x, z);
  if (roadCell && roadCell.length > 0) {
    const roadInfo = distToRoadDetail(x, z, bp);
    roadDist = roadInfo.dist;
    roadKind = roadInfo.kind;
  }

  const pre = evaluatePreRoadTerrainFromNoise(
    x,
    z,
    nBase4,
    nDetail2,
    nBog,
    roadDist,
    roadKind,
    bp
  );
  let h = pre.y;
  const { swamp, islandMask, rawBog, inLake, nearStream } = pre;

  if (roadCell && roadCell.length > 0 && !inLake && !nearStream && rawBog < 0.36) {
    const carvedH = applyRoadHillsideCarving(x, z, h, roadCell, bp);
    const bogFade = rawBog > 0.2 ? 1 - smoothstep(0.2, 0.36, rawBog) : 1;
    h = h + (carvedH - h) * bogFade;
  }

  if (roadKind === 'gravel_road' && roadDist < 8.5) {
    const tRoad = 1 - smoothstep(2.9, 8.5, roadDist);
    const minRoadY = SWAMP_WATER_Y + 0.78;
    if (h < minRoadY) {
      h = h * (1 - tRoad) + minRoadY * tRoad;
    }
    const crownProfile = 1 - smoothstep(0.0, 3.2, roadDist);
    h += crownProfile * 0.07;
    if (rawBog < 0.08 && h > SWAMP_WATER_Y + 0.95 && roadDist > 3.2 && roadDist < 5.7) {
      const ditchDelta = (roadDist - 4.45) / 1.15;
      const ditchMask = Math.max(0, 1 - ditchDelta * ditchDelta);
      h -= ditchMask * ditchMask * 0.085;
    }
  } else if (roadKind === 'forest_track' && roadDist < 1.65 && rawBog < 0.08 && h > SWAMP_WATER_Y + 0.45) {
    const rutDelta = Math.abs(roadDist - FOREST_TRACK_RUT_OFFSET);
    if (rutDelta < 0.36) {
      const rutMask = 1 - smoothstep(0.0, 0.36, rutDelta);
      h -= rutMask * 0.045;
    }
  }

  return { y: h, swamp, islandMask };
}

export function sampleTerrainSurface(
  x: number,
  z: number,
  bp: WorldBlueprint
): TerrainSurfaceSample {
  const nBase4 = fbm(x * 0.008, z * 0.008, 4);
  const nDetail2 = fbm(x * 0.03, z * 0.03, 2);
  const nBog = smoothNoise(x * 0.09, z * 0.09);
  return evaluateTerrainFromNoise(x, z, nBase4, nDetail2, nBog, bp);
}

export function getTerrainHeight(x: number, z: number, bp: WorldBlueprint): number {
  const nBase4 = fbm(x * 0.008, z * 0.008, 4);
  const nDetail2 = fbm(x * 0.03, z * 0.03, 2);
  const nBog = smoothNoise(x * 0.09, z * 0.09);
  return evaluateTerrainFromNoise(x, z, nBase4, nDetail2, nBog, bp).y;
}
