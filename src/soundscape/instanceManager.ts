import { parseDistanceM, parseDurationMs, SeededRng } from './clocks';
import type { AcousticEnvironmentManager } from './acoustics';
import type { AudioBackend } from './audioBackend';
import type { DisturbanceManager } from './disturbanceManager';
import type { AudioMixer } from './mixer';
import { planAdmission, planSpawnVirtualisation, resolveVoicePriority, type VoiceEviction } from './instanceManager/admission';
import { AssetSelector } from './instanceManager/assetSelection';
import { VoiceQueue, type QueuedSoundRequest } from './instanceManager/voiceQueue';
import { distanceBetween, usesContinuousPlayback, type ActiveSoundInstance } from './instanceManager/voiceInstance';
import { resolveSpawnPosition, resolveVoiceLevels } from './instanceManager/spawnParameters';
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
  SoundDefinition,
  SpatialQueryProvider,
  Vector3,
  WorldContext,
} from './types';

export type { ActiveSoundInstance } from './instanceManager/voiceInstance';

const STOPPED_VOICE_RETENTION_MS = 5000;

interface RetainedStoppedVoice {
  snapshot: ActiveVoiceSnapshot;
  stoppedAtRealMs: number;
}

export class InstanceManager {
  private instances: ActiveSoundInstance[] = [];
  private recentlyStopped: RetainedStoppedVoice[] = [];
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

  spawnOrResume(params: {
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
  }): { started: boolean; virtualised: boolean; rejectedReason?: string; instance?: ActiveSoundInstance } {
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

    const resolvedEmitterId = isAudition
      ? `audition:${sound.id}`
      : (emitterId ?? `${sound.id}:default`);
    const voicePriority = resolveVoicePriority(sound, isAudition);

    // Fade-reversal support: if an instance of this sound+emitter is currently stopping (fading out), reverse fade instead of restarting!
    const existingStopping = this.instances.find(
      (i) =>
        i.sound.id === sound.id &&
        i.emitterId === resolvedEmitterId &&
        i.isAudition === isAudition &&
        i.state === 'stopping'
    );
    if (existingStopping) {
      existingStopping.state = 'playing';
      existingStopping.stoppingStartedAtRealMs = null;
      existingStopping.targetEnvelopeGain = 1;
      existingStopping.reason = `${reason} (fade reversed)`;
      return { started: true, virtualised: false, instance: existingStopping };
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
      return this.enqueueRequest({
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
        rejectReason: admission.rejectReason,
      });
    }
    for (const eviction of admission.evictions) {
      this.applyEviction(eviction, backend);
    }

    const posRes = isAudition
      ? { ok: true, pos: null }
      : resolveSpawnPosition(sound, world, rng, spatialQuery, explicitPosition);
    if (!posRes.ok) {
      return { started: false, virtualised: false, rejectedReason: 'feature placement failed' };
    }

    const asset = this.assetSelector.select(sound, assetsMap, rng);
    if (!asset) {
      return { started: false, virtualised: false, rejectedReason: 'no valid asset' };
    }

    const { baseVolume, pitch, fadeInSec, fadeOutSec } = resolveVoiceLevels(sound, asset, rng, {
      volumeScale,
      pitchScale,
      audition: isAudition,
    });
    const loopCountTarget = sound.playback.loop?.count ?? 1;
    const durationSec = asset.durationSec ?? 2.0;

    const shouldVirtualise = planSpawnVirtualisation({
      instances: this.instances,
      sound,
      isAudition,
      position: posRes.pos,
      listenerPosition: world.listener.position,
      maxGlobalActiveVoices,
      evictedCount: admission.evictions.length,
    });

    const inst: ActiveSoundInstance = {
      instanceId: `voice_${this.seq++}`,
      sound,
      asset,
      emitterId: resolvedEmitterId,
      state: shouldVirtualise ? 'virtualised' : fadeInSec > 0 ? 'starting' : 'playing',
      backendHandle: null,
      position: posRes.pos,
      sourceStructureId,
      sourceInsideSameStructure,
      baseVolume,
      pitch,
      priority: voicePriority,
      fadeInSec,
      fadeOutSec,
      currentEnvelopeGain: fadeInSec > 0 ? 0 : 1,
      targetEnvelopeGain: 1,
      startedAtRealMs: nowRealMs,
      stoppingStartedAtRealMs: null,
      loopCountTarget,
      loopsCompleted: 0,
      elapsedSec: 0,
      durationSec,
      pendingWaitSec: 0,
      pauseBetweenLoopsUntilRealMs: null,
      resumeOffsetSec: 0,
      reason,
      exemptFromDisturbance: exemptFromDisturbance || isAudition,
      isAudition,
      userPaused: false,
    };

    if (!shouldVirtualise) {
      inst.backendHandle = backend.startVoice(
        buildVoiceSource(inst, {
          gain: inst.currentEnvelopeGain * inst.baseVolume * mixer.getEffectiveGain(inst.sound.bus),
          loop: usesContinuousPlayback(sound),
          offsetSec: 0,
          spatial: 'audition_aware',
        })
      );
    }

    this.instances.push(inst);
    return { started: !shouldVirtualise, virtualised: shouldVirtualise, instance: inst };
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

  private pruneStopped(nowRealMs: number): void {
    if (this.recentlyStopped.length === 0) return;
    this.recentlyStopped = this.recentlyStopped.filter(
      (entry) => nowRealMs >= entry.stoppedAtRealMs && nowRealMs - entry.stoppedAtRealMs < STOPPED_VOICE_RETENTION_MS
    );
  }

  private recordStoppedVoice(inst: ActiveSoundInstance, nowRealMs: number): void {
    const snap: ActiveVoiceSnapshot = {
      instanceId: inst.instanceId,
      soundId: inst.sound.id,
      assetId: inst.asset.id,
      bus: inst.sound.bus,
      state: 'stopped',
      spatialMode: inst.isAudition ? 'non_spatial' : inst.sound.spatial.mode,
      position: inst.isAudition ? null : inst.position ? { ...inst.position } : null,
      distanceM: null,
      effectiveGain: 0,
      lowpassHz: inst.isAudition ? 20000 : 18000,
      pitch: Math.round(inst.pitch * 100) / 100,
      loopCountTarget: inst.loopCountTarget,
      loopsCompleted: inst.loopsCompleted,
      elapsedSec: Math.round(inst.elapsedSec * 10) / 10,
      durationSec: Math.round(inst.durationSec * 10) / 10,
      reason: inst.reason,
      isAudition: inst.isAudition,
      userPaused: false,
      stoppedAtRealMs: nowRealMs,
    };
    this.recentlyStopped = this.recentlyStopped.filter((e) => e.snapshot.instanceId !== inst.instanceId);
    this.recentlyStopped.unshift({ snapshot: snap, stoppedAtRealMs: nowRealMs });
    if (this.recentlyStopped.length > 40) {
      this.recentlyStopped.length = 40;
    }
    this.pruneStopped(nowRealMs);
  }

  disposeInstance(inst: ActiveSoundInstance, backend: AudioBackend, nowRealMs = this.lastObservedRealMs): void {
    if (inst.state !== 'completed') {
      this.recordStoppedVoice(inst, nowRealMs);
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

  private enqueueRequest(params: {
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
    rejectReason: string;
  }): { started: boolean; virtualised: boolean; rejectedReason: string } {
    const posRes = resolveSpawnPosition(
      params.sound,
      params.world,
      params.rng,
      params.spatialQuery,
      params.explicitPosition
    );
    if (!posRes.ok) {
      return { started: false, virtualised: false, rejectedReason: 'source placement unavailable' };
    }
    this.queue.enqueue({
      sound: params.sound,
      emitterId: params.emitterId,
      position: posRes.pos,
      enqueuedAtRealMs: params.nowRealMs,
      maxQueueAgeMs: parseDurationMs(params.sound.playback.maxQueueAgeMs, 350),
      sourceStructureId: params.sourceStructureId,
      sourceInsideSameStructure: params.sourceInsideSameStructure,
      reason: params.reason,
      exemptFromDisturbance: params.exemptFromDisturbance,
    });
    return { started: false, virtualised: false, rejectedReason: params.rejectReason };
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
    this.pruneStopped(nowRealMs);
    return this.recentlyStopped.map((entry) => ({
      ...entry.snapshot,
      stoppedAtRealMs: entry.stoppedAtRealMs,
    }));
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
    this.pruneStopped(nowRealMs);

    // 1. Drain or expire queued requests safely using a snapshot (prevents infinite synchronous re-enqueue loops!)
    if (this.queue.size > 0) {
      const pending = this.queue.takePending();
      const nextQueued: QueuedSoundRequest[] = [];
      for (const q of pending) {
        if (nowRealMs - q.enqueuedAtRealMs > q.maxQueueAgeMs) {
          continue; // Drop expired transient!
        }
        const activeCount = this.instances.filter(
          (i) => i.state === 'starting' || i.state === 'playing' || i.state === 'stopping'
        ).length;
        if (activeCount < maxGlobalActiveVoices) {
          const res = this.spawnOrResume({
            sound: q.sound,
            assetsMap,
            world,
            backend,
            mixer,
            rng,
            nowRealMs,
            maxGlobalActiveVoices,
            spatialQuery,
            emitterId: q.emitterId,
            explicitPosition: q.position ?? undefined,
            sourceStructureId: q.sourceStructureId,
            sourceInsideSameStructure: q.sourceInsideSameStructure,
            reason: `${q.reason} (dequeued)`,
            exemptFromDisturbance: q.exemptFromDisturbance,
            allowRequeue: false,
          });
          if (!res.started && !res.virtualised && res.rejectedReason === 'concurrency_busy') {
            nextQueued.push(q);
          }
        } else {
          nextQueued.push(q);
        }
      }
      this.queue.retain(nextQueued);
    }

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
    this.pruneStopped(nowRealMs);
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
    this.recentlyStopped = [];
    this.queue.clear();
  }
}
