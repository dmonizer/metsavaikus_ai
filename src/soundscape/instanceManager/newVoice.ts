import type { AudioBackend } from '../audioBackend';
import type { AudioMixer } from '../mixer';
import type { SeededRng } from '../clocks';
import type {
  AssetDefinition,
  SoundDefinition,
  SpatialQueryProvider,
  Vector3,
  WorldContext,
} from '../types';
import { planSpawnVirtualisation } from './admission';
import { resolveSpawnPosition, resolveVoiceLevels } from './spawnParameters';
import type { ActiveSoundInstance } from './voiceInstance';

export interface SpawnVoiceParams {
  sound: SoundDefinition;
  assetsMap: ReadonlyMap<string, AssetDefinition>;
  world: WorldContext;
  backend: AudioBackend;
  mixer: AudioMixer;
  rng: SeededRng;
  nowRealMs: number;
  maxGlobalActiveVoices: number;
  spatialQuery?: SpatialQueryProvider;
  emitterId?: string;
  explicitPosition?: Vector3;
  sourceStructureId?: string | null;
  sourceInsideSameStructure?: boolean;
  reason?: string;
  exemptFromDisturbance?: boolean;
  volumeScale?: number;
  pitchScale?: number;
  allowRequeue?: boolean;
  isAudition?: boolean;
}

export interface SpawnVoiceResult {
  started: boolean;
  virtualised: boolean;
  rejectedReason?: string;
  instance?: ActiveSoundInstance;
}

export interface NewVoiceRequest {
  sound: SoundDefinition;
  world: WorldContext;
  rng: SeededRng;
  instances: readonly ActiveSoundInstance[];
  nowRealMs: number;
  emitterId: string;
  priority: number;
  explicitPosition?: Vector3;
  spatialQuery?: SpatialQueryProvider;
  sourceStructureId: string | null;
  sourceInsideSameStructure: boolean;
  reason: string;
  exemptFromDisturbance: boolean;
  volumeScale: number;
  pitchScale: number;
  isAudition: boolean;
  maxGlobalActiveVoices: number;
  evictedCount: number;
}

export interface NewVoiceAllocator {
  pickAsset(sound: SoundDefinition): AssetDefinition | null;
  allocateInstanceId(): string;
}

export type NewVoicePlan =
  | { ok: true; voice: ActiveSoundInstance; virtualised: boolean }
  | { ok: false; rejectedReason: string };

export function resolveEmitterId(
  sound: SoundDefinition,
  emitterId: string | undefined,
  isAudition: boolean
): string {
  return isAudition ? `audition:${sound.id}` : (emitterId ?? `${sound.id}:default`);
}

export function reverseStoppingVoice(
  instances: readonly ActiveSoundInstance[],
  sound: SoundDefinition,
  emitterId: string,
  isAudition: boolean,
  reason: string
): ActiveSoundInstance | undefined {
  const stopping = instances.find(
    (voice) =>
      voice.sound.id === sound.id &&
      voice.emitterId === emitterId &&
      voice.isAudition === isAudition &&
      voice.state === 'stopping'
  );
  if (!stopping) return undefined;
  stopping.state = 'playing';
  stopping.stoppingStartedAtRealMs = null;
  stopping.targetEnvelopeGain = 1;
  stopping.reason = `${reason} (fade reversed)`;
  return stopping;
}

export function planNewVoice(
  request: NewVoiceRequest,
  allocator: NewVoiceAllocator
): NewVoicePlan {
  const placement = request.isAudition
    ? { ok: true, pos: null }
    : resolveSpawnPosition(
        request.sound,
        request.world,
        request.rng,
        request.spatialQuery,
        request.explicitPosition
      );
  if (!placement.ok) {
    return { ok: false, rejectedReason: 'feature placement failed' };
  }

  const asset = allocator.pickAsset(request.sound);
  if (!asset) {
    return { ok: false, rejectedReason: 'no valid asset' };
  }

  const { baseVolume, pitch, fadeInSec, fadeOutSec } = resolveVoiceLevels(
    request.sound,
    asset,
    request.rng,
    { volumeScale: request.volumeScale, pitchScale: request.pitchScale, audition: request.isAudition }
  );

  const virtualised = planSpawnVirtualisation({
    instances: request.instances,
    sound: request.sound,
    isAudition: request.isAudition,
    position: placement.pos,
    listenerPosition: request.world.listener.position,
    maxGlobalActiveVoices: request.maxGlobalActiveVoices,
    evictedCount: request.evictedCount,
  });

  const voice: ActiveSoundInstance = {
    instanceId: allocator.allocateInstanceId(),
    sound: request.sound,
    asset,
    emitterId: request.emitterId,
    state: virtualised ? 'virtualised' : fadeInSec > 0 ? 'starting' : 'playing',
    backendHandle: null,
    position: placement.pos,
    sourceStructureId: request.sourceStructureId,
    sourceInsideSameStructure: request.sourceInsideSameStructure,
    baseVolume,
    pitch,
    priority: request.priority,
    fadeInSec,
    fadeOutSec,
    currentEnvelopeGain: fadeInSec > 0 ? 0 : 1,
    targetEnvelopeGain: 1,
    startedAtRealMs: request.nowRealMs,
    stoppingStartedAtRealMs: null,
    loopCountTarget: request.sound.playback.loop?.count ?? 1,
    loopsCompleted: 0,
    elapsedSec: 0,
    durationSec: asset.durationSec ?? 2.0,
    pendingWaitSec: 0,
    pauseBetweenLoopsUntilRealMs: null,
    resumeOffsetSec: 0,
    reason: request.reason,
    exemptFromDisturbance: request.exemptFromDisturbance || request.isAudition,
    isAudition: request.isAudition,
    userPaused: false,
  };

  return { ok: true, voice, virtualised };
}
