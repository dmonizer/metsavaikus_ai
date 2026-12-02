import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  computeLakeOpticalProfile,
  createStandingWaterMaterial,
  STANDING_WATER_PRESETS,
  type StandingWaterPresetId,
} from './standingWaterShader';
import {
  computeLakeOpticalProfile as LEAF_COMPUTE_OPTICAL_PROFILE,
  STANDING_WATER_PRESETS as LEAF_PRESETS,
} from './standingWaterShader/opticalProfiles';
import {
  STANDING_WATER_FRAGMENT,
  STANDING_WATER_VERTEX,
} from './standingWaterShader/shaderSources';
import { shelterShader } from './shelterGeometry';
import { DEPTH_ENCODE_MIN, DEPTH_ENCODE_RANGE } from './waterDepthTexture';

const PRESET_IDS: StandingWaterPresetId[] = ['bogPool', 'freshwaterLake', 'trailPuddle'];

function declaredUniformNames(source: string): Set<string> {
  const names = new Set<string>();
  const pattern = /^\s*uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w+\s+(\w+)\s*;/gm;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) names.add(match[1]);
  return names;
}

function makeMaterial(preset: StandingWaterPresetId): THREE.ShaderMaterial {
  const texture = new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType);
  const bundle = createStandingWaterMaterial({
    preset,
    waterY: 0.35,
    centerX: 4,
    centerZ: -9,
    radius: 48,
    depthTexture: texture,
    reflectionTexture: texture,
  });
  bundle.dispose();
  texture.dispose();
  return bundle.material;
}

test('standing water shader sources declare exactly the material uniforms', () => {
  const declared = new Set([
    ...declaredUniformNames(STANDING_WATER_VERTEX),
    ...declaredUniformNames(STANDING_WATER_FRAGMENT),
  ]);
  assert.ok(declared.size > 0);
  for (const preset of PRESET_IDS) {
    const exposed = new Set(Object.keys(makeMaterial(preset).uniforms));
    const missing = [...declared].filter((name) => !exposed.has(name));
    const unused = [...exposed].filter((name) => !declared.has(name));
    assert.deepEqual(missing, [], `${preset} uniforms missing from material: ${missing.join(', ')}`);
    assert.deepEqual(unused, [], `${preset} material uniforms not declared in GLSL: ${unused.join(', ')}`);
  }
});

test('standing water shader sources keep shared varyings, shelter and depth encodings', () => {
  assert.match(STANDING_WATER_VERTEX, /varying vec3 vWorldPos;/);
  assert.match(STANDING_WATER_VERTEX, /varying vec4 vReflClip;/);
  assert.match(STANDING_WATER_FRAGMENT, /varying vec3 vWorldPos;/);
  assert.match(STANDING_WATER_FRAGMENT, /varying vec4 vReflClip;/);
  assert.equal(STANDING_WATER_FRAGMENT.includes(shelterShader), true);
  assert.equal(
    STANDING_WATER_FRAGMENT.includes(DEPTH_ENCODE_RANGE.toFixed(3)),
    true
  );
  assert.equal(
    STANDING_WATER_FRAGMENT.includes(`(${DEPTH_ENCODE_MIN.toFixed(3)})`),
    true
  );
  assert.match(STANDING_WATER_FRAGMENT, /#include <tonemapping_fragment>/);
  assert.match(STANDING_WATER_FRAGMENT, /#include <colorspace_fragment>/);
  assert.match(STANDING_WATER_VERTEX, /gl_Position = projectionMatrix \* viewMatrix \* wp;/);
});

test('standing water presets stay keyed by preset id and keep puddle displacement disabled', () => {
  for (const preset of PRESET_IDS) {
    assert.equal(STANDING_WATER_PRESETS[preset].id, preset);
    assert.equal(LEAF_PRESETS[preset], STANDING_WATER_PRESETS[preset]);
  }
  assert.deepEqual(Object.keys(STANDING_WATER_PRESETS), PRESET_IDS);
  assert.equal(STANDING_WATER_PRESETS.trailPuddle.windWaveScale, 0);
  assert.equal(STANDING_WATER_PRESETS.trailPuddle.swashScale, 0);
  assert.equal(STANDING_WATER_PRESETS.trailPuddle.depthWrite, false);
  assert.equal(STANDING_WATER_PRESETS.bogPool.depthWrite, true);
});

test('computeLakeOpticalProfile stays deterministic through the facade re-export', () => {
  const lake = { id: 'jarv', x: 12.5, z: -40 };
  assert.equal(computeLakeOpticalProfile, LEAF_COMPUTE_OPTICAL_PROFILE);
  const profile = computeLakeOpticalProfile(lake, 1, 3);
  assert.ok(profile.clarity >= 0 && profile.clarity <= 1);
  assert.ok(profile.overrides.visibilityDepthM > 0);
  assert.deepEqual(computeLakeOpticalProfile(lake, 1, 3), profile);
});
