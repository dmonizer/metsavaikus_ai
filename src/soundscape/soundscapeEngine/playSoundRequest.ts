import type { ActiveSoundInstance } from '../instanceManager';
import type { SoundDefinition, SimulationEvent, Vector3, WorldContext } from '../types';

export interface PlaySoundRequest {
  world: WorldContext;
  originEvent?: SimulationEvent;
  explicitPosition?: Vector3;
  emitterId?: string;
  sourceStructureId?: string | null;
  sourceInsideSameStructure?: boolean;
  reason?: string;
  exemptFromDisturbance?: boolean;
  volumeScale?: number;
  pitchScale?: number;
  skipQuotaRecord?: boolean;
  isAudition?: boolean;
}

export type PlaySound = (sound: SoundDefinition, request: PlaySoundRequest) => ActiveSoundInstance | null;
