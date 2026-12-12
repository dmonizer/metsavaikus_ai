import { WALK_STEP_LENGTH_M } from './paceTracker';

export type DominantHand = 'right' | 'left' | 'off';

export const STRIDE_CURVATURE_RAD_PER_M = 0.0042;
export const STRIDE_CYCLE_M = WALK_STEP_LENGTH_M * 2;

export function computeStrideVeerDeltaYaw(
  hand: DominantHand,
  distanceM: number,
  startDistanceM: number,
  terrainScale = 1
): number {
  if (hand === 'off' || !Number.isFinite(distanceM) || distanceM <= 0) return 0;
  const frequency = 2 * Math.PI / STRIDE_CYCLE_M;
  const modulationIntegral = distanceM + 0.35 / frequency * (
    Math.cos(startDistanceM * frequency) - Math.cos((startDistanceM + distanceM) * frequency)
  );
  return (hand === 'right' ? 1 : -1) * STRIDE_CURVATURE_RAD_PER_M *
    Math.max(0, Math.min(1.45, terrainScale)) * modulationIntegral;
}

export function getStrideTerrainScale(corridor: boolean, wet: boolean, grade: number): number {
  if (corridor) return 0.25;
  return Math.min(1.45, (wet ? 1.25 : 1) + Math.min(0.45, Math.abs(grade)));
}
