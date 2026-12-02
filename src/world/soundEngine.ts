import type { SoundscapeEngine } from '../soundscape/soundscapeEngine';
import type { WebAudioHybridBackend } from '../soundscape/audioBackend';
import { computeAmbientSoundscapeProfile } from './soundEngine/ambientProfiles';
import { createSoundEngineBuffers, type SoundEngineBuffers } from './soundEngine/audioBuffers';
import { scheduleGainTarget } from './soundEngine/gainScheduling';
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
  defaultSpatialVariant,
  synthesizeSpatialBird,
  synthesizeSpatialCricket,
  synthesizeSpatialInsect,
} from './soundEngine/spatialVoices';
import type {
  AmbientBiomeId,
  AmbientShelter,
  AmbientSoundscapeProfile,
  FootstepSurface,
  SchedulableAudioParam,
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

const MAX_CONCURRENT_SPATIAL_VOICES = 6;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers: SoundEngineBuffers | null = null;
  private readonly legacyAmbience = new LegacyAmbienceGraph();
  private initialized = false;
  private muted = false;
  private ambienceUpdateCount = 0;

  private activeSpatialVoices = 0;
  private birdCooldownSec = 2.4;
  private cricketCooldownSec = 3.2;
  private insectCooldownSec = 4.8;
  private spatialCounts: Record<SpatialClipKind, number> = {
    bird: 0,
    cricket: 0,
    insect: 0,
  };
  private lastSpatialEvent: SpatialAudioEvent | null = null;
  private lastProfile: AmbientSoundscapeProfile = computeAmbientSoundscapeProfile(
    'forest',
    'clear',
    10,
    'outdoor'
  );
  private lastListenerX = 0;
  private lastListenerY = 1.65;
  private lastListenerZ = 0;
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
    return {
      totalTriggered:
        this.spatialCounts.bird + this.spatialCounts.cricket + this.spatialCounts.insect,
      byKind: { ...this.spatialCounts },
      lastEvent: this.lastSpatialEvent ? { ...this.lastSpatialEvent } : null,
      lastProfile: { ...this.lastProfile },
      activeVoices: this.activeSpatialVoices,
    };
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
    this.lastListenerX = x;
    this.lastListenerY = y;
    this.lastListenerZ = z;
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

  /**
   * Advances the dynamic localized 3D ambient soundscape scheduler.
   * Triggers spatialized forest birds, crickets, and buzzing insects around the player
   * based on biome, weather, time of day, and shelter.
   */
  updateSpatialAmbience(dtSec: number, input: SpatialAmbienceInput): void {
    const clampedDt = Math.max(0, Math.min(0.25, dtSec));
    this.updateListener(
      input.listenerX,
      input.listenerY,
      input.listenerZ,
      input.forwardX,
      input.forwardY,
      input.forwardZ
    );

    const profile = computeAmbientSoundscapeProfile(
      input.biome,
      input.weather,
      input.hourOfDay,
      input.shelter
    );
    this.lastProfile = profile;

    if (this.soundscapeEngine) {
      // SoundscapeEngine schedules all continuous & localized 3D wildlife sounds cleanly
      return;
    }

    if (this.muted || clampedDt <= 0) return;

    this.birdCooldownSec -= clampedDt;
    this.cricketCooldownSec -= clampedDt;
    this.insectCooldownSec -= clampedDt;

    if (profile.birdRatePerMin > 0.1 && this.birdCooldownSec <= 0) {
      const meanInterval = 60 / profile.birdRatePerMin;
      this.birdCooldownSec = Math.max(1.8, meanInterval * (0.55 + Math.random() * 0.9));
      const angle = Math.random() * Math.PI * 2;
      const dist = 7 + Math.random() * 19;
      const x = input.listenerX + Math.cos(angle) * dist;
      const z = input.listenerZ + Math.sin(angle) * dist;
      const y = input.listenerY + 3.5 + Math.random() * 8.5;
      this.triggerSpatialClip('bird', x, y, z, profile.birdGain, input);
    }

    if (profile.cricketRatePerMin > 0.1 && this.cricketCooldownSec <= 0) {
      const meanInterval = 60 / profile.cricketRatePerMin;
      this.cricketCooldownSec = Math.max(1.4, meanInterval * (0.5 + Math.random() * 0.95));
      const angle = Math.random() * Math.PI * 2;
      const dist = 4 + Math.random() * 12;
      const x = input.listenerX + Math.cos(angle) * dist;
      const z = input.listenerZ + Math.sin(angle) * dist;
      const y = input.listenerY - 1.15;
      this.triggerSpatialClip('cricket', x, y, z, profile.cricketGain, input);
    }

    if (profile.insectRatePerMin > 0.1 && this.insectCooldownSec <= 0) {
      const meanInterval = 60 / profile.insectRatePerMin;
      this.insectCooldownSec = Math.max(2.6, meanInterval * (0.6 + Math.random() * 0.95));
      const angle = Math.random() * Math.PI * 2;
      const dist = 1.4 + Math.random() * 3.1;
      const x = input.listenerX + Math.cos(angle) * dist;
      const z = input.listenerZ + Math.sin(angle) * dist;
      const y = input.listenerY + (Math.random() - 0.35) * 0.9;
      this.triggerSpatialClip('insect', x, y, z, profile.insectGain, input);
    }
  }

  /**
   * Triggers a single localized 3D ambient audio clip at world coordinates (x, y, z).
   * Synthesizes real Web Audio HRTF spatial audio when AudioContext is active, and
   * records telemetry stats for deterministic diagnostics/testing.
   */
  triggerSpatialClip(
    kind: SpatialClipKind,
    x: number,
    y: number,
    z: number,
    gainScale = 0.85,
    contextInfo?: Partial<Pick<SpatialAmbienceInput, 'biome' | 'weather' | 'hourOfDay'>>
  ): SpatialAudioEvent | null {
    if (this.muted || gainScale <= 0.01) return null;
    if (this.activeSpatialVoices >= MAX_CONCURRENT_SPATIAL_VOICES) return null;

    const dist = Math.hypot(
      x - this.lastListenerX,
      y - this.lastListenerY,
      z - this.lastListenerZ
    );
    let variant = 'default';

    if (this.initialized && this.ctx && this.ctx.state === 'running') {
      this.activeSpatialVoices++;
      const onVoiceEnded = () => {
        this.activeSpatialVoices = Math.max(0, this.activeSpatialVoices - 1);
      };
      if (kind === 'bird') {
        variant = synthesizeSpatialBird(this.ctx, x, y, z, gainScale, onVoiceEnded);
      } else if (kind === 'cricket') {
        variant = synthesizeSpatialCricket(this.ctx, x, y, z, gainScale, onVoiceEnded);
      } else {
        variant = synthesizeSpatialInsect(this.ctx, x, y, z, gainScale, onVoiceEnded);
      }
    } else {
      variant = defaultSpatialVariant(kind);
    }

    const evt: SpatialAudioEvent = {
      kind,
      variant,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      z: Math.round(z * 10) / 10,
      distance: Math.round(dist * 10) / 10,
      biome: contextInfo?.biome ?? 'forest',
      weather: contextInfo?.weather ?? 'clear',
      hourOfDay: contextInfo?.hourOfDay ?? 12,
      timestampMs: Date.now(),
    };

    this.spatialCounts[kind]++;
    this.lastSpatialEvent = evt;
    return evt;
  }

  /**
   * Subtle waterproof shell / tent canvas rustle when putting on/taking off rain jacket or entering tent.
   */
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
    this.activeSpatialVoices = 0;
    this.initialized = false;
  }
}
