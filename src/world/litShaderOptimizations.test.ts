import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  FAST_LIGHTS_BEGIN_CHUNK,
  FAST_SHADOWMAP_PARS_CHUNK,
  patchZeroIntensityShadowSkip,
} from './vegetation/litShaderOptimizations';

test('FAST_LIGHTS_BEGIN_CHUNK guards point, spot, and directional shadow paths', () => {
  assert.notEqual(FAST_LIGHTS_BEGIN_CHUNK, THREE.ShaderChunk.lights_fragment_begin);
  assert.match(FAST_LIGHTS_BEGIN_CHUNK, /any\(\s*greaterThan\(\s*pointLight\.color,\s*vec3\(\s*0\.0\s*\)\s*\)\s*\)/);
  assert.match(FAST_LIGHTS_BEGIN_CHUNK, /dot\(\s*plVec,\s*plVec\s*\)\s*<\s*pointLight\.distance\s*\*\s*pointLight\.distance/);
  assert.match(FAST_LIGHTS_BEGIN_CHUNK, /any\(\s*greaterThan\(\s*spotLight\.color,\s*vec3\(\s*0\.0\s*\)\s*\)\s*\)/);
  assert.match(FAST_LIGHTS_BEGIN_CHUNK, /directionalLightShadow\.shadowIntensity\s*>\s*0\.001/);
  assert.match(FAST_LIGHTS_BEGIN_CHUNK, /dot\(\s*geometryNormal,\s*directLight\.direction\s*\)\s*>\s*0\.0/);
});

test('FAST_SHADOWMAP_PARS_CHUNK replaces 5x vogelDiskSample with pre-rotated mat2 offsets', () => {
  assert.notEqual(FAST_SHADOWMAP_PARS_CHUNK, THREE.ShaderChunk.shadowmap_pars_fragment);
  assert.match(FAST_SHADOWMAP_PARS_CHUNK, /mat2 vRot = mat2\( vc, vs, -vs, vc \)/);
  assert.doesNotMatch(FAST_SHADOWMAP_PARS_CHUNK, /vogelDiskSample\( 0, 5, phi \)/);
});

test('patchZeroIntensityShadowSkip injects optional outdoor diffuse fill', () => {
  const envScale = { value: 0.44 };
  const shader = {
    uniforms: {} as Record<string, { value: unknown }>,
    fragmentShader: '#include <shadowmap_pars_fragment>\n#include <lights_fragment_begin>',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  patchZeroIntensityShadowSkip(shader, 0.34, envScale);
  assert.equal(shader.uniforms.uEnvScale, envScale);
  assert.match(shader.fragmentShader, /uniform float uEnvScale;/);
  assert.match(shader.fragmentShader, /viewMatrix\[ 1 \]\.xyz/);
  assert.match(shader.fragmentShader, /uEnvScale \* 0\.340;/);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= envFresnel \* envSpec;/);
});
