import { createSeededRandom } from '../world/seededRandom';
import {
  clamp,
  distToRoad,
  getBiomeInfo,
  getNearestBuildingPad,
  getNearestWaterFeatureDistances,
  getSwampFactor,
  getTerrainHeight,
  getWaterSurfaceAt,
  isDryLandForPlanting,
  SWAMP_WATER_Y,
  WORLD_HALF,
} from '../world/terrainMath';
import type { WorldBlueprint } from '../world/worldBlueprint';
import { ESTONIAN_DECLINATION_DEG, gridBearingToMagnetic, normalizeDegrees } from './compassInstrument';
import {
  computeTrueBearingDeg,
  computeYawFacingTarget,
  formatWorldGridRef,
  type CourseControlDecoy,
  type CourseFeatureHintKind,
  type CourseLegId,
  type OrienteeringLeg,
  type ResectionLandmarkRef,
} from './navigationCourse';
import { normalizeCourseConfig, type NavigationCourseConfig } from './navigationCourseConfig';

const COURSE_BOUND_MARGIN_M = 160;

interface Point2D {
  x: number;
  z: number;
}

interface ScoredCandidate extends Point2D {
  score: number;
  featureLabel: string;
}

const LEG_THEMES: ReadonlyArray<{
  id: Exclude<CourseLegId, 'lost_resection'>;
  featureKind: CourseFeatureHintKind;
  recommendedWeather: OrienteeringLeg['recommendedWeather'];
}> = [
  { id: 'orient_read', featureKind: 'trail_junction', recommendedWeather: 'clear' },
  { id: 'red_in_shed', featureKind: 'shoreline', recommendedWeather: 'clear' },
  { id: 'pace_handrail', featureKind: 'spruce_woods', recommendedWeather: 'clear' },
  { id: 'box_the_bog', featureKind: 'bog_margin', recommendedWeather: 'mist' },
];

function isWithinCourseBounds(x: number, z: number): boolean {
  const limit = WORLD_HALF - COURSE_BOUND_MARGIN_M;
  return x >= -limit && x <= limit && z >= -limit && z <= limit;
}

function isDryValidSite(x: number, z: number, bp: WorldBlueprint, maxSlopeDeg = 24): boolean {
  if (!isWithinCourseBounds(x, z)) return false;
  const y = getTerrainHeight(x, z, bp);
  if (y <= SWAMP_WATER_Y + 0.18) return false;
  const water = getWaterSurfaceAt(x, z, bp, y);
  if (water.hasWater || water.depth > 0.01) return false;
  if (!isDryLandForPlanting(x, z, 0.22, 1.8, bp)) return false;
  const pad = getNearestBuildingPad(x, z, bp);
  if (pad.pad && pad.dist < 8.5) return false;

  const yN = getTerrainHeight(x, z - 2, bp);
  const yS = getTerrainHeight(x, z + 2, bp);
  const yE = getTerrainHeight(x + 2, z, bp);
  const yW = getTerrainHeight(x - 2, z, bp);
  const slope = Math.hypot((yE - yW) / 4, (yS - yN) / 4);
  const slopeDeg = (Math.atan(slope) * 180) / Math.PI;
  return slopeDeg <= maxSlopeDeg;
}

function isFarEnoughFromExisting(
  cx: number,
  cz: number,
  existing: readonly Point2D[],
  minSepM: number
): boolean {
  for (let i = 0; i < existing.length; i++) {
    if (Math.hypot(cx - existing[i].x, cz - existing[i].z) < minSepM) {
      return false;
    }
  }
  return true;
}

function sampleDryFallbackWithinMax(
  originX: number,
  originZ: number,
  minDist: number,
  maxDist: number,
  existing: readonly Point2D[],
  minSepM: number,
  rand: () => number,
  bp: WorldBlueprint
): Point2D {
  const baseAngle = rand() * Math.PI * 2;
  const safeMin = Math.max(12, Math.min(minDist, maxDist - 4));
  for (let pass = 0; pass < 4; pass++) {
    const rScale = pass === 0 ? 0.85 : pass === 1 ? 0.6 : pass === 2 ? 0.96 : 0.4;
    for (let i = 0; i < 48; i++) {
      const ang = baseAngle + (i / 48) * Math.PI * 2;
      const dist = clamp(safeMin + (maxDist - safeMin) * rScale, safeMin, maxDist - 0.5);
      const cx = originX + Math.sin(ang) * dist;
      const cz = originZ - Math.cos(ang) * dist;
      if (isDryValidSite(cx, cz, bp) && (pass >= 3 || isFarEnoughFromExisting(cx, cz, existing, minSepM))) {
        return { x: Math.round(cx * 10) / 10, z: Math.round(cz * 10) / 10 };
      }
    }
  }
  const fallbackDist = clamp(safeMin, 12, maxDist - 1);
  return {
    x: clamp(
      Math.round((originX + fallbackDist) * 10) / 10,
      -WORLD_HALF + COURSE_BOUND_MARGIN_M,
      WORLD_HALF - COURSE_BOUND_MARGIN_M
    ),
    z: clamp(Math.round(originZ * 10) / 10, -WORLD_HALF + COURSE_BOUND_MARGIN_M, WORLD_HALF - COURSE_BOUND_MARGIN_M),
  };
}

function pickBestCandidate(
  originX: number,
  originZ: number,
  minDistM: number,
  maxDistM: number,
  targetDistM: number,
  existing: readonly Point2D[],
  minSepM: number,
  scoreFn: (cx: number, cz: number, dist: number) => ScoredCandidate | null,
  rand: () => number,
  bp: WorldBlueprint
): ScoredCandidate {
  let best: ScoredCandidate | null = null;
  const phase = rand() * Math.PI * 2;
  const radiiSteps = 5;
  const angleSteps = 32;
  const lo = clamp(minDistM, 12, maxDistM - 1);
  const hi = Math.max(lo + 1, maxDistM - 0.5);

  for (let ri = 0; ri < radiiSteps; ri++) {
    const tR = ri / (radiiSteps - 1);
    const radius = lo + tR * (hi - lo);
    for (let ai = 0; ai < angleSteps; ai++) {
      const ang = phase + (ai / angleSteps) * Math.PI * 2 + (rand() - 0.5) * 0.08;
      const cx = Math.round((originX + Math.sin(ang) * radius) * 10) / 10;
      const cz = Math.round((originZ - Math.cos(ang) * radius) * 10) / 10;
      const actualDist = Math.hypot(cx - originX, cz - originZ);
      if (actualDist > maxDistM || actualDist < lo * 0.85) continue;
      if (!isDryValidSite(cx, cz, bp)) continue;
      if (!isFarEnoughFromExisting(cx, cz, existing, minSepM)) continue;
      const candidate = scoreFn(cx, cz, actualDist);
      if (!candidate) continue;
      const distBias = -Math.abs(actualDist - targetDistM) * (40 / Math.max(40, maxDistM));
      const adjustedScore = candidate.score + distBias;
      if (!best || adjustedScore > best.score) {
        best = { ...candidate, x: cx, z: cz, score: adjustedScore };
      }
    }
  }

  if (best) return best;

  const fallback = sampleDryFallbackWithinMax(
    originX,
    originZ,
    minDistM,
    maxDistM,
    existing,
    minSepM,
    rand,
    bp
  );
  return {
    ...fallback,
    score: 0,
    featureLabel: getBiomeInfo(fallback.x, fallback.z, bp).label,
  };
}

function scoreCandidateForTheme(
  themeId: Exclude<CourseLegId, 'lost_resection'>,
  cx: number,
  cz: number,
  bp: WorldBlueprint
): ScoredCandidate {
  const roadD = distToRoad(cx, cz, bp);
  const waterD = getNearestWaterFeatureDistances(cx, cz, bp);
  const swamp = getSwampFactor(cx, cz, bp);
  const biome = getBiomeInfo(cx, cz, bp);

  if (themeId === 'orient_read') {
    const roadScore = Math.max(0, 25 - Math.abs(roadD - 18));
    const waterScore = Math.max(0, 12 - Math.abs(waterD.waterM - 45) * 0.25);
    return {
      x: cx,
      z: cz,
      score: roadScore + waterScore,
      featureLabel: roadD < 28 ? 'Road shoulder clearing' : biome.label,
    };
  }
  if (themeId === 'red_in_shed') {
    const lakeBias = waterD.lakeM < 95 ? 42 - Math.abs(waterD.lakeM - 22) : 8;
    const elevationBonus = (getTerrainHeight(cx, cz, bp) - SWAMP_WATER_Y) * 1.4;
    return {
      x: cx,
      z: cz,
      score: lakeBias + elevationBonus - swamp * 30,
      featureLabel: waterD.lakeM < 75 ? 'Lake shoreline bank' : biome.label,
    };
  }
  if (themeId === 'pace_handrail') {
    const streamHandrail = waterD.streamM < 85 ? 36 - Math.abs(waterD.streamM - 16) : 6;
    const forestBonus = biome.id === 'thicket' || biome.id === 'forest' ? 18 : 6;
    return {
      x: cx,
      z: cz,
      score: streamHandrail + forestBonus,
      featureLabel: waterD.streamM < 65 ? 'Stream bend handrail' : biome.label,
    };
  }

  const marginScore = swamp > 0.02 && swamp < 0.25 ? 40 : waterD.bogPoolM < 110 ? 28 : 8;
  return {
    x: cx,
    z: cz,
    score: marginScore,
    featureLabel: swamp > 0.02 || waterD.bogPoolM < 110 ? 'Bog margin knoll' : biome.label,
  };
}

function placePlausibleDecoy(
  startX: number,
  startZ: number,
  targetX: number,
  targetZ: number,
  code: string,
  featureKind: CourseFeatureHintKind,
  maxLegDistanceM: number,
  existing: readonly Point2D[],
  rand: () => number,
  bp: WorldBlueprint
): CourseControlDecoy | null {
  const dx = targetX - startX;
  const dz = targetZ - startZ;
  const len = Math.max(1, Math.hypot(dx, dz));
  const fwdX = dx / len;
  const fwdZ = dz / len;
  const rightX = -fwdZ;
  const rightZ = fwdX;
  const sideSign = rand() > 0.5 ? 1 : -1;
  const latBase = clamp(maxLegDistanceM * 0.24, 34, 88);

  for (let attempt = 0; attempt < 24; attempt++) {
    const alongOffset = -latBase * 0.65 + (attempt % 6) * (latBase * 0.24);
    const latOffset = (latBase + Math.floor(attempt / 6) * 14) * (attempt % 2 === 0 ? sideSign : -sideSign);
    const cx = Math.round((targetX + fwdX * alongOffset + rightX * latOffset) * 10) / 10;
    const cz = Math.round((targetZ + fwdZ * alongOffset + rightZ * latOffset) * 10) / 10;
    if (Math.hypot(cx - targetX, cz - targetZ) < 34) continue;
    if (!isFarEnoughFromExisting(cx, cz, existing, 30)) continue;
    if (!isDryValidSite(cx, cz, bp)) continue;
    return { code, x: cx, z: cz, featureKind };
  }
  return null;
}

function selectResectionLandmarks(
  startX: number,
  startZ: number,
  bp: WorldBlueprint
): ResectionLandmarkRef[] {
  const pool: Array<{ name: string; kind: 'village' | 'lake' | 'forest_hut'; x: number; z: number }> = [];
  for (const v of bp.villages) {
    pool.push({ name: v.estonianLabel || v.name, kind: 'village', x: v.x, z: v.z });
  }
  for (const lk of bp.lakes) {
    pool.push({ name: lk.name, kind: 'lake', x: lk.x, z: lk.z });
  }
  for (const hut of bp.forestHuts) {
    pool.push({ name: hut.name, kind: 'forest_hut', x: hut.x, z: hut.z });
  }

  const ranked = pool
    .map((item) => ({
      ...item,
      distanceM: Math.round(Math.hypot(item.x - startX, item.z - startZ)),
      trueBearingFromStartDeg: Math.round(computeTrueBearingDeg(startX, startZ, item.x, item.z)),
    }))
    .filter((item) => item.distanceM >= 160 && item.distanceM <= 1600)
    .sort((a, b) => a.distanceM - b.distanceM);

  const chosen: ResectionLandmarkRef[] = [];
  for (const candidate of ranked) {
    if (chosen.length === 0) {
      chosen.push({
        name: candidate.name,
        kind: candidate.kind,
        x: candidate.x,
        z: candidate.z,
        trueBearingFromStartDeg: candidate.trueBearingFromStartDeg,
        magneticBearingFromStartDeg: Math.round(
          gridBearingToMagnetic(candidate.trueBearingFromStartDeg, ESTONIAN_DECLINATION_DEG)
        ),
        distanceM: candidate.distanceM,
      });
      continue;
    }
    const firstDeg = chosen[0].trueBearingFromStartDeg;
    const rawDiff = Math.abs(normalizeDegrees(candidate.trueBearingFromStartDeg - firstDeg));
    const sepDeg = Math.min(rawDiff, 360 - rawDiff);
    if (sepDeg >= 34 && sepDeg <= 148) {
      chosen.push({
        name: candidate.name,
        kind: candidate.kind,
        x: candidate.x,
        z: candidate.z,
        trueBearingFromStartDeg: candidate.trueBearingFromStartDeg,
        magneticBearingFromStartDeg: Math.round(
          gridBearingToMagnetic(candidate.trueBearingFromStartDeg, ESTONIAN_DECLINATION_DEG)
        ),
        distanceM: candidate.distanceM,
      });
      break;
    }
  }

  return chosen;
}

function buildLegRecord(params: {
  index: number;
  id: OrienteeringLeg['id'];
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  targetCode: string;
  featureKind: CourseFeatureHintKind;
  featureLabel: string;
  unknownStart: boolean;
  recommendedWeather: OrienteeringLeg['recommendedWeather'];
  decoy: CourseControlDecoy | null;
  resectionLandmarks: ResectionLandmarkRef[];
}): OrienteeringLeg {
  const trueBearingDeg = Math.round(
    computeTrueBearingDeg(params.startX, params.startZ, params.targetX, params.targetZ)
  );
  const magneticBearingDeg = Math.round(
    gridBearingToMagnetic(trueBearingDeg, ESTONIAN_DECLINATION_DEG)
  );
  const distanceM = Math.round(Math.hypot(params.targetX - params.startX, params.targetZ - params.startZ));
  const startYaw = computeYawFacingTarget(params.startX, params.startZ, params.targetX, params.targetZ);
  return {
    index: params.index,
    id: params.id,
    startX: params.startX,
    startZ: params.startZ,
    startYaw,
    targetX: params.targetX,
    targetZ: params.targetZ,
    targetCode: params.targetCode,
    targetGridRef: formatWorldGridRef(params.targetX, params.targetZ),
    featureKind: params.featureKind,
    featureLabel: params.featureLabel,
    distanceM,
    trueBearingDeg,
    magneticBearingDeg,
    unknownStart: params.unknownStart,
    recommendedWeather: params.recommendedWeather,
    decoy: params.decoy,
    resectionLandmarks: params.resectionLandmarks,
  };
}

export function generateNavigationCourse(
  bp: WorldBlueprint,
  configInput?: Partial<NavigationCourseConfig> | null
): OrienteeringLeg[] {
  const config = normalizeCourseConfig(configInput);
  const rand = createSeededRandom(bp.seed, 0x4e617635 ^ (config.pointCount * 73856093) ^ (config.maxLegDistanceM * 19349663));

  const legs: OrienteeringLeg[] = [];
  const startPoint: Point2D = {
    x: Math.round((bp.spawnX + 6) * 10) / 10,
    z: Math.round((bp.spawnZ + 4) * 10) / 10,
  };
  const visitedPoints: Point2D[] = [startPoint];
  const minControlSep = Math.min(35, Math.max(16, config.minLegDistanceM * 0.7));

  let curStartX = startPoint.x;
  let curStartZ = startPoint.z;

  const lastIndex = config.pointCount - 1;
  const standardCount = config.includeResectionFinish ? lastIndex : config.pointCount;

  for (let i = 0; i < standardCount; i++) {
    const theme = LEG_THEMES[i % LEG_THEMES.length];
    const targetCode = String(31 + i * 7);
    const weight = 0.62 + 0.32 * rand();
    const desiredDist = clamp(
      config.minLegDistanceM + (config.maxLegDistanceM - config.minLegDistanceM) * weight,
      config.minLegDistanceM,
      config.maxLegDistanceM
    );

    const candidate = pickBestCandidate(
      curStartX,
      curStartZ,
      config.minLegDistanceM,
      config.maxLegDistanceM,
      desiredDist,
      visitedPoints,
      minControlSep,
      (cx, cz) => scoreCandidateForTheme(theme.id, cx, cz, bp),
      rand,
      bp
    );

    visitedPoints.push({ x: candidate.x, z: candidate.z });

    let decoy: CourseControlDecoy | null = null;
    if (config.includeDecoys && i >= 1 && i <= lastIndex) {
      const decoyCode = String(49 + i * 9);
      decoy = placePlausibleDecoy(
        curStartX,
        curStartZ,
        candidate.x,
        candidate.z,
        decoyCode,
        theme.featureKind,
        config.maxLegDistanceM,
        visitedPoints,
        rand,
        bp
      );
      if (decoy) {
        visitedPoints.push({ x: decoy.x, z: decoy.z });
      }
    }

    legs.push(
      buildLegRecord({
        index: i,
        id: theme.id,
        startX: curStartX,
        startZ: curStartZ,
        targetX: candidate.x,
        targetZ: candidate.z,
        targetCode,
        featureKind: theme.featureKind,
        featureLabel: candidate.featureLabel,
        unknownStart: false,
        recommendedWeather: theme.recommendedWeather,
        decoy,
        resectionLandmarks: [],
      })
    );

    curStartX = candidate.x;
    curStartZ = candidate.z;
  }

  if (config.includeResectionFinish) {
    const finishCandidate = (() => {
      for (let i = 0; i < bp.forestHuts.length; i++) {
        const hut = bp.forestHuts[i];
        const fx = hut.x + Math.cos(hut.rotY) * (hut.w * 0.5 + 4.5);
        const fz = hut.z + Math.sin(hut.rotY) * (hut.w * 0.5 + 4.5);
        if (
          isWithinCourseBounds(fx, fz) &&
          isDryValidSite(fx, fz, bp) &&
          isFarEnoughFromExisting(fx, fz, visitedPoints, 80)
        ) {
          return {
            x: Math.round(fx * 10) / 10,
            z: Math.round(fz * 10) / 10,
            label: hut.name,
          };
        }
      }
      const v = bp.villages[Math.min(1, bp.villages.length - 1)] ?? bp.villages[0];
      const vx = v ? v.x + 12 : bp.spawnX + 600;
      const vz = v ? v.z + 12 : bp.spawnZ - 600;
      return { x: vx, z: vz, label: v ? v.estonianLabel || v.name : 'Finish Hut' };
    })();

    const finishDistTarget = clamp(
      config.minLegDistanceM + (config.maxLegDistanceM - config.minLegDistanceM) * 0.85,
      config.minLegDistanceM,
      config.maxLegDistanceM
    );

    const startResection = pickBestCandidate(
      finishCandidate.x,
      finishCandidate.z,
      config.minLegDistanceM,
      config.maxLegDistanceM,
      finishDistTarget,
      visitedPoints,
      minControlSep,
      (cx, cz) => {
        const y = getTerrainHeight(cx, cz, bp);
        const landmarks = selectResectionLandmarks(cx, cz, bp);
        const landmarkBonus = landmarks.length >= 2 ? 45 : 0;
        const elevationScore = (y - SWAMP_WATER_Y) * 1.8;
        return {
          x: cx,
          z: cz,
          score: landmarkBonus + elevationScore,
          featureLabel: 'Misty resection ridge',
        };
      },
      rand,
      bp
    );

    legs.push(
      buildLegRecord({
        index: lastIndex,
        id: 'lost_resection',
        startX: startResection.x,
        startZ: startResection.z,
        targetX: finishCandidate.x,
        targetZ: finishCandidate.z,
        targetCode: String(31 + lastIndex * 7),
        featureKind: 'forest_hut',
        featureLabel: finishCandidate.label,
        unknownStart: true,
        recommendedWeather: 'mist',
        decoy: null,
        resectionLandmarks: selectResectionLandmarks(startResection.x, startResection.z, bp),
      })
    );
  }

  return legs;
}
