import type { EmitEventInput } from '../eventBus';
import type { GaitType, SimulationEvent, WorldContext } from '../types';
import type { SoundLayerContext } from './soundLayerContext';

export interface MovementPhysiologyContext extends SoundLayerContext {
  emit<T = Record<string, unknown>>(input: EmitEventInput<T>): SimulationEvent<T> | null;
}

export class MovementAndPhysiologyController {
  private prevDistanceMoved = 0;
  private prevGroundFootsteps = 0;
  private stepAccumM = 0;
  private activeGaitSoundId: string | null = null;
  private prevLocomotionMoving = false;
  private prevUnderWater = false;
  private activeBreathingSoundId: string | null = null;

  constructor(private readonly ctx: MovementPhysiologyContext) {}

  step(world: WorldContext, nowSimMs: number, nowRealMs: number): void {
    const movedDelta = Math.max(0, world.player.distanceMovedTotal - this.prevDistanceMoved);
    this.prevDistanceMoved = world.player.distanceMovedTotal;

    const footsteps = world.player.groundFootstepsTotal;
    const groundSteps = footsteps === undefined ? null : Math.max(0, footsteps - this.prevGroundFootsteps);
    this.prevGroundFootsteps = footsteps ?? 0;

    const activity = world.player.activity;
    const locomotionActivity =
      activity === 'walking' ||
      activity === 'running' ||
      activity === 'sprinting' ||
      activity === 'crouching' ||
      activity === 'wading' ||
      activity === 'swimming';
    const hasMotion = world.player.speedMps > 0.05 || movedDelta > 0.0005;
    const isMoving =
      locomotionActivity &&
      (world.player.isMoving !== undefined ? world.player.isMoving && hasMotion : hasMotion);

    const surface = world.player.surfaceMaterial;
    const gait: GaitType =
      activity === 'swimming'
        ? 'swim'
        : activity === 'wading'
          ? 'wade'
          : activity === 'running' || activity === 'sprinting'
            ? 'run'
            : activity === 'crouching'
              ? 'crouch'
              : 'walk';

    // Lookup material footstep definition (supporting long gait loops vs individual steps!)
    const mat = this.ctx.config().materialMap.get(surface);
    const ref = mat?.footsteps?.[gait] ?? mat?.footsteps?.walk;
    const targetSoundId = typeof ref === 'string' ? ref : ref?.sound ?? null;
    const targetDef = targetSoundId ? this.ctx.config().soundMap.get(targetSoundId) : undefined;
    const wantsLongGaitLoop = Boolean(isMoving && targetDef?.playback.isLongGaitLoop);

    // Underwater water entry/exit events
    if (world.listener.underwater !== this.prevUnderWater) {
      this.ctx.emit({
        type: world.listener.underwater ? 'player.water.enter' : 'player.water.exit',
        origin: 'player',
        simulationTimestamp: nowSimMs,
        position: world.listener.position,
        payload: { depth: world.listener.waterDepthM, speed: world.player.speedMps },
      });
      this.prevUnderWater = world.listener.underwater;
    }

    if (this.activeGaitSoundId && (!wantsLongGaitLoop || this.activeGaitSoundId !== targetSoundId)) {
      const cur = this.ctx.instances.findActiveForSound(this.activeGaitSoundId);
      if (cur) this.ctx.instances.requestConditionStop(cur, this.ctx.backend, nowRealMs);
      this.activeGaitSoundId = null;
    }

    if (wantsLongGaitLoop && targetDef && targetSoundId) {
      const existing = this.ctx.instances.findActiveForSound(targetSoundId);
      const speedNorm = Math.max(0.75, Math.min(1.25, world.player.speedMps / 4.6));
      if (!existing || existing.state === 'stopping') {
        const spawned = this.ctx.play(targetDef, {
          world,
          explicitPosition: world.listener.position,
          sourceStructureId: world.structure.id,
          sourceInsideSameStructure: world.structure.quality !== 'outdoor',
          reason: `gait_loop:${surface}:${gait}`,
          skipQuotaRecord: true,
        });
        if (spawned) spawned.pitch = speedNorm;
      } else if (existing.state === 'paused') {
        existing.pitch = speedNorm;
        existing.position = { ...world.listener.position };
        existing.sourceStructureId = world.structure.id;
        existing.sourceInsideSameStructure = world.structure.quality !== 'outdoor';
        if (!existing.userPaused) {
          this.ctx.instances.resumePaused(existing, this.ctx.backend, this.ctx.mixer);
        }
      } else {
        // Scale pitch/volume subtly with speed
        existing.pitch = speedNorm;
      }
      this.activeGaitSoundId = targetSoundId;
    }

    // Distance-based footstep events (even when long gait loop plays, steps trigger floorboard creaks/bird-startle reactions!)
    if (isMoving) {
      const strideLengthM = gait === 'run' || activity === 'sprinting' ? 1.85 : gait === 'crouch' ? 1.15 : 1.5;
      this.stepAccumM += movedDelta;
      const steps = groundSteps !== null && gait !== 'swim' ? groundSteps : Math.floor(this.stepAccumM / strideLengthM);
      this.stepAccumM %= strideLengthM;
      for (let i = 0; i < Math.min(8, steps); i++) {
        this.ctx.emit({
          type: 'player.step',
          origin: 'player',
          simulationTimestamp: nowSimMs,
          position: world.listener.position,
          intensity: gait === 'run' ? 1.15 : gait === 'crouch' ? 0.5 : 0.85,
          payload: {
            material: surface,
            gait,
            speed: world.player.speedMps,
            wetness: world.player.surfaceWetness,
          },
        });
      }
    } else if (this.prevLocomotionMoving) {
      this.stepAccumM = 0;
    }
    this.prevLocomotionMoving = isMoving;

    // Exertion & fatigue breathing state controller (independent of footsteps, recovers smoothly!)
    const exertion = world.player.exertion;
    const tiredness = world.player.tiredness;
    const stamina = world.player.stamina;

    let desiredBreathId = 'breathing_rest';
    if (stamina < 18 || tiredness > 85 || exertion > 0.82) {
      desiredBreathId = 'breathing_exhausted';
    } else if (exertion > 0.42 || activity === 'running' || activity === 'sprinting') {
      desiredBreathId = 'breathing_exerted';
    } else if (isMoving) {
      desiredBreathId = 'breathing_walk';
    }

    if (this.activeBreathingSoundId && this.activeBreathingSoundId !== desiredBreathId) {
      const prevBreath = this.ctx.instances.findActiveForSound(this.activeBreathingSoundId);
      if (prevBreath) {
        this.ctx.instances.requestConditionStop(prevBreath, this.ctx.backend, nowRealMs);
      }
    }

    const breathDef = this.ctx.config().soundMap.get(desiredBreathId);
    if (breathDef) {
      const condRes = this.ctx.evaluator.evaluate(breathDef.conditions, { world }, `breath:${desiredBreathId}`, nowRealMs);
      const curBreath = this.ctx.instances.findActiveForSound(desiredBreathId);
      if (condRes.passed) {
        if (!curBreath || curBreath.state === 'stopping') {
          this.ctx.play(breathDef, {
            world,
            explicitPosition: world.listener.position,
            sourceStructureId: world.structure.id,
            sourceInsideSameStructure: world.structure.quality !== 'outdoor',
            reason: `physiology:${desiredBreathId}`,
            skipQuotaRecord: true,
          });
        } else if (curBreath.state === 'paused') {
          curBreath.position = { ...world.listener.position };
          if (!curBreath.userPaused) {
            this.ctx.instances.resumePaused(curBreath, this.ctx.backend, this.ctx.mixer);
          }
        }
        this.activeBreathingSoundId = desiredBreathId;
      } else if (curBreath) {
        this.ctx.instances.requestConditionStop(curBreath, this.ctx.backend, nowRealMs);
      }
    }
  }

  stopMovementLoops(immediate: boolean, nowRealMs: number): void {
    for (const inst of this.ctx.instances.getInstances()) {
      if (inst.state === 'completed') continue;
      const isMovementVoice =
        inst.sound.id === this.activeGaitSoundId ||
        Boolean(inst.sound.playback.isLongGaitLoop) ||
        inst.sound.bus === 'player.movement';
      if (!isMovementVoice) continue;

      if (!immediate && inst.sound.playback.onConditionLost === 'pause') {
        if (inst.state !== 'paused') {
          this.ctx.instances.requestConditionStop(inst, this.ctx.backend, nowRealMs);
        }
      } else {
        this.ctx.instances.disposeInstance(inst, this.ctx.backend);
      }
    }
    this.activeGaitSoundId = null;
    this.stepAccumM = 0;
    this.prevLocomotionMoving = false;
  }
}
