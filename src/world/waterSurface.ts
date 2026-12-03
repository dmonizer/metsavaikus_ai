import * as THREE from 'three';
import type { HorizonFadeUniforms } from './horizonClip';
import { ShelterGeometry } from './shelterGeometry';
import { SWAMP_WATER_Y } from './terrainMath';
import {
  createStandingWaterMaterial,
  type StandingWaterMaterialBundle,
} from './standingWaterShader';
import {
  buildSmoothBogDepthTexture,
  buildBogReflectionFootprint,
  buildWaterDiscGeometry,
} from './waterDepthTexture';
import {
  createSharedWaterReflectionController,
  type SharedWaterReflectionController,
} from './waterReflection';
import type { WaterSimSharedUniforms } from './waterSimulation';
import { SkyFrameState, WeatherId } from './weatherAndSky';

export interface ReflectiveWaterController {
  mesh: THREE.Mesh;
  radius: number;
  centerX: number;
  centerZ: number;
  smoothDepthTex: THREE.DataTexture;
  updateUniforms: (elapsed: number, skyState?: SkyFrameState, weather?: WeatherId) => void;
  renderReflection: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCamera: THREE.PerspectiveCamera,
    enabled: boolean
  ) => boolean;
  dispose: () => void;
}

export interface CreateReflectiveBogWaterOptions {
  targetId?: string;
  metersPerTexel?: number;
  shelters?: ShelterGeometry;
  waterSimUniforms?: WaterSimSharedUniforms;
  sharedReflection?: SharedWaterReflectionController;
  horizonUniforms?: HorizonFadeUniforms;
}

/**
 * Creates the humic peat-bog water plane backed by the unified standing-water core:
 * - Strictly level horizontal water plane (y = SWAMP_WATER_Y everywhere).
 * - Convex-safe Gaussian-smoothed signed depth map synchronized with terrain shoreline wetness.
 * - Shares the single-pass dynamic planar reflection controller with freshwater lakes.
 * - Samples shelter-occluded rain ripples and live Phase 01/02 GPU heightfield wakes.
 */
export function createReflectiveBogWater(
  centerX: number,
  centerZ: number,
  waterRadius: number,
  isSoftwareGl: boolean,
  isLowPowerGpu: boolean,
  options?: CreateReflectiveBogWaterOptions
): ReflectiveWaterController {
  const gridSegs = isSoftwareGl ? 72 : isLowPowerGpu ? 96 : 120;
  const waterGeo = buildWaterDiscGeometry(waterRadius, gridSegs);
  const depthTexSize = options?.metersPerTexel
    ? Math.max(64, Math.ceil(2 * waterRadius / options.metersPerTexel))
    : isSoftwareGl ? 320 : 512;
  const smoothDepthTex = buildSmoothBogDepthTexture(centerX, centerZ, waterRadius, depthTexSize);

  const ownsReflection = !options?.sharedReflection;
  const reflection =
    options?.sharedReflection ??
    createSharedWaterReflectionController(isSoftwareGl, isLowPowerGpu);

  const matBundle: StandingWaterMaterialBundle = createStandingWaterMaterial({
    preset: 'bogPool',
    waterY: SWAMP_WATER_Y,
    centerX,
    centerZ,
    radius: waterRadius,
    depthTexture: smoothDepthTex,
    reflectionTexture: reflection.texture,
    shelters: options?.shelters,
    waterSimUniforms: options?.waterSimUniforms,
    horizonUniforms: options?.horizonUniforms,
  });

  const mesh = new THREE.Mesh(waterGeo, matBundle.material);
  mesh.position.set(centerX, SWAMP_WATER_Y, centerZ);
  mesh.renderOrder = 2;

  const targetId = options?.targetId ?? 'bog_water';
  reflection.registerTarget({
    id: targetId,
    footprint: buildBogReflectionFootprint(smoothDepthTex, centerX, centerZ, waterRadius),
    waterY: SWAMP_WATER_Y,
    centerX,
    centerZ,
    radius: waterRadius,
    mesh,
    material: matBundle.material,
    textureMatrix: matBundle.textureMatrix,
  });

  return {
    mesh,
    radius: waterRadius,
    centerX,
    centerZ,
    smoothDepthTex,
    updateUniforms: (elapsed: number, skyState?: SkyFrameState, weather?: WeatherId) => {
      matBundle.updateEnvironment(elapsed, skyState, weather);
    },
    renderReflection: (
      renderer: THREE.WebGLRenderer,
      scene: THREE.Scene,
      mainCamera: THREE.PerspectiveCamera,
      enabled: boolean
    ) => reflection.render(renderer, scene, mainCamera, enabled),
    dispose: () => {
      reflection.unregisterTarget(targetId);
      if (ownsReflection) {
        reflection.dispose();
      }
      smoothDepthTex.dispose();
      waterGeo.dispose();
      matBundle.dispose();
    },
  };
}
