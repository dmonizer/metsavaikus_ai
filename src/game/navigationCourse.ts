import {
  ESTONIAN_DECLINATION_DEG,
  gridBearingToMagnetic,
  normalizeDegrees,
  wrapAngleRad,
} from './compassInstrument';
import { clamp, WORLD_HALF } from '../world/terrainMath';
import type { WeatherId } from '../world/weatherAndSky';
import {
  DEFAULT_NAVIGATION_COURSE_CONFIG,
  normalizeCourseConfig,
  type NavigationCourseConfig,
} from './navigationCourseConfig';

export type NavigationDifficulty = 'easy' | 'easy_plus' | 'manual';

export const DEFAULT_NAVIGATION_DIFFICULTY: NavigationDifficulty = 'easy';

export const COURSE_BREADCRUMB_MIN_STEP_M = 2;

export type CourseLegId =
  | 'orient_read'
  | 'red_in_shed'
  | 'pace_handrail'
  | 'box_the_bog'
  | 'lost_resection';

export type CourseFeatureHintKind =
  | 'trail_junction'
  | 'shoreline'
  | 'spruce_woods'
  | 'bog_margin'
  | 'forest_hut';

export interface CourseControlDecoy {
  code: string;
  x: number;
  z: number;
  featureKind: CourseFeatureHintKind;
}

export interface ResectionLandmarkRef {
  name: string;
  kind: 'village' | 'lake' | 'forest_hut';
  x: number;
  z: number;
  trueBearingFromStartDeg: number;
  magneticBearingFromStartDeg: number;
  distanceM: number;
}

export interface OrienteeringLeg {
  index: number;
  id: CourseLegId;
  startX: number;
  startZ: number;
  startYaw: number;
  targetX: number;
  targetZ: number;
  targetCode: string;
  targetGridRef: string;
  featureKind: CourseFeatureHintKind;
  featureLabel: string;
  distanceM: number;
  trueBearingDeg: number;
  magneticBearingDeg: number;
  unknownStart: boolean;
  recommendedWeather: WeatherId;
  decoy: CourseControlDecoy | null;
  resectionLandmarks: ResectionLandmarkRef[];
}

export interface BreadcrumbPoint {
  x: number;
  z: number;
  tSec: number;
  strideVeerRad?: number;
}

export interface LegDebriefSummary {
  legIndex: number;
  legId: CourseLegId;
  targetCode: string;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
  straightDistanceM: number;
  walkedDistanceM: number;
  routeEfficiencyPct: number;
  maxLateralDriftM: number;
  meanBearingErrorDeg: number;
  elapsedSec: number;
  punchedWrongDecoyCount: number;
  punchedTarget: boolean;
  breadcrumbs: BreadcrumbPoint[];
}

export interface NavigationCourseState {
  active: boolean;
  difficulty: NavigationDifficulty;
  config: NavigationCourseConfig;
  completed: boolean;
  activeLegIndex: number;
  legs: OrienteeringLeg[];
  legStartElapsedSec: number;
  breadcrumbs: BreadcrumbPoint[];
  lastSampleX: number;
  lastSampleZ: number;
  wrongDecoyPunches: number;
  completedDebriefs: LegDebriefSummary[];
  activeDebrief: LegDebriefSummary | null;
}

export interface NavigationCourseSnapshot {
  active: boolean;
  difficulty: NavigationDifficulty;
  config: NavigationCourseConfig;
  completed: boolean;
  activeLegIndex: number;
  totalLegs: number;
  currentLeg: OrienteeringLeg | null;
  wrongDecoyPunches: number;
  completedLegsCount: number;
  activeDebrief: LegDebriefSummary | null;
}

export type ControlPunchOutcome =
  | { kind: 'inactive' }
  | { kind: 'target'; debrief: LegDebriefSummary; isFinalLeg: boolean }
  | { kind: 'decoy'; code: string; wrongDecoyPunches: number }
  | { kind: 'wrong_leg'; code: string; expectedCode: string }
  | { kind: 'already_done'; code: string };

const GRID_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;

export function computeTrueBearingDeg(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  if (Math.hypot(dx, dz) < 1e-4) return 0;
  return normalizeDegrees((Math.atan2(dx, -dz) * 180) / Math.PI);
}

export function computeYawFacingTarget(ax: number, az: number, bx: number, bz: number): number {
  return Math.atan2(-(bx - ax), -(bz - az));
}

export function formatWorldGridRef(x: number, z: number): string {
  const clampedX = clamp(x, -WORLD_HALF, WORLD_HALF - 0.01);
  const clampedZ = clamp(z, -WORLD_HALF, WORLD_HALF - 0.01);
  const col = clamp(Math.floor((clampedX + WORLD_HALF) / 500), 0, 9);
  const row = clamp(Math.floor((clampedZ + WORLD_HALF) / 500), 0, 9);
  const cellLeftX = -WORLD_HALF + col * 500;
  const cellBottomZ = -WORLD_HALF + (row + 1) * 500;
  const eastM = clamp(Math.round(clampedX - cellLeftX), 0, 500);
  const northM = clamp(Math.round(cellBottomZ - clampedZ), 0, 500);
  return `${GRID_LETTERS[col]}${row + 1} (${eastM}E ${northM}N)`;
}

export function createNavigationCourseState(
  legs: OrienteeringLeg[],
  active = false,
  difficulty: NavigationDifficulty = DEFAULT_NAVIGATION_DIFFICULTY,
  simElapsedSec = 0,
  config: NavigationCourseConfig = DEFAULT_NAVIGATION_COURSE_CONFIG
): NavigationCourseState {
  const first = legs[0];
  const startX = first ? first.startX : 0;
  const startZ = first ? first.startZ : 0;
  return {
    active,
    difficulty,
    config: normalizeCourseConfig(config),
    completed: false,
    activeLegIndex: 0,
    legs,
    legStartElapsedSec: simElapsedSec,
    breadcrumbs: active && first ? [{ x: startX, z: startZ, tSec: 0 }] : [],
    lastSampleX: startX,
    lastSampleZ: startZ,
    wrongDecoyPunches: 0,
    completedDebriefs: [],
    activeDebrief: null,
  };
}

export function getActiveCourseLeg(state: NavigationCourseState): OrienteeringLeg | null {
  if (!state.active || state.completed) return null;
  return state.legs[state.activeLegIndex] ?? null;
}

export function recordCourseBreadcrumb(
  state: NavigationCourseState,
  x: number,
  z: number,
  simElapsedSec: number,
  force = false,
  strideVeerRad?: number
): boolean {
  if (!state.active || state.completed || state.activeDebrief) return false;
  const dist = Math.hypot(x - state.lastSampleX, z - state.lastSampleZ);
  if (!force && state.breadcrumbs.length > 0 && dist < COURSE_BREADCRUMB_MIN_STEP_M) {
    return false;
  }
  const tSec = Math.max(0, simElapsedSec - state.legStartElapsedSec);
  state.breadcrumbs.push({ x, z, tSec, strideVeerRad });
  state.lastSampleX = x;
  state.lastSampleZ = z;
  return true;
}

function pointToSegmentPerpDist(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const tProj = clamp(((px - ax) * vx + (pz - az) * vz) / lenSq, 0, 1);
  const cx = ax + vx * tProj;
  const cz = az + vz * tProj;
  return Math.hypot(px - cx, pz - cz);
}

export function computeLegDebrief(
  leg: OrienteeringLeg,
  breadcrumbs: readonly BreadcrumbPoint[],
  wrongDecoyPunches: number,
  startElapsedSec: number,
  endElapsedSec: number,
  punchedTarget = true
): LegDebriefSummary {
  const points: BreadcrumbPoint[] =
    breadcrumbs.length > 0
      ? breadcrumbs.map((pt) => ({ ...pt }))
      : [{ x: leg.startX, z: leg.startZ, tSec: 0 }];

  const straightDistanceM = Math.max(1, Math.hypot(leg.targetX - leg.startX, leg.targetZ - leg.startZ));
  const plannedRad = Math.atan2(leg.targetX - leg.startX, -(leg.targetZ - leg.startZ));

  let walkedDistanceM = 0;
  let maxLateralDriftM = 0;
  let weightedBearingErrSum = 0;
  let weightedSegmentDist = 0;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const drift = pointToSegmentPerpDist(pt.x, pt.z, leg.startX, leg.startZ, leg.targetX, leg.targetZ);
    if (drift > maxLateralDriftM) {
      maxLateralDriftM = drift;
    }
    if (i > 0) {
      const prev = points[i - 1];
      const segDx = pt.x - prev.x;
      const segDz = pt.z - prev.z;
      const segLen = Math.hypot(segDx, segDz);
      walkedDistanceM += segLen;
      if (segLen >= 0.5) {
        const segRad = Math.atan2(segDx, -segDz);
        const errDeg = (Math.abs(wrapAngleRad(segRad - plannedRad)) * 180) / Math.PI;
        weightedBearingErrSum += errDeg * segLen;
        weightedSegmentDist += segLen;
      }
    }
  }

  const effectiveWalked = Math.max(walkedDistanceM, 0.01);
  const rawEff = walkedDistanceM < 1 ? 100 : (straightDistanceM / effectiveWalked) * 100;
  const routeEfficiencyPct = Math.round(clamp(rawEff, 0, 100));
  const meanBearingErrorDeg =
    weightedSegmentDist > 0 ? Math.round((weightedBearingErrSum / weightedSegmentDist) * 10) / 10 : 0;

  return {
    legIndex: leg.index,
    legId: leg.id,
    targetCode: leg.targetCode,
    startX: leg.startX,
    startZ: leg.startZ,
    targetX: leg.targetX,
    targetZ: leg.targetZ,
    straightDistanceM: Math.round(straightDistanceM),
    walkedDistanceM: Math.round(walkedDistanceM),
    routeEfficiencyPct,
    maxLateralDriftM: Math.round(maxLateralDriftM * 10) / 10,
    meanBearingErrorDeg,
    elapsedSec: Math.max(0, Math.round((endElapsedSec - startElapsedSec) * 10) / 10),
    punchedWrongDecoyCount: wrongDecoyPunches,
    punchedTarget,
    breadcrumbs: points,
  };
}

export function openCurrentLegDebrief(
  state: NavigationCourseState,
  x: number,
  z: number,
  simElapsedSec: number,
  strideVeerRad?: number
): LegDebriefSummary | null {
  const leg = getActiveCourseLeg(state);
  if (!leg) return null;
  recordCourseBreadcrumb(state, x, z, simElapsedSec, true, strideVeerRad);
  const summary = computeLegDebrief(
    leg,
    state.breadcrumbs,
    state.wrongDecoyPunches,
    state.legStartElapsedSec,
    simElapsedSec,
    false
  );
  state.activeDebrief = summary;
  return summary;
}

export function punchCourseControl(
  state: NavigationCourseState,
  code: string,
  x: number,
  z: number,
  simElapsedSec: number,
  strideVeerRad?: number
): ControlPunchOutcome {
  const leg = getActiveCourseLeg(state);
  if (!leg) return { kind: 'inactive' };

  if (code === leg.targetCode) {
    recordCourseBreadcrumb(state, leg.targetX, leg.targetZ, simElapsedSec, true, strideVeerRad);
    const debrief = computeLegDebrief(
      leg,
      state.breadcrumbs,
      state.wrongDecoyPunches,
      state.legStartElapsedSec,
      simElapsedSec,
      true
    );
    const existingIdx = state.completedDebriefs.findIndex((d) => d.legIndex === leg.index);
    if (existingIdx >= 0) {
      state.completedDebriefs[existingIdx] = debrief;
    } else {
      state.completedDebriefs.push(debrief);
    }
    state.activeDebrief = debrief;
    return {
      kind: 'target',
      debrief,
      isFinalLeg: leg.index >= state.legs.length - 1,
    };
  }

  if (leg.decoy && leg.decoy.code === code) {
    state.wrongDecoyPunches += 1;
    return {
      kind: 'decoy',
      code,
      wrongDecoyPunches: state.wrongDecoyPunches,
    };
  }

  for (let i = 0; i < state.legs.length; i++) {
    const other = state.legs[i];
    if (other.targetCode === code) {
      if (i < state.activeLegIndex) {
        return { kind: 'already_done', code };
      }
      return { kind: 'wrong_leg', code, expectedCode: leg.targetCode };
    }
    if (other.decoy?.code === code) {
      state.wrongDecoyPunches += 1;
      return { kind: 'decoy', code, wrongDecoyPunches: state.wrongDecoyPunches };
    }
  }

  recordCourseBreadcrumb(state, x, z, simElapsedSec, false);
  return { kind: 'wrong_leg', code, expectedCode: leg.targetCode };
}

export function resetActiveLegRun(
  state: NavigationCourseState,
  legIndex: number,
  simElapsedSec: number
): OrienteeringLeg | null {
  const clampedIdx = clamp(legIndex, 0, Math.max(0, state.legs.length - 1));
  const leg = state.legs[clampedIdx] ?? null;
  if (!leg) return null;
  state.active = true;
  state.completed = false;
  state.activeLegIndex = clampedIdx;
  state.legStartElapsedSec = simElapsedSec;
  state.breadcrumbs = [{ x: leg.startX, z: leg.startZ, tSec: 0 }];
  state.lastSampleX = leg.startX;
  state.lastSampleZ = leg.startZ;
  state.wrongDecoyPunches = 0;
  state.activeDebrief = null;
  return leg;
}

export function advanceCourseToNextLeg(
  state: NavigationCourseState,
  simElapsedSec: number
): { finishedCourse: boolean; nextLeg: OrienteeringLeg | null } {
  if (!state.active) {
    return { finishedCourse: false, nextLeg: null };
  }
  const nextIndex = state.activeLegIndex + 1;
  if (nextIndex >= state.legs.length) {
    state.completed = true;
    state.activeDebrief = null;
    return { finishedCourse: true, nextLeg: null };
  }
  const nextLeg = resetActiveLegRun(state, nextIndex, simElapsedSec);
  return { finishedCourse: false, nextLeg };
}

export function buildNavigationCourseSnapshot(
  state: NavigationCourseState
): NavigationCourseSnapshot {
  const leg = getActiveCourseLeg(state);
  return {
    active: state.active,
    difficulty: state.difficulty,
    config: { ...state.config },
    completed: state.completed,
    activeLegIndex: state.activeLegIndex,
    totalLegs: state.legs.length,
    currentLeg: leg
      ? {
          ...leg,
          decoy: leg.decoy ? { ...leg.decoy } : null,
          resectionLandmarks: leg.resectionLandmarks.map((lm) => ({ ...lm })),
        }
      : null,
    wrongDecoyPunches: state.wrongDecoyPunches,
    completedLegsCount: state.completedDebriefs.length,
    activeDebrief: state.activeDebrief
      ? {
          ...state.activeDebrief,
          breadcrumbs: state.activeDebrief.breadcrumbs.map((pt) => ({ ...pt })),
        }
      : null,
  };
}

export function computeExpectedDeclinationBearing(trueDeg: number, enabled: boolean): number {
  return enabled ? gridBearingToMagnetic(trueDeg, ESTONIAN_DECLINATION_DEG) : normalizeDegrees(trueDeg);
}
