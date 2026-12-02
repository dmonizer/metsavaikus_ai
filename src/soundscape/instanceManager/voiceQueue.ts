import type { SoundDefinition, Vector3 } from '../types';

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

export class VoiceQueue {
  private requests: QueuedSoundRequest[] = [];

  get size(): number {
    return this.requests.length;
  }

  enqueue(request: QueuedSoundRequest): void {
    this.requests.push(request);
  }

  takePending(): QueuedSoundRequest[] {
    const pending = this.requests;
    this.requests = [];
    return pending;
  }

  retain(requests: readonly QueuedSoundRequest[]): void {
    if (requests.length > 0) {
      this.requests.push(...requests);
    }
  }

  clear(): void {
    this.requests = [];
  }
}
