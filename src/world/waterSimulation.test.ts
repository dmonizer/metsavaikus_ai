import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import * as THREE from 'three';
import {
  MAX_DYNAMIC_OBSTACLES,
  MAX_IMPULSES_PER_STEP,
  WATER_SIM_FIXED_DT,
  appendImpulseToBuffer,
  createPackedImpulseBuffer,
  createPackedObstacleBuffer,
  type WaterObstacle,
} from './waterSimulationMath';
import {
  writeImpulseUniformVectors,
  writeObstacleUniformVectors,
} from './waterSimulation/passUniformVectors';
import {
  WATER_SIM_FIELD_SHADER,
  WATER_SIM_HEIGHT_SHADER,
} from './waterSimulation/shaderSources';
import {
  DEFAULT_WATER_SIM_SPAN,
  WATER_SIM_HEIGHT_DAMPING,
  createFieldPassUniforms,
  createHeightPassUniforms,
  createNeutralWaterSimTexture,
  createWaterSimSharedUniforms,
  type WaterSimPassUniformArrays,
} from './waterSimulation/uniformSetup';

const FIELD_SHADER_SHA256 = '1887ab3d351bf3f8071c05b095c1c58082ff9259fa2eb667ed8bc473c1bb6d53';
const HEIGHT_SHADER_SHA256 = '7b6e36ef17533a897c1484db85b217a3f11a25aa0ab35fb81dc8fbaa3f26c36b';

const SHARED_UNIFORM_ORDER = [
  'uWaterSimHeight',
  'uWaterSimField',
  'uWaterSimOrigin',
  'uWaterSimSpan',
  'uWaterSimEnabled',
  'uWaterSimHasFlow',
];

const FIELD_UNIFORM_ORDER = [
  'uOrigin',
  'uSpan',
  'uShiftUv',
  'uResetAll',
  'uDt',
  'uHasBaseFlow',
  'uBaseFlowTex',
  'uImpulseCount',
  'uImpulses',
  'uImpulseExtra',
  'uObstacleCount',
  'uObstacles',
  'uObstacleVel',
];

const HEIGHT_UNIFORM_ORDER = [
  'uOrigin',
  'uSpan',
  'uCellSize',
  'uShiftUv',
  'uResetAll',
  'uDt',
  'uWaveSpeed',
  'uDamping',
  'uHasBaseFlow',
  'uImpulseCount',
  'uImpulses',
  'uObstacleCount',
  'uObstacles',
  'uObstacleVel',
];

function sha256(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function declaredUniforms(source: string): { name: string; type: string; size: string }[] {
  const declarations: { name: string; type: string; size: string }[] = [];
  const pattern = /^\s*uniform\s+\w+\s+(\w+)\s*(?:\[(\d+)\])?\s*;/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const [declaration, , arraySize] = match;
    declarations.push({
      name: match[1],
      type: declaration.trim().split(/\s+/)[1],
      size: arraySize ?? '',
    });
  }
  return declarations;
}

function makePassVectors(): WaterSimPassUniformArrays {
  return {
    impulses: Array.from({ length: MAX_IMPULSES_PER_STEP }, () => new THREE.Vector4()),
    impulseExtra: Array.from({ length: MAX_IMPULSES_PER_STEP }, () => new THREE.Vector4()),
    obstacles: Array.from({ length: MAX_DYNAMIC_OBSTACLES }, () => new THREE.Vector4()),
    obstacleVelocities: Array.from({ length: MAX_DYNAMIC_OBSTACLES }, () => new THREE.Vector4()),
  };
}

test('field and height shader sources keep their frozen GLSL text', () => {
  assert.equal(WATER_SIM_FIELD_SHADER.length, 4400);
  assert.equal(WATER_SIM_HEIGHT_SHADER.length, 4308);
  assert.equal(sha256(WATER_SIM_FIELD_SHADER), FIELD_SHADER_SHA256);
  assert.equal(sha256(WATER_SIM_HEIGHT_SHADER), HEIGHT_SHADER_SHA256);
});

test('shader uniform declarations match the pass uniform objects in order', () => {
  const fieldVectors = makePassVectors();
  const heightVectors = makePassVectors();
  const neutral = createNeutralWaterSimTexture();
  const fieldUniforms = createFieldPassUniforms({
    span: DEFAULT_WATER_SIM_SPAN,
    baseFlowTexture: neutral,
    vectors: fieldVectors,
  });
  const heightUniforms = createHeightPassUniforms({
    span: DEFAULT_WATER_SIM_SPAN,
    cellSize: 0.125,
    waveSpeed: 1.65,
    vectors: heightVectors,
  });

  const fieldDeclared = declaredUniforms(WATER_SIM_FIELD_SHADER);
  const heightDeclared = declaredUniforms(WATER_SIM_HEIGHT_SHADER);

  assert.deepEqual(
    fieldDeclared.map((uniform) => uniform.name),
    Object.keys(fieldUniforms)
  );
  assert.deepEqual(
    heightDeclared.map((uniform) => uniform.name),
    Object.keys(heightUniforms)
  );
  assert.deepEqual(fieldDeclared, [
    { name: 'uOrigin', type: 'vec2', size: '' },
    { name: 'uSpan', type: 'float', size: '' },
    { name: 'uShiftUv', type: 'vec2', size: '' },
    { name: 'uResetAll', type: 'float', size: '' },
    { name: 'uDt', type: 'float', size: '' },
    { name: 'uHasBaseFlow', type: 'float', size: '' },
    { name: 'uBaseFlowTex', type: 'sampler2D', size: '' },
    { name: 'uImpulseCount', type: 'int', size: '' },
    { name: 'uImpulses', type: 'vec4', size: String(MAX_IMPULSES_PER_STEP) },
    { name: 'uImpulseExtra', type: 'vec4', size: String(MAX_IMPULSES_PER_STEP) },
    { name: 'uObstacleCount', type: 'int', size: '' },
    { name: 'uObstacles', type: 'vec4', size: String(MAX_DYNAMIC_OBSTACLES) },
    { name: 'uObstacleVel', type: 'vec4', size: String(MAX_DYNAMIC_OBSTACLES) },
  ]);
  assert.deepEqual(heightDeclared, [
    { name: 'uOrigin', type: 'vec2', size: '' },
    { name: 'uSpan', type: 'float', size: '' },
    { name: 'uCellSize', type: 'float', size: '' },
    { name: 'uShiftUv', type: 'vec2', size: '' },
    { name: 'uResetAll', type: 'float', size: '' },
    { name: 'uDt', type: 'float', size: '' },
    { name: 'uWaveSpeed', type: 'float', size: '' },
    { name: 'uDamping', type: 'float', size: '' },
    { name: 'uHasBaseFlow', type: 'float', size: '' },
    { name: 'uImpulseCount', type: 'int', size: '' },
    { name: 'uImpulses', type: 'vec4', size: String(MAX_IMPULSES_PER_STEP) },
    { name: 'uObstacleCount', type: 'int', size: '' },
    { name: 'uObstacles', type: 'vec4', size: String(MAX_DYNAMIC_OBSTACLES) },
    { name: 'uObstacleVel', type: 'vec4', size: String(MAX_DYNAMIC_OBSTACLES) },
  ]);
});

test('neutral texture keeps its 1x1 rgba8 defaults', () => {
  const texture = createNeutralWaterSimTexture();
  assert.equal(texture.isDataTexture, true);
  assert.equal(texture.image.width, 1);
  assert.equal(texture.image.height, 1);
  assert.deepEqual(Array.from(texture.image.data as Uint8Array), [0, 0, 0, 0]);
  assert.equal(texture.format, THREE.RGBAFormat);
  assert.equal(texture.type, THREE.UnsignedByteType);
  assert.equal(texture.minFilter, THREE.LinearFilter);
  assert.equal(texture.magFilter, THREE.LinearFilter);
  assert.equal(texture.wrapS, THREE.ClampToEdgeWrapping);
  assert.equal(texture.wrapT, THREE.ClampToEdgeWrapping);
  texture.dispose();
});

test('shared uniforms keep their names, order and initial values', () => {
  const neutral = createNeutralWaterSimTexture();
  const uniforms = createWaterSimSharedUniforms(neutral);

  assert.deepEqual(Object.keys(uniforms), SHARED_UNIFORM_ORDER);
  assert.equal(uniforms.uWaterSimHeight.value, neutral);
  assert.equal(uniforms.uWaterSimField.value, neutral);
  assert.deepEqual(uniforms.uWaterSimOrigin.value.toArray(), [0, 0]);
  assert.equal(uniforms.uWaterSimSpan.value, DEFAULT_WATER_SIM_SPAN);
  assert.equal(uniforms.uWaterSimSpan.value, 16);
  assert.equal(uniforms.uWaterSimEnabled.value, 0);
  assert.equal(uniforms.uWaterSimHasFlow.value, 0);
  neutral.dispose();
});

test('field pass uniforms keep their names, order and initial values', () => {
  const neutral = createNeutralWaterSimTexture();
  const vectors = makePassVectors();
  const uniforms = createFieldPassUniforms({ span: 8, baseFlowTexture: neutral, vectors });

  assert.deepEqual(Object.keys(uniforms), FIELD_UNIFORM_ORDER);
  assert.deepEqual(uniforms.uOrigin.value.toArray(), [0, 0]);
  assert.equal(uniforms.uSpan.value, 8);
  assert.deepEqual(uniforms.uShiftUv.value.toArray(), [0, 0]);
  assert.equal(uniforms.uResetAll.value, 1);
  assert.equal(uniforms.uDt.value, WATER_SIM_FIXED_DT);
  assert.equal(uniforms.uHasBaseFlow.value, 0);
  assert.equal(uniforms.uBaseFlowTex.value, neutral);
  assert.equal(uniforms.uImpulseCount.value, 0);
  assert.equal(uniforms.uImpulses.value, vectors.impulses);
  assert.equal(uniforms.uImpulseExtra.value, vectors.impulseExtra);
  assert.equal(uniforms.uObstacleCount.value, 0);
  assert.equal(uniforms.uObstacles.value, vectors.obstacles);
  assert.equal(uniforms.uObstacleVel.value, vectors.obstacleVelocities);
  neutral.dispose();
});

test('height pass uniforms keep their names, order and initial values', () => {
  const vectors = makePassVectors();
  const uniforms = createHeightPassUniforms({
    span: 16,
    cellSize: 0.125,
    waveSpeed: 1.65,
    vectors,
  });

  assert.deepEqual(Object.keys(uniforms), HEIGHT_UNIFORM_ORDER);
  assert.deepEqual(uniforms.uOrigin.value.toArray(), [0, 0]);
  assert.equal(uniforms.uSpan.value, 16);
  assert.equal(uniforms.uCellSize.value, 0.125);
  assert.deepEqual(uniforms.uShiftUv.value.toArray(), [0, 0]);
  assert.equal(uniforms.uResetAll.value, 1);
  assert.equal(uniforms.uDt.value, WATER_SIM_FIXED_DT);
  assert.equal(uniforms.uWaveSpeed.value, 1.65);
  assert.equal(uniforms.uDamping.value, WATER_SIM_HEIGHT_DAMPING);
  assert.equal(uniforms.uDamping.value, 0.34);
  assert.equal(uniforms.uHasBaseFlow.value, 0);
  assert.equal(uniforms.uImpulseCount.value, 0);
  assert.equal(uniforms.uImpulses.value, vectors.impulses);
  assert.equal(uniforms.uObstacleCount.value, 0);
  assert.equal(uniforms.uObstacles.value, vectors.obstacles);
  assert.equal(uniforms.uObstacleVel.value, vectors.obstacleVelocities);
});

test('impulse uniform vectors mirror the packed impulse pool', () => {
  const packed = createPackedImpulseBuffer();
  const vectors = makePassVectors();
  appendImpulseToBuffer(packed, { x: 1.5, z: -2, radius: 0.5, strength: -0.75, foam: 0.6 }, 0.125);
  appendImpulseToBuffer(packed, { x: -0.25, z: 3, radius: 0.9, strength: 1.2 }, 0.125);

  writeImpulseUniformVectors(packed, vectors);

  assert.equal(packed.count, 2);
  assert.deepEqual(vectors.impulses[0].toArray(), [1.5, -2, 0.5, -0.75]);
  assert.deepEqual(vectors.impulseExtra[0].toArray(), [Math.fround(0.6), 0, 0, 0]);
  assert.deepEqual(vectors.impulses[1].toArray(), [
    -0.25,
    3,
    Math.fround(0.9),
    Math.fround(1.2),
  ]);
  assert.deepEqual(vectors.impulseExtra[1].toArray(), [0, 0, 0, 0]);
  assert.deepEqual(vectors.impulses[2].toArray(), [0, 0, 0, 1]);

  const empty = createPackedImpulseBuffer();
  writeImpulseUniformVectors(empty, vectors);
  assert.deepEqual(vectors.impulses[0].toArray(), [1.5, -2, 0.5, -0.75]);
});

test('obstacle uniform vectors pack nearest obstacles first', () => {
  const packed = createPackedObstacleBuffer();
  const vectors = makePassVectors();
  const scratch = new Float32Array(MAX_DYNAMIC_OBSTACLES);
  const obstacles: WaterObstacle[] = [
    { x: 6, z: 0, radius: 0.4 },
    { x: 1, z: 0, radius: 0.6, vx: 0.3, vz: -0.2, submerged: 0.5 },
    { x: 40, z: 0, radius: 0.5 },
  ];

  const count = writeObstacleUniformVectors(packed, obstacles, vectors, 0, 0, 8, scratch);

  assert.equal(count, 2);
  assert.deepEqual(vectors.obstacles[0].toArray(), [1, 0, Math.fround(0.6), 0.5]);
  assert.deepEqual(vectors.obstacleVelocities[0].toArray(), [
    Math.fround(0.3),
    Math.fround(-0.2),
    0,
    0,
  ]);
  assert.deepEqual(vectors.obstacles[1].toArray(), [6, 0, Math.fround(0.4), 1]);
  assert.deepEqual(vectors.obstacleVelocities[1].toArray(), [0, 0, 0, 0]);

  const none = writeObstacleUniformVectors(packed, [], vectors, 0, 0, 8, scratch);
  assert.equal(none, 0);
  assert.equal(packed.count, 0);
});
