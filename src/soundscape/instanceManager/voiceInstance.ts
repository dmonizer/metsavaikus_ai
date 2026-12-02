import { parseDurationMs } from '../clocks';
import type { BackendVoiceHandle } from '../audioBackend';
import type {
  AssetDefinition,
  InstanceLifecycleState,
  SoundDefinition,
  Vector3,
} from '../types';

export interface ActiveSoundInstance {
  instanceId: string;
  sound: SoundDefinition;
  asset: AssetDefinition;
  emitterId: string;
  state: InstanceLifecycleState;
  backendHandle: BackendVoiceHandle | null;
  position: Vector3 | null;
  sourceStructureId: string | null;
  sourceInsideSameStructure: boolean;
  baseVolume: number;
  pitch: number;
  priority: number;
  fadeInSec: number;
  fadeOutSec: number;
  currentEnvelopeGain: number;
  targetEnvelopeGain: number;
  startedAtRealMs: number;
  stoppingStartedAtRealMs: number | null;
  loopCountTarget: number | 'infinite';
  loopsCompleted: number;
  elapsedSec: number;
  durationSec: number;
  pendingWaitSec: number;
  pauseBetweenLoopsUntilRealMs: number | null;
  resumeOffsetSec: number;
  reason: string;
  exemptFromDisturbance: boolean;
  isAudition: boolean;
  userPaused: boolean;
  pausedBeforeUserPauseState?: InstanceLifecycleState;
}

export const WORLD_LOWPASS_HZ = 18000;
export const FULL_BAND_LOWPASS_HZ = 20000;

export function usesContinuousPlayback(sound: SoundDefinition): boolean {
  const count = sound.playback.loop?.count ?? 1;
  const pause = sound.playback.loop?.pause;
  const hasPause = pause?.some((duration) => parseDurationMs(duration, 0) > 0) ?? false;
  return (count === 'infinite' || count > 1) && !hasPause;
}

export function isAudibleActive(voice: ActiveSoundInstance): boolean {
  return voice.state === 'starting' || voice.state === 'playing' || voice.state === 'stopping';
}

export function countAudibleActive(voices: readonly ActiveSoundInstance[]): number {
  return voices.filter(isAudibleActive).length;
}

export function distanceBetween(a: Vector3, b: Vector3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}
