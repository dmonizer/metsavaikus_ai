import type { AssetDefinition, Vector3 } from '../types';
import { WebAudioAssetCache } from './assetCache';
import type {
  AssetLoadStatus,
  AudioBackend,
  BackendVoiceHandle,
  StartVoiceParams,
  UpdateVoiceParams,
} from './contracts';
import { createNoiseBuffers, type NoiseBuffers } from './noiseBuffers';
import { resolveShippedAudioUrl } from './shippedAudioAssets';
import { WebVoice } from './voicePlayback';

export interface WebAudioHybridBackendOptions {
  resolveAssetUrl?: (assetFile: string) => string | null;
}

export class WebAudioHybridBackend implements AudioBackend {
  readonly kind = 'webaudio_hybrid';
  readonly unsupportedFeatures: readonly string[] = [
    'per_room_convolver_impulse_responses (simulated via gain + lowpass + portal bleed)',
    'velocity_doppler_pitch_shift',
  ];

  private readonly cache: WebAudioAssetCache;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private limiterEnabled = true;

  private recordingsToPreload: readonly AssetDefinition[] = [];
  private nextPreload = 0;
  private drainingPreloads = false;
  private proceduralCount = 0;

  private noise: NoiseBuffers = { white: null, pink: null };
  private readonly voices = new Map<string, WebVoice>();

  constructor(options: WebAudioHybridBackendOptions = {}) {
    this.cache = new WebAudioAssetCache(options.resolveAssetUrl ?? resolveShippedAudioUrl);
  }

  clearFailedAssets(assetFile?: string): void {
    this.cache.clearFailed(assetFile);
  }

  attachAudioContext(ctx: AudioContext): void {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 1.0;

    if (typeof ctx.createDynamicsCompressor === 'function') {
      this.limiter = ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -2.0;
      this.limiter.knee.value = 4.0;
      this.limiter.ratio.value = 12.0;
      this.limiter.attack.value = 0.003;
      this.limiter.release.value = 0.12;
      this.masterGain.connect(this.limiter).connect(ctx.destination);
    } else {
      this.masterGain.connect(ctx.destination);
    }

    this.noise = createNoiseBuffers(ctx);

    this.nextPreload = 0;
    void this.decodePreloads();
  }

  preloadAssets(assets: readonly AssetDefinition[]): void {
    this.recordingsToPreload = assets.filter(asset => asset.preload && !asset.procedural && !asset.placeholder);
    this.proceduralCount = assets.filter((a) => a.procedural).length;
    this.nextPreload = 0;
    void this.decodePreloads();
  }

  private async decodePreloads(): Promise<void> {
    if (!this.ctx || this.drainingPreloads) return;
    this.drainingPreloads = true;
    try {
      while (this.nextPreload < this.recordingsToPreload.length) {
        const asset = this.recordingsToPreload[this.nextPreload++];
        await this.cache.load(this.ctx, asset);
      }
    } finally {
      this.drainingPreloads = false;
    }
  }

  async preloadRecordings(): Promise<void> {
    await Promise.all(this.recordingsToPreload
      .map(asset => this.cache.has(asset.file) ? null : this.cache.fetchBytes(asset.file)));
  }

  setListenerPose(position: Vector3, forward: Vector3): void {
    if (!this.ctx || !this.ctx.listener) return;
    const l = this.ctx.listener;
    const now = this.ctx.currentTime;
    if (l.positionX && typeof l.positionX.setValueAtTime === 'function') {
      l.positionX.setValueAtTime(position.x, now);
      l.positionY.setValueAtTime(position.y, now);
      l.positionZ.setValueAtTime(position.z, now);
      l.forwardX?.setValueAtTime(forward.x, now);
      l.forwardY?.setValueAtTime(forward.y, now);
      l.forwardZ?.setValueAtTime(forward.z, now);
      l.upX?.setValueAtTime(0, now);
      l.upY?.setValueAtTime(1, now);
      l.upZ?.setValueAtTime(0, now);
    } else if (typeof l.setPosition === 'function') {
      l.setPosition(position.x, position.y, position.z);
      l.setOrientation?.(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  startVoice(params: StartVoiceParams): BackendVoiceHandle {
    const ctx = this.ctx;
    const destination = this.masterGain;
    if (!ctx || !destination) {
      return {
        instanceId: params.instanceId,
        durationSec: params.asset.durationSec ?? 2.0,
        isPendingLoad: false,
        stop: () => {},
      };
    }

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {});
    }

    const voice = new WebVoice({
      ctx,
      destination,
      params,
      cache: this.cache,
      noise: this.noise,
      isActive: (candidate) => this.voices.get(candidate.instanceId) === candidate,
      onStopped: (candidate) => {
        if (this.voices.get(candidate.instanceId) === candidate) {
          this.voices.delete(candidate.instanceId);
        }
      },
    });
    this.voices.set(params.instanceId, voice);
    return voice;
  }

  updateVoice(handle: BackendVoiceHandle, params: UpdateVoiceParams): void {
    this.voices.get(handle.instanceId)?.update(params);
  }

  stopVoice(handle: BackendVoiceHandle, fadeSec: number): void {
    handle.stop(fadeSec);
  }

  setMasterLimiter(enabled: boolean): void {
    this.limiterEnabled = enabled;
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.disconnect();
    if (enabled && this.limiter) {
      this.masterGain.connect(this.limiter).connect(this.ctx.destination);
    } else {
      this.masterGain.connect(this.ctx.destination);
    }
    void this.limiterEnabled;
  }

  getAssetStatus(): AssetLoadStatus {
    const cache = this.cache.status();
    return {
      loaded: cache.loaded,
      pending: cache.pending,
      failed: cache.failed,
      procedural: this.proceduralCount,
    };
  }

  dispose(): void {
    this.recordingsToPreload = [];
    this.cache.dispose();
    for (const voice of this.voices.values()) voice.terminate();
    this.voices.clear();
  }
}
