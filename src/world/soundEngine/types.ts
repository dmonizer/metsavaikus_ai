export type FootstepSurface = 'grass' | 'road' | 'wood' | 'water' | 'swamp' | 'swim';

export type AmbientBiomeId =
  | 'village'
  | 'abandoned'
  | 'island'
  | 'swamp'
  | 'road'
  | 'thicket'
  | 'forest';

export type AmbientWeather = 'clear' | 'mist' | 'rain' | 'storm';
export type AmbientShelter = 'outdoor' | 'tent' | 'drafty_hut' | 'warm_house';
export type SpatialClipKind = 'bird' | 'cricket' | 'insect';

export interface AmbientSoundscapeProfile {
  birdRatePerMin: number;
  cricketRatePerMin: number;
  insectRatePerMin: number;
  birdGain: number;
  cricketGain: number;
  insectGain: number;
}

export interface SpatialAudioEvent {
  kind: SpatialClipKind;
  variant: string;
  x: number;
  y: number;
  z: number;
  distance: number;
  biome: AmbientBiomeId;
  weather: AmbientWeather;
  hourOfDay: number;
  timestampMs: number;
}

export interface SpatialAmbienceInput {
  listenerX: number;
  listenerY: number;
  listenerZ: number;
  forwardX: number;
  forwardY: number;
  forwardZ: number;
  biome: AmbientBiomeId;
  weather: AmbientWeather;
  hourOfDay: number;
  shelter: AmbientShelter;
}

export interface SpatialAmbienceStats {
  totalTriggered: number;
  byKind: Record<SpatialClipKind, number>;
  lastEvent: SpatialAudioEvent | null;
  lastProfile: AmbientSoundscapeProfile;
  activeVoices: number;
}

export interface SchedulableAudioParam {
  value: number;
  cancelScheduledValues(cancelTime: number): unknown;
  cancelAndHoldAtTime?(cancelTime: number): unknown;
  setValueAtTime(value: number, startTime: number): unknown;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
}
