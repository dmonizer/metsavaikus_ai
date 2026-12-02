import {
  MAX_DYNAMIC_OBSTACLES,
  MAX_IMPULSES_PER_STEP,
  WATER_SIM_HEIGHT_CLAMP,
  WATER_SIM_VELOCITY_CLAMP,
} from '../waterSimulationMath';

export const WATER_SIM_FIELD_SHADER = /* glsl */ `
uniform vec2 uOrigin;
uniform float uSpan;
uniform vec2 uShiftUv;
uniform float uResetAll;
uniform float uDt;
uniform float uHasBaseFlow;
uniform sampler2D uBaseFlowTex;

uniform int uImpulseCount;
uniform vec4 uImpulses[${MAX_IMPULSES_PER_STEP}];
uniform vec4 uImpulseExtra[${MAX_IMPULSES_PER_STEP}];

uniform int uObstacleCount;
uniform vec4 uObstacles[${MAX_DYNAMIC_OBSTACLES}];
uniform vec4 uObstacleVel[${MAX_DYNAMIC_OBSTACLES}];

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec2 worldPos = uOrigin + uv * uSpan;
  vec2 prevUv = uv + uShiftUv;
  bool validPrev = uResetAll < 0.5 && prevUv.x >= 0.0 && prevUv.x <= 1.0 && prevUv.y >= 0.0 && prevUv.y <= 1.0;

  // Base terrain/stream field (RGBA8: R=bankSolid, G/B=encoded [-3..+3 m/s] baseV, A=slopeEnergy)
  vec4 baseFlow = uHasBaseFlow > 0.5 ? texture2D(uBaseFlowTex, uv) : vec4(0.0, 0.5, 0.5, 0.0);
  float solid = baseFlow.r;
  vec2 baseVel = uHasBaseFlow > 0.5 ? (baseFlow.gb * 2.0 - 1.0) * 3.0 : vec2(0.0);
  vec2 vel = baseVel;
  float slopeEnergy = baseFlow.a;

  // Stamp dynamic circular obstacles (static stream boulders, movable stones, player/props)
  vec2 obstaclePush = vec2(0.0);
  float impingeFoam = 0.0;
  for (int i = 0; i < ${MAX_DYNAMIC_OBSTACLES}; i++) {
    if (i >= uObstacleCount) break;
    vec4 obs = uObstacles[i];
    vec2 d = worldPos - obs.xy;
    float dist = length(d);
    float r = obs.z;
    float mask = smoothstep(r + 0.055, max(0.005, r - 0.025), dist) * obs.w;
    solid = max(solid, mask);

    // Local tangential potential-flow deflection around circular boulders in stream flow
    if (uHasBaseFlow > 0.5 && dist < r * 2.65 && dist > 0.002) {
      vec2 n = d / dist;
      float baseSpeed = length(baseVel);
      if (baseSpeed > 0.02) {
        float rEff = r + 0.04;
        float ratio2 = min(1.0, (rEff * rEff) / max(dist * dist, rEff * rEff * 0.55));
        float falloff = smoothstep(r * 2.65, r * 0.95, dist);
        // 2D potential-flow dipole around cylinder: v_deflected = v - ratio^2 * (2*(v.n)*n - v)
        float vn = dot(baseVel, n);
        vec2 dipole = baseVel - ratio2 * (2.0 * vn * n - baseVel);
        // Subtle counter-rotating lee eddy behind downstream hemisphere
        vec2 flowDir = baseVel / baseSpeed;
        float downstream = dot(n, flowDir);
        float side = n.x * (-flowDir.y) + n.y * flowDir.x;
        float leeMask = smoothstep(0.10, 0.85, downstream) * smoothstep(r * 2.4, r * 1.0, dist);
        vec2 swirl = vec2(-n.y, n.x) * (side * baseSpeed * 0.48 * leeMask);
        vel = mix(vel, dipole + swirl, falloff * obs.w * 0.92);

        // Upstream collar foam where stream impinges head-on against boulder
        float upstream = max(0.0, -vn) / max(baseSpeed, 0.001);
        float collar = smoothstep(r + 0.14, r - 0.01, dist) * smoothstep(r * 0.55, r * 0.92, dist);
        impingeFoam += upstream * collar * clamp(baseSpeed * 0.55 + slopeEnergy * 0.8, 0.0, 1.0) * obs.w;
      }
    }

    // Moving obstacle wake foam
    vec2 ov = uObstacleVel[i].xy;
    float ospeed = length(ov);
    if (ospeed > 0.05 && dist < r * 1.6) {
      obstaclePush += ov * smoothstep(r * 1.6, r * 0.7, dist) * 0.35;
      impingeFoam += smoothstep(r * 1.4, r * 0.6, dist) * clamp(ospeed * 0.25, 0.0, 0.6) * obs.w;
    }
  }

  // Keep tangential slip velocity smooth along boulder rims; only damp strictly inside solid core
  vel = mix(vel + obstaclePush, vec2(0.0), smoothstep(0.68, 0.96, solid));

  // Advect previous foam downstream along deflected velocity and decay smoothly
  vec2 foamUv = prevUv - vel * (uDt / max(uSpan, 0.001));
  bool validFoamPrev = validPrev && foamUv.x >= 0.0 && foamUv.x <= 1.0 && foamUv.y >= 0.0 && foamUv.y <= 1.0;
  float prevFoam = validFoamPrev ? texture2D(tWaterField, foamUv).a : 0.0;
  float foam = prevFoam * exp(-uDt * 1.65) + impingeFoam * uDt * 5.2;

  // Add impulse splash foam bursts
  for (int i = 0; i < ${MAX_IMPULSES_PER_STEP}; i++) {
    if (i >= uImpulseCount) break;
    vec4 imp = uImpulses[i];
    float impFoam = uImpulseExtra[i].x;
    if (impFoam <= 0.001) continue;
    float d = length(worldPos - imp.xy);
    float w = exp(-(d * d) / max(0.0004, imp.z * imp.z * 0.65));
    foam += impFoam * w;
  }

  // Border sponge fade on foam
  float border = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  foam *= smoothstep(0.0, 0.08, border) * (1.0 - smoothstep(0.6, 0.95, solid));
  foam = clamp(foam, 0.0, 1.0);

  gl_FragColor = vec4(clamp(solid, 0.0, 1.0), clamp(vel.x, -4.0, 4.0), clamp(vel.y, -4.0, 4.0), foam);
}
`;

export const WATER_SIM_HEIGHT_SHADER = /* glsl */ `
uniform vec2 uOrigin;
uniform float uSpan;
uniform float uCellSize;
uniform vec2 uShiftUv;
uniform float uResetAll;
uniform float uDt;
uniform float uWaveSpeed;
uniform float uDamping;
uniform float uHasBaseFlow;

uniform int uImpulseCount;
uniform vec4 uImpulses[${MAX_IMPULSES_PER_STEP}];

uniform int uObstacleCount;
uniform vec4 uObstacles[${MAX_DYNAMIC_OBSTACLES}];
uniform vec4 uObstacleVel[${MAX_DYNAMIC_OBSTACLES}];

vec4 samplePrevHeight(vec2 pUv) {
  if (uResetAll > 0.5 || pUv.x < 0.0 || pUv.x > 1.0 || pUv.y < 0.0 || pUv.y > 1.0) {
    return vec4(0.0);
  }
  return texture2D(tWaterHeight, pUv);
}

vec4 samplePrevField(vec2 pUv) {
  if (uResetAll > 0.5 || pUv.x < 0.0 || pUv.x > 1.0 || pUv.y < 0.0 || pUv.y > 1.0) {
    return vec4(0.0);
  }
  return texture2D(tWaterField, pUv);
}

void main() {
  vec2 invRes = 1.0 / resolution.xy;
  vec2 uv = gl_FragCoord.xy * invRes;
  vec2 worldPos = uOrigin + uv * uSpan;
  vec2 prevUv = uv + uShiftUv;

  vec4 fieldC = samplePrevField(prevUv);
  float solidC = fieldC.r;
  vec2 flowV = fieldC.gb;

  if (solidC > 0.55) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Advect previous wave state along local stream flow when flow is active
  vec2 advOffset = uHasBaseFlow > 0.5 ? (-flowV * (uDt / max(uSpan, 0.001))) : vec2(0.0);
  vec2 cUv = prevUv + advOffset;
  vec4 stateC = samplePrevHeight(cUv);
  float hC = stateC.r;
  float vC = stateC.g;

  // Neumann zero-flux reflection on solid obstacle/bank neighbors:
  // If neighbor is solid, mirror center height hC so waves reflect physically off rocks & banks.
  float sL = samplePrevField(prevUv - vec2(invRes.x, 0.0)).r;
  float sR = samplePrevField(prevUv + vec2(invRes.x, 0.0)).r;
  float sD = samplePrevField(prevUv - vec2(0.0, invRes.y)).r;
  float sU = samplePrevField(prevUv + vec2(0.0, invRes.y)).r;

  float hL = sL > 0.55 ? hC : samplePrevHeight(cUv - vec2(invRes.x, 0.0)).r;
  float hR = sR > 0.55 ? hC : samplePrevHeight(cUv + vec2(invRes.x, 0.0)).r;
  float hD = sD > 0.55 ? hC : samplePrevHeight(cUv - vec2(0.0, invRes.y)).r;
  float hU = sU > 0.55 ? hC : samplePrevHeight(cUv + vec2(0.0, invRes.y)).r;

  float laplacian = (hL + hR + hD + hU - 4.0 * hC) / max(0.0001, uCellSize * uCellSize);
  float accel = (uWaveSpeed * uWaveSpeed) * laplacian;

  // Standing bow-wave forcing where stream flow pushes against an obstacle wall
  if (uHasBaseFlow > 0.5) {
    vec2 solidGrad = vec2(sR - sL, sU - sD);
    float impinge = max(0.0, dot(flowV, solidGrad));
    float speed = length(flowV);
    // Gentle continuous crest upstream of rocks -> generates physical V-wakes via wave equation
    accel += impinge * clamp(speed, 0.0, 2.5) * 3.4;
  }

  // Symplectic Euler update with border sponge absorption
  float vNext = vC + accel * uDt;

  // Inject discrete impulses (drops, footsteps, thrown props, F8 test ripple)
  for (int i = 0; i < ${MAX_IMPULSES_PER_STEP}; i++) {
    if (i >= uImpulseCount) break;
    vec4 imp = uImpulses[i];
    vec2 d = worldPos - imp.xy;
    float r2 = max(0.0004, imp.z * imp.z);
    float w = exp(-dot(d, d) / (r2 * 0.5));
    vNext += imp.w * w;
  }

  for (int i = 0; i < ${MAX_DYNAMIC_OBSTACLES}; i++) {
    if (i >= uObstacleCount) break;
    vec4 obs = uObstacles[i];
    vec2 ov = uObstacleVel[i].xy;
    float ospeed = length(ov);
    if (ospeed < 0.05) continue;
    vec2 d = worldPos - obs.xy;
    float dist = length(d);
    if (dist < obs.z * 2.15 && dist > 0.002) {
      vec2 dir = ov / ospeed;
      float ahead = dot(d / dist, dir);
      float ring = exp(-pow((dist - obs.z * 1.12) / max(0.08, obs.z * 0.48), 2.0));
      vNext += ahead * ring * clamp(ospeed * 0.55, 0.0, 1.8) * obs.w * 12.5 * uDt;
    }
  }

  float border = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float sponge = smoothstep(0.0, 0.08, border);
  float baseDamp = uHasBaseFlow > 0.5 ? max(uDamping, 1.05) : uDamping;
  float effDamp = mix(8.5, baseDamp, sponge);
  vNext *= exp(-effDamp * uDt);
  vNext = clamp(vNext, -${WATER_SIM_VELOCITY_CLAMP.toFixed(2)}, ${WATER_SIM_VELOCITY_CLAMP.toFixed(2)});

  float hNext = hC + vNext * uDt;
  hNext *= mix(0.86, 0.9992, sponge);
  hNext = clamp(hNext, -${WATER_SIM_HEIGHT_CLAMP.toFixed(2)}, ${WATER_SIM_HEIGHT_CLAMP.toFixed(2)});

  // Central-difference surface gradient (dh/dx, dh/dz) stored in B/A for single-tap water normals
  float dhdx = clamp((hR - hL) / max(0.001, 2.0 * uCellSize), -1.8, 1.8) * sponge;
  float dhdz = clamp((hU - hD) / max(0.001, 2.0 * uCellSize), -1.8, 1.8) * sponge;

  gl_FragColor = vec4(hNext, vNext, dhdx, dhdz);
}
`;
