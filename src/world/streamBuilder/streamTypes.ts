import type * as THREE from 'three';
import type { StreamBoulderInstanceSpec } from '../streamBoulderPromotion';
import type { StreamObstacleRegistry } from '../waterFlow';

export interface StreamBoulderBatchAssets {
  batch: THREE.InstancedMesh | null;
  geometry: THREE.BufferGeometry | null;
  material: THREE.Material | null;
  specs: StreamBoulderInstanceSpec[];
}

export interface StreamVisualBuildResult {
  meshes: THREE.Mesh[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  obstacles: StreamObstacleRegistry;
  boulderAssets: StreamBoulderBatchAssets;
}

export interface StreamShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: { value: number };
  uWindStrength: { value: number };
  uRainIntensity: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunColor: { value: THREE.Color };
  uSkyTop: { value: THREE.Color };
  uSkyHorizon: { value: THREE.Color };
  uFogColor: { value: THREE.Color };
  uFogDensity: { value: number };
}

export interface RockWakeSource {
  accumDist: number;
  /** Signed lateral position normalized by stream halfWidth (-1..+1 inside channel). */
  crossFrac: number;
  radius: number;
  slope: number;
  protrusion: number;
}

export interface InstanceTransform {
  px: number;
  py: number;
  pz: number;
  rx: number;
  ry: number;
  rz: number;
  sx: number;
  sy: number;
  sz: number;
  r: number;
  g: number;
  b: number;
}
