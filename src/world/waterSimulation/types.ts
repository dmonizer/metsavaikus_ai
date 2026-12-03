import type * as THREE from 'three';
import type { QualityTier } from '../../game/qualityGovernor';
import type { WaterImpulse, WaterObstacle } from '../waterSimulationMath';

export interface WaterSimSharedUniforms {
  uWaterSimHeight: { value: THREE.Texture };
  uWaterSimField: { value: THREE.Texture };
  uWaterSimOrigin: { value: THREE.Vector2 };
  uWaterSimSpan: { value: number };
  uWaterSimEnabled: { value: number };
  uWaterSimHasFlow: { value: number };
}

export interface WaterSimStatus {
  enabled: boolean;
  gpuSupported: boolean;
  resolution: number;
  span: number;
  cellSize: number;
  originX: number;
  originZ: number;
  activeImpulses: number;
  activeObstacles: number;
  hasStreamFlow: boolean;
  substepsLastFrame: number;
}

export interface WaterSimWindowPreview {
  enabled: boolean;
  originX: number;
  originZ: number;
  span: number;
  resolution: number;
  cellSize: number;
}

export interface WaterSimulationController {
  readonly uniforms: WaterSimSharedUniforms;
  previewWindow: (focusX: number, focusZ: number) => WaterSimWindowPreview;
  pushImpulse: (impulse: WaterImpulse) => boolean;
  setDynamicObstacles: (obstacles: readonly WaterObstacle[]) => void;
  setTestObstacle: (obstacle: WaterObstacle | null) => void;
  getTestObstacle: () => WaterObstacle | null;
  setBaseFlowTexture: (texture: THREE.Texture | null, hasStreamInBubble: boolean) => void;
  setQualityTier: (tier: QualityTier) => void;
  setEnabled: (enabled: boolean) => void;
  setWaterPresent: (present: boolean) => void;
  isEnabled: () => boolean;
  step: (focusX: number, focusZ: number, dt: number) => void;
  reset: () => void;
  getStatus: () => WaterSimStatus;
  dispose: () => void;
}

export interface CreateWaterSimulationOptions {
  renderer: THREE.WebGLRenderer;
  initialTier: QualityTier;
  isSoftwareGl: boolean;
  isLowPowerGpu?: boolean;
  /** Allows headless GPU tests to run even on SwiftShader / software GL. */
  allowSoftwareGl?: boolean;
}
