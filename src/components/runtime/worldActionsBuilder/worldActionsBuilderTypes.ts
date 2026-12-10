import type * as THREE from 'three';
import type { InventoryState, PackingSelection } from '../../../game/itemCatalog';
import type { FpsDropLogger } from '../../../game/perfLogger';
import type { QualityProfile } from '../../../game/qualityGovernor';
import type { DiscoveryTracker, PlayerSurvivalState } from '../../../game/survivalEngine';
import type { CampfireInfo, SleepSpotInfo, WorldPropsContext } from '../../../world/architectureAndProps';
import type { FogOfWarMap, MinimapRenderer } from '../../../world/minimapMath';
import type { SoundEngine } from '../../../world/soundEngine';
import type { SimulatorSoundscape } from '../../../world/soundscapeAdapter';
import type { WeatherAndSkySystem, WeatherId } from '../../../world/weatherAndSky';
import type { MapPinsState, WorldCallbacks } from '../../worldRuntimeContracts';
import type { DebugController } from '../debugController';
import type { QualityAndDrsController } from '../gpuAndQuality';
import type { HudBridge } from '../hudBridge';
import type { NavigationCourseController } from '../navigationCourseController';
import type { PlayerController } from '../playerController';

export interface SleepSession {
  spot: SleepSpotInfo;
  totalHours: number;
  elapsedHours: number;
  realDurationSec: number;
  orbitAngle: number;
  nearFireFactor: number;
}

export interface WorldActionsBuilderDeps {
  worldSeed: number;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  sound: SoundEngine;
  soundscape: SimulatorSoundscape;
  weatherSky: WeatherAndSkySystem;
  qualityCtrl: QualityAndDrsController;
  perfLogger: FpsDropLogger;
  player: PlayerController;
  hudBridge: HudBridge;
  navigationCourseCtrl: NavigationCourseController;
  debugCtrl: DebugController;
  discovery: DiscoveryTracker;
  fogOfWar: FogOfWarMap;
  getCallbacks: () => WorldCallbacks;
  getInitialPacking: () => PackingSelection;
  getPropsCtx: () => WorldPropsContext | null;
  getMinimap: () => MinimapRenderer | null;
  getInventory: () => InventoryState;
  setInventory: (inv: InventoryState) => void;
  getSurvival: () => PlayerSurvivalState;
  setSurvival: (s: PlayerSurvivalState) => void;
  getMapPinsState: () => MapPinsState;
  setMapPinsState: (state: MapPinsState) => void;
  getElapsed: () => number;
  getSimClockMs: () => number;
  getUiModalOpen: () => boolean;
  setUiModalOpen: (open: boolean) => void;
  getDiagnosticsOpen: () => boolean;
  setDiagnosticsOpen: (open: boolean) => void;
  getDebugPanelOpen: () => boolean;
  setDebugPanelOpen: (open: boolean) => void;
  setMouseDragging: (dragging: boolean) => void;
  setFlashlight: (on: boolean) => void;
  getFlashlightOn: () => boolean;
  toggleMuteState: () => boolean;
  getRefreshQualitySceneNow: () => ((profile: QualityProfile) => void) | null;
  setSleepSession: (session: SleepSession | null) => void;
  setCollapseTimer: (val: number) => void;
  onFinishSleep: (early: boolean) => void;
  onFinishInventoryChange: (beforePublish?: () => void) => void;
  onSyncHudAndSnapshot: () => void;
  onPushSurvivalSnapshot: () => void;
  onRestoreGameFocus: () => void;
  onRejectIfSwimming: () => boolean;
  onSetObservedWeather: (w: WeatherId) => void;
  onSetLastFogReveal: (x: number, z: number) => void;
  onClearHoverPrompt: () => void;
  isDisposedOrCleaned: () => boolean;
}

export interface WorldInteractionHandlerDeps {
  onToggleCampfire: (campfire: CampfireInfo) => void;
  onPunchOrienteeringControl?: (code: string, x: number, z: number) => void;
  player: PlayerController;
  camera: THREE.PerspectiveCamera;
  sound: SoundEngine;
  soundscape: SimulatorSoundscape;
  debugCtrl: DebugController;
  getPropsCtx: () => WorldPropsContext | null;
  getInventory: () => InventoryState;
  getElapsed: () => number;
  getSimClockMs: () => number;
  setUiModalOpen: (open: boolean) => void;
  getCallbacks: () => WorldCallbacks;
  onFinishInventoryChange: (beforePublish?: () => void) => void;
  onPushSurvivalSnapshot: () => void;
  onClearHoverPromptKey: () => void;
}
