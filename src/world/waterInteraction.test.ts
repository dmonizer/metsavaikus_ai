import assert from 'node:assert/strict';
import test from 'node:test';
import { getActiveBlueprint, getTerrainHeight, setActiveWorldSeed } from './terrainMath';
import {
  computePropSplashImpulse,
  computeStreamBedFloorY,
  computeStreamDriftVelocity,
  computeSubmergedFraction,
  computeSwimIdleSway,
  emitPlayerPlungeDisturbance,
  isHeavySinkingProp,
  PlayerWaterWaker,
  resolveWaterImpactEventType,
  StormWaterDripEmitter,
  WaterDisturbanceQueue,
  type WaterDisturbanceEvent,
} from './waterInteraction';
import type { WaterImpulse } from './waterSimulationMath';

test('PlayerWaterWaker emits zero impulses and no obstacle when dry or on boardwalk', () => {
  const waker = new PlayerWaterWaker();
  const queue = new WaterDisturbanceQueue();
  const impulses: WaterImpulse[] = [];

  const dryObs = waker.step(
    {
      dt: 0.05,
      x: 0,
      z: 0,
      vx: 3,
      vz: 0,
      yaw: 0,
      speedMps: 3,
      onGround: true,
      onBoardwalk: false,
      inWater: false,
      isSwimming: false,
      waterDepth: 0,
      waterY: 0,
      waterKind: 'none',
    },
    (imp) => impulses.push({ ...imp }),
    queue
  );
  assert.equal(dryObs, null);
  assert.equal(impulses.length, 0);
  assert.equal(queue.pendingCount, 0);

  for (let i = 0; i < 30; i++) {
    const bwObs = waker.step(
      {
        dt: 0.05,
        x: i * 0.15,
        z: 0,
        vx: 3,
        vz: 0,
        yaw: 0,
        speedMps: 3,
        onGround: true,
        onBoardwalk: true,
        inWater: true,
        isSwimming: false,
        waterDepth: 0.4,
        waterY: 0,
        waterKind: 'bog',
      },
      (imp) => impulses.push({ ...imp }),
      queue
    );
    assert.equal(bwObs, null);
  }
  assert.equal(impulses.length, 0);
  assert.equal(queue.pendingCount, 0);
});

test('PlayerWaterWaker produces alternating left/right wading footsteps and leg obstacle', () => {
  const waker = new PlayerWaterWaker();
  const queue = new WaterDisturbanceQueue();
  const impulses: WaterImpulse[] = [];

  let lastObs = null;
  for (let i = 0; i < 40; i++) {
    lastObs = waker.step(
      {
        dt: 0.05,
        x: 0,
        z: -i * 0.15,
        vx: 0,
        vz: -3,
        yaw: 0,
        speedMps: 3,
        onGround: true,
        onBoardwalk: false,
        inWater: true,
        isSwimming: false,
        waterDepth: 0.35,
        waterY: 0.2,
        waterKind: 'stream',
      },
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }

  assert.ok(lastObs);
  assert.equal(lastObs.radius, 0.16);
  assert.ok(impulses.length >= 4, `expected multiple wading footsteps, got ${impulses.length}`);
  assert.ok(impulses[0].x > 0.25 && impulses[1].x < -0.25, 'footsteps should alternate outside leg mask');
  assert.ok(impulses[0].strength <= -0.9);

  const events: WaterDisturbanceEvent[] = [];
  const drained = queue.drain((ev) => events.push({ ...ev }));
  assert.equal(drained, impulses.length);
  assert.equal(queue.pendingCount, 0);
  assert.ok(events.every((e) => e.kind === 'footstep' && e.waterKind === 'stream'));
});

test('PlayerWaterWaker produces wider torso obstacle and alternating arm strokes while swimming', () => {
  const waker = new PlayerWaterWaker();
  const queue = new WaterDisturbanceQueue();
  const impulses: WaterImpulse[] = [];

  let obs = null;
  for (let i = 0; i < 40; i++) {
    obs = waker.step(
      {
        dt: 0.05,
        x: 0,
        z: -i * 0.1,
        vx: 0,
        vz: -2,
        yaw: 0,
        speedMps: 2,
        onGround: false,
        onBoardwalk: false,
        inWater: true,
        isSwimming: true,
        waterDepth: 1.6,
        waterY: 0.4,
        waterKind: 'lake',
      },
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }

  assert.ok(obs);
  assert.equal(obs.radius, 0.34);
  assert.ok(impulses.length >= 3);
  assert.ok(impulses[0].x > 0.2 && impulses[1].x < -0.2);

  const events: WaterDisturbanceEvent[] = [];
  queue.drain((ev) => events.push({ ...ev }));
  assert.ok(events.every((e) => e.kind === 'swim_stroke' && e.waterKind === 'lake'));
});

test('computePropSplashImpulse and emitPlayerPlungeDisturbance scale monotonically and stay bounded', () => {
  assert.equal(computePropSplashImpulse(0.15, 2, 0.1, 0.2), null);

  const small = computePropSplashImpulse(0.12, 1.5, 2.5, 0.5);
  const heavy = computePropSplashImpulse(0.32, 10.0, 9.0, 4.0);
  assert.ok(small && heavy);
  assert.ok(heavy.energy > small.energy);
  assert.ok(heavy.impulse.radius > small.impulse.radius);
  assert.ok(Math.abs(heavy.impulse.strength) > Math.abs(small.impulse.strength));
  assert.ok(Math.abs(small.impulse.strength) >= 0.75);
  assert.ok(heavy.energy <= 1 && heavy.impulse.radius <= 0.8);

  assert.equal(isHeavySinkingProp('stone', 1.2), true);
  assert.equal(isHeavySinkingProp('metal', 0.8), true);
  assert.equal(isHeavySinkingProp('wood', 4.5), false);
  assert.equal(isHeavySinkingProp(undefined, 3.0), true);
  assert.equal(isHeavySinkingProp(undefined, 0.5), false);

  assert.equal(resolveWaterImpactEventType('stone'), 'water.impact.stone');
  assert.equal(resolveWaterImpactEventType('concrete'), 'water.impact.stone');
  assert.equal(resolveWaterImpactEventType('wood'), 'water.impact.wood');
  assert.equal(resolveWaterImpactEventType('metal'), 'water.impact.metal');
  assert.equal(resolveWaterImpactEventType(undefined), 'water.impact.object');

  const queue = new WaterDisturbanceQueue();
  const impulses: WaterImpulse[] = [];
  const plunge = emitPlayerPlungeDisturbance(
    2,
    0.5,
    -3,
    6.4,
    1.1,
    'lake',
    (imp) => impulses.push({ ...imp }),
    queue
  );
  assert.ok(plunge);
  assert.equal(impulses.length, 1);
  assert.equal(queue.pendingCount, 1);
});

test('StormWaterDripEmitter respects weather and shelter occlusion', () => {
  const emitter = new StormWaterDripEmitter();
  const queue = new WaterDisturbanceQueue();
  const impulses: WaterImpulse[] = [];

  let count = 0;
  for (let i = 0; i < 20; i++) {
    count += emitter.step(
      0.05,
      0,
      0,
      'clear',
      () => ({ hasWater: true, waterY: 0, depth: 0.5, kind: 'lake' }),
      () => false,
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }
  assert.equal(count, 0);

  for (let i = 0; i < 20; i++) {
    count += emitter.step(
      0.05,
      0,
      0,
      'storm',
      () => ({ hasWater: true, waterY: 0, depth: 0.5, kind: 'lake' }),
      () => true,
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }
  assert.equal(count, 0);

  for (let i = 0; i < 20; i++) {
    count += emitter.step(
      0.05,
      0,
      0,
      'storm',
      () => ({ hasWater: true, waterY: 0, depth: 0.5, kind: 'lake' }),
      () => false,
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }
  assert.ok(count >= 4);
  assert.equal(impulses.length, count);
  assert.equal(queue.pendingCount, count);
});

test('computeStreamBedFloorY keeps stones on top of the visual streambed and preserves lakebed depth', () => {
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  const stream = bp.streams[0];
  const mid = stream.points[Math.floor(stream.points.length * 0.5)];
  const rawMidY = getTerrainHeight(mid.x, mid.z, bp);
  const bedMidY = computeStreamBedFloorY(mid.x, mid.z, rawMidY, bp);
  assert.ok(bedMidY >= rawMidY);
  assert.ok(bedMidY >= mid.waterY - mid.depth - 0.05);

  const lake = bp.lakes[0];
  const rawLakeY = getTerrainHeight(lake.x, lake.z, bp);
  assert.equal(computeStreamBedFloorY(lake.x, lake.z, rawLakeY, bp), rawLakeY);
});

test('idle swimming produces smooth up-down and left-right sway plus small alternating ripples', () => {
  const zeroSway = computeSwimIdleSway(1.2, 0);
  assert.equal(zeroSway.y, 0);
  assert.equal(zeroSway.lateral, 0);
  assert.equal(zeroSway.roll, 0);

  let minY = Infinity;
  let maxY = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (let i = 0; i < 80; i++) {
    const s = computeSwimIdleSway(i * 0.15, 1);
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
    if (s.lateral < minLat) minLat = s.lateral;
    if (s.lateral > maxLat) maxLat = s.lateral;
  }
  assert.ok(minY < -0.055 && maxY > 0.055);
  assert.ok(minLat < -0.04 && maxLat > 0.04);

  const waker = new PlayerWaterWaker();
  const queue = new WaterDisturbanceQueue();
  const impulses: WaterImpulse[] = [];
  for (let i = 0; i < 60; i++) {
    waker.step(
      {
        dt: 0.05,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: 0,
        speedMps: 0,
        onGround: false,
        onBoardwalk: false,
        inWater: true,
        isSwimming: true,
        waterDepth: 1.6,
        waterY: 0.4,
        waterKind: 'lake',
      },
      (imp) => impulses.push({ ...imp }),
      queue
    );
  }
  assert.ok(impulses.length >= 2, `expected small idle treading ripples, got ${impulses.length}`);
  assert.ok(impulses[0].x > 0.3 && impulses[1].x < -0.3);
  assert.ok(impulses[0].strength < -0.5);
});

test('Archimedes buoyancy differentiates empty vs loaded crates, computes submerged fraction, and drifts along streams', () => {
  assert.equal(isHeavySinkingProp('wood', 1.8, true), false);
  assert.equal(isHeavySinkingProp('wood', 12.0, true), true);
  assert.equal(isHeavySinkingProp('metal', 0.7, false), true);

  assert.equal(computeSubmergedFraction(1.5, 0.25, 1.0), 0);
  assert.equal(computeSubmergedFraction(1.0, 0.25, 1.0), 0.5);
  assert.equal(computeSubmergedFraction(0.5, 0.25, 1.0), 1);

  setActiveWorldSeed(42424);
  const bp = getActiveBlueprint();
  const pt = bp.streams[0]?.points[Math.min(4, (bp.streams[0]?.points.length ?? 1) - 1)];
  assert.ok(pt, 'expected seeded stream point');
  const drift = computeStreamDriftVelocity(pt.x, pt.z, 0.65, bp);
  assert.ok(drift !== null);
  assert.ok(Math.hypot(drift.vx, drift.vz) > 0.5, 'expected downstream drift velocity inside stream');
});
