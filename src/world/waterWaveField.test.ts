import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createZeroWaterWaveSample,
  sampleWaterWaveField,
  WaterSplashWaveBuffer,
} from './waterWaveField';

test('sampleWaterWaveField stays zero on dry ground and produces wind and swell motion on lakes', () => {
  const dry = sampleWaterWaveField({
    x: 10,
    z: 20,
    elapsed: 4.5,
    windStrength: 1.5,
    swellStrength: 0.8,
    waterDepth: 0.01,
    waterKind: 'lake',
  });
  assert.equal(dry.heightOffset, 0);
  assert.equal(dry.waveEnergy, 0);
  assert.equal(dry.flowX, 0);

  const heights: number[] = [];
  let maxSlope = 0;
  let avgDrift = 0;
  for (let i = 0; i < 40; i++) {
    const s = sampleWaterWaveField({
      x: 14,
      z: -8,
      elapsed: i * 0.2,
      windStrength: 1.4,
      swellStrength: 0.75,
      waterDepth: 1.2,
      waterKind: 'lake',
    });
    heights.push(s.heightOffset);
    maxSlope = Math.max(maxSlope, Math.hypot(s.gradX, s.gradZ));
    avgDrift += Math.hypot(s.flowX, s.flowZ);
  }
  avgDrift /= 40;

  const span = Math.max(...heights) - Math.min(...heights);
  assert.ok(span > 0.04, `expected lake wind+swell wave span > 0.04m, got ${span.toFixed(4)}`);
  assert.ok(maxSlope > 0.06, `expected wave slope > 0.06, got ${maxSlope.toFixed(4)}`);
  assert.ok(avgDrift > 0.02, `expected gentle downwind drift > 0.02 m/s, got ${avgDrift.toFixed(4)}`);

  const calm = sampleWaterWaveField({
    x: 14,
    z: -8,
    elapsed: 2.0,
    windStrength: 0.2,
    swellStrength: 0,
    waterDepth: 1.2,
    waterKind: 'lake',
  });
  const stormy = sampleWaterWaveField({
    x: 14,
    z: -8,
    elapsed: 2.0,
    windStrength: 2.1,
    swellStrength: 0.9,
    waterDepth: 1.2,
    waterKind: 'lake',
  });
  assert.ok(stormy.waveEnergy > calm.waveEnergy * 2.5);
});

test('WaterSplashWaveBuffer propagates radial stone ripples outward and filters storm drips', () => {
  const buffer = new WaterSplashWaveBuffer(8);
  const dripAccepted = buffer.pushFromImpulse(
    { x: 0, z: 0, radius: 0.14, strength: -0.028, foam: 0.08 },
    1.0
  );
  assert.equal(dripAccepted, false);

  const stoneAccepted = buffer.pushFromImpulse(
    { x: 0, z: 0, radius: 0.45, strength: -1.65, foam: 0.7 },
    1.0
  );
  assert.equal(stoneAccepted, true);

  const dupRejected = buffer.pushFromImpulse(
    { x: 0.01, z: -0.01, radius: 0.45, strength: -1.4, foam: 0.6 },
    1.01
  );
  assert.equal(dupRejected, false);

  const beforeArrival = createZeroWaterWaveSample();
  sampleWaterWaveField(
    {
      x: 2.4,
      z: 0,
      elapsed: 1.05,
      windStrength: 0,
      swellStrength: 0,
      waterDepth: 1.0,
      waterKind: 'lake',
    },
    buffer,
    beforeArrival
  );

  let peakHeightSpan = 0;
  let maxOutwardFlow = 0;
  let maxSlope = 0;
  const sample = createZeroWaterWaveSample();
  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < 60; i++) {
    sampleWaterWaveField(
      {
        x: 2.4,
        z: 0,
        elapsed: 1.1 + i * 0.05,
        windStrength: 0,
        swellStrength: 0,
        waterDepth: 1.0,
        waterKind: 'lake',
      },
      buffer,
      sample
    );
    minH = Math.min(minH, sample.heightOffset);
    maxH = Math.max(maxH, sample.heightOffset);
    maxOutwardFlow = Math.max(maxOutwardFlow, sample.flowX);
    maxSlope = Math.max(maxSlope, Math.hypot(sample.gradX, sample.gradZ));
  }
  peakHeightSpan = maxH - minH;

  assert.ok(
    Math.abs(beforeArrival.heightOffset) < 0.01,
    `expected minimal wave energy before wavefront reaches 2.4m (got ${beforeArrival.heightOffset.toFixed(4)})`
  );
  assert.ok(
    peakHeightSpan > 0.04,
    `expected radial stone wave span > 0.04m at 2.4m distance, got ${peakHeightSpan.toFixed(4)}`
  );
  assert.ok(maxOutwardFlow > 0.04, `expected outward wave push > 0.04 m/s, got ${maxOutwardFlow.toFixed(4)}`);
  assert.ok(maxSlope > 0.1, `expected radial slope > 0.1, got ${maxSlope.toFixed(4)}`);

  const far = sampleWaterWaveField(
    {
      x: 25,
      z: 0,
      elapsed: 3.0,
      windStrength: 0,
      swellStrength: 0,
      waterDepth: 1.0,
      waterKind: 'lake',
    },
    buffer
  );
  assert.equal(far.waveEnergy, 0);
});
