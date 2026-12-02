import { parseDistanceM } from '../clocks';
import type { StartVoiceParams } from '../audioBackend';
import type { ActiveSoundInstance } from './voiceInstance';

export type VoiceSourceSpatial = 'sound' | 'audition_aware' | 'detached';

export interface VoiceSourceOptions {
  gain: number;
  loop: boolean;
  offsetSec: number;
  spatial: VoiceSourceSpatial;
}

const DETACHED_REFERENCE_DISTANCE_M = 5;
const DETACHED_MAXIMUM_DISTANCE_M = 200;
const FULL_BAND_LOWPASS_HZ = 20000;
const WORLD_LOWPASS_HZ = 18000;

export function buildVoiceSource(
  voice: ActiveSoundInstance,
  options: VoiceSourceOptions
): StartVoiceParams {
  const detached = options.spatial === 'detached';
  const auditionSpatial = options.spatial === 'audition_aware' && voice.isAudition;
  const withoutSpatialPosition = detached || auditionSpatial;
  return {
    instanceId: voice.instanceId,
    soundId: voice.sound.id,
    asset: voice.asset,
    busId: voice.sound.bus,
    spatialMode: withoutSpatialPosition ? 'non_spatial' : voice.sound.spatial.mode,
    position: withoutSpatialPosition ? null : voice.position,
    referenceDistanceM: detached
      ? DETACHED_REFERENCE_DISTANCE_M
      : parseDistanceM(voice.sound.spatial.referenceDistanceM, 5),
    maximumDistanceM: detached
      ? DETACHED_MAXIMUM_DISTANCE_M
      : parseDistanceM(voice.sound.spatial.maximumDistanceM, 200),
    rolloffFactor: detached ? 1.0 : (voice.sound.spatial.rolloffFactor ?? 1.0),
    gain: options.gain,
    pitch: voice.pitch,
    lowpassHz: withoutSpatialPosition ? FULL_BAND_LOWPASS_HZ : WORLD_LOWPASS_HZ,
    loop: options.loop,
    offsetSec: options.offsetSec,
  };
}
