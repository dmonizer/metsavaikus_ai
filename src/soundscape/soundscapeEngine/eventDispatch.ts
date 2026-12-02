import type { Clock } from '../clocks';
import type { ConditionEvaluator } from '../conditionEvaluator';
import type { NormalizedSoundscapeConfig } from '../configSchema';
import type { DisturbanceManager } from '../disturbanceManager';
import type { EmitEventInput } from '../eventBus';
import type { AudioMixer } from '../mixer';
import type { RuleScheduler } from '../scheduler';
import type { EventReactionDefinition, SimulationEvent, SoundDefinition, Vector3, WorldContext } from '../types';
import { playMaterialEventSounds, type MaterialEventSoundContext } from './materialEventSounds';

export interface EventProcessingContext extends MaterialEventSoundContext {
  world(): WorldContext | null;
  realClock: Clock;
  scheduler: RuleScheduler;
  evaluator: ConditionEvaluator;
  disturbances: DisturbanceManager;
  mixer: AudioMixer;
  observers: ReadonlySet<(event: SimulationEvent) => void>;
  emit<T = Record<string, unknown>>(input: EmitEventInput<T>): SimulationEvent<T> | null;
  refreshRuleDiagnostics(world: WorldContext, nowSimMs: number, nowRealMs: number): void;
}

export function dispatchEventReactions(ctx: EventProcessingContext, event: SimulationEvent): void {
  for (const obs of ctx.observers) {
    try {
      obs(event);
    } catch {
      // Ignore observer errors
    }
  }
  const world = ctx.world();
  if (!world) return;

  const nowSimMs = event.simulationTimestamp;
  const nowRealMs = ctx.realClock.nowMs();

  // 1. Activate disturbances triggered directly by this event
  ctx.disturbances.handleEvent(event, world.listener.position, ctx.rng);

  // 2. Handle direct event-triggered sound rules
  for (const sound of ctx.config().resolved.sounds) {
    if (sound.trigger.type !== 'event') continue;
    const matches =
      sound.trigger.event === event.type || sound.trigger.events?.includes(event.type);
    if (!matches) continue;

    const check = ctx.scheduler.canTriggerSound({
      sound,
      world,
      evaluator: ctx.evaluator,
      disturbances: ctx.disturbances,
      mixer: ctx.mixer,
      rng: ctx.rng,
      nowSimMs,
      nowRealMs,
      event,
    });
    if (!check.eligible) continue;

    ctx.play(sound, {
      world,
      originEvent: event,
      explicitPosition: event.position,
      reason: `event:${event.type}`,
    });
  }

  // 3. Handle wildlife.call events (resolves species / soundId such as wolf_howl, tawny_owl_hooting, red_fox_screech)
  if (event.type === 'wildlife.call') {
    handleWildlifeCallEvent(ctx, event, world, nowSimMs, nowRealMs);
  }

  // 4. Handle material-profile sound selection for footsteps, impacts, breaks, doors
  playMaterialEventSounds(ctx, event, world);

  // 5. Schedule declarative event reactions (with chain depth / cap / atomic quota reservation)
  ctx.scheduler.scheduleReactionsForEvent({
    event,
    reactions: ctx.config().resolved.reactions,
    soundsMap: ctx.config().soundMap,
    world,
    evaluator: ctx.evaluator,
    disturbances: ctx.disturbances,
    mixer: ctx.mixer,
    rng: ctx.rng,
    nowSimMs,
    nowRealMs,
    maxChainDepth: ctx.config().resolved.engine.maxReactionChainDepth,
    maxEventsPerChain: ctx.config().resolved.engine.maxEventsPerChain,
    maxPendingEvents: ctx.config().resolved.engine.maxPendingEvents,
    onExecuteReaction: (rx, srcEvt) => executeReaction(ctx, rx, srcEvt),
  });

  ctx.refreshRuleDiagnostics(world, nowSimMs, nowRealMs);
}

function resolveWildlifeCallSound(
  ctx: EventProcessingContext,
  rawSpeciesOrId: string
): SoundDefinition | undefined {
  const direct = ctx.config().soundMap.get(rawSpeciesOrId);
  if (direct) return direct;

  const token = rawSpeciesOrId.toLowerCase().trim();
  if (!token) return undefined;

  return ctx.config().resolved.sounds.find(
    (s) =>
      s.bus.startsWith('environment.wildlife') &&
      (s.id.toLowerCase().includes(token) ||
        s.tags?.some((tag) => tag.toLowerCase() === token))
  );
}

function handleWildlifeCallEvent(
  ctx: EventProcessingContext,
  event: SimulationEvent,
  world: WorldContext,
  nowSimMs: number,
  nowRealMs: number
): void {
  const p = event.payload as Record<string, unknown>;
  const rawKey =
    typeof p.soundId === 'string'
      ? p.soundId
      : typeof p.species === 'string'
        ? p.species
        : typeof p.call === 'string'
          ? p.call
          : '';
  if (!rawKey) return;

  const sound = resolveWildlifeCallSound(ctx, rawKey);
  if (!sound) return;

  const force = p.force === true;
  if (!force) {
    const check = ctx.scheduler.canTriggerSound({
      sound,
      world,
      evaluator: ctx.evaluator,
      disturbances: ctx.disturbances,
      mixer: ctx.mixer,
      rng: ctx.rng,
      nowSimMs,
      nowRealMs,
      event,
    });
    if (!check.eligible) return;
  }

  let explicitPosition: Vector3 | undefined;
  const payloadPos = p.position as Partial<Vector3> | undefined;
  if (
    payloadPos &&
    typeof payloadPos.x === 'number' &&
    typeof payloadPos.y === 'number' &&
    typeof payloadPos.z === 'number'
  ) {
    explicitPosition = { x: payloadPos.x, y: payloadPos.y, z: payloadPos.z };
  } else if (event.origin !== 'player' && event.position) {
    explicitPosition = event.position;
  }

  const volumeScale =
    event.intensity !== undefined ? Math.max(0.45, Math.min(1.4, event.intensity)) : 1;

  ctx.play(sound, {
    world,
    originEvent: event,
    explicitPosition,
    reason: `wildlife.call:${rawKey}`,
    exemptFromDisturbance: force,
    skipQuotaRecord: p.skipQuotaRecord === true,
    volumeScale,
  });
}

export function executeReaction(
  ctx: EventProcessingContext,
  rx: EventReactionDefinition,
  srcEvt: SimulationEvent
): void {
  const world = ctx.world();
  if (!world) return;
  const nowSimMs = world.simulationTimeMs;

  if (rx.activateDisturbance) {
    const origin = srcEvt.position ?? world.listener.position;
    ctx.disturbances.activateProfileById(rx.activateDisturbance, origin, nowSimMs, srcEvt.intensity ?? 1, ctx.rng);
  }

  if (rx.playSound) {
    const sound = ctx.config().soundMap.get(rx.playSound);
    if (sound) {
      const pos =
        rx.sourcePositionMode === 'event' && srcEvt.position
          ? srcEvt.position
          : undefined;
      const check = ctx.scheduler.canTriggerSound({
        sound,
        world,
        evaluator: ctx.evaluator,
        disturbances: ctx.disturbances,
        mixer: ctx.mixer,
        rng: ctx.rng,
        nowSimMs,
        nowRealMs: ctx.realClock.nowMs(),
        event: srcEvt,
        exemptFromDisturbance: rx.exemptFromDisturbance,
      });
      if (check.eligible) {
        ctx.play(sound, {
          world,
          originEvent: srcEvt,
          explicitPosition: pos,
          reason: `reaction:${rx.id}`,
          exemptFromDisturbance: rx.exemptFromDisturbance,
        });
      }
    }
  }

  if (rx.emitEvent) {
    ctx.emit({
      type: rx.emitEvent.type,
      origin: rx.emitEvent.origin ?? srcEvt.origin,
      simulationTimestamp: nowSimMs,
      position: srcEvt.position,
      sourceEntityId: srcEvt.sourceEntityId,
      targetEntityId: srcEvt.targetEntityId,
      intensity: rx.emitEvent.intensity ?? srcEvt.intensity,
      correlationId: srcEvt.correlationId ?? srcEvt.id,
      causationId: srcEvt.id,
      chainDepth: srcEvt.chainDepth + 1,
      payload: rx.emitEvent.payload ?? {},
    });
  }
}
