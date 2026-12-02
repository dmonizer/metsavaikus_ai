import assert from 'node:assert/strict';
import test from 'node:test';
import { PERF_CAPTURE_SECONDS, PerfCapture, type PerfCaptureContext, type PerfCaptureTimings } from './perfCapture';

const context: PerfCaptureContext = {
  backbufferPx: [1920, 1080],
  pixelRatio: 0.75,
  quality: 'ultra',
  position: [0, 0, 0],
  yawDeg: 0,
  pitchDeg: 0,
  weather: 'clear',
  hour: 18,
  reflectionsEnabled: true,
  waterVisible: true,
  sunShadow: false,
  audioContext: 'running',
  calls: 100,
  triangles: 100_000,
  trees: 200,
  grass: 5000,
};
const timings: PerfCaptureTimings = {
  player: 1, props: 0, minimap: 0, sky: 0,
  tick: 12,
  mainRender: 6,
  reflection: 4,
  terrain: 1,
  vegetation: 0,
  soundscape: 1,
  soundscapeSave: 0,
};

function report(capture: PerfCapture) {
  const text = capture.dumpText();
  assert.match(text, /^\[METSAVAIKUS_PERF:CAPTURE\] /);
  return JSON.parse(text.slice(text.indexOf(' ') + 1));
}

test('capture attributes a frame interval and reflection work to the preceding tick', () => {
  const capture = new PerfCapture(123, 'test GPU');
  capture.start();
  capture.record(100, timings, true, context);
  capture.record(120, { ...timings, reflection: 0, vegetation: 39, tick: 47 }, false, context);
  capture.record(210, timings, false, context);
  capture.stop();

  const result = report(capture);
  assert.equal(result.frames, 2);
  assert.equal(result.framesOver50Ms, 1);
  assert.equal(result.reflectionFrames, 1);
  assert.deepEqual(result.timingsMs.frame, { p50: 20, p95: 90, p99: 90, max: 90 });
  assert.equal(result.slowestFrames[0].timingsMs.vegetation, 39);
  assert.equal(result.slowestFrames[0].timingsMs.outsideTick, 43);
  assert.equal(result.slowestFrames[0].reflected, false);
});

test('debug and background gaps are excluded and a new capture clears the old report', () => {
  const capture = new PerfCapture(123, 'test GPU');
  capture.start();
  capture.record(100, timings, true, context);
  capture.record(120, timings, true, context);
  capture.breakInterval();
  capture.record(10_000, timings, false, context);
  capture.record(10_020, timings, false, context);
  capture.stop();
  assert.deepEqual(capture.getStatus(), { recording: false, seconds: 0.04, frames: 2 });
  assert.equal(report(capture).timingsMs.frame.max, 20);

  capture.start();
  assert.equal(capture.dumpText(), '');
  assert.deepEqual(capture.getStatus(), { recording: true, seconds: 0, frames: 0 });
});

test('capture stops after the duration limit and keeps the frame that crossed it', () => {
  const capture = new PerfCapture(123, 'test GPU');
  capture.start();
  for (let i = 0; i <= PERF_CAPTURE_SECONDS * 10 + 1; i++) {
    capture.record(i * 100, timings, false, context);
  }
  assert.deepEqual(capture.getStatus(), {
    recording: false, seconds: PERF_CAPTURE_SECONDS, frames: PERF_CAPTURE_SECONDS * 10,
  });
});

test('replay diagnostics belong to the tick being timed and draining releases the recording', () => {
  const capture = new PerfCapture(123, 'test GPU');
  capture.start();
  capture.record(10, timings, true, context);
  capture.attachDiagnostics({ terrainBuilds: 3 });
  capture.record(25, timings, false, context);
  capture.attachDiagnostics({ terrainBuilds: 8 });
  const frames = capture.takeFrames();
  assert.equal(frames.length, 1);
  assert.equal(frames[0].timingsMs.frame, 15);
  assert.deepEqual(frames[0].diagnostics, { terrainBuilds: 3 });
  assert.equal(capture.getStatus().frames, 0);
  assert.deepEqual(capture.takeFrames(), []);
});

test('timeline pairs delayed GPU results and streaming deltas with the original gameplay second', () => {
  const capture = new PerfCapture(47683, 'GPU');
  capture.start();
  capture.record(10, timings, false, context);
  capture.attachDiagnostics({ frameStartMs: 2, terrainDelta: { geoBuilds: 3 } });
  capture.record(1010, timings, true, context);
  capture.attachDiagnostics({ frameStartMs: 1002, foliageDelta: { chunkBakes: 2 } });
  capture.record(1110, timings, false, context);
  capture.stop();
  const text = capture.dumpText({
    gpuTimerSupported: true, shaderEvents: [], events: [],
    gpu: [{ elapsedMs: 1002, mainGpuMs: 14, reflectionGpuMs: 8 }],
  });
  const { timeline } = JSON.parse(text.slice(text.indexOf(' ') + 1));
  assert.equal(timeline[0].terrainBuilds, 3);
  assert.equal(timeline[0].mainGpuMs, null);
  assert.equal(timeline[1].fps, 10);
  assert.equal(timeline[1].foliageBakes, 2);
  assert.equal(timeline[1].mainGpuMs, 14);
  assert.equal(timeline[1].reflectionGpuMs, 8);
});
