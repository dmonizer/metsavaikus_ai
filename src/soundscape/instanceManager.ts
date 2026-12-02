import { parseDistanceM, parseDurationMs, SeededRng } from './clocks';
import type { AcousticEnvironmentManager } from './acoustics';
import type { AudioBackend } from './audioBackend';
import type { DisturbanceManager } from './disturbanceManager';
import type { AudioMixer } from './mixer';
import { planAdmission, resolveVoicePriority, type VoiceEviction } from './instanceManager/admission';
import { AssetSelector } from './instanceManager/assetSelection';
import {
  planNewVoice,
  resolveEmitterId,
  reverseStoppingVoice,
  type SpawnVoiceParams,
  type SpawnVoiceResult,
} from './instanceManager/newVoice';
import { StoppedVoiceRegister } from './instanceManager/stoppedVoices';
import { buildQueuedRequest, VoiceQueue } from './instanceManager/voiceQueue';
import {
  countAudibleActive,
  usesContinuousPlayback,
  type ActiveSoundInstance,
} from './instanceManager/voiceInstance';
import { buildVoiceSource } from './instanceManager/voiceSource';
import {
  advanceActiveVoice,
  advanceAuditionVoice,
  type ActiveVoiceStepContext,
  type AuditionVoiceStepContext,
  type VoiceTransport,
} from './instanceManager/voiceStep';
import { buildActiveVoiceSnapshots } from './instanceManager/voiceSnapshots';
import type {
  ActiveVoiceSnapshot,
  AssetDefinition,
  SpatialQueryProvider,
  Vector3,
  WorldContext,
} from './types';

export type { ActiveSoundInstance } from './instanceManager/voiceInstance';

export class InstanceManager {
  private instances: ActiveSoundInstance[] = [];
  private readonly stoppedVoices = new StoppedVoiceRegister();
  private readonly queue = new VoiceQueue();
  private readonly assetSelector = new AssetSelector();
  private lastObservedRealMs = 0;
  private seq = 1;

  getInstances(): readonly ActiveSoundInstance[] {
    return this.instances;
  }

  getQueuedCount(): number {
    return this.queue.size;
  }

  findActiveForSound(
    soundId: string,
    emitterId?: string,
    includeAudition = false
  ): ActiveSoundInstance | undefined {
    return this.instances.find(
      (i) =>
        i.sound.id === soundId &&
        i.state !== 'completed' &&
        (includeAudition || !i.isAudition) &&
        (emitterId === undefined || i.emitterId === emitterId)
    );
  }

  spawnOrResume(params: SpawnVoiceParams): SpawnVoiceResult {
    const {
      sound,
      assetsMap,
      world,
      backend,
      mixer,
      rng,
      nowRealMs,
      maxGlobalActiveVoices,
      spatialQuery,
      emitterId,
      explicitPosition,
      sourceStructureId = null,
      sourceInsideSameStructure = false,
      reason = 'triggered',
      exemptFromDisturbance = false,
      volumeScale = 1,
      pitchScale = 1,
      allowRequeue = true,
      isAudition = false,
    } = params;

    const resolvedEmitterId = resolveEmitterId(sound, emitterId, isAudition);
    const reversed = reverseStoppingVoice(this.instances, sound, resolvedEmitterId, isAudition, reason);
    if (reversed) {
      return { started: true, virtualised: false, instance: reversed };
    }

    const admission = planAdmission({
      instances: this.instances,
      sound,
      isAudition,
      maxGlobalActiveVoices,
      busMaxInstances: mixer.getMaxConcurrency(sound.bus),
    });
    if (admission.action === 'reject') {
      return { started: false, virtualised: false, rejectedReason: admission.reason };
    }
    if (admission.action === 'queue') {
      if (!allowRequeue) {
        return { started: false, virtualised: false, rejectedReason: 'concurrency_busy' };
      }
      const queued = buildQueuedRequest({
        sound,
        emitterId: resolvedEmitterId,
        world,
        rng,
        nowRealMs,
        spatialQuery,
        explicitPosition,
        sourceStructureId,
        sourceInsideSameStructure,
        reason,
        exemptFromDisturbance,
      });
      if (!queued) {
        return { started: false, virtualised: false, rejectedReason: 'source placement unavailable' };
      }
      this.queue.enqueue(queued);
      return { started: false, virtualised: false, rejectedReason: admission.rejectReason };
    }
    for (const eviction of admission.evictions) {
      this.applyEviction(eviction, backend);
    }

    const plan = planNewVoice(
      {
        sound,
        world,
        rng,
        instances: this.instances,
        nowRealMs,
        emitterId: resolvedEmitterId,
        priority: resolveVoicePriority(sound, isAudition),
        explicitPosition,
        spatialQuery,
        sourceStructureId,
        sourceInsideSameStructure,
        reason,
        exemptFromDisturbance,
        volumeScale,
        pitchScale,
        isAudition,
        maxGlobalActiveVoices,
        evictedCount: admission.evictions.length,
      },
      {
        pickAsset: (target) => this.assetSelector.select(target, assetsMap, rng),
        allocateInstanceId: () => `voice_${this.seq++}`,
      }
    );
    if (!plan.ok) {
      return { started: false, virtualised: false, rejectedReason: plan.rejectedReason };
    }

    if (!plan.virtualised) {
      plan.voice.backendHandle = backend.startVoice(
        buildVoiceSource(plan.voice, {
          gain:
            plan.voice.currentEnvelopeGain *
            plan.voice.baseVolume *
            mixer.getEffectiveGain(plan.voice.sound.bus),
          loop: usesContinuousPlayback(sound),
          offsetSec: 0,
          spatial: 'audition_aware',
        })
      );
    }
    this.instances.push(plan.voice);
    return { started: !plan.virtualised, virtualised: plan.virtualised, instance: plan.voice };
  }

  requestConditionStop(inst: ActiveSoundInstance, backend: AudioBackend, nowRealMs: number): void {
    if (inst.state === 'completed' || inst.state === 'stopping') return;
    const policy =
      inst.sound.playback.onConditionLost ??
      (inst.sound.trigger.type === 'continuous' || inst.sound.trigger.type === 'state_driven'
        ? 'fade_out'
        : 'finish');

    if (policy === 'finish') {
      // Allow current transient playback to finish naturally!
      if (inst.loopCountTarget === 'infinite') {
        inst.loopCountTarget = inst.loopsCompleted + 1;
      }
      return;
    }
    if (policy === 'pause') {
      inst.state = 'paused';
      inst.resumeOffsetSec = inst.elapsedSec;
      if (inst.backendHandle) {
        backend.stopVoice(inst.backendHandle, 0.04);
        inst.backendHandle = null;
      }
      return;
    }
    if (policy === 'stop_immediately') {
      this.disposeInstance(inst, backend);
      return;
    }
    // fade_out / crossfade
    inst.state = 'stopping';
    inst.targetEnvelopeGain = 0;
    inst.stoppingStartedAtRealMs = nowRealMs;
  }

  resumePaused(
    inst: ActiveSoundInstance,
    backend: AudioBackend,
    mixer: AudioMixer
  ): void {
    if (inst.state !== 'paused' || inst.userPaused) return;
    inst.state = inst.fadeInSec > 0.01 ? 'starting' : 'playing';
    inst.stoppingStartedAtRealMs = null;
    inst.currentEnvelopeGain = inst.fadeInSec > 0.01 ? Math.max(0.05, Math.min(inst.currentEnvelopeGain, 0.25)) : 1;
    inst.targetEnvelopeGain = 1;
    const offset = inst.sound.playback.loop?.preserveOffsetOnResume !== false ? inst.resumeOffsetSec : 0;
    inst.backendHandle = backend.startVoice(
      buildVoiceSource(inst, {
        gain: inst.currentEnvelopeGain * inst.baseVolume * mixer.getEffectiveGain(inst.sound.bus),
        loop: usesContinuousPlayback(inst.sound),
        offsetSec: offset,
        spatial: 'sound',
      })
    );
  }

  disposeInstance(inst: ActiveSoundInstance, backend: AudioBackend, nowRealMs = this.lastObservedRealMs): void {
    if (inst.state !== 'completed') {
      this.stoppedVoices.record(inst, nowRealMs);
    }
    if (inst.backendHandle) {
      backend.stopVoice(inst.backendHandle, 0.02);
      inst.backendHandle = null;
    }
    inst.userPaused = false;
    inst.state = 'completed';
  }

  private applyEviction(eviction: VoiceEviction, backend: AudioBackend): void {
    if (eviction.release === 'dispose') {
      this.disposeInstance(eviction.target, backend);
      return;
    }
    eviction.target.state = 'virtualised';
    if (eviction.target.backendHandle) {
      backend.stopVoice(eviction.target.backendHandle, 0.04);
      eviction.target.backendHandle = null;
    }
  }

  pauseInstanceById(instanceId: string, backend: AudioBackend): boolean {
    const inst = this.instances.find((i) => i.instanceId === instanceId && i.state !== 'completed');
    if (!inst || inst.userPaused) return false;
    inst.pausedBeforeUserPauseState = inst.state === 'paused' ? 'playing' : inst.state;
    inst.userPaused = true;
    inst.state = 'paused';
    inst.resumeOffsetSec = inst.elapsedSec;
    if (inst.backendHandle) {
      if (typeof inst.backendHandle.setPaused === 'function') {
        inst.backendHandle.setPaused(true);
      } else {
        backend.stopVoice(inst.backendHandle, 0.02);
        inst.backendHandle = null;
      }
    }
    return true;
  }

  resumeInstanceById(instanceId: string, backend: AudioBackend, mixer: AudioMixer): boolean {
    const inst = this.instances.find((i) => i.instanceId === instanceId && i.state !== 'completed');
    if (!inst || !inst.userPaused) return false;
    inst.userPaused = false;
    const prev = inst.pausedBeforeUserPauseState;
    inst.state = prev && prev !== 'paused' && prev !== 'completed' ? prev : 'playing';
    inst.pausedBeforeUserPauseState = undefined;
    if (inst.backendHandle) {
      if (typeof inst.backendHandle.setPaused === 'function') {
        inst.backendHandle.setPaused(false);
      }
    } else if (inst.state !== 'virtualised') {
      inst.backendHandle = backend.startVoice(
        buildVoiceSource(inst, {
          gain: inst.currentEnvelopeGain * inst.baseVolume * mixer.getEffectiveGain(inst.sound.bus),
          loop: usesContinuousPlayback(inst.sound),
          offsetSec: inst.resumeOffsetSec,
          spatial: 'audition_aware',
        })
      );
    }
    return true;
  }

  stopInstanceById(instanceId: string, backend: AudioBackend, nowRealMs = this.lastObservedRealMs): boolean {
    const inst = this.instances.find((i) => i.instanceId === instanceId && i.state !== 'completed');
    if (!inst) return false;
    this.disposeInstance(inst, backend, nowRealMs);
    this.instances = this.instances.filter((i) => i.state !== 'completed');
    return true;
  }

  getStoppedSnapshots(nowRealMs = this.lastObservedRealMs): ActiveVoiceSnapshot[] {
    return this.stoppedVoices.snapshots(nowRealMs);
  }

  step(params: {
    dtRealSec: number;
    nowRealMs: number;
    nowSimMs: number;
    world: WorldContext;
    backend: AudioBackend;
    mixer: AudioMixer;
    acoustics: AcousticEnvironmentManager;
    disturbances: DisturbanceManager;
    assetsMap: ReadonlyMap<string, AssetDefinition>;
    rng: SeededRng;
    maxGlobalActiveVoices: number;
    spatialQuery?: SpatialQueryProvider;
  }): Map<string, number> {
    const {
      dtRealSec,
      nowRealMs,
      nowSimMs,
      world,
      backend,
      mixer,
      acoustics,
      disturbances,
      assetsMap,
      rng,
      maxGlobalActiveVoices,
      spatialQuery,
    } = params;
    this.lastObservedRealMs = nowRealMs;
    this.stoppedVoices.prune(nowRealMs);

    this.queue.drain(nowRealMs, maxGlobalActiveVoices, {
      activeVoiceCount: () => countAudibleActive(this.instances),
      attempt: (request) =>
        this.spawnOrResume({
          sound: request.sound,
          assetsMap,
          world,
          backend,
          mixer,
          rng,
          nowRealMs,
          maxGlobalActiveVoices,
          spatialQuery,
          emitterId: request.emitterId,
          explicitPosition: request.position ?? undefined,
          sourceStructureId: request.sourceStructureId,
          sourceInsideSameStructure: request.sourceInsideSameStructure,
          reason: `${request.reason} (dequeued)`,
          exemptFromDisturbance: request.exemptFromDisturbance,
          allowRequeue: false,
        }),
    });

    const transport = this.createVoiceTransport(backend, assetsMap, rng, nowRealMs);
    const context: ActiveVoiceStepContext = {
      dtRealSec,
      nowRealMs,
      nowSimMs,
      world,
      mixer,
      acoustics,
      disturbances,
      rng,
      instances: this.instances,
      maxGlobalActiveVoices,
      spatialQuery,
    };

    const activeByBus = new Map<string, number>();
    for (const inst of this.instances) {
      if (inst.state === 'completed' || inst.state === 'paused') continue;
      if (advanceActiveVoice(inst, context, transport)) {
        activeByBus.set(inst.sound.bus, (activeByBus.get(inst.sound.bus) ?? 0) + 1);
      }
    }

    this.instances = this.instances.filter((i) => i.state !== 'completed');
    return activeByBus;
  }

  stepAuditionOnly(params: {
    dtRealSec: number;
    nowRealMs: number;
    backend: AudioBackend;
    mixer: AudioMixer;
    assetsMap: ReadonlyMap<string, AssetDefinition>;
    rng: SeededRng;
  }): void {
    const { dtRealSec, nowRealMs, backend, mixer, assetsMap, rng } = params;
    this.lastObservedRealMs = nowRealMs;
    this.stoppedVoices.prune(nowRealMs);
    const transport = this.createVoiceTransport(backend, assetsMap, rng, nowRealMs);
    const context: AuditionVoiceStepContext = { dtRealSec, nowRealMs, mixer };
    for (const inst of this.instances) {
      if (!inst.isAudition || inst.state === 'completed' || inst.state === 'paused') continue;
      advanceAuditionVoice(inst, context, transport);
    }
    this.instances = this.instances.filter((i) => i.state !== 'completed');
  }

  stopAuditionInstances(backend: AudioBackend, nowRealMs = this.lastObservedRealMs): number {
    let stoppedCount = 0;
    for (const inst of this.instances) {
      if (inst.isAudition && inst.state !== 'completed') {
        this.disposeInstance(inst, backend, nowRealMs);
        stoppedCount++;
      }
    }
    if (stoppedCount > 0) {
      this.instances = this.instances.filter((i) => i.state !== 'completed');
    }
    return stoppedCount;
  }

  getSnapshots(
    listenerPos: Vector3,
    mixer: AudioMixer,
    acoustics: AcousticEnvironmentManager,
    disturbances: DisturbanceManager,
    nowSimMs: number
  ): ActiveVoiceSnapshot[] {
    return buildActiveVoiceSnapshots(
      this.instances,
      listenerPos,
      mixer,
      acoustics,
      disturbances,
      nowSimMs
    );
  }

  private createVoiceTransport(
    backend: AudioBackend,
    assetsMap: ReadonlyMap<string, AssetDefinition>,
    rng: SeededRng,
    nowRealMs: number
  ): VoiceTransport {
    return {
      nextAsset: (sound) => this.assetSelector.select(sound, assetsMap, rng) ?? undefined,
      startVoice: (params) => backend.startVoice(params),
      updateVoice: (handle, params) => backend.updateVoice(handle, params),
      releaseVoice: (inst, fadeSec) => {
        if (inst.backendHandle) {
          backend.stopVoice(inst.backendHandle, fadeSec);
          inst.backendHandle = null;
        }
      },
      stopVoice: (inst) => this.disposeInstance(inst, backend, nowRealMs),
    };
  }

  disposeAll(backend: AudioBackend): void {
    for (const inst of this.instances) {
      if (inst.backendHandle) {
        backend.stopVoice(inst.backendHandle, 0);
        inst.backendHandle = null;
      }
      inst.state = 'completed';
    }
    this.instances = [];
    this.stoppedVoices.clear();
    this.queue.clear();
  }
}
