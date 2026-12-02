import { AcousticEnvironmentManager } from './acoustics';
import type { AudioBackend } from './audioBackend';
import { Clock, parseDurationMs, SeededRng, SystemRealClock } from './clocks';
import { ConditionEvaluator, type CustomConditionEvaluator } from './conditionEvaluator';
import {
  hasValidationErrors,
  normalizeAndValidateConfig,
  type NormalizedSoundscapeConfig,
  parseAndValidateConfigJson,
} from './configSchema';
import { DisturbanceManager } from './disturbanceManager';
import { SimulationEventBus, type EmitEventInput } from './eventBus';
import { InstanceManager } from './instanceManager';
import { AudioMixer } from './mixer';
import { RuleScheduler } from './scheduler';
import { dispatchEventReactions, executeReaction, type EventProcessingContext } from './soundscapeEngine/eventDispatch';
import {
  buildDiagnosticsSnapshot,
  refreshRuleDiagnosticsRows,
  resetRuleRowsAfterQuotaReset,
  type RuleEligibilityContext,
} from './soundscapeEngine/diagnostics';
import {
  buildPersistedState,
  restorePersistedState,
} from './soundscapeEngine/persistence';
import type { PlaySoundRequest } from './soundscapeEngine/playSoundRequest';
import { prepareWorldContext } from './soundscapeEngine/contextPreparation';
import { syncContinuousAndBiomeLayers } from './soundscapeEngine/continuousLayers';
import {
  MovementAndPhysiologyController,
  type MovementPhysiologyContext,
} from './soundscapeEngine/movementAndPhysiology';
import { MusicController, type MusicControllerContext } from './soundscapeEngine/musicController';
import type { SoundLayerContext } from './soundscapeEngine/soundLayerContext';
import { WeatherHistoryTracker } from './soundscapeEngine/weatherHistory';
import type { ActiveSoundInstance } from './instanceManager';
import type {
  BiomeId,
  DiagnosticsSnapshot,
  GaitType,
  PersistedSoundscapeState,
  RuleDiagnosticsRow,
  SimulationEvent,
  SoundDefinition,
  SoundscapeConfig,
  SpatialQueryProvider,
  ValidationIssue,
  WorldContext,
} from './types';

export { WeatherHistoryTracker } from './soundscapeEngine/weatherHistory';

export interface SoundscapeEngineOptions {
  config: SoundscapeConfig;
  backend: AudioBackend;
  realClock?: Clock;
  rng?: SeededRng;
  spatialQuery?: SpatialQueryProvider;
}

export class SoundscapeEngine {
  private normalized: NormalizedSoundscapeConfig;
  private readonly backend: AudioBackend;
  private readonly realClock: Clock;
  private readonly rng: SeededRng;
  private spatialQuery?: SpatialQueryProvider;

  readonly eventBus: SimulationEventBus;
  readonly evaluator: ConditionEvaluator;
  readonly mixer: AudioMixer;
  readonly acoustics: AcousticEnvironmentManager;
  readonly disturbances: DisturbanceManager;
  readonly scheduler: RuleScheduler;
  readonly instances: InstanceManager;
  readonly weatherHistory = new WeatherHistoryTracker();

  private readonly eventProcessing: EventProcessingContext;
  private readonly ruleEligibility: RuleEligibilityContext;
  private readonly soundLayers: SoundLayerContext;
  private readonly movement: MovementAndPhysiologyController;
  private readonly music: MusicController;

  private lastSimMs: number | null = null;
  private lastWorld: WorldContext | null = null;
  private lastRuleRows: RuleDiagnosticsRow[] = [];

  // Validation history for diagnostics
  private lastValidationIssues: ValidationIssue[] = [];
  private readonly eventObservers = new Set<(event: SimulationEvent) => void>();

  constructor(opts: SoundscapeEngineOptions) {
    this.normalized = normalizeAndValidateConfig(opts.config);
    this.lastValidationIssues = [...this.normalized.issues];
    this.backend = opts.backend;
    this.realClock = opts.realClock ?? new SystemRealClock();
    this.rng = opts.rng ?? new SeededRng(2026);
    this.spatialQuery = opts.spatialQuery;

    this.eventBus = new SimulationEventBus(80);
    this.evaluator = new ConditionEvaluator();
    this.mixer = new AudioMixer(this.normalized.resolved.buses);
    this.acoustics = new AcousticEnvironmentManager(this.normalized.resolved.acoustics);
    this.disturbances = new DisturbanceManager(this.normalized.resolved.disturbances);
    this.scheduler = new RuleScheduler();
    this.instances = new InstanceManager();

    this.backend.preloadAssets(this.normalized.resolved.assets);
    this.backend.setMasterLimiter(this.normalized.resolved.engine.masterLimiterEnabled);

    this.ruleEligibility = {
      config: () => this.normalized,
      scheduler: this.scheduler,
      evaluator: this.evaluator,
      disturbances: this.disturbances,
      mixer: this.mixer,
      rng: this.rng,
    };

    this.eventProcessing = {
      config: () => this.normalized,
      world: () => this.lastWorld,
      realClock: this.realClock,
      scheduler: this.scheduler,
      evaluator: this.evaluator,
      disturbances: this.disturbances,
      mixer: this.mixer,
      rng: this.rng,
      observers: this.eventObservers,
      play: (sound, request) => this.playSoundDefinition(sound, request),
      emit: (input) => this.emitEvent(input),
      refreshRuleDiagnostics: (world, nowSimMs, nowRealMs) => {
        this.lastRuleRows = refreshRuleDiagnosticsRows(
          this.ruleEligibility,
          this.lastRuleRows,
          world,
          nowSimMs,
          nowRealMs
        );
      },
    };

    this.soundLayers = {
      config: () => this.normalized,
      evaluator: this.evaluator,
      disturbances: this.disturbances,
      instances: this.instances,
      backend: this.backend,
      mixer: this.mixer,
      play: (sound, request) => this.playSoundDefinition(sound, request),
    };

    const movementContext: MovementPhysiologyContext = {
      ...this.soundLayers,
      emit: (input) => this.emitEvent(input),
    };
    this.movement = new MovementAndPhysiologyController(movementContext);

    const musicContext: MusicControllerContext = {
      config: this.soundLayers.config,
      evaluator: this.soundLayers.evaluator,
      instances: this.soundLayers.instances,
      backend: this.soundLayers.backend,
      mixer: this.soundLayers.mixer,
      play: this.soundLayers.play,
      rng: this.rng,
      realClock: this.realClock,
    };
    this.music = new MusicController(musicContext);

    this.eventBus.on('*', (event) => {
      dispatchEventReactions(this.eventProcessing, event);
    });
  }

  getConfig(): SoundscapeConfig {
    return this.normalized.resolved;
  }

  getRawConfig(): SoundscapeConfig {
    return this.normalized.raw;
  }

  registerConditionEvaluator(name: string, fn: CustomConditionEvaluator): void {
    this.evaluator.registerEvaluator(name, fn);
  }

  setSpatialQueryProvider(provider: SpatialQueryProvider): void {
    this.spatialQuery = provider;
  }

  setMusicEnabled(enabled: boolean): void {
    this.music.setEnabled(enabled);
  }

  isMusicEnabled(): boolean {
    return this.music.isEnabled();
  }

  setMusicVolume(volume: number): void {
    this.music.setVolume(volume);
  }

  getMusicVolume(): number {
    return this.music.getVolume();
  }

  setBusVolume(busId: string, volume: number): void {
    this.mixer.setBusVolume(busId, volume);
  }

  setBusMuted(busId: string, muted: boolean): void {
    this.mixer.setBusMuted(busId, muted);
  }

  subscribeEvents(cb: (event: SimulationEvent) => void): () => void {
    this.eventObservers.add(cb);
    return () => {
      this.eventObservers.delete(cb);
    };
  }

  emitEvent<T = Record<string, unknown>>(input: EmitEventInput<T>): SimulationEvent<T> | null {
    const res = this.eventBus.emit(input);
    return res.event;
  }

  private playSoundDefinition(sound: SoundDefinition, opts: PlaySoundRequest): ActiveSoundInstance | null {
    const nowRealMs = this.realClock.nowMs();
    const res = this.instances.spawnOrResume({
      sound,
      assetsMap: this.normalized.assetMap,
      world: opts.world,
      backend: this.backend,
      mixer: this.mixer,
      rng: this.rng,
      nowRealMs,
      maxGlobalActiveVoices: this.normalized.resolved.engine.maxActiveVoices,
      spatialQuery: this.spatialQuery,
      emitterId: opts.emitterId,
      explicitPosition: opts.explicitPosition,
      sourceStructureId: opts.sourceStructureId,
      sourceInsideSameStructure: opts.sourceInsideSameStructure,
      reason: opts.reason,
      exemptFromDisturbance: opts.exemptFromDisturbance,
      volumeScale: opts.volumeScale,
      pitchScale: opts.pitchScale,
      isAudition: opts.isAudition,
    });

    // Record accepted occurrences consistently (including virtualised starts; excluding rejected/queued drops)
    if ((res.started || res.virtualised) && !opts.skipQuotaRecord) {
      this.scheduler.recordSoundAccepted(
        sound,
        opts.world,
        this.rng,
        opts.world.simulationTimeMs,
        opts.originEvent
      );
    }

    return res.instance ?? null;
  }

  step(dtRealSec: number, worldInput: WorldContext): void {
    const clampedRealDt = Math.max(0, Math.min(0.25, dtRealSec));
    const nowRealMs = this.realClock.nowMs();
    const nowSimMs = worldInput.simulationTimeMs;
    const dtSimMs = this.lastSimMs !== null ? nowSimMs - this.lastSimMs : clampedRealDt * 1000;
    this.lastSimMs = nowSimMs;

    const world = prepareWorldContext({
      worldInput,
      weatherHistory: this.weatherHistory,
      dtSimMs,
      music: { enabled: this.music.isEnabled(), volume: this.music.getVolume() },
    });
    this.lastWorld = world;

    this.mixer.setMasterMuted(world.settings.muted);
    this.mixer.setMasterVolume(world.settings.masterVolume);
    this.mixer.setBusVolume('music', this.music.getVolume());
    this.backend.setListenerPose(world.listener.position, world.listener.forward);

    // 1. Acoustic environment & disturbances
    this.acoustics.step(clampedRealDt, world);
    this.disturbances.step(nowSimMs);

    // 2. Step pending delayed reactions
    this.scheduler.stepPendingReactions({
      world,
      evaluator: this.evaluator,
      nowSimMs,
      nowRealMs,
      onExecuteReaction: (rx, srcEvt) => executeReaction(this.eventProcessing, rx, srcEvt),
    });

    // 3. Synchronize continuous / state_driven layers & biome ambience (deduplicated across neighboring biomes!)
    const continuousDiag = syncContinuousAndBiomeLayers(this.soundLayers, world, nowSimMs, nowRealMs);

    // 4. Synchronize movement footsteps / long gait loops + exertion breathing
    this.movement.step(world, nowSimMs, nowRealMs);

    // 5. Step scheduled, stochastic, and repeating rules
    const schedDiag = this.scheduler.stepScheduledAndStochastic({
      sounds: this.normalized.resolved.sounds,
      world,
      dtSimMs,
      dtRealMs: clampedRealDt * 1000,
      nowSimMs,
      nowRealMs,
      evaluator: this.evaluator,
      disturbances: this.disturbances,
      mixer: this.mixer,
      rng: this.rng,
      onTrigger: (req) => {
        this.playSoundDefinition(req.sound, {
          world,
          originEvent: req.originEvent,
          reason: `schedule:${req.sound.trigger.type}`,
          exemptFromDisturbance: req.exemptFromDisturbance,
          skipQuotaRecord: req.skipQuotaRecord,
        });
      },
    });
    this.lastRuleRows = [...continuousDiag, ...schedDiag];

    // 6. Step independent Music controller
    this.music.step(world, nowRealMs);

    // 7. Step InstanceManager + Mixer ducking
    const activeByBus = this.instances.step({
      dtRealSec: clampedRealDt,
      nowRealMs,
      nowSimMs,
      world,
      backend: this.backend,
      mixer: this.mixer,
      acoustics: this.acoustics,
      disturbances: this.disturbances,
      assetsMap: this.normalized.assetMap,
      rng: this.rng,
      maxGlobalActiveVoices: this.normalized.resolved.engine.maxActiveVoices,
      spatialQuery: this.spatialQuery,
    });
    this.mixer.updateCountsAndDucking(activeByBus, clampedRealDt);
  }

  /**
   * Immediately halts any active player movement / long gait loops (footsteps, gravel, wading,
   * swimming) and resets stride tracking so collapsing, pausing, or restarting never leaves
   * a looping locomotion voice playing.
   */

  /**
   * Safe configuration hot-reload: validates first, preserves unaffected active voices,
   * quotas, cooldowns, disturbances, and weather history; rolls back cleanly on error.
   */
  reloadConfigFromJson(jsonText: string): {
    ok: boolean;
    issues: ValidationIssue[];
    diffSummary?: string;
  } {
    const parsed = parseAndValidateConfigJson(jsonText);
    if (!parsed.ok) {
      this.lastValidationIssues = parsed.issues;
      return { ok: false, issues: parsed.issues };
    }
    return this.applyNormalizedConfig(parsed.normalized);
  }

  reloadConfig(newConfig: SoundscapeConfig): {
    ok: boolean;
    issues: ValidationIssue[];
    diffSummary?: string;
  } {
    const norm = normalizeAndValidateConfig(newConfig);
    if (hasValidationErrors(norm.issues)) {
      this.lastValidationIssues = norm.issues;
      return { ok: false, issues: norm.issues };
    }
    return this.applyNormalizedConfig(norm);
  }

  private applyNormalizedConfig(next: NormalizedSoundscapeConfig): {
    ok: boolean;
    issues: ValidationIssue[];
    diffSummary: string;
  } {
    const prevSounds = this.normalized.soundMap;
    this.normalized = next;
    this.lastValidationIssues = [...next.issues];

    this.mixer.loadDefinitions(next.resolved.buses, false);
    this.acoustics.updateProfiles(next.resolved.acoustics);
    this.disturbances.updateProfiles(next.resolved.disturbances);
    this.backend.preloadAssets(next.resolved.assets);
    this.backend.setMasterLimiter(next.resolved.engine.masterLimiterEnabled);

    // Stop active voices whose sound definition was removed or changed bus; preserve unaffected voices!
    let updatedCount = 0;
    let removedCount = 0;
    for (const inst of this.instances.getInstances()) {
      const nextSound = next.soundMap.get(inst.sound.id);
      if (!nextSound) {
        this.instances.disposeInstance(inst, this.backend);
        removedCount++;
      } else {
        const old = prevSounds.get(inst.sound.id);
        if (JSON.stringify(old) !== JSON.stringify(nextSound)) {
          inst.sound = nextSound;
          updatedCount++;
        }
      }
    }

    return {
      ok: true,
      issues: next.issues,
      diffSummary: `Reloaded config (${next.resolved.sounds.length} sounds, ${updatedCount} updated, ${removedCount} removed; preserved active voices, quotas & disturbances)`,
    };
  }

  auditionSound(soundId: string, worldOverride?: WorldContext): boolean {
    const sound = this.normalized.soundMap.get(soundId);
    const world = worldOverride ?? this.lastWorld;
    if (!sound || !world) return false;
    const spawned = this.playSoundDefinition(sound, {
      world,
      reason: 'diagnostics:audition',
      exemptFromDisturbance: true,
      skipQuotaRecord: true,
      isAudition: true,
    });
    return Boolean(spawned);
  }

  stopAuditionSounds(): number {
    return this.instances.stopAuditionInstances(this.backend);
  }

  pauseVoice(instanceId: string): boolean {
    return this.instances.pauseInstanceById(instanceId, this.backend);
  }

  resumeVoice(instanceId: string): boolean {
    return this.instances.resumeInstanceById(instanceId, this.backend, this.mixer);
  }

  stopVoice(instanceId: string): boolean {
    return this.instances.stopInstanceById(instanceId, this.backend);
  }

  stepAuditionVoices(dtRealSec: number): void {
    const clampedRealDt = Math.max(0, Math.min(0.25, dtRealSec));
    this.instances.stepAuditionOnly({
      dtRealSec: clampedRealDt,
      nowRealMs: this.realClock.nowMs(),
      backend: this.backend,
      mixer: this.mixer,
      assetsMap: this.normalized.assetMap,
      rng: this.rng,
    });
  }

  resetQuotasAndCooldowns(): void {
    this.scheduler.resetQuotasAndCooldowns();
    const world = this.lastWorld;
    if (!world) return;
    this.lastRuleRows = resetRuleRowsAfterQuotaReset(
      this.ruleEligibility,
      this.lastRuleRows,
      world,
      this.realClock.nowMs()
    );
  }

  getDiagnosticsSnapshot(): DiagnosticsSnapshot {
    return buildDiagnosticsSnapshot({
      world: this.lastWorld,
      realClock: this.realClock,
      backend: this.backend,
      instances: this.instances,
      mixer: this.mixer,
      acoustics: this.acoustics,
      disturbances: this.disturbances,
      eventBus: this.eventBus,
      rules: this.lastRuleRows,
      validationIssues: this.lastValidationIssues,
      music: this.music.getState(),
    });
  }

  exportSnapshot(): PersistedSoundscapeState {
    return buildPersistedState({
      simulationTimeMs: this.lastSimMs ?? 0,
      rng: this.rng,
      weatherHistory: this.weatherHistory,
      scheduler: this.scheduler,
      disturbances: this.disturbances,
      mixer: this.mixer,
      music: this.music.getState(),
    });
  }

  importSnapshot(snapshot: PersistedSoundscapeState): void {
    const restored = restorePersistedState(
      {
        rng: this.rng,
        weatherHistory: this.weatherHistory,
        scheduler: this.scheduler,
        disturbances: this.disturbances,
        mixer: this.mixer,
        realClock: this.realClock,
        reactions: this.normalized.resolved.reactions,
      },
      snapshot
    );
    this.lastSimMs = snapshot.simulationTimeMs;
    this.music.restore({
      enabled: restored.musicEnabled,
      volume: restored.musicVolume,
      activeProfileId: restored.activeMusicProfileId,
    });
  }

  stopMovementLoops(immediate = false): void {
    this.movement.stopMovementLoops(immediate, this.realClock.nowMs());
  }

  dispose(): void {
    this.instances.disposeAll(this.backend);
    this.backend.dispose();
  }
}
