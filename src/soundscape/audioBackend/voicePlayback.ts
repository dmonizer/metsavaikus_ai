import { disconnectQuietly, stopQuietly } from './audioNodes';
import type { WebAudioAssetCache } from './assetCache';
import type { BackendVoiceHandle, StartVoiceParams, UpdateVoiceParams } from './contracts';
import type { NoiseBuffers } from './noiseBuffers';
import { startProceduralSynth } from './proceduralSynth';
import { createVoiceGraph, setPannerPosition, type VoiceGraph } from './voiceGraph';

export interface WebVoiceOptions {
  ctx: AudioContext;
  destination: AudioNode;
  params: StartVoiceParams;
  cache: WebAudioAssetCache;
  noise: NoiseBuffers;
  isActive(voice: WebVoice): boolean;
  onStopped(voice: WebVoice): void;
}

function scheduleAudioParam(
  param: AudioParam,
  target: number,
  now: number,
  timeConstant = 0.04
): void {
  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
  }
  param.setTargetAtTime(target, now, timeConstant);
}

export class WebVoice implements BackendVoiceHandle {
  readonly instanceId: string;
  private readonly ctx: AudioContext;
  private readonly params: StartVoiceParams;
  private readonly cache: WebAudioAssetCache;
  private readonly noise: NoiseBuffers;
  private readonly graph: VoiceGraph;
  private readonly loop: boolean;
  private readonly isActive: (voice: WebVoice) => boolean;
  private readonly onStopped: (voice: WebVoice) => void;
  private cleanup: () => void;
  private bufferSource: AudioBufferSourceNode | null = null;
  private bufferRef: AudioBuffer | null;
  private stopped = false;
  private paused = false;
  private pendingLoad = false;
  private latestPitch: number;
  private latestGain: number;
  private bufferStartedCtxTime: number;
  private bufferStartOffsetSec = 0;
  private pausedOffsetSec = 0;

  constructor(options: WebVoiceOptions) {
    this.ctx = options.ctx;
    this.params = options.params;
    this.cache = options.cache;
    this.noise = options.noise;
    this.isActive = options.isActive;
    this.onStopped = options.onStopped;

    const ctx = this.ctx;
    const params = this.params;
    const now = ctx.currentTime;

    this.instanceId = params.instanceId;
    this.graph = createVoiceGraph(ctx, options.destination, params, now);
    this.loop = params.loop;
    this.bufferRef = params.asset.procedural ? null : this.cache.get(params.asset.file);
    this.latestPitch = Number.isFinite(params.pitch) ? Math.max(0.25, Math.min(2.5, params.pitch)) : 1.0;
    this.latestGain = Math.max(0.0001, params.gain);
    this.bufferStartedCtxTime = now;
    this.cleanup = this.graph.disconnect;

    if (this.bufferRef) {
      this.startBufferPlayback(this.bufferRef, params.offsetSec);
    } else if (!params.asset.procedural && !params.asset.placeholder) {
      this.pendingLoad = true;
      void this.cache.load(ctx, params.asset).then((buf) => {
        this.pendingLoad = false;
        if (this.stopped || !this.isActive(this)) {
          this.graph.disconnect();
          return;
        }
        if (!buf) {
          this.cleanup = startProceduralSynth(ctx, params, this.graph.filterNode, this.noise);
          return;
        }
        this.bufferRef = buf;
        if (this.paused) {
          const safeDur = Math.max(0.1, buf.duration);
          this.pausedOffsetSec = Number.isFinite(params.offsetSec)
            ? Math.max(0, params.offsetSec) % safeDur
            : 0;
          return;
        }
        this.startBufferPlayback(buf, params.offsetSec);
      });
    } else {
      this.cleanup = startProceduralSynth(ctx, params, this.graph.filterNode, this.noise);
    }
  }

  get durationSec(): number {
    return this.cache.get(this.params.asset.file)?.duration ?? this.params.asset.durationSec ?? 2.0;
  }

  get isPendingLoad(): boolean {
    return this.pendingLoad;
  }

  setPaused(paused: boolean): void {
    if (this.stopped || this.paused === paused) return;
    this.paused = paused;
    const now = this.ctx.currentTime;
    if (paused) {
      scheduleAudioParam(this.graph.gainNode.gain, 0.0001, now, 0.015);
      if (this.bufferSource && this.bufferRef) {
        const elapsed = Math.max(0, now - this.bufferStartedCtxTime) * this.latestPitch;
        const safeDur = Math.max(0.1, this.bufferRef.duration);
        this.pausedOffsetSec = (this.bufferStartOffsetSec + elapsed) % safeDur;
        stopQuietly(this.bufferSource);
        disconnectQuietly(this.bufferSource);
        this.bufferSource = null;
      }
      return;
    }
    scheduleAudioParam(this.graph.gainNode.gain, this.latestGain, now, 0.02);
    if (this.bufferRef && !this.bufferSource) {
      this.startBufferPlayback(this.bufferRef, this.pausedOffsetSec);
    }
  }

  stop(fadeSec: number): void {
    if (this.stopped) return;
    this.stopped = true;
    this.pendingLoad = false;
    const now = this.ctx.currentTime;
    const fade = Math.max(0.015, fadeSec);
    scheduleAudioParam(this.graph.gainNode.gain, 0.0001, now, fade * 0.35);
    const release = () => {
      this.cleanup();
      this.onStopped(this);
    };
    if (typeof window !== 'undefined') {
      window.setTimeout(release, Math.ceil(fade * 1000) + 40);
    } else {
      release();
    }
  }

  update(params: UpdateVoiceParams): void {
    if (this.stopped) return;
    const now = this.ctx.currentTime;
    const safeGain = Number.isFinite(params.gain) ? Math.max(0.0001, Math.min(8.0, params.gain)) : 0.0001;
    const safeLowpass = Number.isFinite(params.lowpassHz) ? Math.max(200, Math.min(20000, params.lowpassHz)) : 18000;
    this.latestGain = safeGain;
    scheduleAudioParam(this.graph.gainNode.gain, this.paused ? 0.0001 : safeGain, now, 0.05);
    scheduleAudioParam(this.graph.filterNode.frequency, safeLowpass, now, 0.08);
    if (Number.isFinite(params.pitch)) {
      const safePitch = Math.max(0.25, Math.min(2.5, params.pitch));
      this.latestPitch = safePitch;
      if (this.bufferSource) {
        scheduleAudioParam(this.bufferSource.playbackRate, safePitch, now, 0.06);
      }
    }
    if (this.graph.pannerNode && params.position) {
      setPannerPosition(this.graph.pannerNode, params.position, now);
    }
  }

  terminate(): void {
    this.stopped = true;
    this.cleanup();
  }

  private startBufferPlayback(buf: AudioBuffer, offsetSec: number): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = this.loop;
    src.playbackRate.setValueAtTime(this.latestPitch, ctx.currentTime);
    src.connect(this.graph.filterNode);
    const safeDur = Math.max(0.1, buf.duration);
    const safeOffset = Number.isFinite(offsetSec) ? Math.max(0, offsetSec) % safeDur : 0;
    src.start(ctx.currentTime, safeOffset);
    this.bufferRef = buf;
    this.bufferSource = src;
    this.bufferStartedCtxTime = ctx.currentTime;
    this.bufferStartOffsetSec = safeOffset;
    this.cleanup = () => {
      stopQuietly(this.bufferSource);
      disconnectQuietly(this.bufferSource);
      this.bufferSource = null;
      this.graph.disconnect();
    };
  }
}
