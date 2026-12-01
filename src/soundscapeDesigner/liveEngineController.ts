import { WebAudioHybridBackend } from '../soundscape/audioBackend';
import { SeededRng } from '../soundscape/clocks';
import { SoundscapeEngine } from '../soundscape/soundscapeEngine';
import type {
  AssetDefinition,
  DiagnosticsSnapshot,
  SoundscapeConfig,
  ValidationIssue,
} from '../soundscape/types';
import { sanitizeConfigForLivePreview } from './configHelpers';
import { buildDesignerAudioUrl } from './designerApi';
import {
  buildDesignerWorldContext,
  createDesignerSpatialQueryProvider,
  type DesignerSimulationState,
} from './simulationContext';

export interface LiveReloadResult {
  ok: boolean;
  sanitized: boolean;
  issues: ValidationIssue[];
  summary: string;
}

export class DesignerLiveEngineController {
  private readonly backend: WebAudioHybridBackend;
  private readonly engine: SoundscapeEngine;
  private audioCtx: AudioContext | null = null;
  private simState: DesignerSimulationState;
  private running = false;
  private rafId: number | null = null;
  private lastFrameRealMs: number | null = null;
  private simTimeMs = 10.5 * 3_600_000;
  private distanceMovedTotal = 0;
  private lastDiagEmitMs = 0;
  private directPreviewSource: AudioBufferSourceNode | null = null;
  private directPreviewElement: HTMLAudioElement | null = null;
  private onSnapshot: (snapshot: DiagnosticsSnapshot, hour: number) => void;

  constructor(
    initialConfig: SoundscapeConfig,
    initialSimState: DesignerSimulationState,
    onSnapshot: (snapshot: DiagnosticsSnapshot, hour: number) => void,
    useApiAudioResolver = true
  ) {
    this.simState = structuredClone(initialSimState);
    this.simTimeMs = initialSimState.timeOfDayHours * 3_600_000;
    this.onSnapshot = onSnapshot;

    this.backend = new WebAudioHybridBackend(
      useApiAudioResolver
        ? {
            resolveAssetUrl: (file) => buildDesignerAudioUrl(file),
          }
        : {}
    );

    const { previewConfig } = sanitizeConfigForLivePreview(initialConfig);
    this.engine = new SoundscapeEngine({
      config: previewConfig,
      backend: this.backend,
      rng: new SeededRng(2026),
      spatialQuery: createDesignerSpatialQueryProvider(() => this.simState),
    });
    this.engine.setMusicEnabled(this.simState.musicEnabled);
    this.engine.setMusicVolume(this.simState.musicVolume);
  }

  private ensureAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new Ctor();
      this.backend.attachAudioContext(this.audioCtx);
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  isRunning(): boolean {
    return this.running;
  }

  start(): void {
    this.ensureAudioContext();
    if (this.running) return;
    this.running = true;
    this.lastFrameRealMs = performance.now();
    this.stepNow(0.05);
    this.scheduleNextFrame();
  }

  pause(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopDirectAssetPreview();
    if (this.audioCtx && this.audioCtx.state === 'running') {
      void this.audioCtx.suspend().catch(() => {});
    }
  }

  updateSimulationState(next: DesignerSimulationState): void {
    const prevHour = this.simState.timeOfDayHours;
    this.simState = structuredClone(next);
    if (Math.abs(next.timeOfDayHours - prevHour) > 0.001) {
      const dayBase = Math.floor(this.simTimeMs / 86_400_000) * 86_400_000;
      this.simTimeMs = dayBase + next.timeOfDayHours * 3_600_000;
    }
    this.engine.setMusicEnabled(next.musicEnabled);
    this.engine.setMusicVolume(next.musicVolume);
    if (this.running) {
      this.stepNow(0.02);
    } else {
      const world = buildDesignerWorldContext(
        this.simState,
        this.engine.getConfig().acoustics,
        this.simTimeMs,
        this.distanceMovedTotal
      );
      this.engine.step(0, world);
      this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
    }
  }

  reloadConfig(draftConfig: SoundscapeConfig): LiveReloadResult {
    this.backend.clearFailedAssets();
    const { previewConfig, issues, sanitized } = sanitizeConfigForLivePreview(draftConfig);
    const res = this.engine.reloadConfig(previewConfig);
    if (res.ok) {
      this.stepNow(0.01);
    }
    return {
      ok: res.ok,
      sanitized,
      issues,
      summary: sanitized
        ? `Live preview active with sanitized fallback (${issues.filter((i) => i.severity === 'error').length} config errors)`
        : res.diffSummary ?? 'Config hot-reloaded',
    };
  }

  auditionSound(soundId: string): boolean {
    this.ensureAudioContext();
    this.stopDirectAssetPreview();
    this.engine.stopAuditionSounds();
    const world = buildDesignerWorldContext(
      this.simState,
      this.engine.getConfig().acoustics,
      this.simTimeMs,
      this.distanceMovedTotal
    );
    const ok = this.engine.auditionSound(soundId, world);
    if (!this.running && ok) {
      this.start();
    }
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
    return ok;
  }

  stopAudition(): void {
    this.engine.stopAuditionSounds();
    this.stopDirectAssetPreview();
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
  }

  async previewAssetFile(assetOrFile: AssetDefinition | string): Promise<boolean> {
    this.ensureAudioContext();
    this.stopDirectAssetPreview();

    if (typeof assetOrFile !== 'string' && assetOrFile.procedural) {
      const handle = this.backend.startVoice({
        instanceId: `asset_preview_${Date.now()}`,
        soundId: assetOrFile.id,
        asset: assetOrFile,
        busId: 'ui',
        spatialMode: 'non_spatial',
        position: null,
        referenceDistanceM: 1,
        maximumDistanceM: 100,
        rolloffFactor: 1,
        gain: 0.75 * (assetOrFile.gainScale ?? 1),
        pitch: 1,
        lowpassHz: 20000,
        loop: false,
        offsetSec: 0,
      });
      window.setTimeout(() => {
        this.backend.stopVoice(handle, 0.25);
      }, 2800);
      return true;
    }

    const file = typeof assetOrFile === 'string' ? assetOrFile : assetOrFile.file;
    const gainScale = typeof assetOrFile === 'string' ? 1 : assetOrFile.gainScale ?? 1;
    const url = buildDesignerAudioUrl(file);
    try {
      const el = new Audio(url);
      el.volume = Math.max(0, Math.min(1, 0.85 * gainScale * this.simState.masterVolume));
      this.directPreviewElement = el;
      await el.play();
      return true;
    } catch {
      return false;
    }
  }

  stopDirectAssetPreview(): void {
    if (this.directPreviewSource) {
      try {
        this.directPreviewSource.stop();
      } catch {
        this.directPreviewSource = null;
      }
      this.directPreviewSource = null;
    }
    if (this.directPreviewElement) {
      this.directPreviewElement.pause();
      this.directPreviewElement.currentTime = 0;
      this.directPreviewElement = null;
    }
  }

  triggerEvent(
    type: string,
    opts?: { intensity?: number; payload?: Record<string, unknown>; distanceM?: number }
  ): void {
    this.ensureAudioContext();
    if (!this.running) this.start();
    const dist = opts?.distanceM ?? 8;
    this.engine.emitEvent({
      type,
      origin: type.startsWith('player.') ? 'player' : 'environment',
      simulationTimestamp: this.simTimeMs,
      position: { x: dist * 0.5, y: 1.5, z: -dist * 0.85 },
      intensity: opts?.intensity ?? 1.0,
      payload: opts?.payload ?? { material: this.simState.surfaceMaterial },
    });
    this.stepNow(0.02);
  }

  pauseVoice(instanceId: string): void {
    this.engine.pauseVoice(instanceId);
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
  }

  resumeVoice(instanceId: string): void {
    this.engine.resumeVoice(instanceId);
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
  }

  stopVoice(instanceId: string): void {
    this.engine.stopVoice(instanceId);
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
  }

  setBusVolume(busId: string, volume: number): void {
    this.engine.setBusVolume(busId, volume);
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
  }

  setBusMuted(busId: string, muted: boolean): void {
    this.engine.setBusMuted(busId, muted);
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
  }

  clearQuotas(): void {
    this.engine.resetQuotasAndCooldowns();
    this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
  }

  getDiagnosticsSnapshot(): DiagnosticsSnapshot {
    return this.engine.getDiagnosticsSnapshot();
  }

  private scheduleNextFrame(): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame((nowMs) => {
      if (!this.running) return;
      const prev = this.lastFrameRealMs ?? nowMs;
      this.lastFrameRealMs = nowMs;
      const dtRealSec = Math.max(0.004, Math.min(0.12, (nowMs - prev) / 1000));
      this.stepNow(dtRealSec);
      this.scheduleNextFrame();
    });
  }

  private stepNow(dtRealSec: number): void {
    const dtSimMs = dtRealSec * 1000 * Math.max(0, this.simState.timeScale);
    this.simTimeMs += dtSimMs;
    if (this.simState.timeScale > 0) {
      const nextHour = (this.simState.timeOfDayHours + dtSimMs / 3_600_000) % 24;
      this.simState.timeOfDayHours = nextHour;
    }

    const world = buildDesignerWorldContext(
      this.simState,
      this.engine.getConfig().acoustics,
      this.simTimeMs,
      this.distanceMovedTotal
    );

    if (world.player.isMoving) {
      this.distanceMovedTotal += world.player.speedMps * dtRealSec;
      world.player.distanceMovedTotal = this.distanceMovedTotal;
    }

    this.engine.step(dtRealSec, world);

    const now = performance.now();
    if (now - this.lastDiagEmitMs >= 110) {
      this.lastDiagEmitMs = now;
      this.onSnapshot(this.engine.getDiagnosticsSnapshot(), this.simState.timeOfDayHours);
    }
  }

  dispose(): void {
    this.pause();
    this.engine.dispose();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}
