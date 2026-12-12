export const WALK_STEP_LENGTH_M = 0.77;

export type PaceAction = 'bead' | 'reset' | 'toggle_assistance';

export interface PaceSnapshot {
  assisted: boolean;
  doublePaces: number;
  hundreds: number;
}

export interface GroundStride {
  running: boolean;
  crouching: boolean;
  wet: boolean;
  grade: number;
}

export function getGroundStepLengthM(stride: GroundStride): number {
  const base = stride.crouching ? 0.55 : stride.running ? 1.1 : WALK_STEP_LENGTH_M;
  return base / (1 + Math.min(0.6, Math.abs(stride.grade)) * 0.6 + (stride.wet ? 0.2 : 0));
}

export class PaceTracker {
  groundFootstepsTotal = 0;
  private stepFraction = 0;
  private baselineSteps = 0;
  private hundreds = 0;
  private assisted = false;

  recordGroundTravel(distanceM: number, stride: GroundStride): number {
    if (!Number.isFinite(distanceM) || distanceM <= 0) return 0;
    this.stepFraction += distanceM / getGroundStepLengthM(stride);
    const steps = Math.floor(this.stepFraction + 1e-10);
    this.stepFraction = Math.max(0, this.stepFraction - steps);
    this.groundFootstepsTotal += steps;
    return steps;
  }

  act(action: PaceAction): void {
    if (action === 'toggle_assistance') this.assisted = !this.assisted;
    else {
      this.baselineSteps = this.groundFootstepsTotal;
      this.hundreds = action === 'reset' ? 0 : Math.min(49, this.hundreds + 1);
    }
  }

  getSnapshot(): PaceSnapshot {
    return {
      assisted: this.assisted,
      doublePaces: Math.floor((this.groundFootstepsTotal - this.baselineSteps) / 2),
      hundreds: this.hundreds,
    };
  }
}
