import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampResolutionScale,
  computeAdaptiveDprSteps,
  computeScaledBackbuffer,
  formatFpsLabel,
  formatResolutionSummary,
  smoothFps,
} from './gameLogic';
import {
  classifyBottleneck,
  FpsDropLogger,
  FramePerfSample,
} from './perfLogger';


test('FPS EMA uses harmonic frame-time mean and resists stutter + catch-up inflation', () => {
  const s1 = smoothFps(60, 1 / 30);
  assert.ok(s1 > 50 && s1 < 60);
  assert.equal(formatFpsLabel(59.6), '60 FPS');
  assert.equal(formatFpsLabel(0), '1 FPS');

  // Alternating 100ms stutter + 4ms rAF catch-up has true throughput ~19.2 FPS (2 frames / 104ms),
  // NOT an inflated 75-130 FPS arithmetic mean!
  let ema = 60;
  for (let i = 0; i < 40; i++) {
    ema = smoothFps(ema, i % 2 === 0 ? 0.1 : 0.004);
  }
  assert.ok(ema > 16 && ema < 23, `Expected true harmonic EMA ~19.2 FPS, got ${ema.toFixed(1)}`);
});

test('computeAdaptiveDprSteps enforces integrated GPU pixel budget while keeping discrete GPUs crisp', () => {
  // Mesa Intel UHD 630 at 2155x1287@1.00x (2.77M px) should start ~0.58x (~0.92M px) with minimal steps to 0.45x
  const uhdSteps = computeAdaptiveDprSteps(2155, 1287, 1, false, true);
  assert.ok(uhdSteps[0] <= 0.6 && uhdSteps[0] >= 0.56, `Expected ~0.58x start DPR, got ${uhdSteps[0]}`);
  const startPixels = 2155 * uhdSteps[0] * (1287 * uhdSteps[0]);
  assert.ok(startPixels <= 1_000_000, `Expected <=1.0M pixels, got ${Math.round(startPixels)}`);
  assert.equal(uhdSteps.length, 2);
  assert.equal(uhdSteps[uhdSteps.length - 1], 0.45);
  for (let i = 1; i < uhdSteps.length; i++) {
    assert.ok(uhdSteps[i] < uhdSteps[i - 1], 'DPR steps must be strictly descending');
  }

  // Discrete GPU at 1440x900@2.0x stays crisp at 1.15x
  const discreteSteps = computeAdaptiveDprSteps(1440, 900, 2, false, false);
  assert.equal(discreteSteps[0], 1.15);

  // Software GL stays fixed at [1]
  assert.deepEqual(computeAdaptiveDprSteps(1440, 900, 2, true, true), [1]);
});

test('Resolution scale helpers clamp, snap to 5% increments, and format live backbuffer dimensions', () => {
  assert.equal(clampResolutionScale(0.2), 0.5);
  assert.equal(clampResolutionScale(2.4), 1.5);
  assert.equal(clampResolutionScale(0.87), 0.85);
  assert.equal(clampResolutionScale(1.02), 1.0);
  assert.equal(clampResolutionScale(Number.NaN), 1);

  assert.deepEqual(computeScaledBackbuffer(2155, 1287, 0.58), { width: 1250, height: 746 });
  assert.deepEqual(computeScaledBackbuffer(2155, 1287, 1.0), { width: 2155, height: 1287 });
  assert.equal(formatResolutionSummary(2155, 1287, 0.58, true), 'Auto · 58% (1250×746)');
  assert.equal(formatResolutionSummary(2155, 1287, 1.15, false), '115% (2478×1480)');
});

function makePerfSample(overrides: Partial<FramePerfSample> = {}): FramePerfSample {
  return {
    nowMs: 5000,
    rawDtMs: 16.7,
    fpsEma: 60,
    fpsInstant: 60,
    playerMs: 0.4,
    propsMs: 0.5,
    skyMs: 0.3,
    terrainMs: 0.6,
    vegMs: 0.7,
    minimapMs: 0.2,
    renderMs: 2.1,
    tickCpuMs: 4.8,
    externalWaitMs: 11.9,
    pos: [120, 1.5, -540],
    chunk: [2, -12],
    biome: 'forest',
    heading: 'N · 005°',
    timeOfDay: '23:10',
    weather: 'rain',
    wind: 1.8,
    flashlightOn: true,
    sunCastShadow: false,
    isSoftwareGl: false,
    calls: 128,
    triangles: 210000,
    points: 0,
    geometries: 185,
    textures: 24,
    programs: 12,
    visibleChunks: 26,
    lodCounts: [4, 12, 10],
    treesRendered: 1300,
    foliageRendered: 9800,
    terrainCacheSize: 210,
    terrainBuilds: 0,
    terrainWorkerBuilds: 0,
    terrainEvictions: 0,
    terrainRecenters: 0,
    foliageCacheSize: 180,
    foliageBakes: 0,
    foliageEvictions: 0,
    foliageVisRebuilds: 0,
    grassRebuilds: 0,
    grassCount: 8400,
    colliderCells: 620,
    jsHeapMB: 142.4,
    ...overrides,
  };
}

test('FpsDropLogger logs LOW_FPS (<15), escalates EXTREME_FPS (3-4), classifies bottlenecks, and logs RECOVERED', () => {
  const captured: Array<{ prefix: string; payload: string }> = [];
  const logger = new FpsDropLogger(0, {
    warmupMs: 2000,
    logIntervalMs: 2000,
    escalationCooldownMs: 500,
    sink: (prefix, payload) => captured.push({ prefix, payload }),
  });

  logger.recordEvent('keyWeather->storm', 2800);

  // Warmup frames ignored
  assert.equal(logger.observe(makePerfSample({ nowMs: 1200, fpsEma: 8, fpsInstant: 8, rawDtMs: 125 })), null);
  assert.equal(captured.length, 0);

  // Single dip frame does not fire immediately; 2nd consecutive low frame logs LOW_FPS
  assert.equal(
    logger.observe(
      makePerfSample({
        nowMs: 3000,
        fpsEma: 13.5,
        fpsInstant: 12,
        rawDtMs: 83,
        vegMs: 52,
        tickCpuMs: 60,
        externalWaitMs: 23,
      })
    ),
    null
  );
  const low = logger.observe(
    makePerfSample({
      nowMs: 3085,
      fpsEma: 12.8,
      fpsInstant: 11.7,
      rawDtMs: 85,
      vegMs: 56,
      tickCpuMs: 64,
      externalWaitMs: 21,
      grassRebuilds: 1,
    })
  );
  assert.ok(low);
  assert.equal(low!.severity, 'LOW_FPS');
  assert.equal(low!.dominantCause, 'CPU_VEGETATION_OR_GRASS');
  assert.ok(low!.recentEvents.some((e) => e.startsWith('keyWeather->storm@')));

  // Sudden drop to 3.5 FPS escalates to EXTREME_FPS after cooldown (GPU fillrate stall in storm)
  const extreme = logger.observe(
    makePerfSample({
      nowMs: 3900,
      fpsEma: 4.1,
      fpsInstant: 3.4,
      rawDtMs: 294,
      tickCpuMs: 9.2,
      externalWaitMs: 284.8,
      weather: 'storm',
    })
  );
  assert.ok(extreme);
  assert.equal(extreme!.severity, 'EXTREME_FPS');
  assert.equal(extreme!.dominantCause, 'GPU_FILLRATE_OR_SYNC_DURING_PRECIP');

  // Recovery requires >=22 FPS sustained for >=1000ms
  assert.equal(logger.observe(makePerfSample({ nowMs: 4500, fpsEma: 42, fpsInstant: 55 })), null);
  const recovered = logger.observe(makePerfSample({ nowMs: 5600, fpsEma: 52, fpsInstant: 58 }));
  assert.ok(recovered);
  assert.equal(recovered!.severity, 'RECOVERED');
  assert.equal(captured.length, 3);

  // Copy-pasteable dump includes valid JSON lines
  const lines = logger.dumpText().split('\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[1].startsWith('[METSAVAIKUS_PERF:EXTREME_FPS] '));
  const parsed = JSON.parse(lines[1].replace('[METSAVAIKUS_PERF:EXTREME_FPS] ', ''));
  assert.equal(parsed.world.weather, 'storm');
  assert.equal(classifyBottleneck(makePerfSample({ rawDtMs: 90, terrainMs: 48, tickCpuMs: 60, externalWaitMs: 30 })), 'CPU_TERRAIN_CHUNKS');
});

test('FpsDropLogger classifies GPU backpressure, thermal throttles, bog overlays, and formats live snapshots', () => {
  assert.equal(
    classifyBottleneck(
      makePerfSample({
        rawDtMs: 250,
        tickCpuMs: 145,
        renderMs: 132,
        externalWaitMs: 105,
        calls: 22,
        triangles: 28840,
        terrainMs: 1.0,
        vegMs: 0.2,
        minimapMs: 1.0,
        weather: 'clear',
      })
    ),
    'GPU_BACKPRESSURE_RENDER_SYNC'
  );

  assert.equal(
    classifyBottleneck(
      makePerfSample({
        rawDtMs: 620,
        tickCpuMs: 26,
        externalWaitMs: 590,
        calls: 19,
        triangles: 27748,
        weather: 'clear',
      })
    ),
    'GPU_DRIVER_OR_THERMAL_THROTTLE'
  );

  assert.equal(
    classifyBottleneck(
      makePerfSample({
        rawDtMs: 180,
        tickCpuMs: 18,
        externalWaitMs: 162,
        calls: 68,
        triangles: 82000,
        weather: 'clear',
        overlays: 'water+mist',
      })
    ),
    'GPU_FILLRATE_BOG_OR_OVERLAYS'
  );

  assert.equal(
    classifyBottleneck(
      makePerfSample({
        rawDtMs: 1640,
        tickCpuMs: 1400,
        renderMs: 1390,
        externalWaitMs: 240,
        programs: 70,
        programsDelta: 27,
      })
    ),
    'SHADER_COMPILE_STALL'
  );

  assert.equal(
    classifyBottleneck(
      makePerfSample({
        rawDtMs: 1700,
        tickCpuMs: 1650,
        renderMs: 42,
        drsMs: 1580,
      })
    ),
    'DRS_SWAPCHAIN_RESIZE_STALL'
  );

  const logger = new FpsDropLogger(0, { sink: () => {} });
  const snap = logger.dumpText(
    makePerfSample({
      nowMs: 12000,
      gpuRenderer: 'ANGLE (Intel Iris Xe)',
      lowPowerGpu: true,
      pixelRatio: 0.64,
      backbufferPx: [1379, 824],
      antialias: false,
      shadowUpdates: 2,
      fogCullDist: 151.8,
      culledInstances: 3200,
      candidateInstances: 4400,
      overlays: 'rain',
    })
  );
  assert.ok(snap.includes('[METSAVAIKUS_PERF:SNAPSHOT]'));
  assert.ok(snap.includes('"gpu":"ANGLE (Intel Iris Xe)"'));
  assert.ok(snap.includes('"lowPower":true'));
  assert.ok(snap.includes('"res":"1379x824@0.64x"'));
  assert.ok(snap.includes('"aa":false'));
  assert.ok(snap.includes('"cull":"3200/4400(73%)"'));
  assert.ok(snap.includes('"fogCullM":151.8'));
  assert.ok(snap.includes('"overlays":"rain"'));
});
