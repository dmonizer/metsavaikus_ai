import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  BASE_GAME_HOURS_PER_SEC,
  REAL_SECONDS_PER_GAME_DAY,
  WEATHER_LABELS,
  WEATHER_ORDER,
  WeatherAndSkySystem,
  attachRainShelterCover,
  createAtmosphericSkyDome,
  createNightFireflies,
  createProceduralStarfield,
  createRainStreakSystem,
  createSunbeamShafts,
} from './weatherAndSky';
import { createAtmosphericSkyDome as skyDomeBuilder } from './weather/skyDome';
import { WaterSwellTracker } from './weather/waterSwellState';
import { ShelterGeometry } from './shelterGeometry';
import type { SoundEngine } from './soundEngine';

const sound = { updateAmbience() {}, playThunder() {} } as unknown as SoundEngine;
const player = new THREE.Vector3(0, 1, 0);

function countDisposals(resource: { addEventListener(type: 'dispose', listener: () => void): void }) {
  const counter = { value: 0 };
  resource.addEventListener('dispose', () => {
    counter.value += 1;
  });
  return counter;
}

function disposeCounts(visual: { geometry: THREE.BufferGeometry; material: THREE.Material }) {
  const geometry = countDisposals(visual.geometry);
  const material = countDisposals(visual.material);
  return { geometry, material };
}

test('weather constants and labels stay authoritative on the public entry point', () => {
  assert.equal(REAL_SECONDS_PER_GAME_DAY, 1800);
  assert.equal(BASE_GAME_HOURS_PER_SEC, 24 / 1800);
  assert.deepEqual(WEATHER_ORDER, ['clear', 'mist', 'rain', 'storm']);
  assert.deepEqual(Object.keys(WEATHER_LABELS), WEATHER_ORDER);
});

test('the entry point re-exports the extracted visual builders unchanged', () => {
  assert.equal(createAtmosphericSkyDome, skyDomeBuilder);
  assert.equal(typeof createSunbeamShafts, 'function');
  assert.equal(typeof createProceduralStarfield, 'function');
  assert.equal(typeof createRainStreakSystem, 'function');
  assert.equal(typeof createNightFireflies, 'function');
  assert.equal(typeof attachRainShelterCover, 'function');
});

test('sky dome keeps its sphere, render order, uniform set and shader text', () => {
  const dome = createAtmosphericSkyDome();
  try {
    const geometry = dome.geometry;
    assert.equal(geometry.parameters.radius, 390);
    assert.equal(geometry.parameters.widthSegments, 32);
    assert.equal(geometry.parameters.heightSegments, 20);
    assert.equal(dome.mesh.renderOrder, 500);
    assert.equal(dome.mesh.frustumCulled, false);
    assert.equal(dome.material.side, THREE.BackSide);
    assert.equal(dome.material.fog, false);
    assert.deepEqual(Object.keys(dome.material.uniforms), [
      'uSunDir',
      'uZenithColor',
      'uMidSkyColor',
      'uHorizonColor',
      'uSunGlowColor',
      'uCloudBright',
      'uCloudDark',
      'uCloudCover',
      'uDayFactor',
      'uGoldenFactor',
      'uTime',
    ]);
    assert.match(dome.material.fragmentShader, /#include <tonemapping_fragment>/);
    assert.match(dome.material.fragmentShader, /#include <colorspace_fragment>/);
  } finally {
    dome.dispose();
  }
});

test('sunbeams, stars, rain and fireflies keep their seeded extents', () => {
  const sunbeams = createSunbeamShafts();
  const stars = createProceduralStarfield();
  const rain = createRainStreakSystem();
  const fireflies = createNightFireflies();
  try {
    assert.equal(sunbeams.geometry.getAttribute('position').count, 8 * 4);
    assert.equal(sunbeams.geometry.getAttribute('aSeed').count, 8 * 4);
    assert.equal(sunbeams.mesh.visible, false);
    assert.equal(sunbeams.material.blending, THREE.AdditiveBlending);

    assert.equal(stars.geometry.getAttribute('position').count, 950);
    assert.equal(stars.geometry.getAttribute('aTwinkle').count, 950);
    assert.equal(stars.points.frustumCulled, false);

    assert.equal(rain.maxCount, 760);
    assert.equal(rain.geometry.instanceCount, 480);
    assert.equal(rain.geometry.getAttribute('aSeed').count, 760);
    assert.equal(rain.mesh.visible, false);
    assert.deepEqual(Object.keys(rain.material.uniforms), [
      'uTime',
      'uRainCenter',
      'uCamFwd',
      'uWindX',
      'uFallSpeed',
      'uOpacity',
      'uColor',
    ]);
    assert.match(rain.material.fragmentShader, /\/\/ rain-cover-test/);

    assert.equal(fireflies.geometry.getAttribute('position').count, 160);
    assert.equal(fireflies.material.opacity, 0);
    assert.equal(fireflies.material.size, 0.2);
  } finally {
    sunbeams.dispose();
    stars.dispose();
    rain.dispose();
    fireflies.dispose();
  }
});

test('extracted builders repeat their seeded random draws', () => {
  const first = createProceduralStarfield();
  const second = createProceduralStarfield();
  const firstRain = createRainStreakSystem();
  const secondRain = createRainStreakSystem();
  const firstBeams = createSunbeamShafts();
  const secondBeams = createSunbeamShafts();
  const firstFireflies = createNightFireflies();
  const secondFireflies = createNightFireflies();
  try {
    assert.deepEqual(
      Array.from(first.geometry.getAttribute('position').array as Float32Array),
      Array.from(second.geometry.getAttribute('position').array as Float32Array)
    );
    assert.deepEqual(
      Array.from(firstRain.geometry.getAttribute('aSeed').array as Float32Array),
      Array.from(secondRain.geometry.getAttribute('aSeed').array as Float32Array)
    );
    assert.deepEqual(
      Array.from(firstBeams.geometry.getAttribute('aSeed').array as Float32Array),
      Array.from(secondBeams.geometry.getAttribute('aSeed').array as Float32Array)
    );
    assert.deepEqual(
      Array.from(firstFireflies.geometry.getAttribute('position').array as Float32Array),
      Array.from(secondFireflies.geometry.getAttribute('position').array as Float32Array)
    );
  } finally {
    first.dispose();
    second.dispose();
    firstRain.dispose();
    secondRain.dispose();
    firstBeams.dispose();
    secondBeams.dispose();
    firstFireflies.dispose();
    secondFireflies.dispose();
  }
});

test('each extracted visual disposes exactly its own geometry and material', () => {
  const visuals = [
    createAtmosphericSkyDome(),
    createSunbeamShafts(),
    createProceduralStarfield(),
    createRainStreakSystem(),
    createNightFireflies(),
  ];
  const counts = visuals.map(disposeCounts);
  for (const count of counts) {
    assert.equal(count.geometry.value, 0);
    assert.equal(count.material.value, 0);
  }
  for (const visual of visuals) visual.dispose();
  for (const count of counts) {
    assert.equal(count.geometry.value, 1);
    assert.equal(count.material.value, 1);
  }
});

test('the system disposes every extracted GPU resource exactly once', () => {
  const scene = new THREE.Scene();
  const system = new WeatherAndSkySystem(scene, false, 1);
  const tracked = system.group.children
    .filter((child): child is THREE.Mesh | THREE.Points => 'geometry' in child && 'material' in child)
    .map((child) => disposeCounts(child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>));
  assert.equal(tracked.length, 5);
  system.dispose();
  for (const count of tracked) {
    assert.equal(count.geometry.value, 1);
    assert.equal(count.material.value, 1);
  }
});

function findRainMesh(system: WeatherAndSkySystem): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const rain = system.group.children.find(
    (node) =>
      node instanceof THREE.Mesh &&
      node.material instanceof THREE.ShaderMaterial &&
      node.material.uniforms.uRainCenter
  );
  assert.ok(rain, 'shelter rendering fixture locates rain by the uRainCenter uniform');
  return rain as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

test('the rain mesh stays a directly discoverable group child', () => {
  const scene = new THREE.Scene();
  const system = new WeatherAndSkySystem(scene, true, 1, true);
  try {
    findRainMesh(system);
  } finally {
    system.dispose();
  }
});

test('shelter geometry patches the rain shaders once and shares its uniforms', () => {
  const scene = new THREE.Scene();
  const system = new WeatherAndSkySystem(scene, true, 1, true);
  const shelters = new ShelterGeometry();
  try {
    const material = findRainMesh(system).material;
    system.setShelterGeometry(shelters);
    system.setShelterGeometry(shelters);
    assert.equal(material.uniforms.uShelterCount, shelters.uniforms.uShelterCount);
    assert.equal(material.fragmentShader.split('varying vec3 vRainWorld;').length - 1, 1);
    assert.equal(material.fragmentShader.split('shelterContains(vRainWorld, 0.0, true)').length - 1, 1);
    assert.doesNotMatch(material.vertexShader, /shelterContains/);
  } finally {
    system.dispose();
  }
});

test('time progression and instant weather switches stay centralized in the system', () => {
  const scene = new THREE.Scene();
  const system = new WeatherAndSkySystem(scene, true, 1, true);
  try {
    system.setTimeOfDay(12);
    assert.equal(system.timeOfDay, 12);
    system.setTimeOfDay(-1);
    assert.equal(system.timeOfDay, 23);
    system.advanceTime(2);
    assert.equal(system.timeOfDay, 1);

    assert.equal(system.setWeather('storm', true), 'storm');
    assert.equal(system.isRainVisible, true);
    assert.equal(system.setWeather('clear', true), 'clear');
    assert.equal(system.isRainVisible, false);
    assert.deepEqual(
      ['clear', 'mist', 'rain', 'storm'].map(() => system.cycleWeather()),
      ['mist', 'rain', 'storm', 'clear']
    );
  } finally {
    system.dispose();
  }
});

test('update advances the clock, snaps weather fog and returns the frame state', () => {
  const scene = new THREE.Scene();
  const system = new WeatherAndSkySystem(scene, true, 1, true);
  system.windOverride = 0;
  try {
    system.setTimeOfDay(10);
    system.setWeather('clear', true);
    const clear = system.update(0.5, player, scene, sound, null);
    assert.equal(clear.timeLabel, '10:00');
    assert.equal(clear.weatherLabel, WEATHER_LABELS.clear);
    assert.equal(clear.windStrength, 0);
    assert.equal(clear.dayFactor, 1);
    assert.equal(clear.fogDensity, (scene.fog as THREE.FogExp2).density);
    assert.equal((scene.background as THREE.Color).getHex(), clear.skyHorizonColor.getHex());
    assert.ok(Math.abs(system.timeOfDay - (10 + 0.5 * BASE_GAME_HOURS_PER_SEC)) < 1e-12);

    system.windOverride = null;
    system.setWeather('mist', true);
    const mist = system.update(0.5, player, scene, sound, null);
    assert.ok(mist.fogDensity > clear.fogDensity);
    assert.ok(mist.sunColor.equals(system.sunLight.color));
    assert.ok(Math.abs(mist.sunDir.length() - 1) < 1e-9);
    assert.ok(mist.windStrength > 0);
  } finally {
    system.dispose();
  }
});

test('WaterSwellTracker delays large lazy waves until about an hour after rain or strong wind', () => {
  const tracker = new WaterSwellTracker();
  assert.equal(tracker.getStrength(), 0);

  for (let i = 0; i < 40; i++) {
    tracker.step(0.05, 'clear', 0.65);
  }
  assert.equal(tracker.getStrength(), 0);

  assert.equal(tracker.step(0.5, 'storm', 2.4), 0);
  assert.equal(tracker.step(0.25, 'storm', 2.4), 0);

  const aroundHour = tracker.step(0.3, 'clear', 0.4);
  assert.ok(aroundHour > 0.35, `expected swell after ~1h since storm, got ${aroundHour}`);

  const fullAfter = tracker.step(0.2, 'clear', 0.4);
  assert.ok(fullAfter > aroundHour, `expected swell to finish building by ~1.25h, got ${fullAfter}`);

  const decayed = tracker.step(4.0, 'clear', 0.3);
  assert.ok(decayed < fullAfter * 0.35, `expected swell to decay during calm hours, got ${decayed}`);

  const windTracker = new WaterSwellTracker();
  assert.equal(windTracker.step(0.6, 'clear', 1.8), 0);
  const windSwell = windTracker.step(0.6, 'clear', 0.3);
  assert.ok(windSwell > 0.6, `expected strong wind to trigger delayed swell, got ${windSwell}`);
});

test('WeatherAndSkySystem keeps waterSwellStrength at 0 initially and enables it after ~1h of rain/wind', () => {
  const scene = new THREE.Scene();
  const system = new WeatherAndSkySystem(scene, true, 1, true);
  try {
    system.setWeather('rain', true);
    const startRain = system.update(0.5, player, scene, sound, null);
    assert.equal(startRain.waterSwellStrength, 0);

    for (let i = 0; i < 40; i++) {
      system.update(1.0, player, scene, sound, null, undefined, 1);
    }
    const midRain = system.update(0.5, player, scene, sound, null, undefined, 1);
    assert.equal(midRain.waterSwellStrength, 0);

    system.advanceTime(1.0);
    const afterHour = system.update(0.1, player, scene, sound, null, undefined, 1);
    assert.ok(
      (afterHour.waterSwellStrength ?? 0) > 0.5,
      `expected large lazy waves after ~1h since rain, got ${afterHour.waterSwellStrength}`
    );
  } finally {
    system.dispose();
  }
});
