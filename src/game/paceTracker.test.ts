import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PaceTracker, getGroundStepLengthM } from './paceTracker';
import { computeMetricRulerTicks } from './mapRuler';

const flat = { running: false, crouching: false, wet: false, grade: 0 };

test('double-paces count left/right pairs and calibrate to about 65 per flat 100m', () => {
  const tracker = new PaceTracker();
  tracker.recordGroundTravel(0.77, flat);
  assert.equal(tracker.getSnapshot().doublePaces, 0);
  tracker.recordGroundTravel(0.77, flat);
  assert.equal(tracker.getSnapshot().doublePaces, 1);
  tracker.recordGroundTravel(100 - 1.54, flat);
  assert.equal(tracker.groundFootstepsTotal, 129);
  assert.equal(tracker.getSnapshot().doublePaces, 64);
});

test('terrain and slope shorten strides while actual distance controls cadence', () => {
  const uphill = new PaceTracker();
  uphill.recordGroundTravel(100, { ...flat, grade: 0.4 });
  assert.ok(uphill.getSnapshot().doublePaces > 64);
  const wet = new PaceTracker();
  wet.recordGroundTravel(100, { ...flat, wet: true });
  assert.ok(wet.getSnapshot().doublePaces > 64);
  assert.ok(getGroundStepLengthM({ ...flat, running: true }) > getGroundStepLengthM(flat));
  assert.ok(getGroundStepLengthM({ ...flat, crouching: true }) < getGroundStepLengthM(flat));
  const stationary = new PaceTracker();
  for (const distance of [0, -1, NaN, Infinity]) stationary.recordGroundTravel(distance, flat);
  assert.equal(stationary.groundFootstepsTotal, 0);
});

test('partitioned travel preserves cadence across stops and partial strides', () => {
  const whole = new PaceTracker();
  whole.recordGroundTravel(100, flat);
  const split = new PaceTracker();
  for (let i = 0; i < 10000; i++) split.recordGroundTravel(0.01, flat);
  assert.deepEqual(split.getSnapshot(), whole.getSnapshot());
  assert.equal(split.groundFootstepsTotal, whole.groundFootstepsTotal);
});

test('manual beads roll over to kilometers, reset counts, and never advance automatically', () => {
  const tracker = new PaceTracker();
  tracker.recordGroundTravel(1000, flat);
  assert.equal(tracker.getSnapshot().hundreds, 0);
  for (let i = 0; i < 10; i++) tracker.act('bead');
  assert.equal(tracker.getSnapshot().hundreds, 10);
  assert.equal(tracker.getSnapshot().doublePaces, 0);
  tracker.act('toggle_assistance');
  assert.equal(tracker.getSnapshot().assisted, true);
  const total = tracker.groundFootstepsTotal;
  tracker.act('reset');
  assert.equal(tracker.getSnapshot().hundreds, 0);
  assert.equal(tracker.getSnapshot().assisted, true);
  assert.equal(tracker.groundFootstepsTotal, total);
});

test('ruler ticks remain physically correct under zoom with bounded useful divisions', () => {
  for (const metersPerPixel of [0.2, 1, 4, 17]) {
    const ticks = computeMetricRulerTicks(220, metersPerPixel);
    assert.ok(ticks.length >= 3 && ticks.length <= 6);
    for (const tick of ticks) assert.ok(Math.abs(tick.offsetPx * metersPerPixel - tick.distanceM) < 1e-8);
  }
  assert.deepEqual(computeMetricRulerTicks(220, 0), []);
  assert.deepEqual(computeMetricRulerTicks(220, NaN), []);
});
