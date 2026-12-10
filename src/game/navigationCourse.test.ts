import assert from 'node:assert/strict';
import test from 'node:test';
import { setActiveWorldSeed, getWaterSurfaceAt } from '../world/terrainMath';
import { NAVIGATION_COURSE_PRESETS, normalizeCourseConfig } from './navigationCourseConfig';
import {
  advanceCourseToNextLeg,
  computeLegDebrief,
  computeTrueBearingDeg,
  createNavigationCourseState,
  formatWorldGridRef,
  punchCourseControl,
  recordCourseBreadcrumb,
} from './navigationCourse';
import { generateNavigationCourse } from './navigationCourseGenerator';

test('generateNavigationCourse deterministically places 5 dry valid legs across multiple seeds', () => {
  for (const seed of [2026, 4091, 17707, 51555]) {
    const bp = setActiveWorldSeed(seed);
    const legsA = generateNavigationCourse(bp);
    const legsB = generateNavigationCourse(bp);

    assert.equal(legsA.length, 6);
    assert.deepEqual(legsA, legsB);

    for (let i = 0; i < legsA.length; i++) {
      const leg = legsA[i];
      assert.equal(leg.index, i);
      const water = getWaterSurfaceAt(leg.targetX, leg.targetZ, bp);
      assert.equal(water.hasWater, false, `Seed ${seed} leg ${i + 1} target fell in water`);
      assert.ok(leg.distanceM >= 100 && leg.distanceM <= 300, `Leg ${i + 1} distance=${leg.distanceM}`);
      assert.ok(leg.targetGridRef.length >= 6);
      if (leg.decoy) {
        const decoyWater = getWaterSurfaceAt(leg.decoy.x, leg.decoy.z, bp);
        assert.equal(decoyWater.hasWater, false, `Seed ${seed} decoy ${leg.decoy.code} fell in water`);
        assert.ok(Math.hypot(leg.decoy.x - leg.targetX, leg.decoy.z - leg.targetZ) >= 34);
      }
    }
    assert.equal(legsA.length, 6);
    assert.equal(legsA[legsA.length - 1].unknownStart, true);
    assert.equal(legsA[legsA.length - 1].recommendedWeather, 'mist');
  }
});

test('generateNavigationCourse honors configurable presets and max leg distances', () => {
  const bp = setActiveWorldSeed(2026);
  for (const preset of NAVIGATION_COURSE_PRESETS) {
    const legs = generateNavigationCourse(bp, preset);
    assert.equal(legs.length, preset.pointCount);
    for (const leg of legs) {
      assert.ok(
        leg.distanceM <= preset.maxLegDistanceM + 1,
        `Preset ${preset.presetId} leg ${leg.index + 1} exceeded max distance: ${leg.distanceM} > ${preset.maxLegDistanceM}`
      );
      const water = getWaterSurfaceAt(leg.targetX, leg.targetZ, bp);
      assert.equal(water.hasWater, false);
    }
  }

  const customCfg = normalizeCourseConfig({ pointCount: 8, maxLegDistanceM: 120, includeResectionFinish: false });
  const customLegs = generateNavigationCourse(bp, customCfg);
  assert.equal(customLegs.length, 8);
  assert.equal(customLegs[customLegs.length - 1].unknownStart, false);
  for (const leg of customLegs) {
    assert.ok(leg.distanceM <= 121);
  }
});

test('computeTrueBearingDeg and formatWorldGridRef match map grid conventions', () => {
  assert.equal(Math.round(computeTrueBearingDeg(0, 0, 0, -100)), 0);
  assert.equal(Math.round(computeTrueBearingDeg(0, 0, 100, 0)), 90);
  assert.equal(Math.round(computeTrueBearingDeg(0, 0, 0, 100)), 180);
  assert.equal(Math.round(computeTrueBearingDeg(0, 0, -100, 0)), 270);

  assert.equal(formatWorldGridRef(-2400, -2400), 'A1 (0E 500N)');
  assert.equal(formatWorldGridRef(0, 0), 'E5 (400E 100N)');
});

test('course breadcrumbs, decoy punches, and debrief metrics track drift and efficiency accurately', () => {
  const bp = setActiveWorldSeed(2026);
  const legs = generateNavigationCourse(bp);
  const state = createNavigationCourseState(legs, true, 'easy_plus', 10);

  const leg0 = legs[0];
  const dx = leg0.targetX - leg0.startX;
  const dz = leg0.targetZ - leg0.startZ;
  const len = Math.hypot(dx, dz);
  const perpX = -dz / len;
  const perpZ = dx / len;

  const midX = (leg0.startX + leg0.targetX) * 0.5 + perpX * 30;
  const midZ = (leg0.startZ + leg0.targetZ) * 0.5 + perpZ * 30;
  assert.equal(recordCourseBreadcrumb(state, midX, midZ, 25), true);
  assert.equal(recordCourseBreadcrumb(state, midX + 0.3, midZ + 0.3, 26), false);

  const decoyCode = legs[1].decoy?.code ?? '49';
  const decoyRes = punchCourseControl(state, decoyCode, midX, midZ, 30);
  assert.equal(decoyRes.kind, 'decoy');
  assert.equal(state.wrongDecoyPunches, 1);

  const hitRes = punchCourseControl(state, leg0.targetCode, leg0.targetX, leg0.targetZ, 55);
  assert.equal(hitRes.kind, 'target');
  if (hitRes.kind === 'target') {
    assert.equal(hitRes.debrief.punchedWrongDecoyCount, 1);
    assert.ok(hitRes.debrief.maxLateralDriftM >= 29 && hitRes.debrief.maxLateralDriftM <= 31.5);
    assert.ok(hitRes.debrief.routeEfficiencyPct > 50 && hitRes.debrief.routeEfficiencyPct < 100);
    assert.equal(hitRes.debrief.elapsedSec, 45);
  }

  const adv = advanceCourseToNextLeg(state, 60);
  assert.equal(adv.finishedCourse, false);
  assert.equal(state.activeLegIndex, 1);
  assert.equal(state.wrongDecoyPunches, 0);
  assert.equal(state.activeDebrief, null);

  const straightDebrief = computeLegDebrief(
    leg0,
    [
      { x: leg0.startX, z: leg0.startZ, tSec: 0 },
      { x: leg0.targetX, z: leg0.targetZ, tSec: 40 },
    ],
    0,
    10,
    50
  );
  assert.equal(straightDebrief.routeEfficiencyPct, 100);
  assert.equal(straightDebrief.maxLateralDriftM, 0);
  assert.equal(straightDebrief.meanBearingErrorDeg, 0);
});
