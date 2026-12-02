import { parseDistanceM, parseDurationMs, SeededRng } from '../clocks';
import type { AcousticEnvironmentManager } from '../acoustics';
import type { BackendVoiceHandle, StartVoiceParams, UpdateVoiceParams } from '../audioBackend';
import type { DisturbanceManager } from '../disturbanceManager';
import type { AudioMixer } from '../mixer';
import type {
  AssetDefinition,
  SoundDefinition,
  SpatialMode,
  SpatialQueryProvider,
  WorldContext,
} from '../types';
import {
  countAudibleActive,
  distanceBetween,
  usesContinuousPlayback,
  type ActiveSoundInstance,
} from './voiceInstance';
import { buildVoiceSource, type VoiceSourceSpatial } from './voiceSource';

export interface VoiceTransport {
  nextAsset(sound: SoundDefinition): AssetDefinition | undefined;
  startVoice(params: StartVoiceParams): BackendVoiceHandle;
  updateVoice(handle: BackendVoiceHandle, params: UpdateVoiceParams): void;
  releaseVoice(voice: ActiveSoundInstance, fadeSec: number): void;
  stopVoice(voice: ActiveSoundInstance): void;
}

export interface VoiceStepTiming {
  dtRealSec: number;
  nowRealMs: number;
}

export interface ActiveVoiceStepContext extends VoiceStepTiming {
  nowSimMs: number;
  world: WorldContext;
  mixer: AudioMixer;
  acoustics: AcousticEnvironmentManager;
  disturbances: DisturbanceManager;
  rng: SeededRng;
  instances: readonly ActiveSoundInstance[];
  maxGlobalActiveVoices: number;
  spatialQuery?: SpatialQueryProvider;
}

export interface AuditionVoiceStepContext extends VoiceStepTiming {
  mixer: AudioMixer;
}

const PENDING_LOAD_TIMEOUT_SEC = 8.0;
const FULL_BAND_LOWPASS_HZ = 20000;

export function advanceActiveVoice(
  voice: ActiveSoundInstance,
  context: ActiveVoiceStepContext,
  transport: VoiceTransport
): boolean {
  if (!voice.isAudition && isAttachedToListener(voice.sound.spatial.mode)) {
    voice.position = { ...context.world.listener.position };
    voice.sourceStructureId = context.world.structure.id;
    voice.sourceInsideSameStructure = worldStructureIsEnclosed(context.world);
  }

  if (voice.pauseBetweenLoopsUntilRealMs !== null) {
    if (context.nowRealMs >= voice.pauseBetweenLoopsUntilRealMs) {
      voice.pauseBetweenLoopsUntilRealMs = null;
      voice.elapsedSec = 0;
      if (voice.state !== 'virtualised' && !voice.backendHandle) {
        restartAfterLoopPause(voice, context.mixer, transport, 'audition_aware');
      }
    }
  } else if (voice.backendHandle?.isPendingLoad && voice.pendingWaitSec < PENDING_LOAD_TIMEOUT_SEC) {
    voice.pendingWaitSec += context.dtRealSec;
  } else if (!advanceClipPosition(voice, context, transport)) {
    return false;
  }

  if (!advanceEnvelope(voice, context.dtRealSec, transport)) {
    return false;
  }

  const maxDistanceM = parseDistanceM(voice.sound.spatial.maximumDistanceM, 200);
  const distanceM = voice.position ? distanceBetween(voice.position, context.world.listener.position) : 0;

  if (voice.state === 'virtualised') {
    const budgetAvailable = countAudibleActive(context.instances) < context.maxGlobalActiveVoices;
    if (budgetAvailable && (voice.sound.spatial.mode === 'non_spatial' || distanceM <= maxDistanceM * 0.92)) {
      voice.state = 'playing';
      voice.backendHandle = transport.startVoice(
        buildVoiceSource(voice, {
          gain: 0.001,
          loop: usesContinuousPlayback(voice.sound),
          offsetSec: voice.elapsedSec,
          spatial: 'sound',
        })
      );
    }
    return false;
  }

  if (
    !voice.isAudition &&
    voice.sound.spatial.mode !== 'non_spatial' &&
    distanceM > maxDistanceM * 1.15 &&
    voice.loopCountTarget === 'infinite'
  ) {
    voice.state = 'virtualised';
    transport.releaseVoice(voice, 0.05);
    return false;
  }

  if (voice.backendHandle) {
    transport.updateVoice(voice.backendHandle, resolveAcousticUpdate(voice, context));
  }
  return true;
}

export function advanceAuditionVoice(
  voice: ActiveSoundInstance,
  context: AuditionVoiceStepContext,
  transport: VoiceTransport
): void {
  if (voice.pauseBetweenLoopsUntilRealMs !== null) {
    if (context.nowRealMs >= voice.pauseBetweenLoopsUntilRealMs) {
      voice.pauseBetweenLoopsUntilRealMs = null;
      voice.elapsedSec = 0;
      if (!voice.backendHandle) {
        restartAfterLoopPause(voice, context.mixer, transport, 'detached');
      }
    }
  } else if (voice.backendHandle?.isPendingLoad && voice.pendingWaitSec < PENDING_LOAD_TIMEOUT_SEC) {
    voice.pendingWaitSec += context.dtRealSec;
  } else {
    voice.elapsedSec += context.dtRealSec * voice.pitch;
    const duration = Math.max(0.1, voice.backendHandle?.durationSec ?? voice.durationSec);
    if (voice.elapsedSec >= duration) {
      voice.loopsCompleted += 1;
      const targetLoops = voice.loopCountTarget;
      if (targetLoops !== 'infinite' && voice.loopsCompleted >= targetLoops) {
        transport.stopVoice(voice);
        return;
      }
      voice.elapsedSec %= duration;
    }
  }

  if (voice.state === 'stopping') {
    transport.stopVoice(voice);
    return;
  }

  if (voice.backendHandle) {
    transport.updateVoice(voice.backendHandle, {
      gain: voice.currentEnvelopeGain * voice.baseVolume * context.mixer.getEffectiveGain(voice.sound.bus),
      pitch: voice.pitch,
      lowpassHz: FULL_BAND_LOWPASS_HZ,
      position: null,
    });
  }
}

function advanceClipPosition(
  voice: ActiveSoundInstance,
  context: ActiveVoiceStepContext,
  transport: VoiceTransport
): boolean {
  voice.elapsedSec += context.dtRealSec * voice.pitch;
  const duration = Math.max(0.1, voice.backendHandle?.durationSec ?? voice.durationSec);
  if (voice.elapsedSec < duration) return true;

  voice.loopsCompleted += 1;
  const targetLoops = voice.loopCountTarget;
  if (targetLoops !== 'infinite' && voice.loopsCompleted >= targetLoops) {
    transport.stopVoice(voice);
    return false;
  }
  const pause = voice.sound.playback.loop?.pause;
  if (pause) {
    const pauseMs = context.rng.range(parseDurationMs(pause[0], 0), parseDurationMs(pause[1], 0));
    if (pauseMs > 0 || !usesContinuousPlayback(voice.sound)) {
      transport.releaseVoice(voice, 0.04);
      voice.pauseBetweenLoopsUntilRealMs = context.nowRealMs + pauseMs;
    }
  }
  voice.elapsedSec %= duration;
  return true;
}

function advanceEnvelope(
  voice: ActiveSoundInstance,
  dtRealSec: number,
  transport: VoiceTransport
): boolean {
  if (voice.state === 'starting') {
    if (voice.fadeInSec <= 0.001) {
      voice.currentEnvelopeGain = 1;
      voice.state = 'playing';
      return true;
    }
    voice.currentEnvelopeGain = Math.min(1, voice.currentEnvelopeGain + dtRealSec / voice.fadeInSec);
    if (voice.currentEnvelopeGain >= 0.999) {
      voice.currentEnvelopeGain = 1;
      voice.state = 'playing';
    }
    return true;
  }

  if (voice.state === 'playing') {
    if (voice.currentEnvelopeGain < 1) {
      const rate = voice.fadeInSec > 0.01 ? 1 / voice.fadeInSec : 6;
      voice.currentEnvelopeGain = Math.min(1, voice.currentEnvelopeGain + dtRealSec * rate);
    }
    return true;
  }

  if (voice.state === 'stopping') {
    if (voice.fadeOutSec <= 0.001) {
      transport.stopVoice(voice);
      return false;
    }
    voice.currentEnvelopeGain = Math.max(0, voice.currentEnvelopeGain - dtRealSec / voice.fadeOutSec);
    if (voice.currentEnvelopeGain <= 0.002) {
      transport.stopVoice(voice);
      return false;
    }
  }
  return true;
}

function resolveAcousticUpdate(
  voice: ActiveSoundInstance,
  context: ActiveVoiceStepContext
): UpdateVoiceParams {
  const busGain = context.mixer.getEffectiveGain(voice.sound.bus);
  if (voice.isAudition) {
    return {
      gain: voice.currentEnvelopeGain * voice.baseVolume * busGain,
      pitch: voice.pitch,
      lowpassHz: FULL_BAND_LOWPASS_HZ,
      position: null,
    };
  }

  const bypassBusEnvironmental = context.mixer.bypassesEnvironmentalAttenuation(voice.sound.bus);
  const occlusionFactor =
    voice.sound.spatial.occlusion && voice.position && context.spatialQuery?.computeOcclusionFactor
      ? context.spatialQuery.computeOcclusionFactor(context.world.listener.position, voice.position)
      : 0;

  const propagation = context.acoustics.evaluatePropagation({
    busId: voice.sound.bus,
    spatialMode: voice.sound.spatial.mode,
    environmentalAcoustics: voice.sound.spatial.environmentalAcoustics ?? true,
    occlusionEnabled: voice.sound.spatial.occlusion ?? false,
    bypassBusEnvironmental,
    sourceInsideSameStructure: voice.sourceInsideSameStructure,
    sourceStructureId: voice.sourceStructureId,
    listenerStructureId: context.world.structure.id,
    occlusionFactor,
    soundTags: voice.sound.tags,
  });

  const suppression = context.disturbances.evaluateSuppression({
    soundId: voice.sound.id,
    busId: voice.sound.bus,
    tags: voice.sound.tags,
    position: voice.position ?? context.world.listener.position,
    simTimeMs: context.nowSimMs,
    mixer: context.mixer,
    exemptFromDisturbance: voice.exemptFromDisturbance,
  });

  return {
    gain:
      voice.currentEnvelopeGain *
      voice.baseVolume *
      busGain *
      propagation.gainMultiplier *
      suppression.gainMultiplier,
    pitch: voice.pitch,
    lowpassHz: propagation.lowpassHz,
    position: voice.position,
  };
}

function restartAfterLoopPause(
  voice: ActiveSoundInstance,
  mixer: AudioMixer,
  transport: VoiceTransport,
  spatial: VoiceSourceSpatial
): void {
  const nextAsset = transport.nextAsset(voice.sound) ?? voice.asset;
  voice.asset = nextAsset;
  voice.durationSec = nextAsset.durationSec ?? voice.durationSec;
  voice.backendHandle = transport.startVoice(
    buildVoiceSource(voice, {
      gain: voice.currentEnvelopeGain * voice.baseVolume * mixer.getEffectiveGain(voice.sound.bus),
      loop: false,
      offsetSec: 0,
      spatial,
    })
  );
}

function isAttachedToListener(mode: SpatialMode): boolean {
  return mode === 'player_attached' || mode === 'listener_relative';
}

function worldStructureIsEnclosed(world: WorldContext): boolean {
  return world.structure.quality !== 'outdoor';
}
