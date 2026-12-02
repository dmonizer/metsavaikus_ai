import { parseDistanceM } from '../clocks';
import type { ConcurrencyPolicy, SoundDefinition, Vector3 } from '../types';
import { countAudibleActive, distanceBetween, isAudibleActive, type ActiveSoundInstance } from './voiceInstance';

export interface VoiceEviction {
  target: ActiveSoundInstance;
  release: 'dispose' | 'virtualise';
}

export type AdmissionPlan =
  | { action: 'accept'; evictions: readonly VoiceEviction[] }
  | { action: 'reject'; reason: string }
  | { action: 'queue'; rejectReason: string };

export interface AdmissionRequest {
  instances: readonly ActiveSoundInstance[];
  sound: SoundDefinition;
  isAudition: boolean;
  maxGlobalActiveVoices: number;
  busMaxInstances: number | undefined;
}

export interface SpawnVirtualisationRequest {
  instances: readonly ActiveSoundInstance[];
  sound: SoundDefinition;
  isAudition: boolean;
  position: Vector3 | null;
  listenerPosition: Vector3;
  maxGlobalActiveVoices: number;
  evictedCount: number;
}

type CandidateOutcome =
  | { kind: 'none' }
  | { kind: 'reject'; reason: string }
  | { kind: 'evict'; target: ActiveSoundInstance };

const AUDITION_PRIORITY_FLOOR = 85;

export function resolveVoicePriority(sound: SoundDefinition, isAudition: boolean): number {
  const basePriority = sound.playback.priority ?? 50;
  return isAudition ? Math.max(basePriority, AUDITION_PRIORITY_FLOOR) : basePriority;
}

export function planAdmission(request: AdmissionRequest): AdmissionPlan {
  const { instances, sound, isAudition, maxGlobalActiveVoices, busMaxInstances } = request;
  const policy = sound.playback.concurrencyPolicy ?? 'allow';
  const newPriority = resolveVoicePriority(sound, isAudition);
  const matchesAuditionScope = (voice: ActiveSoundInstance) =>
    isAudition ? voice.isAudition : !voice.isAudition;

  const sameDefinition = instances.filter(
    (voice) => voice.sound.id === sound.id && isAudibleActive(voice) && matchesAuditionScope(voice)
  );
  const sameBus = instances.filter(
    (voice) => voice.sound.bus === sound.bus && isAudibleActive(voice) && matchesAuditionScope(voice)
  );
  const maxDefinition = sound.playback.maxInstances;
  const definitionFull = maxDefinition !== undefined && sameDefinition.length >= maxDefinition;
  const busFull = busMaxInstances !== undefined && sameBus.length >= busMaxInstances;

  const evictions: VoiceEviction[] = [];
  if (definitionFull || busFull) {
    if (policy === 'reject_new') {
      return { action: 'reject', reason: 'concurrency reject_new' };
    }
    if (policy === 'queue') {
      return { action: 'queue', rejectReason: 'queued' };
    }
    const outcome = planCandidateEviction(policy, definitionFull ? sameDefinition : sameBus, newPriority);
    if (outcome.kind === 'reject') {
      return { action: 'reject', reason: outcome.reason };
    }
    if (outcome.kind === 'evict') {
      evictions.push({ target: outcome.target, release: 'dispose' });
    }
  }

  const activeAfterLimits = countAudibleActive(instances) - evictions.length;
  if (activeAfterLimits >= maxGlobalActiveVoices && policy !== 'virtualise') {
    const remaining = instances.filter(
      (voice) => isAudibleActive(voice) && !evictions.some((eviction) => eviction.target === voice)
    );
    const lowest = remaining.length > 0 ? firstMinimum(remaining, (voice) => voice.priority) : undefined;
    if (lowest && lowest.priority < newPriority) {
      evictions.push({
        target: lowest,
        release: lowest.loopCountTarget === 'infinite' ? 'virtualise' : 'dispose',
      });
    } else if (policy === 'queue') {
      return { action: 'queue', rejectReason: 'queued_global_budget' };
    } else {
      return { action: 'reject', reason: 'global_voice_budget_full' };
    }
  }

  return { action: 'accept', evictions };
}

export function planSpawnVirtualisation(request: SpawnVirtualisationRequest): boolean {
  const policy = request.sound.playback.concurrencyPolicy ?? 'allow';
  if (request.isAudition || policy !== 'virtualise') return false;
  const activeAfterLimits = countAudibleActive(request.instances) - request.evictedCount;
  if (activeAfterLimits >= request.maxGlobalActiveVoices) return true;
  if (!request.position || request.sound.spatial.mode === 'non_spatial') return false;
  const maxDistanceM = parseDistanceM(request.sound.spatial.maximumDistanceM, 200);
  return distanceBetween(request.position, request.listenerPosition) > maxDistanceM;
}

function planCandidateEviction(
  policy: ConcurrencyPolicy,
  candidates: readonly ActiveSoundInstance[],
  newPriority: number
): CandidateOutcome {
  if (candidates.length === 0) return { kind: 'none' };
  if (policy === 'restart') {
    return { kind: 'evict', target: candidates[0] };
  }
  if (policy === 'replace_oldest') {
    return { kind: 'evict', target: firstMinimum(candidates, (voice) => voice.startedAtRealMs) };
  }
  if (policy === 'replace_quietest') {
    const quietest = firstMinimum(candidates, (voice) => voice.currentEnvelopeGain * voice.baseVolume);
    return quietest.priority <= newPriority
      ? { kind: 'evict', target: quietest }
      : { kind: 'reject', reason: 'existing priority higher' };
  }
  if (policy === 'replace_lowest_priority') {
    const lowest = firstMinimum(candidates, (voice) => voice.priority);
    return lowest.priority < newPriority
      ? { kind: 'evict', target: lowest }
      : { kind: 'reject', reason: 'no lower priority voice' };
  }
  return { kind: 'none' };
}

function firstMinimum<T>(items: readonly T[], score: (item: T) => number): T {
  return items.reduce((best, item) => (score(item) < score(best) ? item : best));
}
