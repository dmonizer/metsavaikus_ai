import type { WaterPlayerState } from './waterPhysics';

const WALK_SPEED_MPS = 3.45;
const DIFFICULT_TERRAIN_PENALTY = 0.15;
const UPHILL_PENALTY_START_GRADE = 0.15;
const UPHILL_PENALTY_FULL_GRADE = 0.35;

export function getWalkingSpeed(
  water: Pick<WaterPlayerState, 'isSwampWading' | 'speedMultiplier'>,
  uphillGrade: number
): number {
  if (water.isSwampWading) return WALK_SPEED_MPS * (1 - DIFFICULT_TERRAIN_PENALTY);

  const uphillPenaltyFraction = Math.min(1, Math.max(0,
    (uphillGrade - UPHILL_PENALTY_START_GRADE) /
    (UPHILL_PENALTY_FULL_GRADE - UPHILL_PENALTY_START_GRADE)
  ));
  const slopeMultiplier = 1 - DIFFICULT_TERRAIN_PENALTY * uphillPenaltyFraction;
  return WALK_SPEED_MPS * Math.min(water.speedMultiplier, slopeMultiplier);
}
