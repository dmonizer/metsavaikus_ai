import type { WeatherId } from '../weatherAndSky';

const SWELL_DELAY_START_HOURS = 0.8;
const SWELL_DELAY_FULL_HOURS = 1.2;
const SWELL_ENERGY_FULL_HOURS = 0.45;
const SWELL_MIN_ACTIVE_HOURS = 0.05;
const SWELL_DECAY_TAU_HOURS = 1.85;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function computeWaterSwellForcing(weather: WeatherId, windStrength: number): number {
  const rainForcing = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.75 : 0.0;
  const windForcing = smoothstep(1.18, 1.95, Math.max(0, windStrength));
  return Math.max(rainForcing, windForcing);
}

export class WaterSwellTracker {
  private activeHours = 0;
  private elapsedSinceStartHours = 0;

  getStrength(): number {
    if (this.activeHours < SWELL_MIN_ACTIVE_HOURS) {
      return 0;
    }
    const delayGate = smoothstep(
      SWELL_DELAY_START_HOURS,
      SWELL_DELAY_FULL_HOURS,
      this.elapsedSinceStartHours
    );
    const energyScale = clamp(this.activeHours / SWELL_ENERGY_FULL_HOURS, 0, 1);
    return clamp(delayGate * energyScale, 0, 1);
  }

  step(gameHoursDt: number, weather: WeatherId, windStrength: number): number {
    const dt = Number.isFinite(gameHoursDt) && gameHoursDt > 0 ? gameHoursDt : 0;
    if (dt <= 0) {
      return this.getStrength();
    }

    const forcing = computeWaterSwellForcing(weather, windStrength);
    if (forcing > 0.05) {
      this.activeHours = Math.min(1.5, this.activeHours + dt * forcing);
      this.elapsedSinceStartHours += dt;
    } else if (this.activeHours >= SWELL_MIN_ACTIVE_HOURS) {
      this.elapsedSinceStartHours += dt;
      if (this.elapsedSinceStartHours >= SWELL_DELAY_START_HOURS) {
        this.activeHours *= Math.exp(-dt / SWELL_DECAY_TAU_HOURS);
      }
      if (this.activeHours < 0.015) {
        this.reset();
      }
    } else {
      this.activeHours = Math.max(0, this.activeHours - dt * 0.5);
      if (this.activeHours <= 0.001) {
        this.reset();
      }
    }

    return this.getStrength();
  }

  reset(): void {
    this.activeHours = 0;
    this.elapsedSinceStartHours = 0;
  }
}
