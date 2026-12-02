import { computeAmbientLayerGainTargets, resolveShelterAcoustics } from './ambientProfiles';
import { scheduleGainTarget } from './gainScheduling';
import type { AmbientShelter } from './types';

const AMBIENCE_MIN_INTERVAL_SEC = 0.25;
const AMBIENCE_WIND_DEADBAND = 0.012;
const AMBIENCE_RAIN_DEADBAND = 0.008;
const AMBIENCE_RAIN_SWITCH_DELTA = 0.05;
const AMBIENCE_SCHEDULE_DELTA = 0.004;
const AMBIENCE_FADE_TIME_CONSTANT_SEC = 0.45;
const MUTED_FADE_TIME_CONSTANT_SEC = 0.15;
const MUTE_SILENCE_FADE_TIME_CONSTANT_SEC = 0.08;
const SHELTER_FADE_TIME_CONSTANT_SEC = 0.35;

export class LegacyAmbienceGraph {
  private ctx: AudioContext | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private lastAmbienceTime = -Infinity;
  private lastTargetWind = -1;
  private lastTargetRain = -1;
  private lastShelterAcoustic: AmbientShelter = 'outdoor';

  create(ctx: AudioContext, noiseBuffer: AudioBuffer): void {
    this.ctx = ctx;

    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 320;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.03;
    windSource.connect(this.windFilter).connect(this.windGain).connect(ctx.destination);
    windSource.start();

    const rainSource = ctx.createBufferSource();
    rainSource.buffer = noiseBuffer;
    rainSource.loop = true;
    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1850;
    this.rainFilter.Q.value = 0.55;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSource.connect(this.rainFilter).connect(this.rainGain).connect(ctx.destination);
    rainSource.start();
  }

  setMuted(muted: boolean): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.windGain || !this.rainGain) return false;
    if (!muted) {
      this.lastTargetWind = -1;
      this.lastTargetRain = -1;
      this.lastAmbienceTime = -Infinity;
      return false;
    }

    const now = ctx.currentTime;
    scheduleGainTarget(this.windGain.gain, 0, now, MUTE_SILENCE_FADE_TIME_CONSTANT_SEC);
    scheduleGainTarget(this.rainGain.gain, 0, now, MUTE_SILENCE_FADE_TIME_CONSTANT_SEC);
    this.lastTargetWind = 0;
    this.lastTargetRain = 0;
    this.lastAmbienceTime = now;
    return true;
  }

  update(
    weather: string,
    windStrength: number,
    shelter: AmbientShelter,
    muted: boolean
  ): boolean {
    const ctx = this.ctx;
    if (!ctx || !this.windGain || !this.rainGain) return false;

    const now = ctx.currentTime;
    const targets = computeAmbientLayerGainTargets(weather, windStrength, shelter, muted);
    const windDelta = Math.abs(targets.wind - this.lastTargetWind);
    const rainDelta = Math.abs(targets.rain - this.lastTargetRain);
    const shelterChanged = shelter !== this.lastShelterAcoustic;
    const urgentRainSwitch = rainDelta > AMBIENCE_RAIN_SWITCH_DELTA || shelterChanged;

    if (!urgentRainSwitch) {
      if (now - this.lastAmbienceTime < AMBIENCE_MIN_INTERVAL_SEC) return false;
      if (windDelta < AMBIENCE_WIND_DEADBAND && rainDelta < AMBIENCE_RAIN_DEADBAND) return false;
    }

    const timeConstant = muted ? MUTED_FADE_TIME_CONSTANT_SEC : AMBIENCE_FADE_TIME_CONSTANT_SEC;
    if (windDelta >= AMBIENCE_SCHEDULE_DELTA || this.lastTargetWind < 0) {
      scheduleGainTarget(this.windGain.gain, targets.wind, now, timeConstant);
      this.lastTargetWind = targets.wind;
    }
    if (rainDelta >= AMBIENCE_SCHEDULE_DELTA || this.lastTargetRain < 0) {
      scheduleGainTarget(this.rainGain.gain, targets.rain, now, timeConstant);
      this.lastTargetRain = targets.rain;
    }
    if (shelterChanged && this.rainFilter && this.windFilter) {
      const acoustics = resolveShelterAcoustics(shelter);
      scheduleGainTarget(
        this.rainFilter.frequency,
        acoustics.rainFrequencyHz,
        now,
        SHELTER_FADE_TIME_CONSTANT_SEC
      );
      scheduleGainTarget(this.rainFilter.Q, acoustics.rainQ, now, SHELTER_FADE_TIME_CONSTANT_SEC);
      scheduleGainTarget(
        this.windFilter.frequency,
        acoustics.windFrequencyHz,
        now,
        SHELTER_FADE_TIME_CONSTANT_SEC
      );
      this.lastShelterAcoustic = shelter;
    }

    this.lastAmbienceTime = now;
    return true;
  }

  dispose(): void {
    this.ctx = null;
    this.windGain = null;
    this.windFilter = null;
    this.rainGain = null;
    this.rainFilter = null;
    this.lastAmbienceTime = -Infinity;
    this.lastTargetWind = -1;
    this.lastTargetRain = -1;
    this.lastShelterAcoustic = 'outdoor';
  }
}
