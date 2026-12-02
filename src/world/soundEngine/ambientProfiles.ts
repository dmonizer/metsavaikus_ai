import type {
  AmbientBiomeId,
  AmbientShelter,
  AmbientSoundscapeProfile,
  AmbientWeather,
} from './types';

interface FaunaActivity {
  bird: number;
  cricket: number;
  insect: number;
}

interface AmbientLayerGainTargets {
  wind: number;
  rain: number;
}

interface ShelterAcoustics {
  rainFrequencyHz: number;
  rainQ: number;
  windFrequencyHz: number;
}

const BIRD_RATE_PER_MIN = 13.5;
const CRICKET_RATE_PER_MIN = 16.0;
const INSECT_RATE_PER_MIN = 9.5;
const BIRD_REFERENCE_GAIN = 0.85;
const CRICKET_REFERENCE_GAIN = 0.75;
const INSECT_REFERENCE_GAIN = 0.8;

const BIOME_FAUNA_DENSITY: Record<AmbientBiomeId, FaunaActivity> = {
  forest: { bird: 1.35, cricket: 0.85, insect: 0.85 },
  thicket: { bird: 1.45, cricket: 0.65, insect: 1.15 },
  swamp: { bird: 0.48, cricket: 0.35, insect: 1.65 },
  island: { bird: 0.95, cricket: 0.95, insect: 1.45 },
  village: { bird: 1.05, cricket: 1.35, insect: 0.55 },
  abandoned: { bird: 0.65, cricket: 1.25, insect: 0.8 },
  road: { bird: 1.0, cricket: 1.2, insect: 0.65 },
};

const WEATHER_FAUNA_ACTIVITY: Record<AmbientWeather, FaunaActivity> = {
  clear: { bird: 1.0, cricket: 1.0, insect: 1.0 },
  mist: { bird: 0.72, cricket: 0.82, insect: 1.25 },
  rain: { bird: 0.14, cricket: 0.1, insect: 0.04 },
  storm: { bird: 0, cricket: 0, insect: 0 },
};

const SHELTER_EXTERIOR_MUFFLE: Record<AmbientShelter, number> = {
  warm_house: 0.32,
  tent: 0.62,
  drafty_hut: 0.72,
  outdoor: 1.0,
};

const SHELTER_INSECT_ACTIVITY: Record<AmbientShelter, number> = {
  warm_house: 0,
  tent: 0,
  drafty_hut: 0.35,
  outdoor: 1.0,
};

const SHELTER_WIND_MULTIPLIER: Record<AmbientShelter, number> = {
  warm_house: 0.42,
  tent: 0.62,
  drafty_hut: 0.72,
  outdoor: 1.0,
};

const SHELTER_RAIN_MULTIPLIER: Record<AmbientShelter, number> = {
  warm_house: 0.52,
  tent: 1.08,
  drafty_hut: 0.78,
  outdoor: 1.0,
};

const SHELTER_ACOUSTICS: Record<AmbientShelter, ShelterAcoustics> = {
  warm_house: { rainFrequencyHz: 580, rainQ: 0.85, windFrequencyHz: 210 },
  tent: { rainFrequencyHz: 940, rainQ: 0.95, windFrequencyHz: 255 },
  drafty_hut: { rainFrequencyHz: 1220, rainQ: 0.55, windFrequencyHz: 320 },
  outdoor: { rainFrequencyHz: 1850, rainQ: 0.55, windFrequencyHz: 320 },
};

const WIND_LAYER_FLOOR_GAIN = 0.025;
const WIND_LAYER_STRENGTH_GAIN = 0.085;
const RAIN_LAYER_GAIN = 0.13;
const STORM_LAYER_GAIN = 0.22;

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothWindow(value: number, edge0: number, edge1: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function roundToHundredths(value: number): number {
  return Math.round(value * 100) / 100;
}

function birdActivity(hour: number): number {
  const rise = smoothWindow(hour, 4.0, 5.8);
  const fall = 1 - smoothWindow(hour, 19.2, 21.4);
  const dawnChorusBoost = Math.exp(-Math.pow((hour - 6.8) / 2.2, 2)) * 0.55;
  return clamp01(rise * fall * (0.72 + dawnChorusBoost));
}

function cricketActivity(hour: number): number {
  const night =
    hour >= 18.0
      ? smoothWindow(hour, 18.0, 20.6)
      : hour <= 6.2
        ? 1 - smoothWindow(hour, 4.0, 6.2)
        : 0;
  const warmAfternoon = Math.exp(-Math.pow((hour - 15.5) / 2.6, 2)) * 0.28;
  return clamp01(Math.max(night, warmAfternoon));
}

function insectActivity(hour: number): number {
  const dayRise = smoothWindow(hour, 7.5, 10.5);
  const nightFall = 1 - smoothWindow(hour, 21.5, 23.5);
  const eveningSwarmBoost = Math.exp(-Math.pow((hour - 19.2) / 2.5, 2)) * 0.45;
  return clamp01(dayRise * nightFall * (0.68 + eveningSwarmBoost));
}

function rainLayerRatio(weather: string): number {
  return weather === 'rain' ? RAIN_LAYER_GAIN : weather === 'storm' ? STORM_LAYER_GAIN : 0;
}

export function computeAmbientSoundscapeProfile(
  biome: AmbientBiomeId,
  weather: AmbientWeather,
  hourOfDay: number,
  shelter: AmbientShelter = 'outdoor'
): AmbientSoundscapeProfile {
  const hour = ((hourOfDay % 24) + 24) % 24;
  const habitat = BIOME_FAUNA_DENSITY[biome];
  const faunaWeather = WEATHER_FAUNA_ACTIVITY[weather];
  const exteriorMuffle = SHELTER_EXTERIOR_MUFFLE[shelter];
  const insectShelterMult = SHELTER_INSECT_ACTIVITY[shelter];

  const birdRatePerMin = roundToHundredths(
    BIRD_RATE_PER_MIN * birdActivity(hour) * habitat.bird * faunaWeather.bird
  );
  const cricketRatePerMin = roundToHundredths(
    CRICKET_RATE_PER_MIN * cricketActivity(hour) * habitat.cricket * faunaWeather.cricket
  );
  const insectRatePerMin = roundToHundredths(
    INSECT_RATE_PER_MIN *
      insectActivity(hour) *
      habitat.insect *
      faunaWeather.insect *
      insectShelterMult
  );

  return {
    birdRatePerMin,
    cricketRatePerMin,
    insectRatePerMin,
    birdGain: roundToHundredths(clamp01(BIRD_REFERENCE_GAIN * exteriorMuffle)),
    cricketGain: roundToHundredths(clamp01(CRICKET_REFERENCE_GAIN * exteriorMuffle)),
    insectGain: roundToHundredths(clamp01(INSECT_REFERENCE_GAIN * insectShelterMult)),
  };
}

export function computeAmbientLayerGainTargets(
  weather: string,
  windStrength: number,
  shelter: AmbientShelter,
  muted: boolean
): AmbientLayerGainTargets {
  if (muted) return { wind: 0, rain: 0 };
  return {
    wind:
      (WIND_LAYER_FLOOR_GAIN + windStrength * WIND_LAYER_STRENGTH_GAIN) *
      SHELTER_WIND_MULTIPLIER[shelter],
    rain: rainLayerRatio(weather) * SHELTER_RAIN_MULTIPLIER[shelter],
  };
}

export function resolveShelterAcoustics(shelter: AmbientShelter): ShelterAcoustics {
  return SHELTER_ACOUSTICS[shelter];
}
