import { WALK_STEP_LENGTH_M } from './paceTracker';

export type DominantHand = 'right' | 'left' | 'off';

export const STRIDE_CURVATURE_RAD_PER_M = 0.0021;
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
    Math.max(0, Math.min(1.25, terrainScale)) * modulationIntegral;
}

export function getStrideTerrainScale(corridor: boolean, wet: boolean, grade: number): number {
  if (corridor) return 0.02;
  return (wet ? 1.15 : 1) + Math.min(0.1, Math.abs(grade));
}
