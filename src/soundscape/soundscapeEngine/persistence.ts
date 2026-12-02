import type { Clock, SeededRng } from '../clocks';
import type { DisturbanceManager } from '../disturbanceManager';
import type { AudioMixer } from '../mixer';
import type { RuleScheduler } from '../scheduler';
import type { EventReactionDefinition, PersistedSoundscapeState } from '../types';
import type { WeatherHistoryTracker } from './weatherHistory';

export interface PersistenceInput {
  simulationTimeMs: number;
  rng: SeededRng;
  weatherHistory: WeatherHistoryTracker;
  scheduler: RuleScheduler;
  disturbances: DisturbanceManager;
  mixer: AudioMixer;
  music: {
    enabled: boolean;
    volume: number;
    activeProfileId: string | null;
    nextAllowedPlayRealMs: number;
  };
}

export interface PersistenceContext {
  rng: SeededRng;
  weatherHistory: WeatherHistoryTracker;
  scheduler: RuleScheduler;
  disturbances: DisturbanceManager;
  mixer: AudioMixer;
  realClock: Clock;
  reactions: readonly EventReactionDefinition[];
}

export interface RestoredPersistence {
  musicEnabled: boolean;
  musicVolume: number;
  activeMusicProfileId: string | null;
}

export function buildPersistedState(input: PersistenceInput): PersistedSoundscapeState {
  const sched = input.scheduler.exportState();
  const prefs = input.mixer.exportPreferences();
  return {
    version: 1,
    simulationTimeMs: input.simulationTimeMs,
    rngState: input.rng.exportState(),
    weatherHistory: input.weatherHistory.exportState(),
    windowStates: sched.windowStates,
    cooldowns: sched.cooldowns,
    pendingReactions: sched.pendingReactions,
    disturbances: input.disturbances.exportState(),
    preferences: {
      ...prefs,
      musicEnabled: input.music.enabled,
      musicVolume: input.music.volume,
    },
    music: {
      activeProfileId: input.music.activeProfileId,
      shuffleBagIndices: {},
      nextAllowedPlayRealMs: input.music.nextAllowedPlayRealMs,
    },
  };
}

export function restorePersistedState(
  ctx: PersistenceContext,
  snapshot: PersistedSoundscapeState
): RestoredPersistence {
  ctx.rng.importState(snapshot.rngState);
  ctx.weatherHistory.importState(snapshot.weatherHistory);
  ctx.scheduler.importState(
    {
      windowStates: snapshot.windowStates,
      cooldowns: snapshot.cooldowns,
      pendingReactions: snapshot.pendingReactions,
    },
    ctx.reactions,
    snapshot.simulationTimeMs,
    ctx.realClock
  );
  ctx.disturbances.importState(snapshot.disturbances);
  ctx.mixer.importPreferences(snapshot.preferences);
  return {
    musicEnabled: snapshot.preferences.musicEnabled,
    musicVolume: snapshot.preferences.musicVolume,
    activeMusicProfileId: snapshot.music.activeProfileId,
  };
}
