import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { WaterDisturbanceEvent } from './waterInteraction';
import {
  computeSplashBurstParams,
  computeSplashTint,
  createRadialSoftTexture,
  createWaterSplashVfx,
  resolveSplashBudgetScale,
} from './waterSplashVfx';

test('resolveSplashBudgetScale scales monotonically and disables on software GL or tier 0', () => {
  assert.equal(resolveSplashBudgetScale(4, true), 0);
  assert.equal(resolveSplashBudgetScale(0, false), 0);
  const t1 = resolveSplashBudgetScale(1, false);
  const t2 = resolveSplashBudgetScale(2, false);
  const t3 = resolveSplashBudgetScale(3, false);
  const t4 = resolveSplashBudgetScale(4, false);
  assert.ok(t1 > 0 && t1 < t2 && t2 < t3 && t3 < t4);
});

test('computeSplashBurstParams scales droplet count and speed by kind, energy, and budget', () => {
  const baseEvent: WaterDisturbanceEvent = {
    kind: 'prop_impact',
    x: 0,
    y: 0,
    z: 0,
    radius: 0.25,
    energy: 0.2,
    waterKind: 'lake',
    vx: 0,
    vz: 0,
  };
  const gentle = computeSplashBurstParams(baseEvent, 1.0);
  const heavy = computeSplashBurstParams({ ...baseEvent, energy: 0.95 }, 1.0);
  const lowBudget = computeSplashBurstParams({ ...baseEvent, energy: 0.95 }, 0.4);
  const disabled = computeSplashBurstParams({ ...baseEvent, energy: 0.95 }, 0);

  assert.ok(heavy.dropletCount > gentle.dropletCount);
  assert.ok(heavy.speedMax > gentle.speedMax);
  assert.ok(lowBudget.dropletCount < heavy.dropletCount);
  assert.equal(disabled.dropletCount, 0);
  assert.equal(disabled.mistCount, 0);

  const drip = computeSplashBurstParams({ ...baseEvent, kind: 'storm_drip', energy: 0.3 }, 1.0);
  assert.ok(drip.dropletCount > 0 && drip.dropletCount <= 4);
  assert.equal(drip.mistCount, 0);
});

test('computeSplashTint keeps night splashes naturally dark and distinguishes bog water', () => {
  const dayLake = computeSplashTint(
    {
      skyColor: { r: 0.78, g: 0.86, b: 0.95 },
      sunColor: { r: 1.0, g: 0.97, b: 0.9 },
      dayFactor: 1.0,
    },
    'lake'
  );
  const nightLake = computeSplashTint(
    {
      skyColor: { r: 0.08, g: 0.11, b: 0.18 },
      sunColor: { r: 0.15, g: 0.18, b: 0.25 },
      dayFactor: 0.0,
    },
    'lake'
  );
  const dayBog = computeSplashTint(
    {
      skyColor: { r: 0.78, g: 0.86, b: 0.95 },
      sunColor: { r: 1.0, g: 0.97, b: 0.9 },
      dayFactor: 1.0,
    },
    'bog'
  );

  assert.ok(dayLake.r > nightLake.r * 2.5);
  assert.ok(nightLake.r <= 0.25 && nightLake.g <= 0.25 && nightLake.b <= 0.25);
  assert.ok(dayBog.b < dayLake.b);
});

test('WaterSplashVfxSystem emits particles, steps without errors, and disposes cleanly in Node', () => {
  const tex = createRadialSoftTexture(16, 2.0);
  assert.equal(tex.image.width, 16);
  tex.dispose();

  const scene = new THREE.Scene();
  const vfx = createWaterSplashVfx({
    initialTier: 3,
    isSoftwareGl: false,
    cascadePoints: [{ x: 1, y: 0.2, z: -2, slope: 0.08 }],
  });
  scene.add(vfx.group);

  const emitted = vfx.emitSplash({
    kind: 'prop_impact',
    x: 0,
    y: 0.1,
    z: -2,
    radius: 0.22,
    energy: 0.8,
    waterKind: 'lake',
    vx: 0,
    vz: 0,
  });
  assert.equal(emitted, true);

  vfx.update(0.016, 0, 0);
  assert.ok(vfx.activeParticleCount > 0, `expected active particles, got ${vfx.activeParticleCount}`);

  for (let i = 0; i < 80; i++) {
    vfx.update(0.05, 50, 50);
  }
  assert.equal(vfx.activeParticleCount, 0);

  vfx.dispose();
  vfx.dispose();
  assert.equal(vfx.group.parent, null);
});

test('WaterSplashVfxSystem spawns ambient rain splashes only over unsheltered open water during rain', () => {
  const scene = new THREE.Scene();
  const vfx = createWaterSplashVfx({
    initialTier: 3,
    isSoftwareGl: false,
    cascadePoints: [],
  });
  scene.add(vfx.group);
  try {
    for (let i = 0; i < 10; i++) {
      vfx.stepRainSplashes(
        0.05,
        0,
        0,
        0.95,
        () => ({ hasWater: true, waterY: 0, depth: 0.6, kind: 'lake' }),
        () => true
      );
    }
    vfx.update(0.016, 0, 0);
    assert.equal(vfx.activeParticleCount, 0);

    for (let i = 0; i < 10; i++) {
      vfx.stepRainSplashes(
        0.05,
        0,
        0,
        0.95,
        () => ({ hasWater: true, waterY: 0, depth: 0.6, kind: 'lake' }),
        () => false
      );
    }
    vfx.update(0.016, 0, 0);
    assert.ok(vfx.activeParticleCount > 0, `expected rain splashes over open water, got ${vfx.activeParticleCount}`);
  } finally {
    vfx.dispose();
  }
});
