import { shelterShader } from '../shelterGeometry';
import { DEPTH_ENCODE_MIN, DEPTH_ENCODE_RANGE } from '../waterDepthTexture';

export const STANDING_WATER_VERTEX = /* glsl */ `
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

export const STANDING_WATER_FRAGMENT = /* glsl */ `
${shelterShader}
uniform float uTime;
uniform float uWindStrength;
uniform vec2 uWindDir;
uniform float uRainIntensity;
uniform float uSwellStrength;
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

vec3 vnoiseGrad(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 du = 6.0 * f * (1.0 - f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  float k0 = a;
  float k1 = b - a;
  float k2 = c - a;
  float k3 = a - b - c + d;
  float val = k0 + k1 * u.x + k2 * u.y + k3 * u.x * u.y;
  vec2 grad = du * vec2(k1 + k3 * u.y, k2 + k3 * u.x);
  return vec3(val, grad);
}

vec4 rainSurfaceEffects(vec2 p, vec2 wd, float t, float rainInt, float dist, float viewElev) {
  vec2 g = vec2(0.0);
  float splash = 0.0;
  float ringCrest = 0.0;
  float heavyRain = smoothstep(0.55, 0.98, rainInt);
  float grazingAntialias = smoothstep(0.05, 0.22, viewElev);

  for (int layer = 0; layer < 4; layer++) {
    float scale = layer == 0 ? 1.12 : layer == 1 ? 1.85 : layer == 2 ? 2.95 : 4.65;
    float rate = layer == 0 ? 0.55 : layer == 1 ? 0.72 : layer == 2 ? 0.95 : 1.25;
    float farEdge = layer == 0 ? 44.0 : layer == 1 ? 32.0 : layer == 2 ? 22.0 : 14.0;
    float nearEdge = layer == 0 ? 14.0 : layer == 1 ? 10.0 : layer == 2 ? 6.0 : 4.0;
    float distFade = (1.0 - smoothstep(nearEdge, farEdge, dist)) * mix(0.25, 1.0, grazingAntialias);
    if (distFade <= 0.002) continue;

    float prob = layer == 3 ? smoothstep(0.38, 0.95, rainInt) : mix(0.62, 1.0, rainInt);
    vec2 uv = p * scale + float(layer) * 19.7;
    vec2 cell = floor(uv);
    vec2 f = fract(uv) - 0.5;
    float rnd = hash21(cell + float(layer) * 37.0);
    if (rnd < prob) {
      float age = fract(t * (rate + rnd * 0.35) + rnd * 3.17);
      vec2 center = (vec2(hash21(cell + 13.1), hash21(cell + 71.7)) - 0.5) * 0.42;
      vec2 d = f - center;
      float r = length(d);
      float cellFade = 1.0 - smoothstep(0.30, 0.48, length(f));
      float ringR = 0.015 + age * 0.36;
      float behind = ringR - r;
      float amp = smoothstep(-0.032, 0.008, behind)
        * exp(-max(behind, 0.0) * 7.2)
        * smoothstep(0.0, 0.045, age)
        * (1.0 - age)
        * (1.0 - age * 0.28)
        * cellFade;
      float wave = sin(behind * 58.0) * amp;
      float weight = layer == 0 ? 1.15 : layer == 1 ? 1.05 : layer == 2 ? 0.88 : 0.72 * prob;
      g += (d / max(r, 0.002)) * (wave * weight * distFade);
      ringCrest += wave * weight * distFade;

      // Short-lived pointy splash wave spikes at fresh heavy-rain impact centers
      if (heavyRain > 0.05 && layer >= 1) {
        float spikeLife = smoothstep(0.0, 0.03, age) * (1.0 - smoothstep(0.03, 0.20, age));
        float spikeR = 0.085;
        if (r < spikeR && spikeLife > 0.001) {
          float q = 1.0 - r / spikeR;
          float coneSlope = 2.6 * q * q;
          g -= (d / max(r, 0.002)) * (coneSlope * spikeLife * heavyRain * distFade * 0.95);
          ringCrest += q * q * spikeLife * heavyRain * distFade * 1.45;
        }
      }

      // Short-lived floating rain bubbles (surface dome + bright meniscus rim)
      if (heavyRain > 0.08 && layer >= 2 && dist < 20.0) {
        float bubbleChance = hash21(cell + 109.3 + float(layer) * 19.0);
        if (bubbleChance > 0.54 && age > 0.05 && age < 0.62) {
          float bFade = smoothstep(0.05, 0.12, age) * (1.0 - smoothstep(0.44, 0.62, age));
          float bR = mix(0.030, 0.042, bubbleChance);
          vec2 bOffset = vec2(hash21(cell + 5.1) - 0.5, hash21(cell + 83.4) - 0.5) * 0.06;
          vec2 bd = d - bOffset;
          float br = length(bd);
          if (br < bR * 1.4) {
            float rim = exp(-pow((br - bR) / (bR * 0.28), 2.0));
            float dome = smoothstep(bR, 0.0, br);
            g += (bd / max(br, 0.001)) * (dome * 0.85 * bFade * heavyRain * distFade);
            splash += (rim * 0.85 + dome * 0.25) * bFade * heavyRain * distFade * 0.9;
          }
        }
      }

      float impactAge = 1.0 - smoothstep(0.0, 0.13, age);
      float crownRing = exp(-pow((r - age * 0.24) / 0.024, 2.0));
      float centerDot = exp(-(r * r) / 0.00075);
      splash += (crownRing * 0.88 + centerDot * 0.75)
        * impactAge * cellFade * distFade * mix(0.28, 1.15, heavyRain) * prob;
    }
  }

  // Turbulent boiling heavy-rain noise & cusped pointy wavelets (advects only along wd, never parallel to ripples)
  if (heavyRain > 0.01) {
    float chopMicroFade = (1.0 - smoothstep(3.0, 11.0, dist)) * smoothstep(0.16, 0.38, viewElev);
    float chopFineFade = (1.0 - smoothstep(5.0, 16.0, dist)) * smoothstep(0.12, 0.30, viewElev);
    float chopMedFade = (1.0 - smoothstep(8.0, 24.0, dist)) * smoothstep(0.08, 0.22, viewElev);
    float chopCoarseFade = (1.0 - smoothstep(12.0, 36.0, dist)) * smoothstep(0.06, 0.18, viewElev);

    float boilA = fract(t * 1.35);
    float boilB = fract(t * 1.35 + 0.5);
    float boilMix = abs(2.0 * boilA - 1.0);
    vec2 driftA = -wd * (boilA * 0.28);
    vec2 driftB = -wd * (boilB * 0.28) + vec2(13.7, -9.4);

    vec3 c1 = mix(vnoiseGrad((p + driftA) * 6.8), vnoiseGrad((p + driftB) * 6.8), boilMix);
    vec3 c2 = mix(vnoiseGrad((p + driftA) * 14.5), vnoiseGrad((p + driftB) * 14.5), boilMix);
    vec3 c3 = mix(vnoiseGrad((p + driftA) * 3.6), vnoiseGrad((p + driftB) * 3.6), boilMix);
    vec3 c4 = vnoiseGrad((p - wd * (t * 0.18)) * 22.5 + vec2(c1.x * 0.4, c3.x * 0.4));

    // Trochoidal-style sharpening turns rounded noise into small pointy choppy wavelets
    float cusp1 = 0.65 + 1.55 * smoothstep(0.35, 0.92, c1.x);
    float cusp2 = 0.65 + 1.45 * smoothstep(0.35, 0.92, c2.x);
    g += (
      c1.yz * (0.48 * cusp1 * chopMedFade) +
      c2.yz * (0.46 * cusp2 * chopFineFade) +
      c3.yz * (0.42 * chopCoarseFade) +
      c4.yz * (0.34 * chopMicroFade)
    ) * heavyRain;
    ringCrest += (
      (c1.x - 0.5) * 0.45 * cusp1 * chopMedFade +
      (c2.x - 0.5) * 0.35 * chopFineFade +
      (c3.x - 0.5) * 0.30 * chopCoarseFade
    ) * heavyRain;
  }

  if (heavyRain > 0.05 && dist < 55.0 && viewElev > 0.045) {
    float speckFade = smoothstep(2.0, 6.5, dist) * (1.0 - smoothstep(22.0, 52.0, dist)) * smoothstep(0.045, 0.15, viewElev);
    vec2 pWarp = p + vec2(vnoise(p * 0.37) - 0.5, vnoise(p * 0.41 + 9.2) - 0.5) * 0.65;
    for (int sLayer = 0; sLayer < 2; sLayer++) {
      float sScale = sLayer == 0 ? 1.55 : 2.35;
      vec2 suv = pWarp * sScale + vec2(7.3 + float(sLayer) * 17.1, -11.9);
      vec2 scell = floor(suv);
      vec2 sf = fract(suv) - 0.5;
      float srnd = hash21(scell + 91.3 + float(sLayer) * 43.0);
      float sage = fract(t * (1.9 + srnd * 1.3) + srnd * 5.7);
      if (sage < 0.16 && srnd < heavyRain) {
        vec2 sc = (vec2(hash21(scell + 3.7), hash21(scell + 29.1)) - 0.5) * 0.62;
        float sr = length(sf - sc);
        float speckR = mix(0.032, 0.072, smoothstep(8.0, 48.0, dist));
        float dotMask = smoothstep(speckR, speckR * 0.22, sr) * (1.0 - sage / 0.16);
        splash += dotMask * speckFade * heavyRain * 0.85;
      }
    }
  }

  return vec4(g, splash, ringCrest);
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

  vec2 grad = vec2(0.0);
  float waveCrest = 0.0;
  float heavyRain = smoothstep(0.55, 0.98, uRainIntensity);
  float lightRainCalm = smoothstep(0.15, 0.62, uRainIntensity) * (1.0 - smoothstep(0.70, 0.98, uRainIntensity));

  if (uWindWaveScale > 0.001) {
    float along = dot(p, wd);
    float across = dot(p, wdPerp);

    float windRippleEnv = clamp(windNorm, 0.0, 1.25) * mix(1.0, 0.35, lightRainCalm) * shoreCalm * uWindWaveScale;
    if (windRippleEnv > 0.002) {
      float rainSpeedCap = mix(1.0, 0.55, clamp(uRainIntensity, 0.0, 1.0));
      float wSpd = mix(0.45, 0.88, clamp(windNorm, 0.0, 1.0)) * rainSpeedCap;
      float gustPatch = mix(0.45, 1.18, vnoise(vec2(along * 0.18 - t * (0.14 * wSpd), across * 0.14)));

      float fineFade = (1.0 - smoothstep(10.0, 32.0, dist)) * smoothstep(0.06, 0.20, viewDir.y);
      float medFade = (1.0 - smoothstep(20.0, 56.0, dist)) * smoothstep(0.04, 0.15, viewDir.y);

      float warp1 = sin(along * 1.35 - t * (0.45 * wSpd)) * 0.20 + sin(across * 1.05) * 0.18;
      vec3 wrMed = vnoiseGrad(vec2(along * 5.2 - t * (0.62 * wSpd) + warp1, across * 1.15));
      vec3 wrFine = vnoiseGrad(vec2(along * 12.8 - t * (1.05 * wSpd) + wrMed.x * 0.40, across * 2.45));

      vec2 medGrad = wd * wrMed.y * 5.2 + wdPerp * wrMed.z * 1.15;
      vec2 fineGrad = wd * wrFine.y * 12.8 + wdPerp * wrFine.z * 2.45;

      float rippleAmp = clamp(0.18 + windNorm * 0.82, 0.0, 1.15) * gustPatch * windRippleEnv;
      grad += (medGrad * (0.044 * medFade) + fineGrad * (0.020 * fineFade)) * rippleAmp;
      waveCrest += clamp(wrMed.x * 0.65 + wrFine.x * 0.35, 0.0, 1.0) * clamp(windNorm, 0.0, 1.0) * 0.55;
    }

    float swellActive = clamp(uSwellStrength, 0.0, 1.0) * shoreCalm * uWindWaveScale;
    if (swellActive > 0.002) {
      vec2 d1 = normalize(wd + wdPerp * 0.09);
      vec2 d2 = normalize(wd - wdPerp * 0.21);
      vec2 d3 = normalize(wd + wdPerp * 0.36);

      float spd = mix(0.24, 0.46, clamp(windNorm, 0.0, 1.0)) * mix(1.0, 0.72, clamp(uRainIntensity, 0.0, 1.0));
      float ph1 = dot(p, d1) * 1.05 - t * (1.05 * spd);
      float ph2 = dot(p, d2) * 1.65 - t * (1.35 * spd);
      float ph3 = dot(p, d3) * 2.45 - t * (1.68 * spd);

      float crestMod = vnoise(p * 0.34 - wd * (t * 0.20 * spd));
      float swellCrest = clamp(
        (sin(ph1) * 0.52 + sin(ph2) * 0.32 + sin(ph3) * 0.16) * 0.5 + 0.5,
        0.0,
        1.0
      ) * (0.55 + 0.45 * crestMod) * swellActive;
      waveCrest = max(waveCrest, swellCrest);

      float swellScale = (0.068 + clamp(windNorm, 0.0, 1.2) * 0.055) * swellActive * mix(1.0, 0.65, heavyRain);
      grad +=
        d1 * (cos(ph1) * 0.68 * swellScale) +
        d2 * (cos(ph2) * 0.58 * swellScale) +
        d3 * (cos(ph3) * 0.38 * swellScale * (0.4 + 0.6 * distFade));
    }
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

  float rainSplash = 0.0;
  float rainCrest = 0.0;
  if (uRainIntensity > 0.02 && dist < 120.0) {
    if (!shelterContains(vWorldPos, 0.0, true)) {
      vec4 rainFx = rainSurfaceEffects(p, wd, t, uRainIntensity, dist, viewDir.y);
      float rainScale = uRainIntensity * uRainRippleScale;
      grad += rainFx.xy * (0.165 * rainScale);
      rainSplash = rainFx.z * rainScale;
      rainCrest = rainFx.w * rainScale;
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
    float rainDistort = uRainIntensity * 0.022;
    float swellDistort = clamp(uSwellStrength, 0.0, 1.0) * 0.032 * uWindWaveScale;
    float distortMag = max(mix(0.006, 0.068, clamp(windNorm, 0.0, 1.0)), max(simDistort, max(rainDistort, swellDistort)));
    vec2 uvDistort = vec2(nrm.x, nrm.z * 0.55) * distortMag / (0.35 + dist * 0.015);
    float screenEdgeGuard = smoothstep(0.0, 0.09, baseUv.x) * smoothstep(1.0, 0.91, baseUv.x)
      * smoothstep(0.0, 0.11, baseUv.y) * smoothstep(1.0, 0.91, baseUv.y);
    uvDistort *= screenEdgeGuard;
    vec2 sampleUv = baseUv + uvDistort;
    vec2 clampedUv = clamp(sampleUv, vec2(0.004), vec2(0.996));

    // Smooth 5-tap rotated-grid tent filter removes distant texel stair-stepping & shimmer in motion
    float farBlur = smoothstep(8.0, 48.0, dist);
    float filterScale = mix(0.85, 1.75, farBlur) + clamp(windNorm, 0.0, 1.0) * 1.15 + heavyRain * 1.65;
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

  float skyLuma = dot(uSkyHorizon, vec3(0.28, 0.54, 0.18));
  float sunLift = smoothstep(-0.10, 0.32, uSunDir.y);
  float nightRainDim = mix(1.0, 0.72, clamp(uRainIntensity, 0.0, 1.0) * (1.0 - sunLift));
  float waterLight = clamp(skyLuma * 1.95 + sunLift * 0.42, 0.008, 1.0) * nightRainDim;

  float shallowMix = smoothstep(0.015, max(0.03, uShallowDepthM), depth);
  float deepMix = smoothstep(max(0.04, uShallowDepthM * 0.9), max(0.1, uDeepDepthM), depth);
  vec3 waterBody = mix(uShallowColor, uMidColor, shallowMix);
  waterBody = mix(waterBody, uDeepColor, deepMix);
  waterBody = waterBody * waterLight + uSkyHorizon * (0.008 * (1.0 - deepMix * 0.72));

  float liveRingCrest = clamp(simH.r * 16.0, -0.35, 0.55) * simFade;
  float liveSlopeMag = clamp(length(simGrad), 0.0, 1.2);
  float crestMix = clamp(max(windNorm, clamp(uSwellStrength, 0.0, 1.0)), 0.0, 1.0);
  float troughShade = mix(1.0, 0.72 + 0.36 * waveCrest, crestMix)
    * (1.0 + liveRingCrest * 0.42)
    * (1.0 + clamp(rainCrest * 0.25, -0.25, 0.32));
  vec3 col = mix(waterBody * troughShade, reflCol, clamp(fresnel * uReflectionWeight + liveSlopeMag * 0.16, 0.0, 0.96));

  // Crisp solar specular sparkles across swells, rain, and live wakes
  float sunVis = smoothstep(0.02, 0.22, uSunDir.y);
  if (sunVis > 0.005) {
    vec3 halfVec = normalize(uSunDir + viewDir);
    float ndh = max(dot(nrm, halfVec), 0.0);
    float roughBoost = clamp(windNorm * 0.85 + heavyRain * 0.72 + length(simGrad) * 0.55, 0.0, 1.0);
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

  float foamLight = clamp(skyLuma * 0.85 + sunLift * 0.65, 0.005, 1.0) * nightRainDim;
  vec3 foamCol = mix(uFoamTint * foamLight, uSkyHorizon * mix(0.42, 0.92, sunLift), 0.45);
  col = mix(col, foamCol, clamp(calmMeniscus + crestFoam + shoreFoam + liveWakeFoam, 0.0, 0.52));
  if (rainSplash > 0.005) {
    vec3 rainSplashCol = uSkyHorizon * (0.65 + 0.55 * sunLift) * nightRainDim + uSunColor * (0.22 * sunVis);
    col = mix(col, max(foamCol, rainSplashCol), clamp(rainSplash * 0.56, 0.0, 0.68));
  }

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
