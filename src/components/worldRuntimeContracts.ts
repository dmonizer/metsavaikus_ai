import type { CampfireRecipe } from '../game/survivalEngine';
import type { ContainerSnapshot } from '../game/containerState';
import type React from 'react';
import type { InteractionPromptData, MushroomSpecies } from '../game/gameLogic';
import type { ItemId, NavigationMode, PackingSelection } from '../game/itemCatalog';
import type { NavigationCourseSnapshot, NavigationDifficulty } from '../game/navigationCourse';
import type { NavigationCourseConfig } from '../game/navigationCourseConfig';
import type { QualityMode, QualityTier, QualityTierName } from '../game/qualityGovernor';
import type { PlayerSurvivalState } from '../game/survivalEngine';
import type { DebugActions, DebugSnapshot } from '../game/debugTypes';
import type { DiagnosticsSnapshot, ValidationIssue } from '../soundscape/types';
import type { CampfireInfo, SleepSpotInfo, TentInfo } from '../world/architectureAndProps';
import type { NavigationUiStyle, PencilLine, PencilMark } from '../world/minimapMath';
import type { WeatherId } from '../world/weatherAndSky';

export interface RenderFullMapExtraOptions {
  rotationRad?: number;
  pencilMarks?: readonly PencilMark[];
  pencilLines?: readonly PencilLine[];
  pencilDraftLine?: { x0: number; z0: number; x1: number; z1: number } | null;
}

export type WorldLoadingStage = 'starting' | 'textures' | 'audio' | 'map' | 'landscape' | 'rendering';

export interface MapPin {
  id: string;
  x: number;
  z: number;
  label: string;
}

export interface MapPinsState {
  pins: MapPin[];
  activePinId: string | null;
}

export type GamePhase =
  | 'title'
  | 'packing'
  | 'playing'
  | 'paused'
  | 'sleeping'
  | 'collapsing'
  | 'collapsed';

export interface WorldHudRefs {
  fpsEl: React.RefObject<HTMLSpanElement | null>;
  biomeEl: React.RefObject<HTMLDivElement | null>;
  timeWeatherEl: React.RefObject<HTMLDivElement | null>;
  flashEl: React.RefObject<HTMLDivElement | null>;
  minimapHoldEl: React.RefObject<HTMLDivElement | null>;
  minimapCanvasEl: React.RefObject<HTMLCanvasElement | null>;
  compassHeadingEl: React.RefObject<HTMLDivElement | null>;
  healthFillEl: React.RefObject<HTMLDivElement | null>;
  energyFillEl: React.RefObject<HTMLDivElement | null>;
  hydrationFillEl: React.RefObject<HTMLDivElement | null>;
  fullnessFillEl: React.RefObject<HTMLDivElement | null>;
  tirednessFillEl: React.RefObject<HTMLDivElement | null>;
  bodyTempEl: React.RefObject<HTMLSpanElement | null>;
  conditionsEl: React.RefObject<HTMLDivElement | null>;
  frostVignetteEl: React.RefObject<HTMLDivElement | null>;
  nauseaVignetteEl: React.RefObject<HTMLDivElement | null>;
  drowsyVignetteEl: React.RefObject<HTMLDivElement | null>;
}

export interface WorldSurvivalSnapshot {
  survival: PlayerSurvivalState;
  inventory: import('../game/itemCatalog').InventoryState;
  navigationMode: NavigationMode;
  navigationUiStyle: NavigationUiStyle;
  alwaysShowCompass: boolean;
  pace?: import('../game/paceTracker').PaceSnapshot;
  compassBezelDeg: number;
  compassDeclinationEnabled: boolean;
  compassShowNumericBearing: boolean;
  compassSightingActive: boolean;
  compassNeedleYawRad: number;
  discoveredPercent: number;
  fogVersion: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  hourOfDay: number;
  weather: WeatherId;
  windStrength: number;
  shelterLabel: string | null;
  nearLitCampfireFactor: number;
  seatedInTent: boolean;
  wearingRainJacket: boolean;
  isSwimming: boolean;
  waterDepthM: number;
  sleepProgress: { elapsedHours: number; totalHours: number; spotLabel: string } | null;
  collapseProgress: number;
  navigationCourse: NavigationCourseSnapshot;
}

export interface WorldCallbacks {
  onGatherMushroom: (species: MushroomSpecies) => void;
  onPromptChange: (prompt: InteractionPromptData | null) => void;
  onCarryChange: (label: string) => void;
  onToast: (msg: string) => void;
  onPhaseChange: (phase: GamePhase) => void;
  onWorldLoading: (stage: WorldLoadingStage) => void;
  onWorldReady: (info: { wasmActive: boolean; totalMushrooms: number }) => void;
  onWorldError?: (message: string) => void;
  onDisplayMetrics?: (info: { autoDpr: number; viewportW: number; viewportH: number }) => void;
  onQualityChange?: (info: {
    mode: QualityMode;
    tier: QualityTier;
    tierName: QualityTierName;
    maxRenderDist: number;
  }) => void;
  onSurvivalSnapshot: (snap: WorldSurvivalSnapshot) => void;
  onOpenSleepModal: (spot: SleepSpotInfo) => void;
  onOpenCampfireModal: (campfire: CampfireInfo) => void;
  onOpenContainerModal?: (container: ContainerSnapshot) => void;
  onToggleBackpack: () => void;
  onToggleFullMap: () => void;
  onOpenCourseDebrief?: () => void;
  onCloseModals: () => void;
  onToggleDiagnostics?: () => void;
  onToggleDebugPanel?: () => void;
}

export interface WorldActions {
  startPlaying: (packingSelection: PackingSelection) => void;
  resumePlaying: () => void;
  restartWorld: (packingSelection?: PackingSelection) => void;
  cycleWeather: () => void;
  advanceTime: () => void;
  toggleFlashlight: () => void;
  toggleMute: () => boolean;
  setResolutionScale: (scale: number | null) => void;
  setQualityMode: (mode: QualityMode) => void;
  setUiModalOpen: (open: boolean) => void;
  setDiagnosticsOpen: (open: boolean) => void;
  getSoundscapeDiagnostics: () => DiagnosticsSnapshot | null;
  triggerSoundscapeEvent: (type: string, intensity?: number) => void;
  auditionSoundscapeSound: (soundId: string) => boolean;
  stopSoundscapeAudition: () => number;
  resetSoundscapeQuotas: () => void;
  setSoundscapeBusVolume: (busId: string, vol: number) => void;
  setSoundscapeBusMuted: (busId: string, muted: boolean) => void;
  setSoundscapeMusicEnabled: (enabled: boolean) => void;
  setSoundscapeMusicVolume: (vol: number) => void;
  pauseSoundscapeVoice: (instanceId: string) => boolean;
  resumeSoundscapeVoice: (instanceId: string) => boolean;
  stopSoundscapeVoice: (instanceId: string) => boolean;
  reloadSoundscapeConfigJson: (json: string) => {
    ok: boolean;
    issues: ValidationIssue[];
    diffSummary?: string;
  };
  getSoundscapeConfigJson: () => string;
  eatItem: (itemId: ItemId) => void;
  drinkBottle: (uid: string) => void;
  loadBattery: () => void;
  dropItem: (itemId: ItemId) => void;
  dropBottleByUid: (uid: string) => void;
  dropBallast: () => void;
  takeFromContainer: (containerId: string, itemId: ItemId, qty?: number) => ContainerSnapshot | null;
  storeInContainer: (containerId: string, itemId: ItemId, qty?: number) => ContainerSnapshot | null;
  takeBottleFromContainer: (containerId: string, uid: string) => ContainerSnapshot | null;
  storeBottleInContainer: (containerId: string, uid: string) => ContainerSnapshot | null;
  lootAllContainer: (containerId: string) => ContainerSnapshot | null;
  carryContainer: (containerId: string) => boolean;
  igniteCampfire: (campfireId: string) => CampfireInfo | null;
  bankCampfire: (campfireId: string) => CampfireInfo | null;
  throwFirewoodIntoCampfire: (campfireId: string) => CampfireInfo | null;
  placeCampfireFromWood: () => CampfireInfo | null;
  pitchTent: () => TentInfo | null;
  sitInTent: (tentId?: string) => boolean;
  standUpFromTent: () => void;
  openSleepForSeatedTent: () => void;
  toggleWearItem: (itemId: ItemId) => void;
  sleepInSleepingBag: () => void;
  cookAtCampfire: (campfireId: string, recipe: CampfireRecipe) => boolean;
  boilBottle: (campfireId: string, uid: string) => void;
  startSleep: (spot: SleepSpotInfo, hours: number) => void;
  wakeEarly: () => void;
  renderFullMap: (
    canvas: HTMLCanvasElement,
    zoom: number,
    panX: number,
    panZ: number,
    extraOpts?: RenderFullMapExtraOptions
  ) => void;
  setCompassBezelBearing: (deg: number) => void;
  paceAction: (action: import('../game/paceTracker').PaceAction) => void;
  adjustCompassBezelBearing: (deltaDeg: number) => void;
  startNavigationCourse: (
    difficulty: NavigationDifficulty,
    config?: Partial<NavigationCourseConfig>
  ) => void;
  stopNavigationCourse: () => void;
  setNavigationDifficulty: (difficulty: NavigationDifficulty) => void;
  advanceNavigationCourseLeg: () => void;
  retryNavigationCourseLeg: () => void;
  jumpToNavigationCourseLeg: (legIndex: number) => void;
  openNavigationDebriefCheck: () => void;
  dismissNavigationDebrief: () => void;
  getMapPinsState: () => MapPinsState;
  addMapPin: (x: number, z: number, label: string, selectForNav?: boolean) => MapPinsState;
  renameMapPin: (id: string, label: string) => MapPinsState;
  deleteMapPin: (id: string) => MapPinsState;
  selectMapPin: (id: string | null) => MapPinsState;
  setDebugPanelOpen: (open: boolean) => void;
  getDebugSnapshot: () => DebugSnapshot;
  getDebugActions: () => DebugActions;
}
