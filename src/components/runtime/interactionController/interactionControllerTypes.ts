import type * as THREE from 'three';
import type { InteractionPromptData, MushroomSpecies } from '../../../game/gameLogic';
import type { InventoryState } from '../../../game/itemCatalog';
import type { PlayerSurvivalState } from '../../../game/survivalEngine';
import type { SurfaceMaterial } from '../../../soundscape/types';
import type { InteractiveEntry, WorldPropsContext } from '../../../world/architectureAndProps';
import type { DeadfallLogTarget, WorldVegetationSystem } from '../../../world/foliageFactory';
import type { SoundEngine } from '../../../world/soundEngine';
import type { SimulatorSoundscape } from '../../../world/soundscapeAdapter';
import type { StreamBoulderHoverTarget } from '../../../world/streamBoulderPromotion';
import type { WaterDisturbanceQueue } from '../../../world/waterInteraction';
import type { WaterImpulse } from '../../../world/waterSimulationMath';
import type { GamePhase } from '../../worldRuntimeContracts';
import type { PlayerController } from '../playerController';

export interface InteractionControllerDeps {
  camera: THREE.PerspectiveCamera;
  player: PlayerController;
  sound: SoundEngine;
  soundscape: SimulatorSoundscape;
  getPhase: () => GamePhase;
  getUiModalOpen: () => boolean;
  getPropsCtx: () => WorldPropsContext | null;
  getVegetation: () => WorldVegetationSystem | null;
  getInventory: () => InventoryState;
  getSurvival: () => PlayerSurvivalState;
  getElapsed: () => number;
  getSimClockMs: () => number;
  getWindStrength?: () => number;
  getWaterSwellStrength?: () => number;
  onPromptChange: (prompt: InteractionPromptData | null) => void;
  onCarryChange: (label: string) => void;
  onToast: (msg: string) => void;
  onGatherMushroom: (species: MushroomSpecies) => void;
  onFinishInventoryChange: (beforePublish?: () => void) => void;
  onSyncHudAndSnapshot: () => void;
  onWaterImpulse?: (impulse: WaterImpulse) => void;
  waterDisturbances?: WaterDisturbanceQueue;
}

export interface PhysicalOutcomeEvent {
  type: 'object.impact' | 'object.break';
  origin: 'player' | 'environment';
  x: number;
  y: number;
  z: number;
  intensity: number;
  fallbackStrength: number;
  material: SurfaceMaterial;
  breakable: boolean;
  broken: boolean;
  correlationId?: string;
  dedupeKey?: string;
}

export interface InteractionActionHost {
  readonly deps: InteractionControllerDeps;
  hoveredObj: InteractiveEntry | null;
  hoveredHitPoint: THREE.Vector3 | null;
  hoveredStreamBoulder: StreamBoulderHoverTarget | null;
  hoveredDeadfall: DeadfallLogTarget | null;
  canRefillBogWater: boolean;
  lastPromptKey: string;
  updateInteractionHover(): void;
  emitPhysicalOutcome(outcome: PhysicalOutcomeEvent): void;
}
