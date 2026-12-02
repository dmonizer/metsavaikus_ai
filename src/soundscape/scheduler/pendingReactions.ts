import type { EventReactionDefinition, PersistedSoundscapeState, SimulationEvent } from '../types';

const STALE_REPLAY_TOLERANCE_MS = 2000;

export interface PendingReactionEntry {
  id: string;
  reaction: EventReactionDefinition;
  executeAtSimMs: number;
  executeAtRealMs: number;
  useSimClock: boolean;
  sourceEvent: SimulationEvent;
  reservedQuotaKey?: string;
}

export function reactionUsesSimClock(reaction: EventReactionDefinition): boolean {
  return (reaction.clock ?? 'simulation') === 'simulation';
}

export function createPendingReactionEntry(params: {
  id: string;
  reaction: EventReactionDefinition;
  delayMs: number;
  nowSimMs: number;
  nowRealMs: number;
  sourceEvent: SimulationEvent;
  reservedQuotaKey?: string;
}): PendingReactionEntry {
  return {
    id: params.id,
    reaction: params.reaction,
    executeAtSimMs: params.nowSimMs + params.delayMs,
    executeAtRealMs: params.nowRealMs + params.delayMs,
    useSimClock: reactionUsesSimClock(params.reaction),
    sourceEvent: params.sourceEvent,
    reservedQuotaKey: params.reservedQuotaKey,
  };
}

export function isPendingReactionDue(
  entry: PendingReactionEntry,
  nowSimMs: number,
  nowRealMs: number
): boolean {
  return entry.useSimClock ? nowSimMs >= entry.executeAtSimMs : nowRealMs >= entry.executeAtRealMs;
}

export function partitionDuePendingReactions(
  entries: readonly PendingReactionEntry[],
  nowSimMs: number,
  nowRealMs: number
): { due: PendingReactionEntry[]; remaining: PendingReactionEntry[] } {
  const due: PendingReactionEntry[] = [];
  const remaining: PendingReactionEntry[] = [];
  for (const entry of entries) {
    if (isPendingReactionDue(entry, nowSimMs, nowRealMs)) due.push(entry);
    else remaining.push(entry);
  }
  return { due, remaining };
}

export function clampPendingReactionTimers(
  entries: readonly PendingReactionEntry[],
  nowSimMs: number,
  backDeltaMs: number
): void {
  for (const entry of entries) {
    if (entry.useSimClock && entry.executeAtSimMs > nowSimMs) {
      entry.executeAtSimMs = Math.max(nowSimMs, entry.executeAtSimMs - backDeltaMs);
    }
  }
}

export function toPersistedPendingReactions(
  entries: readonly PendingReactionEntry[]
): PersistedSoundscapeState['pendingReactions'] {
  return entries.map((entry) => ({
    id: entry.id,
    reactionId: entry.reaction.id,
    executeAtSimMs: entry.executeAtSimMs,
    sourceEvent: entry.sourceEvent,
    reservedQuotaKey: entry.reservedQuotaKey,
  }));
}

export function restorePendingReactionQueue(params: {
  saved: PersistedSoundscapeState['pendingReactions'];
  reactions: readonly EventReactionDefinition[];
  nowSimMs: number;
  nowRealMs: number;
}): PendingReactionEntry[] {
  const { saved, reactions, nowSimMs, nowRealMs } = params;
  const reactionsById = new Map(reactions.map((reaction) => [reaction.id, reaction]));
  const restored: PendingReactionEntry[] = [];
  for (const persisted of saved) {
    const reaction = reactionsById.get(persisted.reactionId);
    if (!reaction) continue;
    if (persisted.executeAtSimMs < nowSimMs - STALE_REPLAY_TOLERANCE_MS) continue;
    const remainingMs = Math.max(0, persisted.executeAtSimMs - nowSimMs);
    restored.push({
      id: persisted.id,
      reaction,
      executeAtSimMs: persisted.executeAtSimMs,
      executeAtRealMs: nowRealMs + remainingMs,
      useSimClock: reactionUsesSimClock(reaction),
      sourceEvent: persisted.sourceEvent,
      reservedQuotaKey: persisted.reservedQuotaKey,
    });
  }
  return restored;
}
