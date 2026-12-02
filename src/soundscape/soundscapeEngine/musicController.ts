import type { AudioBackend } from '../audioBackend';
import { parseDurationMs, type Clock, type SeededRng } from '../clocks';
import type { ConditionEvaluator } from '../conditionEvaluator';
import type { NormalizedSoundscapeConfig } from '../configSchema';
import type { InstanceManager } from '../instanceManager';
import type { AudioMixer } from '../mixer';
import type { SoundDefinition, WorldContext } from '../types';
import type { PlaySound } from './playSoundRequest';

export interface MusicControllerContext {
  config(): NormalizedSoundscapeConfig;
  evaluator: ConditionEvaluator;
  instances: InstanceManager;
  backend: AudioBackend;
  mixer: AudioMixer;
  play: PlaySound;
  rng: SeededRng;
  realClock: Clock;
}

export interface MusicState {
  enabled: boolean;
  volume: number;
  activeProfileId: string | null;
  activeSoundDef: SoundDefinition | null;
  nextAllowedPlayRealMs: number;
}

export class MusicController {
  private enabled = true;
  private volume = 0.25;
  private activeProfileId: string | null = null;
  private activeSoundDef: SoundDefinition | null = null;
  private nextAllowedRealMs = 0;

  constructor(private readonly ctx: MusicControllerContext) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stopActive(false);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(2, volume));
    this.ctx.mixer.setBusVolume('music', this.volume);
  }

  getVolume(): number {
    return this.volume;
  }

  getState(): MusicState {
    return {
      enabled: this.enabled,
      volume: this.volume,
      activeProfileId: this.activeProfileId,
      activeSoundDef: this.activeSoundDef,
      nextAllowedPlayRealMs: this.nextAllowedRealMs,
    };
  }

  restore(state: { enabled: boolean; volume: number; activeProfileId: string | null }): void {
    this.enabled = state.enabled;
    this.volume = state.volume;
    this.activeProfileId = state.activeProfileId;
  }

  step(world: WorldContext, nowRealMs: number): void {
    if (!this.enabled || this.volume <= 0.001) {
      this.stopActive(false);
      return;
    }

    let eligibleProfile = null;
    for (const mp of this.ctx.config().resolved.music) {
      const res = this.ctx.evaluator.evaluate(mp.conditions, { world }, `music:${mp.id}`, nowRealMs);
      if (res.passed) {
        eligibleProfile = mp;
        break;
      }
    }

    if (!eligibleProfile) {
      this.stopActive(false);
      return;
    }

    const activeVoice = this.activeSoundDef
      ? this.ctx.instances.findActiveForSound(this.activeSoundDef.id)
      : undefined;

    if (this.activeProfileId === eligibleProfile.id && activeVoice && activeVoice.state !== 'completed') {
      if (activeVoice.state === 'stopping') {
        this.ctx.instances.spawnOrResume({
          sound: this.activeSoundDef!,
          assetsMap: this.ctx.config().assetMap,
          world,
          backend: this.ctx.backend,
          mixer: this.ctx.mixer,
          rng: this.ctx.rng,
          nowRealMs,
          maxGlobalActiveVoices: this.ctx.config().resolved.engine.maxActiveVoices,
          reason: `music:${eligibleProfile.id}`,
        });
      }
      return;
    }

    if (nowRealMs < this.nextAllowedRealMs) return;

    // Crossfade out previous music profile if switching biomes/time-of-day
    if (this.activeSoundDef) {
      const prev = this.ctx.instances.findActiveForSound(this.activeSoundDef.id);
      if (prev) this.ctx.instances.requestConditionStop(prev, this.ctx.backend, nowRealMs);
    }

    const synthSound: SoundDefinition = {
      id: `__music_${eligibleProfile.id}`,
      bus: eligibleProfile.bus,
      trigger: { type: 'continuous' },
      assets: eligibleProfile.assets,
      playback: eligibleProfile.playback,
      spatial: { mode: 'non_spatial', environmentalAcoustics: false },
    };
    this.activeProfileId = eligibleProfile.id;
    this.activeSoundDef = synthSound;

    const spawned = this.ctx.play(synthSound, {
      world,
      reason: `music:${eligibleProfile.id}`,
      skipQuotaRecord: true,
    });
    if (!spawned) {
      this.nextAllowedRealMs = nowRealMs + 10_000;
    } else if (eligibleProfile.playback.loop?.pause) {
      const [a, b] = eligibleProfile.playback.loop.pause;
      this.nextAllowedRealMs = nowRealMs + this.ctx.rng.range(parseDurationMs(a, 0), parseDurationMs(b, 0));
    }
  }

  stopActive(immediate: boolean): void {
    if (this.activeSoundDef) {
      const active = this.ctx.instances.findActiveForSound(this.activeSoundDef.id);
      if (active) {
        if (immediate) this.ctx.instances.disposeInstance(active, this.ctx.backend);
        else this.ctx.instances.requestConditionStop(active, this.ctx.backend, this.ctx.realClock.nowMs());
      }
    }
    this.activeProfileId = null;
  }
}
