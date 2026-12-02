import type { WeatherHistoryState } from '../types';

export class WeatherHistoryTracker {
  private lastRainEndSimMs: number | null = null;
  private accumulatedRainMm = 0;
  private rainDurationMs = 0;
  private wasRaining = false;

  update(
    dtSimMs: number,
    nowSimMs: number,
    isRaining: boolean,
    intensity: number,
    authoritative?: Partial<WeatherHistoryState>
  ): WeatherHistoryState {
    if (dtSimMs > 0) {
      if (isRaining) {
        this.wasRaining = true;
        this.rainDurationMs += dtSimMs;
        // ~12 mm/hr at intensity 1.0
        const hours = dtSimMs / 3_600_000;
        this.accumulatedRainMm += hours * 12.0 * Math.max(0.2, intensity);
      } else {
        if (this.wasRaining) {
          this.lastRainEndSimMs = nowSimMs;
          this.wasRaining = false;
        }
        // Gradual evaporation over hours after rain stops
        const hoursDry = dtSimMs / 3_600_000;
        this.accumulatedRainMm = Math.max(0, this.accumulatedRainMm - hoursDry * 0.45);
      }
    }

    const hasAuth =
      Boolean(authoritative) &&
      (authoritative!.lastRainEndSimMs !== null ||
        (authoritative!.accumulatedRainMm ?? 0) > 0 ||
        (authoritative!.rainDurationMs ?? 0) > 0);
    const lastEnd = hasAuth ? (authoritative!.lastRainEndSimMs ?? this.lastRainEndSimMs) : this.lastRainEndSimMs;
    const accMm = hasAuth ? (authoritative!.accumulatedRainMm ?? this.accumulatedRainMm) : this.accumulatedRainMm;
    const durMs = hasAuth ? (authoritative!.rainDurationMs ?? this.rainDurationMs) : this.rainDurationMs;
    const timeSinceLast =
      isRaining ? 0 : lastEnd !== null && nowSimMs >= lastEnd ? nowSimMs - lastEnd : Infinity;

    return {
      lastRainEndSimMs: lastEnd,
      accumulatedRainMm: Math.round(accMm * 100) / 100,
      rainDurationMs: durMs,
      timeSinceLastRainMs: timeSinceLast,
    };
  }

  exportState(): WeatherHistoryState {
    return {
      lastRainEndSimMs: this.lastRainEndSimMs,
      accumulatedRainMm: this.accumulatedRainMm,
      rainDurationMs: this.rainDurationMs,
      timeSinceLastRainMs: 0,
    };
  }

  importState(saved: WeatherHistoryState): void {
    this.lastRainEndSimMs = saved.lastRainEndSimMs;
    this.accumulatedRainMm = saved.accumulatedRainMm;
    this.rainDurationMs = saved.rainDurationMs;
    this.wasRaining = false;
  }
}
