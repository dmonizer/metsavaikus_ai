import assert from 'node:assert/strict';
import test from 'node:test';
import { getActiveBlueprint, setActiveWorldSeed } from './terrainMath';
import {
  buildSmoothBogDepthTexture,
  buildSmoothLakeDepthTexture,
  buildSmoothWaterDepthTexture,
  decodeSmoothDepthByte,
} from './waterDepthTexture';
import {
  computeLakeOpticalProfile,
  STANDING_WATER_PRESETS,
} from './standingWaterShader';

test('buildSmoothWaterDepthTexture produces finite smooth contours and preserves bog/lake depth', () => {
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();

  // Bog pool depth bake
  const bogTex = buildSmoothBogDepthTexture(bp.bogCenterX, bp.bogCenterZ, 60, 64);
  try {
    const data = bogTex.image.data as Uint8Array;
    assert.equal(data.length, 64 * 64 * 4);
    let minD = Infinity;
    let maxD = -Infinity;
    for (let i = 0; i < data.length; i += 4) {
      const safeD = decodeSmoothDepthByte(data[i]);
      const bodyD = decodeSmoothDepthByte(data[i + 1]);
      assert.ok(Number.isFinite(safeD) && Number.isFinite(bodyD));
      if (safeD < minD) minD = safeD;
      if (safeD > maxD) maxD = safeD;
    }
    assert.ok(maxD > minD, 'Bog depth map should vary between basin and banks');
  } finally {
    bogTex.dispose();
  }

  // Freshwater lake depth bake with stream-mouth continuity
  assert.ok(bp.lakes.length > 0, 'Seed 2026 should have freshwater lakes');
  const lake = bp.lakes[0];
  const { texture: lakeTex, size } = buildSmoothLakeDepthTexture(lake, false);
  try {
    const data = lakeTex.image.data as Uint8Array;
    assert.equal(data.length, size * size * 4);
    // Center of lake must be submerged (> 0.2 m)
    const centerIdx = (Math.floor(size / 2) * size + Math.floor(size / 2)) * 4;
    const centerDepth = decodeSmoothDepthByte(data[centerIdx]);
    assert.ok(centerDepth > 0.2, `Expected submerged lake center > 0.2m, got ${centerDepth}`);
    // Outer corner must taper cleanly below 0 (dry land)
    const cornerDepth = decodeSmoothDepthByte(data[0]);
    assert.ok(cornerDepth < -0.2, `Expected dry corner < -0.2m, got ${cornerDepth}`);
  } finally {
    lakeTex.dispose();
  }
});

test('trailPuddle preset strictly disables wind waves and swash while keeping organic edges', () => {
  const puddle = STANDING_WATER_PRESETS.trailPuddle;
  assert.equal(puddle.windWaveScale, 0);
  assert.equal(puddle.swashScale, 0);
  assert.ok(puddle.organicEdgeAmp > 0.01);
  assert.ok(puddle.rainRippleScale >= 1.0);
  assert.ok(puddle.simNormalScale >= 1.0);

  // Synthetic circular depression bakes cleanly with curved radial falloff
  const tex = buildSmoothWaterDepthTexture({
    centerX: 0,
    centerZ: 0,
    radius: 3.0,
    size: 32,
    rimFadeMargin: 0.6,
    rimOuterMargin: 0.1,
    sampleDepth: (wx, wz) => 0.18 - Math.hypot(wx, wz) * 0.12,
  });
  try {
    const data = tex.image.data as Uint8Array;
    const mid = (16 * 32 + 16) * 4;
    const edge = (16 * 32 + 31) * 4;
    assert.ok(decodeSmoothDepthByte(data[mid]) > 0.05);
    assert.ok(decodeSmoothDepthByte(data[edge]) < -0.05);
  } finally {
    tex.dispose();
  }
});

test('computeLakeOpticalProfile varies water clarity per lake deterministically from murky to clear', () => {
  const syntheticLakes = [
    { id: 'lake_0', x: -180, z: 120 },
    { id: 'lake_1', x: 240, z: -90 },
    { id: 'lake_2', x: 95, z: 310 },
    { id: 'lake_3', x: -290, z: -210 },
  ];
  const profiles = syntheticLakes.map((lk, idx) =>
    computeLakeOpticalProfile(lk, idx, syntheticLakes.length)
  );
  const repeat = computeLakeOpticalProfile(syntheticLakes[0], 0, syntheticLakes.length);
  assert.deepEqual(repeat, profiles[0]);

  const visibilities = profiles.map((p) => p.visibilityDepthM);
  const minVis = Math.min(...visibilities);
  const maxVis = Math.max(...visibilities);
  assert.ok(minVis >= 0.45 && minVis <= 1.0, `expected at least one murky lake (0.5-1m), got min=${minVis}`);
  assert.ok(maxVis >= 1.8 && maxVis <= 2.5, `expected at least one clear lake (~2m+), got max=${maxVis}`);

  const murkiest = profiles.reduce((a, b) => (a.visibilityDepthM < b.visibilityDepthM ? a : b));
  const clearest = profiles.reduce((a, b) => (a.visibilityDepthM > b.visibilityDepthM ? a : b));
  assert.ok(murkiest.overrides.minShallowAlpha > clearest.overrides.minShallowAlpha);
  assert.ok(murkiest.overrides.maxBodyAlpha > clearest.overrides.maxBodyAlpha);
  assert.ok(clearest.overrides.deepColor[2] > murkiest.overrides.deepColor[2]);
});
