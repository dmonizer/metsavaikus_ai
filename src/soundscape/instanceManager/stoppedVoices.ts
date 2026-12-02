import type { ActiveVoiceSnapshot } from '../types';
import type { ActiveSoundInstance } from './voiceInstance';

const STOPPED_VOICE_RETENTION_MS = 5000;
const STOPPED_VOICE_LIMIT = 40;
const WORLD_LOWPASS_HZ = 18000;
const FULL_BAND_LOWPASS_HZ = 20000;

interface RetainedStoppedVoice {
  snapshot: ActiveVoiceSnapshot;
  stoppedAtRealMs: number;
}

export class StoppedVoiceRegister {
  private retained: RetainedStoppedVoice[] = [];

  record(voice: ActiveSoundInstance, nowRealMs: number): void {
    const snapshot = buildStoppedVoiceSnapshot(voice, nowRealMs);
    this.retained = this.retained.filter((entry) => entry.snapshot.instanceId !== voice.instanceId);
    this.retained.unshift({ snapshot, stoppedAtRealMs: nowRealMs });
    if (this.retained.length > STOPPED_VOICE_LIMIT) {
      this.retained.length = STOPPED_VOICE_LIMIT;
    }
    this.prune(nowRealMs);
  }

  prune(nowRealMs: number): void {
    if (this.retained.length === 0) return;
    this.retained = this.retained.filter(
      (entry) =>
        nowRealMs >= entry.stoppedAtRealMs && nowRealMs - entry.stoppedAtRealMs < STOPPED_VOICE_RETENTION_MS
    );
  }

  snapshots(nowRealMs: number): ActiveVoiceSnapshot[] {
    this.prune(nowRealMs);
    return this.retained.map((entry) => ({ ...entry.snapshot, stoppedAtRealMs: entry.stoppedAtRealMs }));
  }

  clear(): void {
    this.retained = [];
  }
}

function buildStoppedVoiceSnapshot(
  voice: ActiveSoundInstance,
  nowRealMs: number
): ActiveVoiceSnapshot {
  return {
    instanceId: voice.instanceId,
    soundId: voice.sound.id,
    assetId: voice.asset.id,
    bus: voice.sound.bus,
    state: 'stopped',
    spatialMode: voice.isAudition ? 'non_spatial' : voice.sound.spatial.mode,
    position: voice.isAudition ? null : voice.position ? { ...voice.position } : null,
    distanceM: null,
    effectiveGain: 0,
    lowpassHz: voice.isAudition ? FULL_BAND_LOWPASS_HZ : WORLD_LOWPASS_HZ,
    pitch: Math.round(voice.pitch * 100) / 100,
    loopCountTarget: voice.loopCountTarget,
    loopsCompleted: voice.loopsCompleted,
    elapsedSec: Math.round(voice.elapsedSec * 10) / 10,
    durationSec: Math.round(voice.durationSec * 10) / 10,
    reason: voice.reason,
    isAudition: voice.isAudition,
    userPaused: false,
    stoppedAtRealMs: nowRealMs,
  };
}
