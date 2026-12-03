import * as THREE from 'three';
import type { HorizonFadeUniforms } from './horizonClip';
import { ShelterGeometry } from './shelterGeometry';
import {
  computeLakeOpticalProfile,
  createStandingWaterMaterial,
  type StandingWaterMaterialBundle,
} from './standingWaterShader';
import {
  buildAllStreamVisuals,
  type StreamBoulderBatchAssets,
  StreamShaderUniforms,
} from './streamBuilder';
import {
  buildBogReflectionFootprint,
  buildSmoothLakeDepthTexture,
  buildWaterDiscGeometry,
} from './waterDepthTexture';
import { StreamObstacleRegistry } from './waterFlow';
import type { SharedWaterReflectionController } from './waterReflection';
import type { WaterSimSharedUniforms } from './waterSimulation';
import { SkyFrameState, WeatherId } from './weatherAndSky';
import { LakeBlueprint, StreamBlueprint } from './worldBlueprint';

export interface FreshwaterSystem {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  streamObstacles: StreamObstacleRegistry;
  streamBoulderAssets: StreamBoulderBatchAssets;
  updateUniforms: (elapsed: number, skyState?: SkyFrameState, weather?: WeatherId) => void;
  dispose: () => void;
}

export interface CreateFreshwaterSystemOptions {
  shelters?: ShelterGeometry;
  waterSimUniforms?: WaterSimSharedUniforms;
  sharedReflection?: SharedWaterReflectionController;
  horizonUniforms?: HorizonFadeUniforms;
  isSoftwareGl?: boolean;
}

/**
 * Creates all non-bog freshwater lakes and downhill woodland streams:
 * - Freshwater lakes share the unified standing-water core (multi-directional wind waves,
 *   organic Gaussian-smoothed shorelines with zero polygon facets, shelter-occluded rain
 *   ripples, live GPU wake/stream-inflow distortion, and shared dynamic planar reflections).
 * - Streams use 2D flow advection, live obstacle deflection, and sunlit caustics.
 */
export function createFreshwaterSystem(
  lakes: readonly LakeBlueprint[],
  streams: readonly StreamBlueprint[],
  options?: CreateFreshwaterSystemOptions
): FreshwaterSystem {
  const group = new THREE.Group();
  group.name = 'freshwater_system';

  const sharedUniforms: StreamShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.3 },
    uRainIntensity: { value: 0.0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uSkyTop: { value: new THREE.Color(0x4c79a6) },
    uSkyHorizon: { value: new THREE.Color(0x88a2b2) },
    uFogColor: { value: new THREE.Color(0x88a2b2) },
    uFogDensity: { value: 0.0055 },
  };

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const meshes: THREE.Mesh[] = [];
  const lakeBundles: StandingWaterMaterialBundle[] = [];
  const registeredTargetIds: string[] = [];

  let fallbackReflTex: THREE.DataTexture | null = null;
  const reflectionTex =
    options?.sharedReflection?.texture ??
    (() => {
      fallbackReflTex = new THREE.DataTexture(
        new Uint8Array([0, 0, 0, 255]),
        1,
        1,
        THREE.RGBAFormat
      );
      fallbackReflTex.needsUpdate = true;
      textures.push(fallbackReflTex);
      return fallbackReflTex;
    })();

  const isSoftwareGl = options?.isSoftwareGl ?? false;
  const lakeSegs = isSoftwareGl ? 36 : 56;

  for (let i = 0; i < lakes.length; i++) {
    const lake = lakes[i];
    const { texture: depthTex, radius } = buildSmoothLakeDepthTexture(lake, isSoftwareGl);
    textures.push(depthTex);

    const geo = buildWaterDiscGeometry(radius, lakeSegs);
    geometries.push(geo);

    const lakeOptics = computeLakeOpticalProfile(lake, i, lakes.length);
    const bundle = createStandingWaterMaterial({
      preset: 'freshwaterLake',
      waterY: lake.waterY,
      centerX: lake.x,
      centerZ: lake.z,
      radius,
      depthTexture: depthTex,
      reflectionTexture: reflectionTex,
      shelters: options?.shelters,
      waterSimUniforms: options?.waterSimUniforms,
      horizonUniforms: options?.horizonUniforms,
      opticalOverrides: lakeOptics.overrides,
    });
    lakeBundles.push(bundle);

    const mesh = new THREE.Mesh(geo, bundle.material);
    mesh.position.set(lake.x, lake.waterY, lake.z);
    mesh.renderOrder = 2;
    mesh.name = lake.name;
    mesh.userData = {
      debugLayer: 'water',
      debugName: `${lake.name} (Freshwater Lake)`,
      debugMeta: {
        kind: 'lake',
        waterY: Number(lake.waterY.toFixed(2)),
        clarity: Number(lakeOptics.clarity.toFixed(2)),
        visibilityDepthM: Number(lakeOptics.visibilityDepthM.toFixed(2)),
      },
    };
    group.add(mesh);
    meshes.push(mesh);

    if (options?.sharedReflection) {
      const targetId = `freshwater_lake_${i}`;
      options.sharedReflection.registerTarget({
        id: targetId,
        footprint: buildBogReflectionFootprint(depthTex, lake.x, lake.z, radius),
        waterY: lake.waterY,
        centerX: lake.x,
        centerZ: lake.z,
        radius,
        mesh,
        material: bundle.material,
        textureMatrix: bundle.textureMatrix,
      });
      registeredTargetIds.push(targetId);
    }
  }

  const streamVisuals = buildAllStreamVisuals(streams, sharedUniforms, {
    shelters: options?.shelters,
    waterSimUniforms: options?.waterSimUniforms,
    horizonUniforms: options?.horizonUniforms,
  });
  geometries.push(...streamVisuals.geometries);
  materials.push(...streamVisuals.materials);
  textures.push(...streamVisuals.textures);
  for (const m of streamVisuals.meshes) {
    group.add(m);
    meshes.push(m);
  }

  let rainSmoothed = 0;

  return {
    group,
    meshes,
    streamObstacles: streamVisuals.obstacles,
    streamBoulderAssets: streamVisuals.boulderAssets,
    updateUniforms: (elapsed: number, skyState?: SkyFrameState, weather?: WeatherId) => {
      sharedUniforms.uTime.value = elapsed;
      const targetRain = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.65 : 0.0;
      rainSmoothed += (targetRain - rainSmoothed) * 0.12;
      sharedUniforms.uRainIntensity.value = rainSmoothed;
      if (skyState) {
        sharedUniforms.uWindStrength.value = skyState.windStrength;
        sharedUniforms.uSunDir.value.copy(skyState.sunDir);
        sharedUniforms.uSunColor.value.copy(skyState.sunColor);
        sharedUniforms.uSkyTop.value.copy(skyState.skyTopColor);
        sharedUniforms.uSkyHorizon.value.copy(skyState.skyHorizonColor);
        sharedUniforms.uFogColor.value.copy(skyState.skyHorizonColor);
        sharedUniforms.uFogDensity.value = skyState.fogDensity;
      }
      for (let i = 0; i < lakeBundles.length; i++) {
        lakeBundles[i].updateEnvironment(elapsed, skyState, weather);
      }
    },
    dispose: () => {
      if (options?.sharedReflection) {
        for (const id of registeredTargetIds) {
          options.sharedReflection.unregisterTarget(id);
        }
      }
      for (const bundle of lakeBundles) bundle.dispose();
      for (const geo of geometries) geo.dispose();
      for (const mat of materials) mat.dispose();
      for (const tex of textures) tex.dispose();
    },
  };
}
