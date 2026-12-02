import type { WorldContext } from '../types';
import type { WeatherHistoryTracker } from './weatherHistory';

export interface MusicSettings {
  enabled: boolean;
  volume: number;
}

export interface ContextPreparationInput {
  worldInput: WorldContext;
  weatherHistory: WeatherHistoryTracker;
  dtSimMs: number;
  music: MusicSettings;
}

export function prepareWorldContext(input: ContextPreparationInput): WorldContext {
  const { worldInput, weatherHistory, dtSimMs, music } = input;
  return {
    ...worldInput,
    weatherHistory: weatherHistory.update(
      Math.max(0, dtSimMs),
      worldInput.simulationTimeMs,
      worldInput.weather.precipitation === 'rain',
      worldInput.weather.intensity,
      worldInput.weatherHistory
    ),
    settings: {
      ...worldInput.settings,
      musicEnabled: music.enabled,
      musicVolume: music.volume,
    },
  };
}
