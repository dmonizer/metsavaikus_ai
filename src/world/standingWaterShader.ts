import * as THREE from 'three';
import {
  createHorizonFadeUniforms,
  type HorizonFadeUniforms,
} from './horizonClip';
import { ShelterGeometry, shelterShader } from './shelterGeometry';
import { DEPTH_ENCODE_MIN, DEPTH_ENCODE_RANGE } from './waterDepthTexture';
import {
  createNeutralWaterSimUniforms,
  type WaterSimSharedUniforms,
} from './waterSimulation';
import type { SkyFrameState, WeatherId } from './weatherAndSky';

export type StandingWaterPresetId = 'bogPool' | 'freshwaterLake' | 'trailPuddle';

export interface StandingWaterPresetConfig {
  id: StandingWaterPresetId;
  /** 1.0 for lakes & bog pools; strictly 0.0 for sheltered trail rainwater puddles. */
  windWaveScale: number;
  /** 1.0 for terrain-synced bog swash, moderate for lakes, 0.0 for puddles. */
  swashScale: number;
  /** World-space organic multi-octave shoreline jitter amplitude (meters). */
  organicEdgeAmp: number;
  rainRippleScale: number;
  simNormalScale: number;
  shallowColor: [number, number, number];
  midColor: [number, number, number];
  deepColor: [number, number, number];
  foamTint: [number, number, number];
  shallowDepthM: number;
  deepDepthM: number;
  visibilityDepthM: number;
  minShallowAlpha: number;
  maxBodyAlpha: number;
  edgeFeatherM: number;
  fresnelMin: number;
  reflectionWeight: number;
  depthWrite: boolean;
}

export interface StandingWaterOpticalOverrides {
  shallowColor: [number, number, number];
  midColor: [number, number, number];
  deepColor: [number, number, number];
  foamTint: [number, number, number];
  shallowDepthM: number;
  deepDepthM: number;
  visibilityDepthM: number;
  minShallowAlpha: number;
  maxBodyAlpha: number;
}

export interface LakeOpticalProfile {
  clarity: number;
  visibilityDepthM: number;
  overrides: StandingWaterOpticalOverrides;
}

function hashLakeSeed(id: string, x: number, z: number): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const ix = Math.round(x * 13) | 0;
  const iz = Math.round(z * 17) | 0;
  h ^= ix >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  h ^= iz >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  return (h >>> 0) / 0x100000000;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] {
  return [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];
}

export function computeLakeOpticalProfile(
  lake: { id: string; x: number; z: number },
  lakeIndex: number,
  totalLakes: number
): LakeOpticalProfile {
  const h1 = hashLakeSeed(lake.id, lake.x, lake.z);

  let clarity: number;
  if (totalLakes >= 2) {
    const clampedIndex = Math.max(0, Math.min(totalLakes - 1, lakeIndex));
    const baseBand = clampedIndex / (totalLakes - 1);
    const jitter = (h1 - 0.5) * (0.42 / totalLakes);
    clarity = Math.max(0, Math.min(1, baseBand * 0.88 + 0.06 + jitter));
  } else {
    clarity = h1;
  }

  const visibilityDepthM = lerpNum(0.52, 2.35, Math.pow(clarity, 1.18));
  const shallowDepthM = lerpNum(0.22, 0.62, clarity);
  const deepDepthM = lerpNum(0.62, 2.45, clarity);
  const minShallowAlpha = lerpNum(0.36, 0.2, clarity);
  const maxBodyAlpha = lerpNum(0.995, 0.96, clarity);

  const murkyShallow: [number, number, number] = [0.076, 0.078, 0.042];
  const clearShallow: [number, number, number] = [0.068, 0.128, 0.106];
  const murkyMid: [number, number, number] = [0.036, 0.046, 0.026];
  const clearMid: [number, number, number] = [0.034, 0.084, 0.086];
  const murkyDeep: [number, number, number] = [0.015, 0.023, 0.016];
  const clearDeep: [number, number, number] = [0.016, 0.052, 0.072];
  const murkyFoam: [number, number, number] = [0.62, 0.59, 0.49];
  const clearFoam: [number, number, number] = [0.72, 0.78, 0.76];

  return {
    clarity,
    visibilityDepthM,
    overrides: {
      shallowColor: lerpRgb(murkyShallow, clearShallow, clarity),
      midColor: lerpRgb(murkyMid, clearMid, clarity),
      deepColor: lerpRgb(murkyDeep, clearDeep, clarity),
      foamTint: lerpRgb(murkyFoam, clearFoam, clarity),
      shallowDepthM,
      deepDepthM,
      visibilityDepthM,
      minShallowAlpha,
      maxBodyAlpha,
    },
  };
}

export const STANDING_WATER_PRESETS: Record<StandingWaterPresetId, StandingWaterPresetConfig> = {
  bogPool: {
    id: 'bogPool',
    windWaveScale: 1.0,
    swashScale: 1.0,
    organicEdgeAmp: 0.018,
    rainRippleScale: 1.0,
    simNormalScale: 1.65,
    shallowColor: [0.062, 0.031, 0.011],
    midColor: [0.028, 0.014, 0.005],
    deepColor: [0.013, 0.007, 0.003],
    foamTint: [0.56, 0.46, 0.36],
    shallowDepthM: 0.22,
    deepDepthM: 0.95,
    visibilityDepthM: 0.45,
    minShallowAlpha: 1.0,
    maxBodyAlpha: 1.0,
    edgeFeatherM: 0.036,
    fresnelMin: 0.035,
    reflectionWeight: 1.0,
    depthWrite: true,
  },
  freshwaterLake: {
    id: 'freshwaterLake',
    windWaveScale: 1.0,
    swashScale: 0.65,
    organicEdgeAmp: 0.046,
    rainRippleScale: 1.0,
    simNormalScale: 1.85,
    shallowColor: [0.072, 0.118, 0.092],
    midColor: [0.036, 0.076, 0.074],
    deepColor: [0.018, 0.048, 0.062],
    foamTint: [0.68, 0.74, 0.72],
    shallowDepthM: 0.42,
    deepDepthM: 1.5,
    visibilityDepthM: 1.15,
    minShallowAlpha: 0.26,
    maxBodyAlpha: 0.985,
    edgeFeatherM: 0.18,
    fresnelMin: 0.04,
    reflectionWeight: 0.94,
    depthWrite: false,
  },
  trailPuddle: {
    id: 'trailPuddle',
    windWaveScale: 0.0,
    swashScale: 0.0,
    organicEdgeAmp: 0.025,
    rainRippleScale: 1.15,
    simNormalScale: 1.9,
    shallowColor: [0.095, 0.074, 0.048],
    midColor: [0.056, 0.044, 0.030],
    deepColor: [0.034, 0.028, 0.020],
    foamTint: [0.64, 0.58, 0.48],
    shallowDepthM: 0.08,
    deepDepthM: 0.28,
    visibilityDepthM: 0.35,
    minShallowAlpha: 0.52,
    maxBodyAlpha: 0.88,
    edgeFeatherM: 0.045,
    fresnelMin: 0.055,
    reflectionWeight: 0.96,
    depthWrite: false,
  },
};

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

const STANDING_WATER_VERTEX = /* glsl */ `
uniform float uWaterY;
uniform float uFillOffset;
uniform mat4 uTextureMatrix;

varying vec3 vWorldPos;
varying vec4 vReflClip;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y = uWaterY + uFillOffset;
  vWorldPos = wp.xyz;
  vReflClip = uTextureMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const STANDING_WATER_FRAGMENT = /* glsl */ `
${shelterShader}
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uRainIntensity;
uniform float uFillOffset;

uniform sampler2D uReflectionMap;
uniform vec2 uReflectionTexelSize;
uniform sampler2D uDepthMap;
uniform float uHasReflection;

uniform sampler2D uWaterSimHeight;
uniform sampler2D uWaterSimField;
uniform vec2 uWaterSimOrigin;
uniform float uWaterSimSpan;
uniform float uWaterSimEnabled;
uniform float uWaterSimHasFlow;

uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uHorizonFadeStart;
uniform float uHorizonFadeEnd;

uniform float uRadius;
uniform vec2 uCenter;

uniform float uWindWaveScale;
uniform float uSwashScale;
uniform float uOrganicEdgeAmp;
uniform float uRainRippleScale;
uniform float uSimNormalScale;
uniform vec3 uShallowColor;
uniform vec3 uMidColor;
uniform vec3 uDeepColor;
uniform vec3 uFoamTint;
uniform float uShallowDepthM;
uniform float uDeepDepthM;
uniform float uVisibilityDepthM;
uniform float uMinShallowAlpha;
uniform float uMaxBodyAlpha;
uniform float uEdgeFeatherM;
uniform float uFresnelMin;
uniform float uReflectionWeight;
uniform float uRimFadeMargin;
uniform float uRimOuterMargin;

varying vec3 vWorldPos;
varying vec4 vReflClip;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// Procedural expanding concentric raindrop ripples across standing water
vec2 rainRippleGrad(vec2 p, float t) {
  vec2 g = vec2(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 1.55 : 2.35;
    vec2 uv = p * scale + float(layer) * 19.7;
    vec2 cell = floor(uv);
    vec2 f = fract(uv) - 0.5;
    float rnd = hash21(cell + float(layer) * 37.0);
    float age = fract(t * (0.75 + rnd * 0.45) + rnd);
    vec2 center = (vec2(hash21(cell + 13.1), hash21(cell + 71.7)) - 0.5) * 0.52;
    vec2 d = f - center;
    float r = length(d);
    float ringR = age * 0.44;
    float distRing = r - ringR;
    float env = exp(-distRing * distRing * 155.0) * (1.0 - age) * smoothstep(0.0, 0.08, age);
    float wave = cos(distRing * 42.0) * env;
    g += (d / max(r, 0.001)) * wave;
  }
  return g;
}

void main() {
  vec2 p = vWorldPos.xz;
  float horizDist = length(p - cameraPosition.xz);
  if (horizDist >= uHorizonFadeEnd) discard;
  vec3 toCam = cameraPosition - vWorldPos;
  float dist = length(toCam);
  vec3 viewDir = toCam / max(dist, 0.001);

  float windNorm = clamp((uWindStrength - 0.14) / 2.15, 0.0, 1.35) * uWindWaveScale;
  float t = uTime;

  // Convex-safe Gaussian-smoothed signed depth map (shared across bog, lakes, and puddles)
  vec2 depthUv = clamp((p - (uCenter - vec2(uRadius))) / (2.0 * uRadius), vec2(0.002), vec2(0.998));
  vec2 depthSample = texture2D(uDepthMap, depthUv).rg;
  float safeDepth = depthSample.r * ${DEPTH_ENCODE_RANGE.toFixed(3)} + (${DEPTH_ENCODE_MIN.toFixed(3)}) + uFillOffset;
  float bodyDepth = depthSample.g * ${DEPTH_ENCODE_RANGE.toFixed(3)} + (${DEPTH_ENCODE_MIN.toFixed(3)}) + uFillOffset;

  // Synchronized gentle shoreline swash (preserves exact bog wet-bank phase parity)
  float swashFreq = mix(1.25, 2.25, clamp(windNorm, 0.0, 1.0));
  float shorePhase = t * swashFreq
    + sin(p.x * 0.27 + p.y * 0.19) * 1.65
    + cos(p.x * 0.14 - p.y * 0.31) * 1.15;
  float cyc = fract(shorePhase * 0.15915494);
  float activeWave = smoothstep(0.0, 0.34, cyc) * (1.0 - smoothstep(0.34, 0.80, cyc));

  // Strictly organic multi-octave shoreline jitter: eliminates straight lines & hard polygon angles
  float nEdge1 = vnoise(p * 0.55 + vec2(3.1, -1.7)) - 0.5;
  float nEdge2 = vnoise(p * 1.65 + vec2(-4.3, 2.9)) - 0.5;
  float edgeCurve = (sin(p.x * 0.42 + p.y * 0.35) * 0.65 + cos(p.x * 0.91 - p.y * 0.77) * 0.35) * 0.018
    + (nEdge1 * 0.70 + nEdge2 * 0.30) * uOrganicEdgeAmp;
  float swashShift = (activeWave - 0.32) * mix(0.052, 0.105, clamp(windNorm, 0.0, 1.0)) * uSwashScale + edgeCurve;

  float effDepth = safeDepth + swashShift;
  float depth = max(bodyDepth + swashShift * 0.5, 0.0);

  float rimDist = length(p - uCenter);
  float rimMask = 1.0 - smoothstep(uRadius - uRimFadeMargin, uRadius - uRimOuterMargin, rimDist);
  float edgeAlpha = smoothstep(-0.005, uEdgeFeatherM, effDepth) * rimMask;
  if (edgeAlpha < 0.01) discard;

  float shoreCalm = smoothstep(0.0, 0.24, depth);
  float shoreBand = (1.0 - smoothstep(0.0, 0.36, depth)) * edgeAlpha;
  float distFade = 1.0 - smoothstep(45.0, 195.0, dist);

  // Sample live Phase 01/02 GPU simulation bubble (wakes, splashes, and stream-mouth inflow!)
  vec2 simUv = (p - uWaterSimOrigin) / max(uWaterSimSpan, 0.001);
  float simEdge = min(min(simUv.x, 1.0 - simUv.x), min(simUv.y, 1.0 - simUv.y));
  float simFade = smoothstep(0.0, 0.10, simEdge) * uWaterSimEnabled;
  vec2 clampedSimUv = clamp(simUv, vec2(0.003), vec2(0.997));
  vec4 simH = simFade > 0.001 ? texture2D(uWaterSimHeight, clampedSimUv) : vec4(0.0);
  vec4 simF = simFade > 0.001 ? texture2D(uWaterSimField, clampedSimUv) : vec4(0.0);

  vec2 wd = normalize(uWindDir);
  vec2 wdPerp = vec2(-wd.y, wd.x);

  // Multi-directional wind swells & capillary chop (suppressed cleanly when uWindWaveScale == 0).
  // Directions stay fanned within ~25 deg of wind direction at calm physical phase speeds so storm
  // swells roll steadily across the lake instead of bouncing nervously from shore to shore.
  vec2 grad = vec2(0.0);
  float waveCrest = 0.0;
  if (uWindWaveScale > 0.001) {
    vec2 d1 = normalize(wd + wdPerp * 0.09);
    vec2 d2 = normalize(wd - wdPerp * 0.21);
    vec2 d3 = normalize(wd + wdPerp * 0.36);
    vec2 d4 = normalize(wd - wdPerp * 0.44);

    float spd = mix(0.38, 1.08, clamp(windNorm, 0.0, 1.0));
    float ph1 = dot(p, d1) * 0.68 - t * (0.92 * spd);
    float ph2 = dot(p, d2) * 1.18 - t * (1.28 * spd);
    float ph3 = dot(p, d3) * 2.15 - t * (1.75 * spd);
    float ph4 = dot(p, d4) * 3.85 - t * (2.35 * spd);

    // Organic noise-modulated crest height (never uniform parallel stripes)
    float crestMod = vnoise(p * 0.34 - wd * (t * 0.28 * spd));
    waveCrest = clamp(
      (sin(ph1) * 0.50 + sin(ph2) * 0.32 + sin(ph3) * 0.18) * 0.5 + 0.5,
      0.0,
      1.0
    ) * (0.55 + 0.45 * crestMod) * clamp(windNorm, 0.0, 1.15) * shoreCalm;

    float swellScale = (0.0016 + windNorm * windNorm * 0.115) * shoreCalm * uWindWaveScale;
    float chopScale = (0.0009 + windNorm * 0.068) * (0.35 + 0.65 * distFade) * shoreCalm * uWindWaveScale;

    grad +=
      d1 * (cos(ph1) * 0.68 * swellScale) +
      d2 * (cos(ph2) * 0.58 * swellScale) +
      d3 * (cos(ph3) * 0.44 * chopScale) +
      d4 * (cos(ph4) * 0.28 * chopScale);
  }

  // Subtle calm shoreline lapping shimmer (scaled by uSwashScale -> 0 on trail puddles)
  if (uSwashScale > 0.001) {
    float lapWave = cos(effDepth * 28.0 - shorePhase * 1.35) * shoreBand
      * mix(0.016, 0.036, clamp(windNorm, 0.0, 1.0)) * uSwashScale;
    grad += vec2(sin(p.x * 1.2 + t * 0.9), cos(p.y * 1.2 - t * 0.85)) * lapWave;
  }

  // Stream-mouth inflow capillary ripples where a brook pours into a freshwater lake
  float inflowSpeed = simFade * uWaterSimHasFlow * length(simF.gb);
  if (inflowSpeed > 0.04) {
    vec2 inDir = simF.gb / max(length(simF.gb), 0.001);
    float inflowWave = sin(dot(p, inDir) * 7.5 - t * (3.2 + inflowSpeed * 2.5));
    grad += inDir * (inflowWave * clamp(inflowSpeed * 0.045, 0.0, 0.08));
  }

  // Shelter-occluded procedural raindrop ripples across all standing water
  if (uRainIntensity > 0.02 && dist < 42.0) {
    if (!shelterContains(vWorldPos, 0.0, true)) {
      float rainFade = (1.0 - smoothstep(14.0, 42.0, dist)) * uRainIntensity * uRainRippleScale;
      grad += rainRippleGrad(p, t) * (0.095 * rainFade);
    }
  }

  // Live Phase 01 GPU wake/splash heightfield gradient (bends planar reflections & sun glints!)
  vec2 simGrad = simH.ba * (uSimNormalScale * simFade);
  grad += simGrad;

  vec3 nrm = normalize(vec3(-grad.x, 1.0, -grad.y));

  // Physical Schlick Fresnel
  float ndv = clamp(dot(nrm, viewDir), 0.0, 1.0);
  float f1 = 1.0 - ndv;
  float f2 = f1 * f1;
  float f5 = f2 * f2 * f1;
  float grazingFactor = smoothstep(0.18, 0.78, f1);
  float distMirrorBoost = smoothstep(4.5, 22.0, dist);
  float calmBoost = (1.0 - smoothstep(0.0, 0.35, windNorm)) * 0.28 * grazingFactor * (0.45 + 0.55 * distMirrorBoost);
  float fresnel = clamp(
    uFresnelMin + calmBoost + (0.91 - calmBoost * 0.35) * f5 + 0.06 * f2 * distMirrorBoost,
    uFresnelMin,
    0.95
  );

  // Analytical sky & forest treeline fallback
  vec3 reflDir = reflect(-viewDir, nrm);
  float reflElev = clamp(reflDir.y, 0.0, 1.0);
  vec3 skyFallback = mix(uSkyHorizon * 0.94, uSkyTop, smoothstep(0.0, 0.58, reflElev));
  float treeBand = smoothstep(0.02, 0.22, reflElev);
  skyFallback *= mix(vec3(0.32, 0.42, 0.36), vec3(1.0), treeBand);

  vec3 reflCol = skyFallback;
  if (uHasReflection > 0.5 && vReflClip.w > 0.001) {
    vec2 baseUv = vReflClip.xy / vReflClip.w;
    float simDistort = clamp(length(simGrad) * 0.30, 0.0, 0.24);
    float rainDistort = uRainIntensity * 0.014;
    float distortMag = max(mix(0.007, 0.095, clamp(windNorm, 0.0, 1.0)), max(simDistort, rainDistort));
    vec2 uvDistort = vec2(nrm.x, nrm.z * 0.75) * distortMag / (0.35 + dist * 0.015);
    vec2 sampleUv = baseUv + uvDistort;
    vec2 clampedUv = clamp(sampleUv, vec2(0.004), vec2(0.996));

    // Smooth 5-tap rotated-grid tent filter removes distant texel stair-stepping & shimmer in motion
    float farBlur = smoothstep(8.0, 48.0, dist);
    float filterScale = mix(0.85, 1.75, farBlur) + clamp(windNorm, 0.0, 1.0) * 1.35;
    vec2 tx = uReflectionTexelSize * filterScale;
    vec3 p0 = texture2D(uReflectionMap, clampedUv).rgb;
    vec3 p1 = texture2D(uReflectionMap, clamp(clampedUv + vec2(tx.x * 0.9, tx.y * 0.45), vec2(0.004), vec2(0.996))).rgb;
    vec3 p2 = texture2D(uReflectionMap, clamp(clampedUv + vec2(-tx.x * 0.9, -tx.y * 0.45), vec2(0.004), vec2(0.996))).rgb;
    vec3 p3 = texture2D(uReflectionMap, clamp(clampedUv + vec2(-tx.x * 0.45, tx.y * 1.15), vec2(0.004), vec2(0.996))).rgb;
    vec3 p4 = texture2D(uReflectionMap, clamp(clampedUv + vec2(tx.x * 0.45, -tx.y * 1.15), vec2(0.004), vec2(0.996))).rgb;
    vec3 planarCol = p0 * 0.36 + (p1 + p2 + p3 + p4) * 0.16;

    float edgeX = smoothstep(0.0, 0.05, sampleUv.x) * smoothstep(1.0, 0.95, sampleUv.x);
    float edgeY = smoothstep(0.0, 0.05, sampleUv.y) * smoothstep(1.0, 0.95, sampleUv.y);
    float validMask = clamp(edgeX * edgeY, 0.0, 1.0);
    reflCol = mix(skyFallback, planarCol, validMask);
  }

  // Preset-driven depth absorption (humic bog vs clear lake vs shallow muddy puddle)
  float shallowMix = smoothstep(0.015, max(0.03, uShallowDepthM), depth);
  float deepMix = smoothstep(max(0.04, uShallowDepthM * 0.9), max(0.1, uDeepDepthM), depth);
  vec3 waterBody = mix(uShallowColor, uMidColor, shallowMix);
  waterBody = mix(waterBody, uDeepColor, deepMix);
  waterBody += uSkyHorizon * (0.008 * (1.0 - deepMix * 0.72));

  float liveRingCrest = clamp(simH.r * 16.0, -0.35, 0.55) * simFade;
  float liveSlopeMag = clamp(length(simGrad), 0.0, 1.2);
  float troughShade = mix(1.0, 0.76 + 0.32 * waveCrest, clamp(windNorm, 0.0, 1.0))
    * (1.0 + liveRingCrest * 0.42);
  vec3 col = mix(waterBody * troughShade, reflCol, clamp(fresnel * uReflectionWeight + liveSlopeMag * 0.16, 0.0, 0.96));

  // Crisp solar specular sparkles across swells, rain, and live wakes
  float sunVis = smoothstep(0.02, 0.22, uSunDir.y);
  if (sunVis > 0.005) {
    vec3 halfVec = normalize(uSunDir + viewDir);
    float ndh = max(dot(nrm, halfVec), 0.0);
    float roughBoost = clamp(windNorm + length(simGrad) * 0.55, 0.0, 1.0);
    float specPower = mix(260.0, 68.0, roughBoost);
    float spec = pow(ndh, specPower) * mix(1.8, 1.4, roughBoost) * sunVis;
    float broadSpec = pow(ndh, 22.0) * (0.08 + roughBoost * 0.16) * sunVis;
    col += uSunColor * (spec + broadSpec);
  }

  // Organic advected value-noise foam (never sin*cos checkerboard dots!) + day/night illumination
  float meniscus = smoothstep(-0.004, 0.018, effDepth) * (1.0 - smoothstep(0.018, 0.068, effDepth));
  float calmMeniscus = meniscus * (0.08 + (0.03 + 0.11 * activeWave) * uSwashScale);
  float fn1 = vnoise(p * 1.45 - wd * (t * 0.42));
  float fn2 = vnoise(p * 3.85 - wd * (t * 0.85) + vec2(fn1 * 1.2, -fn1 * 0.9));
  float foamNoise = fn1 * 0.58 + fn2 * 0.42;
  float crestFoam = smoothstep(0.66, 0.94, waveCrest * 0.72 + foamNoise * 0.42)
    * smoothstep(0.62, 1.20, windNorm) * 0.22 * uWindWaveScale;
  float shoreRipple = smoothstep(0.01, 0.15, depth) * (1.0 - smoothstep(0.15, 0.34, depth));
  float shoreFoam = shoreRipple * smoothstep(0.35, 0.82, foamNoise)
    * smoothstep(0.32, 1.05, windNorm) * 0.20 * uWindWaveScale;
  float liveWakeFoam = simF.a * simFade * (0.45 + 0.55 * fn2) * 0.55
    + smoothstep(0.012, 0.065, simH.r * simFade) * (0.45 + 0.55 * fn2) * 0.36;

  float skyLuma = dot(uSkyHorizon, vec3(0.28, 0.54, 0.18));
  float foamLight = clamp(max(uSunDir.y * 1.65 + 0.14, skyLuma * 1.55), 0.07, 1.0);
  vec3 foamCol = mix(uFoamTint * foamLight, uSkyHorizon * 0.92, 0.45);
  col = mix(col, foamCol, clamp(calmMeniscus + crestFoam + shoreFoam + liveWakeFoam, 0.0, 0.52));

  // Exponential distance fog matching Three.js FogExp2
  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  float beerOpacity = 1.0 - exp(-depth * (2.95 / max(0.18, uVisibilityDepthM)));
  float bodyAlpha = mix(uMinShallowAlpha, uMaxBodyAlpha, clamp(beerOpacity + fresnel * 0.22, 0.0, 1.0));
  float horizonVis = 1.0 - smoothstep(uHorizonFadeStart, max(uHorizonFadeStart + 1.0, uHorizonFadeEnd), horizDist);
  float finalAlpha = clamp(edgeAlpha * bodyAlpha * horizonVis, 0.0, 1.0);

  gl_FragColor = vec4(col, finalAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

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
