import * as THREE from 'three';
import type { InteractiveEntry } from '../../world/architectureAndProps';
import type { DeadfallLogTarget } from '../../world/foliageFactory';
import type { StreamBoulderHoverTarget } from '../../world/streamBoulderPromotion';
import { buildHoverPrompt } from './interactionController/interactionControllerLabels';
import { handleInteractionPrimaryAction } from './interactionController/interactionControllerPrimaryAction';
import { InteractionPropPhysics } from './interactionController/interactionControllerPropPhysics';
import {
  handleInteractionInspect,
  handleInteractionSecondaryAction,
} from './interactionController/interactionControllerSecondaryActions';
import { InteractionTargetResolver } from './interactionController/interactionControllerTargeting';
import type {
  InteractionActionHost,
  InteractionControllerDeps,
  PhysicalOutcomeEvent,
} from './interactionController/interactionControllerTypes';

export {
  getEntryDesc,
  getEntryName,
  getEntryPickupLabel,
  getEntrySecondaryActionLabel,
} from './interactionController/interactionControllerLabels';
export type { InteractionControllerDeps };

export class InteractionController implements InteractionActionHost {
  hoveredObj: InteractiveEntry | null = null;
  hoveredHitPoint: THREE.Vector3 | null = null;
  hoveredStreamBoulder: StreamBoulderHoverTarget | null = null;
  hoveredDeadfall: DeadfallLogTarget | null = null;
  canRefillBogWater = false;
  lastPromptKey = '';

  private readonly targetResolver = new InteractionTargetResolver();
  private readonly propPhysics = new InteractionPropPhysics();

  constructor(readonly deps: InteractionControllerDeps) {}

  clearPrompt(forceNotify = false): void {
    this.canRefillBogWater = false;
    if (
      forceNotify ||
      this.hoveredObj !== null ||
      this.hoveredStreamBoulder !== null ||
      this.hoveredDeadfall !== null ||
      this.lastPromptKey !== ''
    ) {
      this.hoveredObj = null;
      this.hoveredHitPoint = null;
      this.hoveredStreamBoulder = null;
      this.hoveredDeadfall = null;
      this.lastPromptKey = '';
      this.deps.onPromptChange(null);
    }
  }

  emitPhysicalOutcome(opts: PhysicalOutcomeEvent): void {
    this.deps.soundscape.engine.emitEvent({
      type: opts.type,
      origin: opts.origin,
      simulationTimestamp: this.deps.getSimClockMs(),
      position: { x: opts.x, y: opts.y, z: opts.z },
      intensity: opts.intensity,
      correlationId: opts.correlationId,
      dedupeKey: opts.dedupeKey,
      dedupeWindowMs: 120,
      payload: {
        material: opts.material,
        breakable: opts.breakable,
        broken: opts.broken,
      },
    });
    this.deps.sound.playPhysicalImpactFallback(opts.fallbackStrength);
  }

  updateInteractionHover(): void {
    const { camera, player, getPhase, getUiModalOpen, getPropsCtx, getVegetation, getInventory } =
      this.deps;
    const propsCtx = getPropsCtx();
    const vegetation = getVegetation();
    const inventory = getInventory();

    if (!propsCtx || getPhase() !== 'playing' || getUiModalOpen() || player.carrying || player.seatedTent) {
      this.clearPrompt();
      return;
    }

    const targets = this.targetResolver.resolveHoverTargets({
      camera,
      player,
      propsCtx,
      vegetation,
      hasBottles: inventory.bottles.length > 0,
    });
    this.hoveredObj = targets.hoveredObj;
    this.hoveredHitPoint = targets.hoveredHitPoint;
    this.hoveredStreamBoulder = targets.hoveredStreamBoulder;
    this.hoveredDeadfall = targets.hoveredDeadfall;
    this.canRefillBogWater = targets.canRefillBogWater;

    const nextPrompt = buildHoverPrompt({
      hoveredObj: this.hoveredObj,
      hoveredStreamBoulder: this.hoveredStreamBoulder,
      hoveredDeadfall: this.hoveredDeadfall,
      canRefillBogWater: this.canRefillBogWater,
      bottleCount: inventory.bottles.length,
      playerX: player.pos.x,
      playerZ: player.pos.z,
    });

    const key = nextPrompt ? `${nextPrompt.title}|${nextPrompt.actionsText}` : '';
    if (key !== this.lastPromptKey) {
      this.lastPromptKey = key;
      this.deps.onPromptChange(nextPrompt);
    }
  }

  handleInteractE(): void {
    handleInteractionPrimaryAction(this);
  }

  handleInteractF(): void {
    handleInteractionSecondaryAction(this);
  }

  handleInteractR(): void {
    handleInteractionInspect(this);
  }

  updateDynamicObjects(dt: number): void {
    this.propPhysics.updateDynamicObjects(dt, this);
  }
}
