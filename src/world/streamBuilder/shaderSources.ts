import { shelterShader } from '../shelterGeometry';

export const STREAM_VERTEX = /* glsl */ `
attribute float aSlope;
attribute float aCurvature;
attribute float aRockWake;
attribute float aWaterDepth;
attribute float aMouthFade;
attribute vec2 aFlowVec;

varying vec3 vWorldPos;
varying vec2 vUv;
varying float vSlope;
varying float vCurvature;
varying float vRockWake;
varying float vWaterDepth;
varying float vMouthFade;
varying float vFogDepth;
varying vec2 vFlowVec;

void main() {
  vUv = uv;
  vSlope = aSlope;
  vCurvature = aCurvature;
  vRockWake = aRockWake;
  vWaterDepth = aWaterDepth;
  vMouthFade = aMouthFade;
  vFlowVec = aFlowVec;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vec4 mvPos = viewMatrix * wp;
  vFogDepth = -mvPos.z;
  gl_Position = projectionMatrix * mvPos;
}
`;

export const STREAM_FRAGMENT = /* glsl */ `
${shelterShader}
uniform float uTime;
uniform float uWindStrength;
uniform float uRainIntensity;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uHorizonFadeStart;
uniform float uHorizonFadeEnd;

uniform sampler2D uWaterSimHeight;
uniform sampler2D uWaterSimField;
uniform vec2 uWaterSimOrigin;
uniform float uWaterSimSpan;
uniform float uWaterSimEnabled;
uniform float uWaterSimHasFlow;

varying vec3 vWorldPos;
varying vec2 vUv;
varying float vSlope;
varying float vCurvature;
varying float vRockWake;
varying float vWaterDepth;
varying float vMouthFade;
varying float vFogDepth;
varying vec2 vFlowVec;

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

vec2 streamRainRippleGrad(vec2 p, float t, float rainInt, float dist) {
  vec2 g = vec2(0.0);
  float heavyRain = smoothstep(0.55, 0.98, rainInt);
  for (int layer = 0; layer < 3; layer++) {
    float scale = layer == 0 ? 1.45 : layer == 1 ? 2.45 : 3.85;
    float rate = layer == 0 ? 0.65 : layer == 1 ? 0.88 : 1.15;
    float prob = layer == 2 ? smoothstep(0.35, 0.95, rainInt) : mix(0.45, 1.0, rainInt);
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
        * exp(-max(behind, 0.0) * 7.8)
        * smoothstep(0.0, 0.045, age)
        * (1.0 - age)
        * (1.0 - age * 0.30)
        * cellFade;
      float wave = sin(behind * 58.0) * amp;
      float weight = layer == 0 ? 1.0 : layer == 1 ? 0.9 : 0.72 * prob;
      g += (d / max(r, 0.002)) * (wave * weight);
    }
  }
  if (heavyRain > 0.01) {
    float chopFade = 1.0 - smoothstep(14.0, 38.0, dist);
    float c1 = vnoise(p * 8.2 + vec2(t * 2.1, -t * 1.5)) - 0.5;
    float c2 = vnoise(p * 14.0 + vec2(-t * 2.7, t * 2.2)) - 0.5;
    g += vec2(c1, c2) * (heavyRain * chopFade * 0.24);
  }
  return g;
}

// Smooth world-space value noise with true analytical gradient (val, d/dx, d/dz).
// Never rotates raw world coordinates by a varying flowDir (avoids large-coord moire).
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

// Smooth liquid ripple height & gradient stretched along local streamline using a fixed small
// 12cm stencil (zero world-coordinate lever arm -> silky curved streaks around rocks & bends).
vec4 sampleLiquidRipples(vec2 wp, vec2 flowDir, float t) {
  vec2 perp = vec2(-flowDir.y, flowDir.x);

  // Broad glassy current swells (~0.45m wavelength) stretched cleanly along flowDir
  vec2 sOff = flowDir * 0.14;
  vec3 gA = vnoiseGrad(wp * 2.35 + vec2(1.7, -3.1));
  vec3 gB = vnoiseGrad((wp - sOff) * 2.35 + vec2(1.7, -3.1));
  vec3 gC = vnoiseGrad((wp + sOff) * 2.35 + vec2(1.7, -3.1));
  vec3 swell = (gA + gB + gC) * 0.3333;

  // Medium rolling ripples (~0.20m wavelength) advecting briskly with subtle organic wobble
  vec2 wobble = perp * ((swell.x - 0.5) * 0.16);
  vec3 medA = vnoiseGrad((wp + wobble) * 4.9 + vec2(-5.3, 2.4));
  vec3 medB = vnoiseGrad((wp + wobble - flowDir * 0.08) * 4.9 + vec2(-5.3, 2.4));
  vec3 med = (medA + medB) * 0.5;

  // Fine glossy capillary shimmer & bubbly foam veins (~0.10m scale, smooth, never noisy grit)
  vec3 fine = vnoiseGrad((wp + wobble * 0.6) * 8.6 + vec2(3.1, 7.9 - t * 0.18));

  vec2 totalGrad = swell.yz * (2.35 * 0.58) + med.yz * (4.9 * 0.30) + fine.yz * (8.6 * 0.10);
  float streakFoam = clamp(swell.x * 0.45 + med.x * 0.35 + fine.x * 0.20, 0.0, 1.0);
  float bubbleField = clamp(med.x * 0.52 + fine.x * 0.48, 0.0, 1.0);
  return vec4(totalGrad, streakFoam, bubbleField);
}

void main() {
  if (vMouthFade <= 0.004) discard;
  float horizDist = length(vWorldPos.xz - cameraPosition.xz);
  if (horizDist >= uHorizonFadeEnd) discard;

  // vUv.x = across bank-extended water ribbon [0..1], vUv.y = downstream distance in meters
  float edgeDist = min(vUv.x, 1.0 - vUv.x);

  // Organic, world-space noise-perturbed edge feathering so water blends softly into undulating
  // mossy banks with zero straight lines or polygon corners
  float edgeNoise1 = vnoise(vWorldPos.xz * 1.45 + vec2(1.3, -0.7));
  float edgeNoise2 = vnoise(vWorldPos.xz * 3.85 + vec2(-2.1, 4.3));
  float edgeJitter = (edgeNoise1 - 0.5) * 0.092 + (edgeNoise2 - 0.5) * 0.040;
  float edgeMask = smoothstep(0.035, 0.27, edgeDist + edgeJitter);
  if (edgeMask <= 0.005) discard;
  float shoreSoft = smoothstep(0.08, 0.33, edgeDist + edgeJitter * 0.75);

  // Sample live Phase 01/02 GPU simulation bubble + smooth 4-tap velocity filter to avoid sharp
  // gradient compression rings near boulder edges
  vec2 simUv = (vWorldPos.xz - uWaterSimOrigin) / max(uWaterSimSpan, 0.001);
  float simEdge = min(min(simUv.x, 1.0 - simUv.x), min(simUv.y, 1.0 - simUv.y));
  float simFade = smoothstep(0.0, 0.10, simEdge) * uWaterSimEnabled;
  vec2 clampedSimUv = clamp(simUv, vec2(0.004), vec2(0.996));
  vec4 simH = simFade > 0.001 ? texture2D(uWaterSimHeight, clampedSimUv) : vec4(0.0);
  vec4 simF = simFade > 0.001 ? texture2D(uWaterSimField, clampedSimUv) : vec4(0.0);
  vec2 smoothSimVel = simF.gb;
  if (simFade > 0.001 && uWaterSimHasFlow > 0.5) {
    float du = 0.006;
    vec2 vA = texture2D(uWaterSimField, clamp(simUv + vec2(du, 0.0), vec2(0.004), vec2(0.996))).gb;
    vec2 vB = texture2D(uWaterSimField, clamp(simUv - vec2(du, 0.0), vec2(0.004), vec2(0.996))).gb;
    vec2 vC = texture2D(uWaterSimField, clamp(simUv + vec2(0.0, du), vec2(0.004), vec2(0.996))).gb;
    vec2 vD = texture2D(uWaterSimField, clamp(simUv - vec2(0.0, du), vec2(0.004), vec2(0.996))).gb;
    smoothSimVel = simF.gb * 0.4 + (vA + vB + vC + vD) * 0.15;
  }

  // Natural hydrodynamics: blend live GPU obstacle-deflected 2D flow (inside bubble) with vertex flow
  float activeSlope = vSlope * vMouthFade;
  float activeCurve = clamp(vCurvature * 13.5, 0.0, 1.35) * vMouthFade;
  float activeWake = vRockWake * vMouthFade;
  float liveFlowMask = simFade * uWaterSimHasFlow * (1.0 - smoothstep(0.65, 0.95, simF.r));
  vec2 flowVel = mix(vFlowVec, smoothSimVel, liveFlowMask);
  float flowSpeed = length(flowVel);
  vec2 flowDir = flowSpeed > 0.02 ? (flowVel / flowSpeed) : normalize(vFlowVec + vec2(0.0001, 0.0));

  // Compact-horizon dual-phase flow-map advection: brisk downstream travel (1.6x bulk flow)
  // with short 0.62s phase duration so spatially curved flow around rocks never compresses into rings
  float phaseDuration = 0.62;
  float cycleRate = 1.0 / phaseDuration;
  float phaseJitter = vnoise(vWorldPos.xz * 0.55) * 0.35;
  float p0 = fract(uTime * cycleRate + phaseJitter);
  float p1 = fract(uTime * cycleRate + phaseJitter + 0.5);
  float flowBlend = abs(2.0 * p0 - 1.0);

  vec2 advVel = flowVel * 1.60;
  vec2 wp0 = vWorldPos.xz - advVel * (p0 * phaseDuration);
  vec2 wp1 = vWorldPos.xz - advVel * (p1 * phaseDuration);

  vec4 r0 = sampleLiquidRipples(wp0, flowDir, uTime);
  vec4 r1 = sampleLiquidRipples(wp1, flowDir, uTime);
  vec4 liquid = mix(r0, r1, flowBlend);

  // Secondary faster traveling surface sheen along channel UV (guarantees smooth continuous
  // downstream specular movement even during flow-map phase crossfades)
  float sheenScroll = vUv.y - uTime * max(0.55, flowSpeed * 1.65);
  float sheenWave = sin(sheenScroll * 5.2 + vnoise(wp0 * 1.8) * 2.6) * 0.5 + 0.5;
  float sheenSlope = cos(sheenScroll * 5.2 + vnoise(wp0 * 1.8) * 2.6);

  // Smooth glassy normal perturbation scaled by channel energy
  float effectiveEnergy = activeSlope + activeCurve * 0.022 + clamp(flowSpeed * 0.032, 0.0, 0.075);
  float staticWakeWeight = mix(1.0, 0.22, simFade * uWaterSimHasFlow);
  float rippleAmp = (0.042 + clamp(effectiveEnergy * 0.85, 0.0, 0.14) + activeWake * staticWakeWeight * 0.065) * shoreSoft;
  vec2 grad = liquid.xy * rippleAmp;
  grad += flowDir * (sheenSlope * (0.018 + clamp(flowSpeed * 0.018, 0.0, 0.045)) * shoreSoft);

  // Add live GPU shallow-water standing bow-wave / V-wake / splash slopes
  grad += simH.ba * (1.35 * simFade * shoreSoft);

  // Shelter-occluded raindrop ripples (stays calm under culverts, bridges, or pitched tents)
  if (uRainIntensity > 0.02 && vFogDepth < 38.0) {
    if (!shelterContains(vWorldPos, 0.0, true)) {
      float rainFade = (1.0 - smoothstep(14.0, 38.0, vFogDepth)) * uRainIntensity * shoreSoft;
      float calmStreamWeight = 1.0 - clamp(effectiveEnergy * 4.5, 0.0, 0.65);
      grad += streamRainRippleGrad(vWorldPos.xz, uTime, uRainIntensity, vFogDepth) * (0.11 * rainFade * calmStreamWeight);
    }
  }

  vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));

  vec3 V = normalize(cameraPosition - vWorldPos);
  float NoV = max(dot(N, V), 0.03);
  float fresnel = clamp(0.08 + 0.92 * pow(1.0 - NoV, 3.3), 0.0, 0.90) * mix(0.45, 1.0, shoreSoft);

  // Physically grounded clear shallow woodland brook tint (keeps submerged pebbles visible!)
  float depthT = clamp(vWaterDepth / 0.24, 0.0, 1.0);
  float steepT = smoothstep(0.025, 0.11, activeSlope);
  vec3 clearShallow = vec3(0.088, 0.106, 0.062);
  vec3 tanninPool = vec3(0.028, 0.042, 0.036);
  vec3 cascadePool = vec3(0.024, 0.062, 0.074);
  vec3 lakeShallow = vec3(0.065, 0.115, 0.095);

  vec3 streamTint = mix(clearShallow, mix(tanninPool, cascadePool, steepT), depthT * 0.68 + steepT * 0.30);
  vec3 waterBody = mix(lakeShallow, streamTint, vMouthFade);

  // Sky & forest canopy reflection (softly tinted so water reads as wet glass, not flat grey metal)
  vec3 R = reflect(-V, N);
  float skyMix = smoothstep(-0.04, 0.50, max(R.y, 0.0));
  vec3 skyRefl = mix(uSkyHorizon, uSkyTop, skyMix);
  skyRefl *= mix(vec3(0.42, 0.52, 0.44), vec3(0.96, 0.98, 1.0), smoothstep(0.0, 0.34, max(R.y, 0.0)));

  vec3 L = normalize(uSunDir);
  vec3 H = normalize(L + V);
  float wakeEnergy = activeWake * staticWakeWeight + simF.a * simFade;
  float specPow = mix(150.0, 64.0, clamp(effectiveEnergy * 5.5 + wakeEnergy * 0.50, 0.0, 1.0));
  float spec = pow(max(dot(N, H), 0.0), specPow) * max(L.y, 0.0) * 1.35 * shoreSoft;
  vec3 sunSpec = uSunColor * spec;

  // Flowing advected foam filaments & lacy micro-bubbles drifting visibly downstream
  float streakMask = smoothstep(0.54, 0.86, liquid.z);
  float bubbleCells = smoothstep(0.44, 0.80, liquid.w);

  // Delicate translucent current threads even on gentle woodland stretches so flow direction reads clearly
  float currentThreads = streakMask * smoothstep(0.35, 1.25, flowSpeed) * (0.10 + 0.14 * sheenWave);

  // Crisp bubbling white collar & silky downstream wake wrapping dynamically around protruding rocks
  float wakeSlopeScale = 0.28 + smoothstep(0.012, 0.085, effectiveEnergy) * 0.82;
  float staticRockFoam = activeWake * staticWakeWeight * wakeSlopeScale * (0.35 + 0.65 * bubbleCells);
  float liveRockFoam = simF.a * simFade * (0.42 + 0.58 * bubbleCells) * 1.15;
  float rockFoam = clamp(staticRockFoam + liveRockFoam, 0.0, 1.0);

  // Broken frothy ribbons on steep drops and brisk rocky bends (leaving dark clear pools visible)
  float cascadeFactor = smoothstep(0.045, 0.135, activeSlope + activeCurve * 0.016);
  float cascadeFoam = cascadeFactor * (streakMask * 0.72 + bubbleCells * sheenWave * 0.38);

  // Subtle natural splash foam near wet banks only on lively stretches
  float bankSplash = smoothstep(0.30, 0.12, edgeDist + edgeJitter) * shoreSoft *
    smoothstep(0.032, 0.105, effectiveEnergy) * bubbleCells * 0.30;

  float totalFoam = clamp(currentThreads + rockFoam * 1.05 + cascadeFoam * 0.78 + bankSplash, 0.0, 0.90) * shoreSoft;

  // Day/night-aware natural aerated foam color
  float dayLight = clamp(L.y * 2.1 + 0.22, 0.08, 1.0);
  vec3 foamColor = mix(uSkyHorizon * 1.08, vec3(0.93, 0.96, 0.97) * uSunColor, 0.58) * (0.82 * dayLight + 0.16);

  vec3 col = mix(waterBody * (0.76 * dayLight + 0.24), skyRefl, fresnel * 0.78) + sunSpec;
  col = mix(col, foamColor, totalFoam);

  float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

  float clarityAlpha = mix(0.25, 0.46, depthT) + steepT * 0.08;
  float horizonVis = 1.0 - smoothstep(uHorizonFadeStart, max(uHorizonFadeStart + 1.0, uHorizonFadeEnd), horizDist);
  float alpha = edgeMask * clamp(clarityAlpha + fresnel * 0.55 + totalFoam * 0.60, 0.0, 0.95);
  alpha *= vMouthFade * horizonVis;

  gl_FragColor = vec4(col, alpha);
}
`;
