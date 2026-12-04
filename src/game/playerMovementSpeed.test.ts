import assert from 'node:assert/strict';
import test from 'node:test';
import { getGroundMovementSpeedMps, getSwimmingSpeedMps } from './playerMovementSpeed';
import { computeWeightBurden } from './survivalVitals';

const dryGround = { isSwampWading: false, isWadingWater: false, speedMultiplier: 1 };
const dayWalk = {
  gait: 'walk',
  water: dryGround,
  inBog: false,
  hour: 12,
  uphillGrade: 0,
  conditionMultiplier: 1,
  forwardAlignment: 1,
} as const;

function speedKph(patch: Partial<Parameters<typeof getGroundMovementSpeedMps>[0]> = {}): number {
  return Math.round(getGroundMovementSpeedMps({ ...dayWalk, ...patch }) * 3.6 * 1000) / 1000;
}

test('walking slows from 5 km/h on level ground to 4 km/h on steep climbs', () => {
  assert.equal(speedKph(), 5);
  assert.equal(speedKph({ uphillGrade: -0.35 }), 5);
  assert.equal(speedKph({ uphillGrade: 0.25 }), 4.5);
  assert.equal(speedKph({ uphillGrade: 0.35 }), 4);
});

test('heavy and overburdened packs reduce level and uphill walking pace', () => {
  const heavy = computeWeightBurden(6.2, 0).moveSpeedMultiplier;
  const overburdened = computeWeightBurden(9.5, 0).moveSpeedMultiplier;
  assert.equal(speedKph({ conditionMultiplier: heavy }), 4);
  assert.equal(speedKph({ conditionMultiplier: overburdened }), 3.6);
  assert.equal(speedKph({ conditionMultiplier: heavy, uphillGrade: 0.35 }), 3.2);
  assert.equal(speedKph({ conditionMultiplier: overburdened, uphillGrade: 0.35 }), 3);
});

test('night and bog walking share a 2 to 3 km/h pace with gradual twilight transitions', () => {
  const water = { ...dryGround, isSwampWading: true, speedMultiplier: 0.68 };
  assert.equal(speedKph({ hour: 22 }), 2.8);
  assert.equal(speedKph({ hour: 18 }), 2.8);
  assert.equal(speedKph({ hour: 17.5 }), 3.9);
  assert.equal(speedKph({ hour: 6.5 }), 3.9);
  assert.equal(speedKph({ water, inBog: true }), 2.8);
  assert.equal(speedKph({ water, inBog: true, hour: 22 }), 2.8);
  assert.equal(speedKph({ hour: 22, conditionMultiplier: 0.72, uphillGrade: 0.35 }), 2);
  assert.ok(speedKph({ hour: 22, gait: 'crouch' }) < speedKph({ hour: 22 }));
});

test('running stays in the 8 to 11 km/h range on land and wading slows with depth', () => {
  assert.equal(speedKph({ gait: 'run' }), 11);
  assert.equal(speedKph({ gait: 'run', hour: 22 }), 11);
  assert.equal(speedKph({ gait: 'run', uphillGrade: 0.35 }), 8.8);
  assert.equal(speedKph({ gait: 'run', conditionMultiplier: 0.8, uphillGrade: 0.35 }), 8);
  const water = { ...dryGround, isWadingWater: true, speedMultiplier: 0.7 };
  assert.equal(speedKph({ water, gait: 'run' }), 7.7);
  assert.equal(speedKph({ water }), 3.5);
  assert.equal(speedKph({ water, inBog: true }), 2);
});

test('normal and fast swimming match night and day walking with the same load and fatigue', () => {
  for (const conditionMultiplier of [1, 0.8, 0.5]) {
    const walkingAtNight = getGroundMovementSpeedMps({ ...dayWalk, hour: 22, conditionMultiplier });
    const walkingInDaylight = getGroundMovementSpeedMps({ ...dayWalk, conditionMultiplier });
    assert.equal(getSwimmingSpeedMps(false, conditionMultiplier), walkingAtNight);
    assert.equal(getSwimmingSpeedMps(true, conditionMultiplier), walkingInDaylight);
  }
});

test('backward movement slows on land, with a smaller penalty for diagonals and full speed for strafing', () => {
  assert.equal(speedKph({ forwardAlignment: -1 }), 4.125);
  assert.equal(speedKph({ forwardAlignment: -Math.SQRT1_2 }), 4.381);
  assert.equal(speedKph({ forwardAlignment: 0 }), 5);
  assert.equal(speedKph({ gait: 'run', forwardAlignment: -1 }), 9.075);
  assert.equal(speedKph({ gait: 'crouch', forwardAlignment: -1 }), 2.269);
  const water = { ...dryGround, isWadingWater: true, speedMultiplier: 0.7 };
  assert.equal(speedKph({ water, forwardAlignment: -1 }), speedKph({ water }));
});
