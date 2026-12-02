import type { SoundscapeEngine } from '../soundscape/soundscapeEngine';
import type { WebAudioHybridBackend } from '../soundscape/audioBackend';
import { createSoundEngineBuffers, type SoundEngineBuffers } from './soundEngine/audioBuffers';
import { LegacyAmbienceGraph } from './soundEngine/legacyAmbience';
import {
  playCookSizzleVoice,
  playDrinkSipVoice,
  playEatCrunchVoice,
  playFabricRustleVoice,
  playFireIgniteVoice,
  playFireLogCatchVoice,
  playFireSparkBurstVoice,
  playFootstepVoice,
  playGatherMushroomVoice,
  playImpactVoice,
  playThunderVoice,
  playVomitRetchVoice,
} from './soundEngine/oneShotVoices';
import {
  SpatialVoiceScheduler,
  type SpatialScheduleOptions,
} from './soundEngine/spatialScheduler';
import type {
  AmbientShelter,
  FootstepSurface,
  SpatialAmbienceInput,
  SpatialAmbienceStats,
  SpatialAudioEvent,
  SpatialClipKind,
} from './soundEngine/types';

export type {
  AmbientBiomeId,
  AmbientShelter,
  AmbientSoundscapeProfile,
  AmbientWeather,
  FootstepSurface,
  SchedulableAudioParam,
  SpatialAmbienceInput,
  SpatialAmbienceStats,
  SpatialAudioEvent,
  SpatialClipKind,
} from './soundEngine/types';
export { computeAmbientSoundscapeProfile } from './soundEngine/ambientProfiles';
export { scheduleGainTarget } from './soundEngine/gainScheduling';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers: SoundEngineBuffers | null = null;
  private readonly legacyAmbience = new LegacyAmbienceGraph();
  private initialized = false;
  private muted = false;
  private ambienceUpdateCount = 0;

  private readonly spatialVoices = new SpatialVoiceScheduler();
  private soundscapeEngine: SoundscapeEngine | null = null;
  private soundscapeBackend: WebAudioHybridBackend | null = null;

  attachSoundscapeEngine(engine: SoundscapeEngine, backend: WebAudioHybridBackend): void {
    this.soundscapeEngine = engine;
    this.soundscapeBackend = backend;
    if (this.ctx) {
      backend.attachAudioContext(this.ctx);
    }
    engine.mixer.setMasterMuted(this.muted);
  }

  getSoundscapeEngine(): SoundscapeEngine | null {
    return this.soundscapeEngine;
  }

  getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  init(customCtx?: AudioContext): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    let ctx = customCtx ?? null;
    if (!ctx && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) ctx = new AC();
    }
    if (!ctx) return;

    this.ctx = ctx;
    this.initialized = true;
    if (this.soundscapeBackend) {
      this.soundscapeBackend.attachAudioContext(ctx);
    }

    this.buffers = createSoundEngineBuffers(ctx);
    if (!this.soundscapeEngine) {
      this.legacyAmbience.create(ctx, this.buffers.ambientNoise);
    }
  }

  getAmbienceUpdateCount(): number {
    return this.ambienceUpdateCount;
  }

  getSpatialAmbienceStats(): SpatialAmbienceStats {
    return this.spatialVoices.getStats();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.soundscapeEngine?.mixer.setMasterMuted(muted);
    if (this.legacyAmbience.setMuted(muted)) {
      this.ambienceUpdateCount++;
    }
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /**
   * Syncs the Web Audio 3D AudioListener to the player camera pose.
   */
  updateListener(
    x: number,
    y: number,
    z: number,
    fwdX: number,
    fwdY: number,
    fwdZ: number
  ): void {
    this.spatialVoices.updateListenerPosition(x, y, z);
    if (!this.initialized || !this.ctx || !this.ctx.listener) return;

    const listener = this.ctx.listener;
    const now = this.ctx.currentTime;
    if (listener.positionX && typeof listener.positionX.setValueAtTime === 'function') {
      listener.positionX.setValueAtTime(x, now);
      listener.positionY.setValueAtTime(y, now);
      listener.positionZ.setValueAtTime(z, now);
      listener.forwardX?.setValueAtTime(fwdX, now);
      listener.forwardY?.setValueAtTime(fwdY, now);
      listener.forwardZ?.setValueAtTime(fwdZ, now);
      listener.upX?.setValueAtTime(0, now);
      listener.upY?.setValueAtTime(1, now);
      listener.upZ?.setValueAtTime(0, now);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(x, y, z);
      listener.setOrientation?.(fwdX, fwdY, fwdZ, 0, 1, 0);
    }
  }

  updateAmbience(
    weather: string,
    windStrength: number,
    shelter: AmbientShelter = 'outdoor'
  ): void {
    if (this.soundscapeEngine) {
      this.ambienceUpdateCount++;
      return;
    }
    if (this.legacyAmbience.update(weather, windStrength, shelter, this.muted)) {
      this.ambienceUpdateCount++;
    }
  }

  updateSpatialAmbience(dtSec: number, input: SpatialAmbienceInput): void {
    this.updateListener(
      input.listenerX,
      input.listenerY,
      input.listenerZ,
      input.forwardX,
      input.forwardY,
      input.forwardZ
    );
    this.spatialVoices.update(dtSec, input, this.voiceOptions());
  }

  triggerSpatialClip(
    kind: SpatialClipKind,
    x: number,
    y: number,
    z: number,
    gainScale = 0.85,
    contextInfo?: Partial<Pick<SpatialAmbienceInput, 'biome' | 'weather' | 'hourOfDay'>>
  ): SpatialAudioEvent | null {
    return this.spatialVoices.trigger(kind, x, y, z, gainScale, contextInfo, {
      context: this.runningContext(),
      muted: this.muted,
    });
  }

  private runningContext(): AudioContext | null {
    return this.initialized && this.ctx && this.ctx.state === 'running' ? this.ctx : null;
  }

  private voiceOptions(): SpatialScheduleOptions {
    return {
      context: this.runningContext(),
      muted: this.muted,
      delegatedToSoundscape: this.soundscapeEngine !== null,
    };
  }

  playFabricRustle(rising = true): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playFabricRustleVoice(this.ctx, this.buffers, rising);
  }

  playFootstep(surface: FootstepSurface): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playFootstepVoice(this.ctx, this.buffers, surface);
  }

  playImpact(strength = 1): void {
    if (!this.initialized || !this.ctx || this.muted) return;
    playImpactVoice(this.ctx, strength);
  }

  /**
   * Legacy synth fallback for physical impacts/breaks when the declarative
   * SoundscapeEngine is unavailable. Callers emitting `object.impact` or
   * `object.break` must use this rather than calling `playImpact()` directly
   * so one collision never plays both synth and soundscape voices.
   */
  playPhysicalImpactFallback(strength = 1): void {
    if (this.soundscapeEngine) return;
    this.playImpact(strength);
  }

  playGatherMushroom(): void {
    if (!this.initialized || !this.ctx || this.muted) return;
    playGatherMushroomVoice(this.ctx);
  }

  playThunder(): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playThunderVoice(this.ctx, this.buffers);
  }

  playDrinkSip(): void {
    if (!this.initialized || !this.ctx || this.muted) return;
    playDrinkSipVoice(this.ctx);
  }

  playEatCrunch(): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playEatCrunchVoice(this.ctx, this.buffers);
  }

  playFireIgnite(success: boolean): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playFireIgniteVoice(this.ctx, this.buffers, success);
  }

  playFireSparkBurst(): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playFireSparkBurstVoice(this.ctx, this.buffers);
  }

  playFireLogCatch(): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playFireLogCatchVoice(this.ctx, this.buffers);
  }

  playCookSizzle(): void {
    if (!this.initialized || !this.ctx || this.muted || !this.buffers) return;
    playCookSizzleVoice(this.ctx, this.buffers);
  }

  playVomitRetch(): void {
    if (!this.initialized || !this.ctx || this.muted) return;
    playVomitRetchVoice(this.ctx);
  }

  dispose(): void {
    this.soundscapeEngine?.dispose();
    this.soundscapeEngine = null;
    this.soundscapeBackend = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.legacyAmbience.dispose();
    this.buffers = null;
    this.spatialVoices.releaseActiveVoices();
    this.initialized = false;
  }
}
