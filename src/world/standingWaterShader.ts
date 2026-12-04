import * as THREE from 'three';
import {
  createHorizonFadeUniforms,
  type HorizonFadeUniforms,
} from './horizonClip';
import { ShelterGeometry } from './shelterGeometry';
import {
  createNeutralWaterSimUniforms,
  type WaterSimSharedUniforms,
} from './waterSimulation';
import type { SkyFrameState, WeatherId } from './weatherAndSky';
import {
  STANDING_WATER_PRESETS,
  type StandingWaterOpticalOverrides,
  type StandingWaterPresetConfig,
  type StandingWaterPresetId,
} from './standingWaterShader/opticalProfiles';
import {
  STANDING_WATER_FRAGMENT,
  STANDING_WATER_VERTEX,
} from './standingWaterShader/shaderSources';

export {
  computeLakeOpticalProfile,
  STANDING_WATER_PRESETS,
} from './standingWaterShader/opticalProfiles';
export type {
  LakeOpticalProfile,
  StandingWaterOpticalOverrides,
  StandingWaterPresetConfig,
  StandingWaterPresetId,
} from './standingWaterShader/opticalProfiles';

export interface StandingWaterMaterialOptions {
  preset: StandingWaterPresetId;
  waterY: number;
  centerX: number;
  centerZ: number;
  radius: number;
  depthTexture: THREE.Texture;
  reflectionTexture: THREE.Texture;
  shelters?: ShelterGeometry;
  waterSimUniforms?: WaterSimSharedUniforms;
  horizonUniforms?: HorizonFadeUniforms;
  opticalOverrides?: Partial<StandingWaterOpticalOverrides>;
  fillOffset?: number;
}

export interface StandingWaterMaterialBundle {
  material: THREE.ShaderMaterial;
  textureMatrix: THREE.Matrix4;
  preset: StandingWaterPresetConfig;
  ownedTextures: THREE.Texture[];
  updateEnvironment: (elapsed: number, skyState?: SkyFrameState, weather?: WeatherId) => void;
  setFillOffset: (offsetMeters: number) => void;
  dispose: () => void;
}

export function createStandingWaterMaterial(
  options: StandingWaterMaterialOptions
): StandingWaterMaterialBundle {
  const preset = STANDING_WATER_PRESETS[options.preset];
  const textureMatrix = new THREE.Matrix4();
  const ownedTextures: THREE.Texture[] = [];

  let shelterUniforms: ShelterGeometry['uniforms'];
  if (options.shelters) {
    shelterUniforms = options.shelters.uniforms;
  } else {
    const emptyData = new THREE.DataTexture(new Float32Array(12), 3, 1, THREE.RGBAFormat, THREE.FloatType);
    const emptyCells = new THREE.DataTexture(new Float32Array(2), 1, 1, THREE.RGFormat, THREE.FloatType);
    ownedTextures.push(emptyData, emptyCells);
    shelterUniforms = {
      uShelterData: { value: emptyData },
      uShelterCount: { value: 0 },
      uShelterCells: { value: emptyCells },
    };
  }

  let simUniforms = options.waterSimUniforms;
  if (!simUniforms) {
    const neutral = createNeutralWaterSimUniforms();
    ownedTextures.push(neutral.uniforms.uWaterSimHeight.value);
    simUniforms = neutral.uniforms;
  }
  const horizonUniforms = options.horizonUniforms ?? createHorizonFadeUniforms(240);

  const rimFadeMargin =
    options.preset === 'bogPool'
      ? 10.0
      : Math.min(8.0, Math.max(2.5, options.radius * 0.16));
  const rimOuterMargin =
    options.preset === 'bogPool'
      ? 1.5
      : Math.min(1.5, options.radius * 0.04);

  const opt = options.opticalOverrides;
  const shallowColor = opt?.shallowColor ?? preset.shallowColor;
  const midColor = opt?.midColor ?? preset.midColor;
  const deepColor = opt?.deepColor ?? preset.deepColor;
  const foamTint = opt?.foamTint ?? preset.foamTint;
  const shallowDepthM = opt?.shallowDepthM ?? preset.shallowDepthM;
  const deepDepthM = opt?.deepDepthM ?? preset.deepDepthM;
  const visibilityDepthM = opt?.visibilityDepthM ?? preset.visibilityDepthM;
  const minShallowAlpha = opt?.minShallowAlpha ?? preset.minShallowAlpha;
  const maxBodyAlpha = opt?.maxBodyAlpha ?? preset.maxBodyAlpha;

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWaterY: { value: options.waterY },
      uFillOffset: { value: options.fillOffset ?? 0 },
      uWindStrength: { value: 0.45 },
      uWindDir: { value: new THREE.Vector2(0.84, 0.54).normalize() },
      uRainIntensity: { value: 0.0 },
      uSwellStrength: { value: 0.0 },
      uReflectionMap: { value: options.reflectionTexture },
      uReflectionTexelSize: { value: new THREE.Vector2(1 / 1024, 1 / 512) },
      uDepthMap: { value: options.depthTexture },
      uTextureMatrix: { value: textureMatrix },
      uHasReflection: { value: 0.0 },
      uSunDir: { value: new THREE.Vector3(0.5, 0.55, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uSkyTop: { value: new THREE.Color(0x285d96) },
      uSkyHorizon: { value: new THREE.Color(0xb9d1df) },
      uFogColor: { value: new THREE.Color(0xb9d1df) },
      uFogDensity: { value: 0.0065 },
      uRadius: { value: options.radius },
      uCenter: { value: new THREE.Vector2(options.centerX, options.centerZ) },
      uWindWaveScale: { value: preset.windWaveScale },
      uSwashScale: { value: preset.swashScale },
      uOrganicEdgeAmp: { value: preset.organicEdgeAmp },
      uRainRippleScale: { value: preset.rainRippleScale },
      uSimNormalScale: { value: preset.simNormalScale },
      uShallowColor: { value: new THREE.Color(...shallowColor) },
      uMidColor: { value: new THREE.Color(...midColor) },
      uDeepColor: { value: new THREE.Color(...deepColor) },
      uFoamTint: { value: new THREE.Color(...foamTint) },
      uShallowDepthM: { value: shallowDepthM },
      uDeepDepthM: { value: deepDepthM },
      uVisibilityDepthM: { value: visibilityDepthM },
      uMinShallowAlpha: { value: minShallowAlpha },
      uMaxBodyAlpha: { value: maxBodyAlpha },
      uEdgeFeatherM: { value: preset.edgeFeatherM },
      uFresnelMin: { value: preset.fresnelMin },
      uReflectionWeight: { value: preset.reflectionWeight },
      uRimFadeMargin: { value: rimFadeMargin },
      uRimOuterMargin: { value: rimOuterMargin },
      ...shelterUniforms,
      ...simUniforms,
      ...horizonUniforms,
    },
    vertexShader: STANDING_WATER_VERTEX,
    fragmentShader: STANDING_WATER_FRAGMENT,
    transparent: true,
    depthWrite: preset.depthWrite,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  let rainSmoothed = 0;

  return {
    material,
    textureMatrix,
    preset,
    ownedTextures,
    updateEnvironment: (elapsed: number, skyState?: SkyFrameState, weather?: WeatherId) => {
      material.uniforms.uTime.value = elapsed;
      const targetRain = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.65 : 0.0;
      rainSmoothed += (targetRain - rainSmoothed) * 0.12;
      material.uniforms.uRainIntensity.value = rainSmoothed;
      const windAngle = 0.56 + Math.sin(elapsed * 0.018) * 0.22;
      material.uniforms.uWindDir.value.set(Math.cos(windAngle), Math.sin(windAngle));

      if (skyState) {
        material.uniforms.uWindStrength.value = skyState.windStrength;
        material.uniforms.uSwellStrength.value = skyState.waterSwellStrength ?? 0;
        material.uniforms.uSunDir.value.copy(skyState.sunDir);
        material.uniforms.uSunColor.value.copy(skyState.sunColor);
        material.uniforms.uSkyTop.value.copy(skyState.skyTopColor);
        material.uniforms.uSkyHorizon.value.copy(skyState.skyHorizonColor);
        material.uniforms.uFogColor.value.copy(skyState.skyHorizonColor);
        material.uniforms.uFogDensity.value = skyState.fogDensity;
      }
    },
    setFillOffset: (offsetMeters: number) => {
      material.uniforms.uFillOffset.value = Number.isFinite(offsetMeters) ? offsetMeters : 0;
    },
    dispose: () => {
      material.dispose();
      for (const tex of ownedTextures) tex.dispose();
    },
  };
}
