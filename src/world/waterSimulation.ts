import * as THREE from 'three';
import { GPUComputationRenderer, type Variable } from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import type { QualityTier } from '../game/qualityGovernor';
import {
  MAX_DYNAMIC_OBSTACLES,
  MAX_IMPULSES_PER_STEP,
  WATER_SIM_FIXED_DT,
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
import { WATER_SIM_FIELD_SHADER, WATER_SIM_HEIGHT_SHADER } from './waterSimulation/shaderSources';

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

    const fVar = compute.addVariable('tWaterField', WATER_SIM_FIELD_SHADER, initField);
    const hVar = compute.addVariable('tWaterHeight', WATER_SIM_HEIGHT_SHADER, initHeight);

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

    const { speed: cflSpeed } = clampWaveSpeedForCfl(1.65, config.cellSize, WATER_SIM_FIXED_DT);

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
      uDamping: { value: 0.34 },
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
