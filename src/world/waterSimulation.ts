import * as THREE from 'three';
import { GPUComputationRenderer, type Variable } from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import type { QualityTier } from '../game/qualityGovernor';
import {
  MAX_DYNAMIC_OBSTACLES,
  MAX_IMPULSES_PER_STEP,
  WATER_SIM_FIXED_DT,
  WATER_SIM_HEIGHT_CLAMP,
  WATER_SIM_VELOCITY_CLAMP,
  appendImpulseToBuffer,
  clampWaveSpeedForCfl,
  computeSimScrollStep,
  createPackedImpulseBuffer,
  createPackedObstacleBuffer,
  packNearestObstacles,
  resolveWaterSimTierConfig,
  snapSimOrigin,
  type WaterImpulse,
  type WaterObstacle,
  type WaterSimTierConfig,
} from './waterSimulationMath';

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
  isEnabled: () => boolean;
  step: (focusX: number, focusZ: number, dt: number) => void;
  reset: () => void;
  getStatus: () => WaterSimStatus;
  dispose: () => void;
}

function createNeutralTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Pure CPU-safe neutral uniforms for callers/tests without a WebGLRenderer.
 */
export function createNeutralWaterSimUniforms(): {
  uniforms: WaterSimSharedUniforms;
  dispose: () => void;
} {
  const neutral = createNeutralTexture();
  return {
    uniforms: {
      uWaterSimHeight: { value: neutral },
      uWaterSimField: { value: neutral },
      uWaterSimOrigin: { value: new THREE.Vector2(0, 0) },
      uWaterSimSpan: { value: 16 },
      uWaterSimEnabled: { value: 0 },
      uWaterSimHasFlow: { value: 0 },
    },
    dispose: () => neutral.dispose(),
  };
}

function detectRenderableFloatType(renderer: THREE.WebGLRenderer): THREE.TextureDataType | null {
  if (!renderer.capabilities.isWebGL2) return null;
  const gl = renderer.getContext();
  const hasColorFloat = Boolean(gl.getExtension('EXT_color_buffer_float'));
  const hasColorHalfFloat = Boolean(gl.getExtension('EXT_color_buffer_half_float'));
  if (hasColorFloat || hasColorHalfFloat) {
    // Prefer HalfFloatType for half memory bandwidth; fall back to FloatType if needed.
    return THREE.HalfFloatType;
  }
  return null;
}

const FIELD_SHADER = /* glsl */ `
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

const HEIGHT_SHADER = /* glsl */ `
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

  // Inject continuous wake forcing for moving obstacles
  for (int i = 0; i < ${MAX_DYNAMIC_OBSTACLES}; i++) {
    if (i >= uObstacleCount) break;
    vec4 obs = uObstacles[i];
    vec2 ov = uObstacleVel[i].xy;
    float ospeed = length(ov);
    if (ospeed < 0.05) continue;
    vec2 d = worldPos - obs.xy;
    float dist = length(d);
    if (dist < obs.z * 1.75 && dist > 0.002) {
      vec2 dir = ov / ospeed;
      float ahead = dot(d / dist, dir);
      float ring = exp(-pow((dist - obs.z * 0.95) / max(0.06, obs.z * 0.45), 2.0));
      vNext += ahead * ring * clamp(ospeed * 0.45, 0.0, 1.4) * obs.w * 2.2 * uDt;
    }
  }

  // Absorbing perimeter sponge (outer 8% of grid) prevents artificial box reflections
  float border = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float sponge = smoothstep(0.0, 0.08, border);
  float baseDamp = uHasBaseFlow > 0.5 ? max(uDamping, 1.25) : uDamping;
  float effDamp = mix(8.5, baseDamp, sponge);
  vNext *= exp(-effDamp * uDt);
  vNext = clamp(vNext, -${WATER_SIM_VELOCITY_CLAMP.toFixed(2)}, ${WATER_SIM_VELOCITY_CLAMP.toFixed(2)});

  float hNext = hC + vNext * uDt;
  // Gentle restoring decay + perimeter sponge on height
  hNext *= mix(0.86, 0.996, sponge);
  hNext = clamp(hNext, -${WATER_SIM_HEIGHT_CLAMP.toFixed(2)}, ${WATER_SIM_HEIGHT_CLAMP.toFixed(2)});

  // Central-difference surface gradient (dh/dx, dh/dz) stored in B/A for single-tap water normals
  float dhdx = clamp((hR - hL) / max(0.001, 2.0 * uCellSize), -1.8, 1.8) * sponge;
  float dhdz = clamp((hU - hD) / max(0.001, 2.0 * uCellSize), -1.8, 1.8) * sponge;

  gl_FragColor = vec4(hNext, vNext, dhdx, dhdz);
}
`;

export interface CreateWaterSimulationOptions {
  renderer: THREE.WebGLRenderer;
  initialTier: QualityTier;
  isSoftwareGl: boolean;
  isLowPowerGpu?: boolean;
  /** Allows headless GPU tests to run even on SwiftShader / software GL. */
  allowSoftwareGl?: boolean;
}

export function createWaterSimulation(
  options: CreateWaterSimulationOptions
): WaterSimulationController {
  const { renderer, isSoftwareGl, isLowPowerGpu = false, allowSoftwareGl = false } = options;
  const effectiveSoftwareGl = allowSoftwareGl ? false : isSoftwareGl;
  const floatType = detectRenderableFloatType(renderer);
  const gpuSupported = floatType !== null;

  const neutralTex = createNeutralTexture();
  const uniforms: WaterSimSharedUniforms = {
    uWaterSimHeight: { value: neutralTex },
    uWaterSimField: { value: neutralTex },
    uWaterSimOrigin: { value: new THREE.Vector2(0, 0) },
    uWaterSimSpan: { value: 16 },
    uWaterSimEnabled: { value: 0 },
    uWaterSimHasFlow: { value: 0 },
  };

  let currentTier: QualityTier = options.initialTier;
  let userEnabled = true;
  let activeConfig: WaterSimTierConfig = resolveWaterSimTierConfig(
    currentTier,
    effectiveSoftwareGl,
    isLowPowerGpu
  );

  let gpuCompute: GPUComputationRenderer | null = null;
  let heightVar: Variable | null = null;
  let fieldVar: Variable | null = null;

  let initialized = false;
  let originX = 0;
  let originZ = 0;
  let accumulator = 0;
  let frameParity = 0;
  let substepsLastFrame = 0;
  let lastImpulseCount = 0;
  let lastObstacleCount = 0;
  let baseFlowTex: THREE.Texture = neutralTex;
  let hasStreamFlow = false;

  // Pre-allocated impulse & obstacle buffers + THREE.Vector4 uniform arrays (zero per-frame allocs)
  const impulseBuf = createPackedImpulseBuffer();
  const obstacleBuf = createPackedObstacleBuffer();
  const obstacleScratchDistSq = new Float32Array(MAX_DYNAMIC_OBSTACLES);
  const impulseVecs: THREE.Vector4[] = Array.from(
    { length: MAX_IMPULSES_PER_STEP },
    () => new THREE.Vector4()
  );
  const impulseExtraVecs: THREE.Vector4[] = Array.from(
    { length: MAX_IMPULSES_PER_STEP },
    () => new THREE.Vector4()
  );
  const obstacleVecs: THREE.Vector4[] = Array.from(
    { length: MAX_DYNAMIC_OBSTACLES },
    () => new THREE.Vector4()
  );
  const obstacleVelVecs: THREE.Vector4[] = Array.from(
    { length: MAX_DYNAMIC_OBSTACLES },
    () => new THREE.Vector4()
  );

  let dynamicObstacles: readonly WaterObstacle[] = [];
  let testObstacle: WaterObstacle | null = null;
  const combinedObstacles: WaterObstacle[] = [];

  function disposeCompute(): void {
    if (gpuCompute) {
      gpuCompute.dispose();
      gpuCompute = null;
      heightVar = null;
      fieldVar = null;
    }
    uniforms.uWaterSimHeight.value = neutralTex;
    uniforms.uWaterSimField.value = neutralTex;
    uniforms.uWaterSimEnabled.value = 0;
    uniforms.uWaterSimHasFlow.value = 0;
    initialized = false;
  }

  function rebuildCompute(config: WaterSimTierConfig): void {
    disposeCompute();
    activeConfig = config;
    uniforms.uWaterSimSpan.value = config.span;

    if (!gpuSupported || !userEnabled || !config.enabled || config.resolution <= 0 || !floatType) {
      return;
    }

    const compute = new GPUComputationRenderer(config.resolution, config.resolution, renderer);
    compute.setDataType(floatType);

    const initHeight = compute.createTexture();
    const initField = compute.createTexture();

    const fVar = compute.addVariable('tWaterField', FIELD_SHADER, initField);
    const hVar = compute.addVariable('tWaterHeight', HEIGHT_SHADER, initHeight);

    compute.setVariableDependencies(fVar, [fVar]);
    compute.setVariableDependencies(hVar, [hVar, fVar]);

    fVar.wrapS = THREE.ClampToEdgeWrapping;
    fVar.wrapT = THREE.ClampToEdgeWrapping;
    fVar.minFilter = THREE.LinearFilter;
    fVar.magFilter = THREE.LinearFilter;

    hVar.wrapS = THREE.ClampToEdgeWrapping;
    hVar.wrapT = THREE.ClampToEdgeWrapping;
    hVar.minFilter = THREE.LinearFilter;
    hVar.magFilter = THREE.LinearFilter;

    const { speed: cflSpeed } = clampWaveSpeedForCfl(1.25, config.cellSize, WATER_SIM_FIXED_DT);

    Object.assign(fVar.material.uniforms, {
      uOrigin: { value: new THREE.Vector2(0, 0) },
      uSpan: { value: config.span },
      uShiftUv: { value: new THREE.Vector2(0, 0) },
      uResetAll: { value: 1 },
      uDt: { value: WATER_SIM_FIXED_DT },
      uHasBaseFlow: { value: 0 },
      uBaseFlowTex: { value: baseFlowTex },
      uImpulseCount: { value: 0 },
      uImpulses: { value: impulseVecs },
      uImpulseExtra: { value: impulseExtraVecs },
      uObstacleCount: { value: 0 },
      uObstacles: { value: obstacleVecs },
      uObstacleVel: { value: obstacleVelVecs },
    });

    Object.assign(hVar.material.uniforms, {
      uOrigin: { value: new THREE.Vector2(0, 0) },
      uSpan: { value: config.span },
      uCellSize: { value: config.cellSize },
      uShiftUv: { value: new THREE.Vector2(0, 0) },
      uResetAll: { value: 1 },
      uDt: { value: WATER_SIM_FIXED_DT },
      uWaveSpeed: { value: cflSpeed },
      uDamping: { value: 0.72 },
      uHasBaseFlow: { value: 0 },
      uImpulseCount: { value: 0 },
      uImpulses: { value: impulseVecs },
      uObstacleCount: { value: 0 },
      uObstacles: { value: obstacleVecs },
      uObstacleVel: { value: obstacleVelVecs },
    });

    const err = compute.init();
    initHeight.dispose();
    initField.dispose();

    if (err !== null) {
      compute.dispose();
      return;
    }

    gpuCompute = compute;
    heightVar = hVar;
    fieldVar = fVar;
    initialized = false;

    uniforms.uWaterSimHeight.value = compute.getCurrentRenderTarget(hVar).texture;
    uniforms.uWaterSimField.value = compute.getCurrentRenderTarget(fVar).texture;
    uniforms.uWaterSimEnabled.value = 1;
  }

  function syncImpulseUniforms(): void {
    const count = impulseBuf.count;
    for (let i = 0; i < count; i++) {
      const off = i * 4;
      impulseVecs[i].set(
        impulseBuf.data[off],
        impulseBuf.data[off + 1],
        impulseBuf.data[off + 2],
        impulseBuf.data[off + 3]
      );
      impulseExtraVecs[i].set(
        impulseBuf.extra[off],
        impulseBuf.extra[off + 1],
        impulseBuf.extra[off + 2],
        impulseBuf.extra[off + 3]
      );
    }
    if (fieldVar && heightVar) {
      fieldVar.material.uniforms.uImpulseCount.value = count;
      heightVar.material.uniforms.uImpulseCount.value = count;
    }
  }

  function syncObstacleUniforms(focusX: number, focusZ: number): void {
    combinedObstacles.length = 0;
    for (let i = 0; i < dynamicObstacles.length; i++) {
      combinedObstacles.push(dynamicObstacles[i]);
    }
    if (testObstacle) {
      combinedObstacles.push(testObstacle);
    }

    const maxDist = activeConfig.span * 0.72;
    const count = packNearestObstacles(
      obstacleBuf,
      combinedObstacles,
      focusX,
      focusZ,
      maxDist,
      obstacleScratchDistSq
    );
    lastObstacleCount = count;

    for (let i = 0; i < count; i++) {
      const off = i * 4;
      obstacleVecs[i].set(
        obstacleBuf.data[off],
        obstacleBuf.data[off + 1],
        obstacleBuf.data[off + 2],
        obstacleBuf.data[off + 3]
      );
      obstacleVelVecs[i].set(
        obstacleBuf.vel[off],
        obstacleBuf.vel[off + 1],
        obstacleBuf.vel[off + 2],
        obstacleBuf.vel[off + 3]
      );
    }
    if (fieldVar && heightVar) {
      fieldVar.material.uniforms.uObstacleCount.value = count;
      heightVar.material.uniforms.uObstacleCount.value = count;
    }
  }

  rebuildCompute(activeConfig);

  const windowPreview: WaterSimWindowPreview = {
    enabled: false,
    originX: 0,
    originZ: 0,
    span: 16,
    resolution: 0,
    cellSize: 0.125,
  };

  return {
    uniforms,
    previewWindow: (focusX: number, focusZ: number) => {
      const enabled = userEnabled && gpuCompute !== null && activeConfig.resolution > 0;
      windowPreview.enabled = enabled;
      windowPreview.span = activeConfig.span;
      windowPreview.resolution = activeConfig.resolution;
      windowPreview.cellSize = activeConfig.cellSize;
      if (enabled) {
        windowPreview.originX = snapSimOrigin(focusX, activeConfig.span, activeConfig.cellSize);
        windowPreview.originZ = snapSimOrigin(focusZ, activeConfig.span, activeConfig.cellSize);
      } else {
        windowPreview.originX = originX;
        windowPreview.originZ = originZ;
      }
      return windowPreview;
    },
    pushImpulse: (impulse: WaterImpulse) => {
      if (!gpuCompute || !userEnabled) return false;
      return appendImpulseToBuffer(impulseBuf, impulse, activeConfig.cellSize);
    },
    setDynamicObstacles: (obstacles: readonly WaterObstacle[]) => {
      dynamicObstacles = obstacles;
    },
    setTestObstacle: (obstacle: WaterObstacle | null) => {
      testObstacle = obstacle ? { ...obstacle } : null;
    },
    getTestObstacle: () => (testObstacle ? { ...testObstacle } : null),
    setBaseFlowTexture: (texture: THREE.Texture | null, hasStreamInBubble: boolean) => {
      baseFlowTex = texture ?? neutralTex;
      hasStreamFlow = Boolean(texture) && hasStreamInBubble;
      if (fieldVar) {
        fieldVar.material.uniforms.uBaseFlowTex.value = baseFlowTex;
        fieldVar.material.uniforms.uHasBaseFlow.value = hasStreamFlow ? 1 : 0;
      }
      if (heightVar) {
        heightVar.material.uniforms.uHasBaseFlow.value = hasStreamFlow ? 1 : 0;
      }
      uniforms.uWaterSimHasFlow.value = hasStreamFlow && gpuCompute ? 1 : 0;
    },
    setQualityTier: (tier: QualityTier) => {
      if (tier === currentTier) return;
      currentTier = tier;
      const nextConfig = resolveWaterSimTierConfig(tier, effectiveSoftwareGl, isLowPowerGpu);
      if (
        nextConfig.enabled !== activeConfig.enabled ||
        nextConfig.resolution !== activeConfig.resolution ||
        nextConfig.span !== activeConfig.span
      ) {
        rebuildCompute(nextConfig);
      } else {
        activeConfig = nextConfig;
      }
    },
    setEnabled: (enabled: boolean) => {
      if (userEnabled === enabled) return;
      userEnabled = enabled;
      if (!enabled) {
        uniforms.uWaterSimHeight.value = neutralTex;
        uniforms.uWaterSimField.value = neutralTex;
        uniforms.uWaterSimEnabled.value = 0;
        uniforms.uWaterSimHasFlow.value = 0;
        impulseBuf.count = 0;
      } else {
        if (!gpuCompute && activeConfig.enabled && gpuSupported) {
          rebuildCompute(activeConfig);
        } else if (gpuCompute && heightVar && fieldVar) {
          uniforms.uWaterSimHeight.value = gpuCompute.getCurrentRenderTarget(heightVar).texture;
          uniforms.uWaterSimField.value = gpuCompute.getCurrentRenderTarget(fieldVar).texture;
          uniforms.uWaterSimEnabled.value = 1;
          uniforms.uWaterSimHasFlow.value = hasStreamFlow ? 1 : 0;
        }
      }
    },
    isEnabled: () => userEnabled && gpuCompute !== null,
    reset: () => {
      initialized = false;
      accumulator = 0;
      impulseBuf.count = 0;
      lastImpulseCount = 0;
    },
    step: (focusX: number, focusZ: number, dt: number) => {
      substepsLastFrame = 0;
      if (!gpuCompute || !heightVar || !fieldVar || !userEnabled) {
        impulseBuf.count = 0;
        return;
      }
      if (!Number.isFinite(dt) || dt <= 0) return;

      if (activeConfig.halfRate && (frameParity++ & 1) === 1 && initialized) {
        return;
      }

      const clampedDt = Math.min(dt, WATER_SIM_FIXED_DT * activeConfig.maxSubsteps);
      accumulator = Math.min(accumulator + clampedDt, WATER_SIM_FIXED_DT * activeConfig.maxSubsteps);

      let substeps = 0;
      while (accumulator >= WATER_SIM_FIXED_DT - 1e-6 && substeps < activeConfig.maxSubsteps) {
        accumulator -= WATER_SIM_FIXED_DT;
        substeps++;
      }
      // Guarantee initial scroll/reset pass runs on first frame even for small dt
      if (substeps === 0 && !initialized) {
        substeps = 1;
      }
      if (substeps === 0) return;

      const scroll = computeSimScrollStep(
        originX,
        originZ,
        focusX,
        focusZ,
        activeConfig.span,
        activeConfig.resolution,
        initialized
      );
      originX = scroll.nextOriginX;
      originZ = scroll.nextOriginZ;
      initialized = true;

      uniforms.uWaterSimOrigin.value.set(originX, originZ);
      uniforms.uWaterSimSpan.value = activeConfig.span;

      const invRes = 1 / activeConfig.resolution;
      syncObstacleUniforms(focusX, focusZ);
      lastImpulseCount = impulseBuf.count;
      syncImpulseUniforms();

      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      const prevXr = renderer.xr.enabled;
      renderer.xr.enabled = false;

      for (let s = 0; s < substeps; s++) {
        const isFirst = s === 0;
        const shiftX = isFirst ? scroll.shiftTexelsX * invRes : 0;
        const shiftZ = isFirst ? scroll.shiftTexelsZ * invRes : 0;
        const resetFlag = isFirst && scroll.resetAll ? 1 : 0;

        fieldVar.material.uniforms.uOrigin.value.set(originX, originZ);
        fieldVar.material.uniforms.uShiftUv.value.set(shiftX, shiftZ);
        fieldVar.material.uniforms.uResetAll.value = resetFlag;
        fieldVar.material.uniforms.uHasBaseFlow.value = hasStreamFlow ? 1 : 0;
        fieldVar.material.uniforms.uBaseFlowTex.value = baseFlowTex;

        heightVar.material.uniforms.uOrigin.value.set(originX, originZ);
        heightVar.material.uniforms.uShiftUv.value.set(shiftX, shiftZ);
        heightVar.material.uniforms.uResetAll.value = resetFlag;
        heightVar.material.uniforms.uHasBaseFlow.value = hasStreamFlow ? 1 : 0;

        // Only apply queued impulses on the first substep so they aren't double-counted
        if (!isFirst && impulseBuf.count > 0) {
          fieldVar.material.uniforms.uImpulseCount.value = 0;
          heightVar.material.uniforms.uImpulseCount.value = 0;
        }

        gpuCompute.compute();
      }

      impulseBuf.count = 0;
      substepsLastFrame = substeps;

      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;
      renderer.xr.enabled = prevXr;

      uniforms.uWaterSimHeight.value = gpuCompute.getCurrentRenderTarget(heightVar).texture;
      uniforms.uWaterSimField.value = gpuCompute.getCurrentRenderTarget(fieldVar).texture;
      uniforms.uWaterSimEnabled.value = 1;
      uniforms.uWaterSimHasFlow.value = hasStreamFlow ? 1 : 0;
    },
    getStatus: (): WaterSimStatus => ({
      enabled: userEnabled && gpuCompute !== null,
      gpuSupported,
      resolution: activeConfig.resolution,
      span: activeConfig.span,
      cellSize: activeConfig.cellSize,
      originX,
      originZ,
      activeImpulses: lastImpulseCount,
      activeObstacles: lastObstacleCount,
      hasStreamFlow,
      substepsLastFrame,
    }),
    dispose: () => {
      disposeCompute();
      neutralTex.dispose();
    },
  };
}
