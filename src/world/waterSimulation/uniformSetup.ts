import * as THREE from 'three';
import { WATER_SIM_FIXED_DT } from '../waterSimulationMath';

export interface WaterSimSharedUniforms {
  uWaterSimHeight: { value: THREE.Texture };
  uWaterSimField: { value: THREE.Texture };
  uWaterSimOrigin: { value: THREE.Vector2 };
  uWaterSimSpan: { value: number };
  uWaterSimEnabled: { value: number };
  uWaterSimHasFlow: { value: number };
}

export interface WaterSimPassUniformArrays {
  impulses: THREE.Vector4[];
  impulseExtra: THREE.Vector4[];
  obstacles: THREE.Vector4[];
  obstacleVelocities: THREE.Vector4[];
}

export interface FieldPassUniformOptions extends WaterSimPassUniformArrays {
  span: number;
  baseFlowTexture: THREE.Texture;
}

export interface HeightPassUniformOptions {
  span: number;
  cellSize: number;
  waveSpeed: number;
  impulses: THREE.Vector4[];
  obstacles: THREE.Vector4[];
  obstacleVelocities: THREE.Vector4[];
}

export const DEFAULT_WATER_SIM_SPAN = 16;
export const WATER_SIM_HEIGHT_DAMPING = 0.34;

export function createNeutralWaterSimTexture(): THREE.DataTexture {
  const texture = new THREE.DataTexture(
    new Uint8Array([0, 0, 0, 0]),
    1,
    1,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createWaterSimSharedUniforms(neutral: THREE.Texture): WaterSimSharedUniforms {
  return {
    uWaterSimHeight: { value: neutral },
    uWaterSimField: { value: neutral },
    uWaterSimOrigin: { value: new THREE.Vector2(0, 0) },
    uWaterSimSpan: { value: DEFAULT_WATER_SIM_SPAN },
    uWaterSimEnabled: { value: 0 },
    uWaterSimHasFlow: { value: 0 },
  };
}

export function createFieldPassUniforms(
  options: FieldPassUniformOptions
): Record<string, THREE.IUniform> {
  return {
    uOrigin: { value: new THREE.Vector2(0, 0) },
    uSpan: { value: options.span },
    uShiftUv: { value: new THREE.Vector2(0, 0) },
    uResetAll: { value: 1 },
    uDt: { value: WATER_SIM_FIXED_DT },
    uHasBaseFlow: { value: 0 },
    uBaseFlowTex: { value: options.baseFlowTexture },
    uImpulseCount: { value: 0 },
    uImpulses: { value: options.impulses },
    uImpulseExtra: { value: options.impulseExtra },
    uObstacleCount: { value: 0 },
    uObstacles: { value: options.obstacles },
    uObstacleVel: { value: options.obstacleVelocities },
  };
}

export function createHeightPassUniforms(
  options: HeightPassUniformOptions
): Record<string, THREE.IUniform> {
  return {
    uOrigin: { value: new THREE.Vector2(0, 0) },
    uSpan: { value: options.span },
    uCellSize: { value: options.cellSize },
    uShiftUv: { value: new THREE.Vector2(0, 0) },
    uResetAll: { value: 1 },
    uDt: { value: WATER_SIM_FIXED_DT },
    uWaveSpeed: { value: options.waveSpeed },
    uDamping: { value: WATER_SIM_HEIGHT_DAMPING },
    uHasBaseFlow: { value: 0 },
    uImpulseCount: { value: 0 },
    uImpulses: { value: options.impulses },
    uObstacleCount: { value: 0 },
    uObstacles: { value: options.obstacles },
    uObstacleVel: { value: options.obstacleVelocities },
  };
}
