import type { AcousticEnvironmentManager } from '../acoustics';
import type { DisturbanceManager } from '../disturbanceManager';
import type { AudioMixer } from '../mixer';
import type { ActiveVoiceSnapshot, Vector3 } from '../types';
import { distanceBetween, type ActiveSoundInstance } from './voiceInstance';

const FULL_BAND_LOWPASS_HZ = 20000;

export function buildActiveVoiceSnapshots(
  voices: readonly ActiveSoundInstance[],
  listenerPos: Vector3,
  mixer: AudioMixer,
  acoustics: AcousticEnvironmentManager,
  disturbances: DisturbanceManager,
  nowSimMs: number
): ActiveVoiceSnapshot[] {
  return voices.map((voice) =>
    voice.isAudition
      ? auditionSnapshot(voice, mixer)
      : spatialSnapshot(voice, listenerPos, mixer, acoustics, disturbances, nowSimMs)
  );
}

function auditionSnapshot(voice: ActiveSoundInstance, mixer: AudioMixer): ActiveVoiceSnapshot {
  const effectiveGain =
    voice.currentEnvelopeGain * voice.baseVolume * mixer.getEffectiveGain(voice.sound.bus);
  return {
    instanceId: voice.instanceId,
    soundId: voice.sound.id,
    assetId: voice.asset.id,
    bus: voice.sound.bus,
    state: voice.state,
    spatialMode: 'non_spatial',
    position: null,
    distanceM: null,
    effectiveGain: Math.round(effectiveGain * 1000) / 1000,
    lowpassHz: FULL_BAND_LOWPASS_HZ,
    pitch: Math.round(voice.pitch * 100) / 100,
    loopCountTarget: voice.loopCountTarget,
    loopsCompleted: voice.loopsCompleted,
    elapsedSec: Math.round(voice.elapsedSec * 10) / 10,
    durationSec: Math.round(voice.durationSec * 10) / 10,
    reason: voice.reason,
    isAudition: true,
    userPaused: voice.userPaused,
  };
}

function spatialSnapshot(
  voice: ActiveSoundInstance,
  listenerPos: Vector3,
  mixer: AudioMixer,
  acoustics: AcousticEnvironmentManager,
  disturbances: DisturbanceManager,
  nowSimMs: number
): ActiveVoiceSnapshot {
  const distanceM = voice.position
    ? Math.round(distanceBetween(voice.position, listenerPos) * 10) / 10
    : null;
  const propagation = acoustics.evaluatePropagation({
    busId: voice.sound.bus,
    spatialMode: voice.sound.spatial.mode,
    environmentalAcoustics: voice.sound.spatial.environmentalAcoustics ?? true,
    occlusionEnabled: voice.sound.spatial.occlusion ?? false,
    bypassBusEnvironmental: mixer.bypassesEnvironmentalAttenuation(voice.sound.bus),
    sourceInsideSameStructure: voice.sourceInsideSameStructure,
    sourceStructureId: voice.sourceStructureId,
    listenerStructureId: null,
    soundTags: voice.sound.tags,
  });
  const suppression = disturbances.evaluateSuppression({
    soundId: voice.sound.id,
    busId: voice.sound.bus,
    tags: voice.sound.tags,
    position: voice.position ?? listenerPos,
    simTimeMs: nowSimMs,
    mixer,
    exemptFromDisturbance: voice.exemptFromDisturbance,
  });
  const effectiveGain =
    voice.currentEnvelopeGain *
    voice.baseVolume *
    mixer.getEffectiveGain(voice.sound.bus) *
    propagation.gainMultiplier *
    suppression.gainMultiplier;

  return {
    instanceId: voice.instanceId,
    soundId: voice.sound.id,
    assetId: voice.asset.id,
    bus: voice.sound.bus,
    state: voice.state,
    spatialMode: voice.sound.spatial.mode,
    position: voice.position ? { ...voice.position } : null,
    distanceM,
    effectiveGain: Math.round(effectiveGain * 1000) / 1000,
    lowpassHz: propagation.lowpassHz,
    pitch: Math.round(voice.pitch * 100) / 100,
    loopCountTarget: voice.loopCountTarget,
    loopsCompleted: voice.loopsCompleted,
    elapsedSec: Math.round(voice.elapsedSec * 10) / 10,
    durationSec: Math.round(voice.durationSec * 10) / 10,
    reason: voice.reason,
    isAudition: false,
    userPaused: voice.userPaused,
  };
}
