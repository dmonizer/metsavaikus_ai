import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestEngine, makeWorld } from './soundscapeTestFixture';
import type { WorldContext } from './types';

test('surface/gait transitions, stop on idle, fatigue breathing recovery, and long gait loop continuity', () => {
  const { engine, realClock, backend } = createTestEngine();

  // Walk on forest_floor uses long gait loop forest_floor_walk without restarting every step
  let dist = 0;
  for (let i = 0; i < 20; i++) {
    dist += 0.45; // 9m over 2s
    realClock.advanceMs(100);
    engine.step(
      0.1,
      makeWorld({
        simMs: 1000 + i * 100,
        activity: 'walking',
        gait: 'walk',
        surface: 'forest_floor',
        distMoved: dist,
        exertion: 0.15,
      })
    );
  }
  const longLoopRecords = backend.records.filter((r) => r.soundId === 'forest_floor_walk');
  assert.equal(longLoopRecords.length, 1, 'Long gait loop must NOT restart on every step');
  assert.equal(longLoopRecords[0].stopped, false);

  // Switch to wooden_boardwalk -> stops/pauses forest_floor_walk and triggers wooden_floor_walk discrete steps
  dist += 2.0;
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs: 3100,
      activity: 'walking',
      gait: 'walk',
      surface: 'wooden_boardwalk',
      distMoved: dist,
    })
  );
  assert.equal(longLoopRecords[0].stopped, true);
  assert.ok(backend.records.some((r) => r.soundId === 'wooden_floor_walk'));

  // Switch to gravel -> starts gravel_walk_loop and stops on idle
  dist += 1.0;
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs: 3200,
      activity: 'walking',
      gait: 'walk',
      surface: 'gravel',
      distMoved: dist,
    })
  );
  const gravelLoop = backend.records.find((r) => r.soundId === 'gravel_walk_loop');
  assert.ok(gravelLoop, 'Expected gravel_walk_loop when walking on gravel');

  // Exerted -> Exhausted -> Idle recovery breathing transition
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({ simMs: 3300, activity: 'sprinting', gait: 'sprint', exertion: 0.92, stamina: 12, distMoved: dist + 1 })
  );
  const exhaustedBreathing = backend.records.find((r) => r.soundId === 'breathing_exhausted');
  assert.ok(exhaustedBreathing, 'Expected breathing_exhausted under sprint + low stamina');
  assert.equal(gravelLoop.stopped, true);

  for (let i = 0; i < 10; i++) {
    realClock.advanceMs(120);
    engine.step(0.12, makeWorld({ simMs: 3400 + i * 120, activity: 'idle', gait: null, exertion: 0.05, stamina: 95, distMoved: dist + 1 }));
  }
  assert.equal(exhaustedBreathing.stopped, true);
  assert.ok(backend.records.some((r) => r.soundId === 'breathing_rest'));
});

test('plank trail, swamp mud, shallow water, and swimming use distinct sounds and swimming stops in shallow water', () => {
  const { engine, realClock, backend } = createTestEngine();

  let dist = 0;

  // 1. Walking on plank trail (wooden_boardwalk) -> wooden_floor_walk
  dist += 2.0;
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs: 1000,
      activity: 'walking',
      gait: 'walk',
      surface: 'wooden_boardwalk',
      distMoved: dist,
    })
  );
  assert.ok(backend.records.some((r) => r.soundId === 'wooden_floor_walk'));

  // 2. Wading in swamp mud -> swamp_mud_wade (distinct from plank trail and water!)
  dist += 2.0;
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs: 1200,
      activity: 'wading',
      gait: 'wade',
      surface: 'mud',
      distMoved: dist,
    })
  );
  assert.ok(backend.records.some((r) => r.soundId === 'swamp_mud_wade'));
  assert.equal(
    backend.records.some((r) => r.soundId === 'water_wade_loop'),
    false,
    'Swamp mud wading must NOT reuse the open-water wading sound'
  );

  // 3. Swimming in deep water -> water_swim_loop
  dist += 1.0;
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs: 1400,
      activity: 'swimming',
      gait: 'swim',
      surface: 'water',
      distMoved: dist,
    })
  );
  const swimLoop = backend.records.find((r) => r.soundId === 'water_swim_loop');
  assert.ok(swimLoop, 'Expected dedicated water_swim_loop when swimming');
  assert.equal(swimLoop.stopped, false);

  // 4. Moving into shallow water (still in water, not swimming) -> stops water_swim_loop immediately and switches to water_wade_loop
  dist += 1.0;
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs: 1600,
      activity: 'wading',
      gait: 'wade',
      surface: 'water',
      distMoved: dist,
    })
  );
  assert.equal(
    swimLoop.stopped,
    true,
    'Swimming sound must stop immediately when entering shallow water'
  );
  const shallowWadeLoop = backend.records.find((r) => r.soundId === 'water_wade_loop');
  assert.ok(shallowWadeLoop, 'Expected water_wade_loop when wading in shallow water');
  assert.equal(shallowWadeLoop.stopped, false);

  // 5. Stopping movement in shallow water -> stops water_wade_loop
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs: 1800,
      activity: 'idle',
      gait: null,
      surface: 'water',
      distMoved: dist,
    })
  );
  assert.equal(shallowWadeLoop.stopped, true);
  engine.dispose();
});

test('engine gates gait loops and walking physiology on actual motion even when activity is crouching', () => {
  const { engine, backend, realClock } = createTestEngine();
  try {
    // Direct WorldContext with activity: 'crouching' but zero speed and zero distance delta
    for (let i = 0; i < 4; i++) {
      realClock.advanceMs(100);
      engine.step(
        0.1,
        makeWorld({
          simMs: 1000 + i * 100,
          activity: 'crouching',
          gait: 'crouch',
          speedMps: 0,
          distMoved: 0,
          surface: 'gravel',
        })
      );
    }
    assert.equal(backend.records.filter((r) => r.soundId === 'gravel_walk_loop').length, 0);
    assert.ok(backend.records.some((r) => r.soundId === 'breathing_rest' && !r.stopped));
    assert.equal(backend.records.filter((r) => r.soundId === 'breathing_walk').length, 0);

    // Moving while crouching starts gravel_walk_loop, then stopping pauses it
    for (let i = 0; i < 3; i++) {
      realClock.advanceMs(100);
      engine.step(
        0.1,
        makeWorld({
          simMs: 1500 + i * 100,
          activity: 'crouching',
          gait: 'crouch',
          speedMps: 2.5,
          isMoving: true,
          distMoved: (i + 1) * 0.25,
          surface: 'gravel',
        })
      );
    }
    const gravelLoop = backend.records.find((r) => r.soundId === 'gravel_walk_loop');
    assert.ok(gravelLoop && !gravelLoop.stopped);

    for (let i = 0; i < 4; i++) {
      realClock.advanceMs(100);
      engine.step(
        0.1,
        makeWorld({
          simMs: 1900 + i * 100,
          activity: 'crouching',
          gait: 'crouch',
          speedMps: 0,
          isMoving: false,
          distMoved: 0.75,
          surface: 'gravel',
        })
      );
    }
    assert.ok(
      gravelLoop.stopped || engine.getDiagnosticsSnapshot().voices.every((v) => v.soundId !== 'gravel_walk_loop' || v.state !== 'playing')
    );
  } finally {
    engine.dispose();
  }
});

test('walking and water wading loops resume cleanly after pausing instead of staying stuck on paused', () => {
  const { engine, realClock, backend } = createTestEngine();

  let dist = 0;
  let simMs = 1000;
  const stepWalk = (
    activity: WorldContext['player']['activity'],
    gait: WorldContext['player']['gait'],
    surface: WorldContext['player']['surfaceMaterial'],
    deltaDist: number
  ) => {
    dist += deltaDist;
    simMs += 100;
    realClock.advanceMs(100);
    engine.step(
      0.1,
      makeWorld({
        simMs,
        activity,
        gait,
        surface,
        distMoved: dist,
        biome: surface === 'water' || surface === 'mud' ? 'swamp' : 'forest',
      })
    );
  };

  // 1. Walk on forest floor -> plays forest_floor_walk
  stepWalk('walking', 'walk', 'forest_floor', 0.5);
  stepWalk('walking', 'walk', 'forest_floor', 0.5);
  let walkVoice = engine.getDiagnosticsSnapshot().voices.find((v) => v.soundId === 'forest_floor_walk');
  assert.ok(walkVoice && (walkVoice.state === 'starting' || walkVoice.state === 'playing'));

  // 2. Stop -> pauses forest_floor_walk
  stepWalk('idle', null, 'forest_floor', 0);
  walkVoice = engine.getDiagnosticsSnapshot().voices.find((v) => v.soundId === 'forest_floor_walk');
  assert.equal(walkVoice?.state, 'paused');

  // 3. Walk again -> MUST resume out of 'paused' and start a fresh backend voice
  const beforeForestRecords = backend.records.filter((r) => r.soundId === 'forest_floor_walk').length;
  stepWalk('walking', 'walk', 'forest_floor', 0.5);
  stepWalk('walking', 'walk', 'forest_floor', 0.5);
  walkVoice = engine.getDiagnosticsSnapshot().voices.find((v) => v.soundId === 'forest_floor_walk');
  assert.ok(
    walkVoice && (walkVoice.state === 'starting' || walkVoice.state === 'playing'),
    `forest_floor_walk remained stuck in state=${walkVoice?.state}`
  );
  const forestRecordsAfter = backend.records.filter((r) => r.soundId === 'forest_floor_walk');
  assert.ok(forestRecordsAfter.length > beforeForestRecords);
  assert.equal(forestRecordsAfter.at(-1)?.stopped, false);

  // 4. Repeatedly enter water -> exit to bog mud (triggers swamp_mud_wade) -> re-enter water -> swim -> exit
  for (let cycle = 0; cycle < 4; cycle++) {
    // Enter shallow water
    stepWalk('wading', 'wade', 'water', 0.5);
    stepWalk('wading', 'wade', 'water', 0.5);
    const wadeVoice = engine.getDiagnosticsSnapshot().voices.find((v) => v.soundId === 'water_wade_loop');
    assert.ok(
      wadeVoice && (wadeVoice.state === 'starting' || wadeVoice.state === 'playing'),
      `Cycle ${cycle}: water_wade_loop stuck in state=${wadeVoice?.state}`
    );
    const activeWadeRec = backend.records.filter((r) => r.soundId === 'water_wade_loop').at(-1);
    assert.equal(activeWadeRec?.stopped, false, `Cycle ${cycle}: water_wade_loop backend voice must be playing`);

    // Swim deeper then return to shallow
    stepWalk('swimming', 'swim', 'water', 0.5);
    const swimVoice = engine.getDiagnosticsSnapshot().voices.find((v) => v.soundId === 'water_swim_loop');
    assert.ok(
      swimVoice && (swimVoice.state === 'starting' || swimVoice.state === 'playing'),
      `Cycle ${cycle}: water_swim_loop stuck in state=${swimVoice?.state}`
    );

    // Exit onto bog mud -> pauses water loops and fires swamp_mud_wade without freezing
    const mudCountBefore = backend.records.filter((r) => r.soundId === 'swamp_mud_wade').length;
    stepWalk('wading', 'wade', 'mud', 1.6);
    stepWalk('wading', 'wade', 'mud', 1.6);
    const mudCountAfter = backend.records.filter((r) => r.soundId === 'swamp_mud_wade').length;
    assert.ok(
      mudCountAfter > mudCountBefore,
      `Cycle ${cycle}: expected swamp_mud_wade to play on bog mud exit`
    );

    // Pause briefly on shore
    stepWalk('idle', null, 'mud', 0);
  }

  engine.dispose();
});

test('stopMovementLoops immediately stops active walking, gravel, wading, and swimming loops on collapse', () => {
  const { engine, realClock, backend } = createTestEngine();

  const cases: Array<{
    soundId: string;
    activity: WorldContext['player']['activity'];
    gait: WorldContext['player']['gait'];
    surface: WorldContext['player']['surfaceMaterial'];
  }> = [
    { soundId: 'forest_floor_walk', activity: 'walking', gait: 'walk', surface: 'forest_floor' },
    { soundId: 'gravel_walk_loop', activity: 'walking', gait: 'walk', surface: 'gravel' },
    { soundId: 'water_wade_loop', activity: 'wading', gait: 'wade', surface: 'water' },
    { soundId: 'water_swim_loop', activity: 'swimming', gait: 'swim', surface: 'water' },
  ];

  let simMs = 1000;
  let dist = 0;
  for (const c of cases) {
    dist += 1.2;
    simMs += 100;
    realClock.advanceMs(100);
    engine.step(
      0.1,
      makeWorld({
        simMs,
        activity: c.activity,
        gait: c.gait,
        surface: c.surface,
        distMoved: dist,
        biome: c.surface === 'water' ? 'swamp' : 'forest',
      })
    );

    const activeRec = backend.records.filter((r) => r.soundId === c.soundId).at(-1);
    assert.ok(activeRec, `Expected ${c.soundId} to start while moving`);
    assert.equal(activeRec.stopped, false, `Expected ${c.soundId} to be playing before collapse`);

    // Simulate sudden loss of consciousness (stopMovementLoops without waiting for another step)
    engine.stopMovementLoops(true);
    assert.equal(
      activeRec.stopped,
      true,
      `${c.soundId} MUST stop immediately when stopMovementLoops(true) is called on collapse`
    );

    // Stepping during collapsing with idle locomotion must keep the movement loop silent
    simMs += 100;
    realClock.advanceMs(100);
    const countBeforeIdle = backend.records.filter((r) => r.soundId === c.soundId).length;
    engine.step(
      0.1,
      makeWorld({
        simMs,
        activity: 'idle',
        gait: null,
        surface: c.surface,
        distMoved: dist,
        biome: c.surface === 'water' ? 'swamp' : 'forest',
      })
    );
    assert.equal(
      backend.records.filter((r) => r.soundId === c.soundId).length,
      countBeforeIdle,
      `${c.soundId} must not restart during idle collapse`
    );
  }

  // After waking/restarting, moving again resumes movement loops cleanly
  dist += 1.2;
  simMs += 100;
  realClock.advanceMs(100);
  engine.step(
    0.1,
    makeWorld({
      simMs,
      activity: 'walking',
      gait: 'walk',
      surface: 'forest_floor',
      distMoved: dist,
    })
  );
  const resumed = backend.records.filter((r) => r.soundId === 'forest_floor_walk').at(-1);
  assert.ok(resumed && resumed.stopped === false, 'Movement loop should resume cleanly after restart');

  engine.dispose();
});
