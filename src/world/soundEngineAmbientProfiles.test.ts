import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAmbientLayerGainTargets,
  computeAmbientSoundscapeProfile,
  resolveShelterAcoustics,
} from './soundEngine/ambientProfiles';
import { scheduleGainTarget } from './soundEngine/gainScheduling';
import type { AmbientBiomeId, AmbientShelter, AmbientWeather } from './soundEngine/types';

test('computeAmbientSoundscapeProfile preserves the ecology table across biome, weather, hour and shelter', () => {
  const table: Array<
    [AmbientBiomeId, AmbientWeather, number, AmbientShelter, [number, number, number, number, number, number]]
  > = [
    ['forest', 'clear', 0, 'outdoor', [0, 13.6, 0, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 4.2, 'outdoor', [0.54, 13.28, 0, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 6.5, 'outdoor', [18.23, 0, 0, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 6.8, 'outdoor', [18.23, 0, 0, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 9, 'outdoor', [16.81, 0.01, 2.75, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 12, 'outdoor', [13.16, 0.62, 5.49, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 15.5, 'outdoor', [13.12, 3.81, 5.9, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 17.5, 'outdoor', [13.12, 2.11, 7.78, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 19.2, 'outdoor', [13.12, 6.02, 8.07, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 21, 'outdoor', [1.14, 13.6, 7.65, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 23, 'outdoor', [0, 13.6, 0.91, 0.85, 0.75, 0.8]],
    ['thicket', 'clear', 10, 'outdoor', [15.39, 0.03, 6.88, 0.85, 0.75, 0.8]],
    ['swamp', 'clear', 12, 'outdoor', [4.68, 0.26, 10.66, 0.85, 0.75, 0.8]],
    ['island', 'clear', 12, 'outdoor', [9.26, 0.7, 9.37, 0.85, 0.75, 0.8]],
    ['village', 'clear', 22.5, 'outdoor', [0, 21.6, 1.98, 0.85, 0.75, 0.8]],
    ['abandoned', 'clear', 22.5, 'outdoor', [0, 20, 2.88, 0.85, 0.75, 0.8]],
    ['road', 'clear', 22.5, 'outdoor', [0, 19.2, 2.34, 0.85, 0.75, 0.8]],
    ['forest', 'mist', 10, 'outdoor', [10.32, 0.04, 6.36, 0.85, 0.75, 0.8]],
    ['forest', 'rain', 10, 'outdoor', [2.01, 0, 0.2, 0.85, 0.75, 0.8]],
    ['forest', 'storm', 10, 'outdoor', [0, 0, 0, 0.85, 0.75, 0.8]],
    ['swamp', 'mist', 17.5, 'outdoor', [3.36, 0.71, 18.88, 0.85, 0.75, 0.8]],
    ['swamp', 'mist', 17.5, 'tent', [3.36, 0.71, 0, 0.53, 0.47, 0]],
    ['swamp', 'mist', 17.5, 'drafty_hut', [3.36, 0.71, 6.61, 0.61, 0.54, 0.28]],
    ['swamp', 'mist', 17.5, 'warm_house', [3.36, 0.71, 0, 0.27, 0.24, 0]],
    ['forest', 'clear', 6.5, 'tent', [18.23, 0, 0, 0.53, 0.47, 0]],
    ['forest', 'clear', 6.5, 'drafty_hut', [18.23, 0, 0, 0.61, 0.54, 0.28]],
    ['forest', 'clear', 6.5, 'warm_house', [18.23, 0, 0, 0.27, 0.24, 0]],
    ['forest', 'clear', 30.5, 'outdoor', [18.23, 0, 0, 0.85, 0.75, 0.8]],
    ['forest', 'clear', -3.5, 'outdoor', [4.79, 13.54, 8.07, 0.85, 0.75, 0.8]],
    ['forest', 'clear', 48, 'outdoor', [0, 13.6, 0, 0.85, 0.75, 0.8]],
  ];

  for (const [biome, weather, hourOfDay, shelter, expected] of table) {
    const profile = computeAmbientSoundscapeProfile(biome, weather, hourOfDay, shelter);
    assert.deepEqual(
      [
        profile.birdRatePerMin,
        profile.cricketRatePerMin,
        profile.insectRatePerMin,
        profile.birdGain,
        profile.cricketGain,
        profile.insectGain,
      ],
      expected,
      `${biome}/${weather}/${hourOfDay}/${shelter}`
    );
  }
});

test('computeAmbientSoundscapeProfile defaults to outdoor shelter and wraps the hour of day', () => {
  const implicit = computeAmbientSoundscapeProfile('forest', 'clear', 6.5);
  assert.deepEqual(implicit, computeAmbientSoundscapeProfile('forest', 'clear', 6.5, 'outdoor'));
  assert.deepEqual(
    computeAmbientSoundscapeProfile('swamp', 'mist', 25.75, 'tent'),
    computeAmbientSoundscapeProfile('swamp', 'mist', 1.75, 'tent')
  );
});

test('computeAmbientLayerGainTargets preserves the legacy wind and rain layer targets', () => {
  const table: Array<[string, number, AmbientShelter, boolean, { wind: number; rain: number }]> = [
    ['clear', 0, 'outdoor', false, { wind: 0.025, rain: 0 }],
    ['clear', 0.5, 'outdoor', false, { wind: 0.0675, rain: 0 }],
    ['mist', 0.35, 'tent', false, { wind: 0.033945, rain: 0 }],
    ['rain', 0.5, 'tent', false, { wind: 0.041850000000000005, rain: 0.14040000000000002 }],
    ['rain', 0.2, 'drafty_hut', false, { wind: 0.03024, rain: 0.1014 }],
    ['storm', 0.9, 'warm_house', false, { wind: 0.04263, rain: 0.1144 }],
    ['storm', 0.9, 'outdoor', false, { wind: 0.1015, rain: 0.22 }],
    ['rain', 0.6, 'outdoor', true, { wind: 0, rain: 0 }],
    ['clear', 0, 'outdoor', true, { wind: 0, rain: 0 }],
  ];

  for (const [weather, windStrength, shelter, muted, expected] of table) {
    assert.deepEqual(
      computeAmbientLayerGainTargets(weather, windStrength, shelter, muted),
      expected,
      `${weather}/${windStrength}/${shelter}/${muted}`
    );
  }
});

test('resolveShelterAcoustics preserves the per-shelter rain and wind filter targets', () => {
  const table: Array<[AmbientShelter, { rainFrequencyHz: number; rainQ: number; windFrequencyHz: number }]> = [
    ['outdoor', { rainFrequencyHz: 1850, rainQ: 0.55, windFrequencyHz: 320 }],
    ['tent', { rainFrequencyHz: 940, rainQ: 0.95, windFrequencyHz: 255 }],
    ['drafty_hut', { rainFrequencyHz: 1220, rainQ: 0.55, windFrequencyHz: 320 }],
    ['warm_house', { rainFrequencyHz: 580, rainQ: 0.85, windFrequencyHz: 210 }],
  ];

  for (const [shelter, expected] of table) {
    assert.deepEqual(resolveShelterAcoustics(shelter), expected, shelter);
  }
});

test('scheduleGainTarget cancels the pending timeline before approaching the new target', () => {
  const calls: string[] = [];

  const holding = {
    value: 0.4,
    cancelAndHoldAtTime(time: number) {
      calls.push(`hold:${time}`);
    },
    cancelScheduledValues(time: number) {
      calls.push(`cancel:${time}`);
    },
    setValueAtTime(value: number, time: number) {
      calls.push(`value:${value}:${time}`);
    },
    setTargetAtTime(target: number, time: number, timeConstant: number) {
      calls.push(`target:${target}:${time}:${timeConstant}`);
    },
  };

  scheduleGainTarget(holding, 0.25, 12, 0.45);
  assert.deepEqual(calls, ['hold:12', 'target:0.25:12:0.45']);

  calls.length = 0;
  const legacy = {
    value: 0.4,
    cancelScheduledValues(time: number) {
      calls.push(`cancel:${time}`);
    },
    setValueAtTime(value: number, time: number) {
      calls.push(`value:${value}:${time}`);
    },
    setTargetAtTime(target: number, time: number, timeConstant: number) {
      calls.push(`target:${target}:${time}:${timeConstant}`);
    },
  };

  scheduleGainTarget(legacy, 0.1, 7, 0.15);
  assert.deepEqual(calls, ['cancel:7', 'value:0.4:7', 'target:0.1:7:0.15']);
});
