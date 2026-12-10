import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMapBaseplateAzimuth,
  computeRedInShedErrorDeg,
  createInitialCompassInstrumentState,
  ESTONIAN_DECLINATION_DEG,
  gridBearingToMagnetic,
  magneticBearingToGrid,
  stepCompassNeedle,
} from './compassInstrument';

test('magnetic declination converts grid and magnetic bearings accurately with +8.5E', () => {
  assert.equal(ESTONIAN_DECLINATION_DEG, 8.5);
  assert.equal(gridBearingToMagnetic(90, 8.5), 81.5);
  assert.equal(gridBearingToMagnetic(5, 8.5), 356.5);
  assert.equal(magneticBearingToGrid(81.5, 8.5), 90);
  assert.equal(magneticBearingToGrid(356.5, 8.5), 5);
});

test('stepCompassNeedle converges smoothly toward magnetic north and reduces sway while sighting', () => {
  const state = createInitialCompassInstrumentState();
  state.needleYawRad = 0.6;

  for (let i = 0; i < 120; i++) {
    stepCompassNeedle(state, {
      dt: 1 / 60,
      elapsed: i / 60,
      speedMps: 0,
      onGround: true,
      isSwimming: false,
      declinationEnabled: true,
      sightingActive: false,
    });
  }

  const expectedDeclRad = (-8.5 * Math.PI) / 180;
  assert.ok(
    Math.abs(state.needleYawRad - expectedDeclRad) < 0.005,
    `expected needle to settle at -8.5 deg magnetic north (got ${((state.needleYawRad * 180) / Math.PI).toFixed(2)} deg)`
  );

  const walkState = createInitialCompassInstrumentState();
  const sightState = createInitialCompassInstrumentState();
  let walkMaxAbs = 0;
  let sightMaxAbs = 0;
  for (let i = 0; i < 120; i++) {
    stepCompassNeedle(walkState, {
      dt: 1 / 60,
      elapsed: i / 60,
      speedMps: 4.5,
      onGround: true,
      isSwimming: false,
      declinationEnabled: false,
      sightingActive: false,
    });
    stepCompassNeedle(sightState, {
      dt: 1 / 60,
      elapsed: i / 60,
      speedMps: 4.5,
      onGround: true,
      isSwimming: false,
      declinationEnabled: false,
      sightingActive: true,
    });
    if (i > 30) {
      walkMaxAbs = Math.max(walkMaxAbs, Math.abs(walkState.needleYawRad));
      sightMaxAbs = Math.max(sightMaxAbs, Math.abs(sightState.needleYawRad));
    }
  }
  assert.ok(walkMaxAbs > 0.02, 'walking motion introduces subtle compass needle sway');
  assert.ok(sightMaxAbs < walkMaxAbs * 0.35, 'RMB sighting strongly damps walking sway');
});

test('computeMapBaseplateAzimuth and red-in-shed alignment match rotated sheet and plate geometry', () => {
  const resNorthUp = computeMapBaseplateAzimuth({
    plateScreenDeg: 90,
    sheetRotationRad: 0,
    declinationDeg: 8.5,
  });
  assert.equal(resNorthUp.gridBearingDeg, 90);
  assert.equal(resNorthUp.magneticBearingDeg, 81.5);

  const resRotated = computeMapBaseplateAzimuth({
    plateScreenDeg: 120,
    sheetRotationRad: (30 * Math.PI) / 180,
    declinationDeg: 0,
  });
  assert.ok(Math.abs(resRotated.gridBearingDeg - 90) < 0.01);

  const alignedErr = computeRedInShedErrorDeg(-Math.PI * 0.5, (-8.5 * Math.PI) / 180, 81.5);
  assert.ok(Math.abs(alignedErr) < 0.01, `expected Red in the Shed aligned error ~0 (got ${alignedErr})`);

  const offErr = computeRedInShedErrorDeg(0, (-8.5 * Math.PI) / 180, 81.5);
  assert.ok(Math.abs(Math.abs(offErr) - 90) < 0.5);
});
