import { parseDurationMs, SeededRng } from '../clocks';
import type { SoundDefinition, SpatialQueryProvider, Vector3, WorldContext } from '../types';
import { resolveSpawnPosition } from './spawnParameters';

export interface QueuedSoundRequest {
  sound: SoundDefinition;
  emitterId: string;
  position: Vector3 | null;
  enqueuedAtRealMs: number;
  maxQueueAgeMs: number;
  sourceStructureId: string | null;
  sourceInsideSameStructure: boolean;
  reason: string;
  exemptFromDisturbance: boolean;
}

export interface QueueEnqueueParams {
  sound: SoundDefinition;
  emitterId: string;
  world: WorldContext;
  rng: SeededRng;
  nowRealMs: number;
  spatialQuery: SpatialQueryProvider | undefined;
  explicitPosition: Vector3 | undefined;
  sourceStructureId: string | null;
  sourceInsideSameStructure: boolean;
  reason: string;
  exemptFromDisturbance: boolean;
}

export interface QueueDrainPort {
  activeVoiceCount(): number;
  attempt(request: QueuedSoundRequest): { started: boolean; virtualised: boolean; rejectedReason?: string };
}

export const DEFAULT_MAX_QUEUE_AGE_MS = 350;

export function buildQueuedRequest(params: QueueEnqueueParams): QueuedSoundRequest | null {
  const placement = resolveSpawnPosition(
    params.sound,
    params.world,
    params.rng,
    params.spatialQuery,
    params.explicitPosition
  );
  if (!placement.ok) return null;
  return {
    sound: params.sound,
    emitterId: params.emitterId,
    position: placement.pos,
    enqueuedAtRealMs: params.nowRealMs,
    maxQueueAgeMs: parseDurationMs(params.sound.playback.maxQueueAgeMs, DEFAULT_MAX_QUEUE_AGE_MS),
    sourceStructureId: params.sourceStructureId,
    sourceInsideSameStructure: params.sourceInsideSameStructure,
    reason: params.reason,
    exemptFromDisturbance: params.exemptFromDisturbance,
  };
}

export class VoiceQueue {
  private requests: QueuedSoundRequest[] = [];

  get size(): number {
    return this.requests.length;
  }

  enqueue(request: QueuedSoundRequest): void {
    this.requests.push(request);
  }

  drain(nowRealMs: number, maxGlobalActiveVoices: number, port: QueueDrainPort): void {
    if (this.requests.length === 0) return;
    const pending = this.requests;
    this.requests = [];
    const retained: QueuedSoundRequest[] = [];
    for (const request of pending) {
      if (nowRealMs - request.enqueuedAtRealMs > request.maxQueueAgeMs) {
        continue;
      }
      if (port.activeVoiceCount() >= maxGlobalActiveVoices) {
        retained.push(request);
        continue;
      }
      const result = port.attempt(request);
      if (!result.started && !result.virtualised && result.rejectedReason === 'concurrency_busy') {
        retained.push(request);
      }
    }
    this.retain(retained);
  }

  clear(): void {
    this.requests = [];
  }

  private retain(requests: readonly QueuedSoundRequest[]): void {
    if (requests.length > 0) {
      this.requests.push(...requests);
    }
  }
}
