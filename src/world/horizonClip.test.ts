import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeHorizonFadeRange,
  createHorizonFadeUniforms,
  syncHorizonFadeUniforms,
} from './horizonClip';

test('computeHorizonFadeRange stays strictly inside TerrainChunkManager fadeEnd across all tiers', () => {
  for (const dist of [72, 118, 168, 225, 248, 300]) {
    const clamped = Math.max(72, Math.min(264, dist));
    const terrainFadeEnd = Math.min(clamped, 238) - 2;
    const { fadeStart, fadeEnd } = computeHorizonFadeRange(dist);
    assert.ok(fadeStart >= 40 && fadeStart < fadeEnd, `Invalid band for dist=${dist}: [${fadeStart}, ${fadeEnd}]`);
    assert.ok(
      fadeEnd < terrainFadeEnd,
      `Expected horizon clip end (${fadeEnd}) strictly inside terrain fadeEnd (${terrainFadeEnd}) for dist=${dist}`
    );
  }
});

test('syncHorizonFadeUniforms updates shared uniform values cleanly', () => {
  const u = createHorizonFadeUniforms(225);
  syncHorizonFadeUniforms(u, 118);
  assert.equal(u.uHorizonFadeEnd.value, 114);
  assert.equal(u.uHorizonFadeStart.value, 80);
});
