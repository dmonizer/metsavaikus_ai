import type * as THREE from 'three';
import type { MutableRefObject } from 'react';
import { GamepadReader, type GamepadSettings } from '../../game/gamepadInput';
import {
  computeInventoryWeightKg,
  createDefaultPackingSelection,
  createInventoryFromPacking,
  type InventoryState,
  type PackingSelection,
} from '../../game/itemCatalog';
import type { FpsDropLogger, FramePerfSample } from '../../game/perfLogger';
import type { PerfCapture } from '../../game/perfCapture';
import type { QualityProfile } from '../../game/qualityGovernor';
import {
  createInitialSurvivalState,
  DiscoveryTracker,
  type PlayerSurvivalState,
  type SurvivalTickEvents,
} from '../../game/survivalEngine';
import type { CircleCollider, WorldPropsContext } from '../../world/architectureAndProps';
import type {
  VegetationQualityOptions,
  VegetationStats,
  WorldVegetationSystem,
} from '../../world/foliageFactory';
import { FogOfWarMap, type MinimapRenderer } from '../../world/minimapMath';
import type { WorldTextures } from '../../world/proceduralTextures';
import type { SoundEngine } from '../../world/soundEngine';
import type { SimulatorSoundscape } from '../../world/soundscapeAdapter';
import type { ChunkVisibilityStats, TerrainChunkManager } from '../../world/terrainChunkManager';
import type { ComputeEngine } from '../../world/wasmCompute';
import type { StreamBaseFlowField } from '../../world/waterFlow';
import type { WaterSimulationController } from '../../world/waterSimulation';
import type { WaterSimulationDebugOverlay } from '../../world/waterSimulationDebug';
import type { WaterObstacle } from '../../world/waterSimulationMath';
import { StormWaterDripEmitter, WaterDisturbanceQueue } from '../../world/waterInteraction';
import type { WaterSplashVfxSystem } from '../../world/waterSplashVfx';
import type { WeatherAndSkySystem, WeatherId } from '../../world/weatherAndSky';
import type { AsyncWorldInitHandle } from '../../world/worldInit';
import type { WebAudioHybridBackend } from '../../soundscape/audioBackend';
import {
  createInitialPerfSample,
  type DebugController,
  type MetsavaikusDebugApi,
} from '../runtime/debugController';
import type { GpuInfo, QualityAndDrsController } from '../runtime/gpuAndQuality';
import { HudBridge } from '../runtime/hudBridge';
import type { InteractionController } from '../runtime/interactionController';
import type { NavigationCourseController } from '../runtime/navigationCourseController';
import type { PlayerController } from '../runtime/playerController';
import type { buildWorldInteractionHandlers, SleepSession } from '../runtime/worldActionsBuilder';
import type {
  GamePhase,
  MapPinsState,
  WorldActions,
  WorldCallbacks,
  WorldHudRefs,
} from '../worldRuntimeContracts';
import { emptyMapPinsState } from '../runtime/mapPinStore';
import type { WorldInput } from './metsavaikusWorldInput';

export const COLLAPSE_DURATION_SEC = 3.2;

export interface WorldRuntimeCore {
  readonly worldSeed: number;
  readonly mountEl: HTMLDivElement;
  readonly gpu: GpuInfo;
  readonly perfLogger: FpsDropLogger;
  readonly qualityCtrl: QualityAndDrsController;
  readonly phaseRef: MutableRefObject<GamePhase>;
  readonly callbacksRef: MutableRefObject<WorldCallbacks>;
  readonly actionsRef: MutableRefObject<WorldActions | null>;
  readonly hudRefs: WorldHudRefs;
  readonly gamepadSettingsRef: MutableRefObject<GamepadSettings>;
  readonly resolutionScaleRef: MutableRefObject<number | null>;
  readonly initialPackingRef: MutableRefObject<PackingSelection>;
}

export class WorldRuntime {
  readonly worldSeed: number;
  readonly mountEl: HTMLDivElement;
  readonly gpu: GpuInfo;
  readonly perfLogger: FpsDropLogger;
  readonly qualityCtrl: QualityAndDrsController;
  readonly phaseRef: MutableRefObject<GamePhase>;
  readonly callbacksRef: MutableRefObject<WorldCallbacks>;
  readonly actionsRef: MutableRefObject<WorldActions | null>;
  readonly hudRefs: WorldHudRefs;
  readonly gamepadSettingsRef: MutableRefObject<GamepadSettings>;
  readonly resolutionScaleRef: MutableRefObject<number | null>;
  readonly initialPackingRef: MutableRefObject<PackingSelection>;

  readonly discovery = new DiscoveryTracker();
  readonly fogOfWar = new FogOfWarMap();
  readonly tickEvents: SurvivalTickEvents = {
    vomited: false,
    vomitSource: null,
    died: false,
    flashlightDepleted: false,
    toastMessage: null,
  };
  readonly gamepad = new GamepadReader();
  readonly keysHeld = new Set<string>();
  readonly keysJustPressed = new Set<string>();
  readonly chunkStats: ChunkVisibilityStats = {
    visibleChunks: 0,
    lod0: 0,
    lod1: 0,
    lod2: 0,
  };
  readonly vegStats: VegetationStats = {
    treesRendered: 0,
    foliageRendered: 0,
    culledInstances: 0,
    candidateInstances: 0,
  };
  readonly hudBridge: HudBridge;
  readonly vegQualityOpts: VegetationQualityOptions = {};
  readonly waterDisturbances = new WaterDisturbanceQueue();
  readonly stormDripEmitter = new StormWaterDripEmitter();
  readonly streamObstacleScratch: WaterObstacle[] = [];
  readonly perfSample: FramePerfSample;

  inventory: InventoryState;
  survival: PlayerSurvivalState;
  mapPinsState: MapPinsState = emptyMapPinsState();

  disposed = false;
  cleanedUp = false;
  worldInitReady = false;
  asyncInitHandle: AsyncWorldInitHandle | null = null;

  renderer!: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  camera!: THREE.PerspectiveCamera;
  envTarget: THREE.WebGLRenderTarget | null = null;
  flashlight!: THREE.SpotLight;
  sound!: SoundEngine;
  soundscape!: SimulatorSoundscape;
  audioBackend!: WebAudioHybridBackend;
  weatherSky!: WeatherAndSkySystem;
  refreshQualitySceneNow: ((profile: QualityProfile) => void) | null = null;

  textures: WorldTextures | null = null;
  vegetation: WorldVegetationSystem | null = null;
  propsCtx: WorldPropsContext | null = null;
  propCircleColliders: CircleCollider[] = [];
  terrainMgr: TerrainChunkManager | null = null;
  minimap: MinimapRenderer | null = null;
  computeEngine: ComputeEngine | null = null;

  player!: PlayerController;
  interaction!: InteractionController;
  navigationCourseCtrl!: NavigationCourseController;
  debugCtrl!: DebugController;
  perfCapture!: PerfCapture;
  waterSim: WaterSimulationController | null = null;
  waterSimDebug: WaterSimulationDebugOverlay | null = null;
  streamBaseFlow: StreamBaseFlowField | null = null;
  waterSplashVfx: WaterSplashVfxSystem | null = null;

  input!: WorldInput;
  interactionHandlers!: ReturnType<typeof buildWorldInteractionHandlers>;
  instanceDebugApi!: MetsavaikusDebugApi;
  instanceActions!: WorldActions;
  dumpPerfFn!: () => string;
  unsubscribeSoundEvents!: () => void;
  unsubscribeLang!: () => void;

  prevTickPhase: GamePhase;

  simClockMs = 0;
  simDay = 1;
  prevSkyHour = 0;
  lastSnapshotSaveSec = 0;

  lastShadowX = 9999;
  lastShadowZ = 9999;
  lastShadowSunY = -99;
  shadowFrameSkip = 0;

  lastFogRevealX = 999999;
  lastFogRevealZ = 999999;

  uiModalOpen = false;
  diagnosticsOpen = false;
  debugPanelOpen = false;
  inspectRaycastTimer = 0;

  collapseTimer = 0;
  collapseStartMs = 0;
  collapseStartPitch = 0;
  collapseStartEye = 1.7;
  sleepSession: SleepSession | null = null;

  lastTime = performance.now();
  elapsed = 0;
  simElapsed = 0;
  fpsEma = 60;
  hudTimer = 0;
  snapshotTimer = 0;
  minimapTimer = 0;
  diagResetTimer = 0;
  prevTickCpuMs = 0;
  titleOrbit = 0;

  flashlightOn = false;
  isMuted = false;
  pointerLocked = false;
  mouseDragging = false;
  lastObservedWeather!: WeatherId;
  lastObservedChunkKey = '';
  lastWindStrength = 0.6;
  lastWaterSwellStrength = 0;
  lastShelterLabel: string | null = null;
  lastNearFire = 0;
  lastWeatherIntensity = 0;
  lastFogDensity = 0.006;
  lastSunDirY = 0.5;

  hasLivePerfSample = false;
  shadowUpdatesWindow = 0;
  lastProgramCount = 0;
  programsDeltaWindow = 0;

  captureOnPlay: boolean;
  lastWaterSimMs = 0;

  constructor(core: WorldRuntimeCore) {
    this.worldSeed = core.worldSeed;
    this.mountEl = core.mountEl;
    this.gpu = core.gpu;
    this.perfLogger = core.perfLogger;
    this.qualityCtrl = core.qualityCtrl;
    this.phaseRef = core.phaseRef;
    this.callbacksRef = core.callbacksRef;
    this.actionsRef = core.actionsRef;
    this.hudRefs = core.hudRefs;
    this.gamepadSettingsRef = core.gamepadSettingsRef;
    this.resolutionScaleRef = core.resolutionScaleRef;
    this.initialPackingRef = core.initialPackingRef;
    this.hudBridge = new HudBridge(core.hudRefs);
    this.perfSample = createInitialPerfSample(core.gpu, core.qualityCtrl.currentDpr);
    this.inventory = createInventoryFromPacking(
      core.initialPackingRef.current ?? createDefaultPackingSelection()
    );
    this.survival = createInitialSurvivalState(computeInventoryWeightKg(this.inventory));
    this.captureOnPlay =
      new URLSearchParams(window.location.search).get('perfCapture') === '1';
    this.prevTickPhase = core.phaseRef.current;
  }
}
