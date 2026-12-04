import { clamp } from '../world/terrainMath';
import type { WaterPlayerState } from './waterPhysics';

const KMH_PER_MPS = 3.6;
const UPHILL_PENALTY_START_GRADE = 0.15;
const UPHILL_PENALTY_FULL_GRADE = 0.35;
const SUNRISE_HOUR = 6;
const SUNSET_HOUR = 18;
const BACKWARD_MOVEMENT_PENALTY = 0.175;

interface GroundMovementInput {
  gait: 'walk' | 'run' | 'crouch';
  water: Pick<WaterPlayerState, 'isSwampWading' | 'isWadingWater' | 'speedMultiplier'>;
  inBog: boolean;
  hour: number;
  uphillGrade: number;
  conditionMultiplier: number;
  forwardAlignment: number;
}

function getWalkingSpeedMps(daylight: number, paceMultiplier: number): number {
  const baseWalkKph = 2.8 + (5 - 2.8) * daylight;
  const minWalkKph = 2 + daylight;
  return Math.max(minWalkKph, baseWalkKph * paceMultiplier) / KMH_PER_MPS;
}

export function getSwimmingSpeedMps(fast: boolean, conditionMultiplier: number): number {
  return getWalkingSpeedMps(fast ? 1 : 0, conditionMultiplier);
}

export function getGroundMovementSpeedMps({
  gait, water, inBog, hour, uphillGrade, conditionMultiplier, forwardAlignment,
}: GroundMovementInput): number {
  const uphillFraction = clamp(
    (uphillGrade - UPHILL_PENALTY_START_GRADE) / (UPHILL_PENALTY_FULL_GRADE - UPHILL_PENALTY_START_GRADE),
    0,
    1
  );
  const paceMultiplier = conditionMultiplier * (1 - 0.2 * uphillFraction);
  const wadingMultiplier = water.isWadingWater ? water.speedMultiplier : 1;
  const directionMultiplier = water.isWadingWater
    ? 1
    : 1 - BACKWARD_MOVEMENT_PENALTY * clamp(-forwardAlignment, 0, 1);
  if (gait === 'run') {
    const peatMultiplier = water.isSwampWading ? water.speedMultiplier : 1;
    return Math.max(8, 11 * paceMultiplier * peatMultiplier) * wadingMultiplier * directionMultiplier / KMH_PER_MPS;
  }

  const daylight = inBog ? 0 : clamp(Math.min(hour - SUNRISE_HOUR, SUNSET_HOUR - hour), 0, 1);
  const walkSpeedMps = getWalkingSpeedMps(daylight, paceMultiplier * wadingMultiplier);
  return walkSpeedMps * (gait === 'crouch' ? 0.55 : 1) * directionMultiplier;
}
