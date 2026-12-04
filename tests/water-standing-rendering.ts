import * as THREE from 'three';
import { ShelterGeometry } from '../src/world/shelterGeometry';
import { createStandingWaterMaterial } from '../src/world/standingWaterShader';
import {
  buildSmoothWaterDepthTexture,
  buildWaterDiscGeometry,
} from '../src/world/waterDepthTexture';
import { createSharedWaterReflectionController } from '../src/world/waterReflection';
import { createWaterSimulation } from '../src/world/waterSimulation';
import type { SkyFrameState } from '../src/world/weatherAndSky';

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

function diffRgb(a: Uint8Array, b: Uint8Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i += 4) {
    d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  }
  return d;
}

function makeSky(windStrength: number, waterSwellStrength = 0): SkyFrameState {
  return {
    timeLabel: '12:00',
    weatherLabel: 'clear',
    lightningStrength: 0,
    windStrength,
    sunDir: new THREE.Vector3(0.35, 0.72, 0.45).normalize(),
    sunColor: new THREE.Color(0xfff4d6),
    skyTopColor: new THREE.Color(0x2e649c),
    skyHorizonColor: new THREE.Color(0x9fc2d4),
    dayFactor: 1,
    goldenFactor: 0,
    fogDensity: 0.004,
    waterSwellStrength,
  };
}

async function verify(): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.debug.onShaderError = (_gl, _prog, vs, fs) => {
    throw new Error(`Standing water shader compile error: ${vs?.toString() ?? ''} ${fs?.toString() ?? ''}`);
  };
  renderer.setSize(128, 128);

  const sim = createWaterSimulation({
    renderer,
    initialTier: 2, // 256x256 over 16m
    isSoftwareGl: true,
    allowSoftwareGl: true,
  });
  const reflection = createSharedWaterReflectionController(true, false);
  const shelters = new ShelterGeometry();
  const viewRT = new THREE.WebGLRenderTarget(128, 128);
  const rgba = new Uint8Array(128 * 128 * 4);
  const lines: string[] = [];

  const renderView = (scene: THREE.Scene, cam: THREE.PerspectiveCamera): Uint8Array => {
    renderer.setRenderTarget(viewRT);
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(viewRT, 0, 0, 128, 128, rgba);
    renderer.setRenderTarget(null);
    return rgba.slice();
  };

  // 1. Trail puddle preset: strictly ZERO wind waves even at storm wind, yet responds to live impulses
  const puddleDepthTex = buildSmoothWaterDepthTexture({
    centerX: 0,
    centerZ: 0,
    radius: 5,
    size: 64,
    rimFadeMargin: 1.0,
    rimOuterMargin: 0.2,
    sampleDepth: (wx, wz) => 0.25 - Math.hypot(wx, wz) * 0.06,
  });
  const puddleGeo = buildWaterDiscGeometry(5, 32);
  const puddleBundle = createStandingWaterMaterial({
    preset: 'trailPuddle',
    waterY: 0,
    centerX: 0,
    centerZ: 0,
    radius: 5,
    depthTexture: puddleDepthTex,
    reflectionTexture: reflection.texture,
    shelters,
    waterSimUniforms: sim.uniforms,
  });
  const puddleMesh = new THREE.Mesh(puddleGeo, puddleBundle.material);
  const puddleScene = new THREE.Scene();
  puddleScene.background = new THREE.Color(0x283226);
  const beacon = new THREE.Mesh(
    new THREE.BoxGeometry(3, 4, 1),
    new THREE.MeshBasicMaterial({ color: 0xffd24c })
  );
  beacon.position.set(0, 2.5, -3.5);
  puddleScene.add(puddleMesh, beacon);

  reflection.registerTarget({
    id: 'test_puddle',
    waterY: 0,
    centerX: 0,
    centerZ: 0,
    radius: 5,
    mesh: puddleMesh,
    material: puddleBundle.material,
    textureMatrix: puddleBundle.textureMatrix,
  });

  const puddleCam = new THREE.PerspectiveCamera(58, 1, 0.1, 60);
  puddleCam.position.set(0, 1.8, 3.2);
  puddleCam.lookAt(0, 0, -1.0);

  sim.step(0, 0, 1 / 60);
  const galeSky = makeSky(1.65);
  puddleBundle.updateEnvironment(1.0, galeSky, 'clear');
  reflection.render(renderer, puddleScene, puddleCam, true);
  const puddleWindT0 = renderView(puddleScene, puddleCam);

  puddleBundle.updateEnvironment(4.5, galeSky, 'clear');
  reflection.render(renderer, puddleScene, puddleCam, true);
  const puddleWindT1 = renderView(puddleScene, puddleCam);

  const puddleWindDiff = diffRgb(puddleWindT0, puddleWindT1);
  assert(
    puddleWindDiff === 0,
    `Expected trailPuddle to have ZERO wind waves, got pixel diff=${puddleWindDiff}`
  );

  // Inject live step/drop impulse into the calm trail puddle -> must visibly warp reflection
  sim.pushImpulse({ x: 0, z: -0.5, radius: 0.45, strength: -0.95, foam: 0.7 });
  for (let i = 0; i < 14; i++) sim.step(0, 0, 1 / 60);
  const puddleRippled = renderView(puddleScene, puddleCam);
  const puddleImpulseDiff = diffRgb(puddleWindT1, puddleRippled);
  assert(
    puddleImpulseDiff > 1500,
    `Expected live impulse to visibly ripple calm trailPuddle, diff=${puddleImpulseDiff}`
  );
  lines.push(`trail-puddle: windDiff=${puddleWindDiff} impulseDiff=${puddleImpulseDiff}`);

  reflection.unregisterTarget('test_puddle');
  puddleBundle.dispose();
  puddleGeo.dispose();
  puddleDepthTex.dispose();
  beacon.geometry.dispose();
  (beacon.material as THREE.Material).dispose();

  // 2. Shared dynamic planar reflection switching (bog at y=0 vs hill lake at y=5) + shelter rain occlusion
  sim.reset();
  sim.step(0, 0, 1 / 60);

  const sharedScene = new THREE.Scene();
  sharedScene.background = new THREE.Color(0x1e2c22);

  const bogDepth = buildSmoothWaterDepthTexture({
    centerX: 0,
    centerZ: -80,
    radius: 20,
    size: 64,
    rimFadeMargin: 5,
    rimOuterMargin: 0.5,
    sampleDepth: (wx, wz) => 1.2 - Math.hypot(wx, wz + 80) * 0.08,
  });
  const lakeDepth = buildSmoothWaterDepthTexture({
    centerX: 0,
    centerZ: 0,
    radius: 18,
    size: 64,
    rimFadeMargin: 4,
    rimOuterMargin: 0.5,
    sampleDepth: (wx, wz) => 1.5 - Math.hypot(wx, wz) * 0.11,
  });

  const bogGeo = buildWaterDiscGeometry(20, 32);
  const lakeGeo = buildWaterDiscGeometry(18, 32);

  const bogBundle = createStandingWaterMaterial({
    preset: 'bogPool',
    waterY: 0,
    centerX: 0,
    centerZ: -80,
    radius: 20,
    depthTexture: bogDepth,
    reflectionTexture: reflection.texture,
    shelters,
    waterSimUniforms: sim.uniforms,
  });
  const lakeBundle = createStandingWaterMaterial({
    preset: 'freshwaterLake',
    waterY: 5.0,
    centerX: 0,
    centerZ: 0,
    radius: 18,
    depthTexture: lakeDepth,
    reflectionTexture: reflection.texture,
    shelters,
    waterSimUniforms: sim.uniforms,
  });

  const bogMesh = new THREE.Mesh(bogGeo, bogBundle.material);
  bogMesh.position.set(0, 0, -80);
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeBundle.material);
  lakeMesh.position.set(0, 5.0, 0);

  const lakeLandmark = new THREE.Mesh(
    new THREE.BoxGeometry(8, 7, 2),
    new THREE.MeshBasicMaterial({ color: 0xff5a36 })
  );
  lakeLandmark.position.set(0, 9.0, -8.0);
  sharedScene.add(bogMesh, lakeMesh, lakeLandmark);

  reflection.registerTarget({
    id: 'bog_water',
    waterY: 0,
    centerX: 0,
    centerZ: -80,
    radius: 20,
    mesh: bogMesh,
    material: bogBundle.material,
    textureMatrix: bogBundle.textureMatrix,
  });
  reflection.registerTarget({
    id: 'freshwater_lake_0',
    waterY: 5.0,
    centerX: 0,
    centerZ: 0,
    radius: 18,
    mesh: lakeMesh,
    material: lakeBundle.material,
    textureMatrix: lakeBundle.textureMatrix,
  });

  const lakeCam = new THREE.PerspectiveCamera(58, 1, 0.1, 150);
  lakeCam.position.set(0, 7.6, 8.5);
  lakeCam.lookAt(0, 5.0, -3.0);

  const calmSky = makeSky(0.18);
  lakeBundle.updateEnvironment(2.0, calmSky, 'clear');
  bogBundle.updateEnvironment(2.0, calmSky, 'clear');

  const ranRefl = reflection.render(renderer, sharedScene, lakeCam, true);
  assert(ranRefl, 'Expected shared planar reflection to run for visible freshwater lake');
  assert(
    reflection.getActiveTargetId() === 'freshwater_lake_0',
    `Expected reflection to snap to freshwater_lake_0, got ${reflection.getActiveTargetId()}`
  );
  const lakeWithRefl = renderView(sharedScene, lakeCam);

  reflection.render(renderer, sharedScene, lakeCam, false);
  const lakeNoRefl = renderView(sharedScene, lakeCam);
  const lakeReflDiff = diffRgb(lakeWithRefl, lakeNoRefl);
  assert(
    lakeReflDiff > 3000,
    `Expected freshwater lake planar reflection to visibly mirror landmark, diff=${lakeReflDiff}`
  );

  // Re-enable reflection and inject live Phase 01 wake into the lake -> warps reflection
  reflection.render(renderer, sharedScene, lakeCam, true);
  sim.pushImpulse({ x: 0, z: 0.0, radius: 0.8, strength: -1.1, foam: 0.75 });
  for (let i = 0; i < 16; i++) sim.step(0, 0, 1 / 60);
  const lakeRippled = renderView(sharedScene, lakeCam);
  const lakeWakeDiff = diffRgb(lakeWithRefl, lakeRippled);
  assert(
    lakeWakeDiff > 1500,
    `Expected live wake to distort freshwater lake reflection, diff=${lakeWakeDiff}`
  );

  // Shelter rain occlusion on freshwater lake
  sim.reset();
  sim.step(0, 0, 1 / 60);
  const stormSky = makeSky(0.25);
  for (let i = 0; i < 25; i++) lakeBundle.updateEnvironment(5.0 + i * 0.02, stormSky, 'storm');
  reflection.render(renderer, sharedScene, lakeCam, true);
  const lakeStormExposed = renderView(sharedScene, lakeCam);

  shelters.add({
    id: 'lake-rain-roof',
    x: 0,
    z: 0,
    yaw: 0,
    halfW: 16,
    halfD: 16,
    floorY: 4.0,
    roofOnly: true,
    roof: { eaveY: 11.0, rise: 1.5, axis: 'x' },
  });
  const lakeStormCovered = renderView(sharedScene, lakeCam);
  shelters.remove('lake-rain-roof');
  const lakeRainShelterDiff = diffRgb(lakeStormExposed, lakeStormCovered);
  assert(
    lakeRainShelterDiff > 1500,
    `Expected shelter roof to occlude storm rain ripples on lake, diff=${lakeRainShelterDiff}`
  );

  // Storm rain vs light rain surface difference + delayed lazy swell check
  const lightRainSky = makeSky(0.45, 0);
  for (let i = 0; i < 30; i++) lakeBundle.updateEnvironment(5.5 + i * 0.02, lightRainSky, 'rain');
  const lakeLightRain = renderView(sharedScene, lakeCam);
  const rainIntensityDiff = diffRgb(lakeLightRain, lakeStormExposed);
  assert(
    rainIntensityDiff > 1200,
    `Expected heavy rain surface to differ clearly from light rain, diff=${rainIntensityDiff}`
  );

  const calmNoSwell = makeSky(0.18, 0);
  const calmWithSwell = makeSky(0.18, 1.0);
  for (let i = 0; i < 30; i++) lakeBundle.updateEnvironment(3.2 + i * 0.02, calmNoSwell, 'clear');
  reflection.render(renderer, sharedScene, lakeCam, true);
  const lakeNoSwellView = renderView(sharedScene, lakeCam);
  for (let i = 0; i < 30; i++) lakeBundle.updateEnvironment(3.2 + i * 0.02, calmWithSwell, 'clear');
  const lakeSwellView = renderView(sharedScene, lakeCam);
  const swellDiff = diffRgb(lakeNoSwellView, lakeSwellView);
  assert(
    swellDiff > 1500,
    `Expected waterSwellStrength=1 to produce visible lazy swells on calm water, diff=${swellDiff}`
  );

  // Organic edge feathering check: verify translucent intermediate alpha pixels exist along shore
  const shoreCam = new THREE.PerspectiveCamera(55, 1, 0.1, 120);
  shoreCam.position.set(13.5, 9.5, 0);
  shoreCam.lookAt(13.5, 5.0, 0);
  const shoreRgba = renderView(sharedScene, shoreCam);
  let translucentShoreCount = 0;
  for (let i = 0; i < shoreRgba.length; i += 4) {
    // Background is (30, 44, 34); pixels blended smoothly with water fall between pure bg and solid water
    const dr = Math.abs(shoreRgba[i] - 30) + Math.abs(shoreRgba[i + 1] - 44) + Math.abs(shoreRgba[i + 2] - 34);
    if (dr > 8 && dr < 140) translucentShoreCount++;
  }
  assert(
    translucentShoreCount > 200,
    `Expected smooth organic shoreline feathering pixels, got ${translucentShoreCount}`
  );

  const nightStormSky: SkyFrameState = {
    timeLabel: '01:00',
    weatherLabel: 'storm',
    lightningStrength: 0,
    windStrength: 1.5,
    sunDir: new THREE.Vector3(0.2, -0.45, 0.3).normalize(),
    sunColor: new THREE.Color(0x182230),
    skyTopColor: new THREE.Color(0x060b12),
    skyHorizonColor: new THREE.Color(0x0e1822),
    dayFactor: 0,
    goldenFactor: 0,
    fogDensity: 0.008,
  };
  sharedScene.background = new THREE.Color(0x090f16);
  lakeLandmark.visible = false;
  for (let i = 0; i < 25; i++) {
    lakeBundle.updateEnvironment(7.0 + i * 0.04, nightStormSky, 'storm');
    bogBundle.updateEnvironment(7.0 + i * 0.04, nightStormSky, 'storm');
  }
  reflection.render(renderer, sharedScene, lakeCam, false);
  reflection.render(renderer, sharedScene, lakeCam, true);
  const nightStormRgba = renderView(sharedScene, lakeCam);
  let maxNightChannel = 0;
  for (let i = 0; i < nightStormRgba.length; i += 4) {
    maxNightChannel = Math.max(maxNightChannel, nightStormRgba[i], nightStormRgba[i + 1], nightStormRgba[i + 2]);
  }
  assert(
    maxNightChannel < 12,
    `Expected dark moonlit night-storm water with no glowing foam or body, got maxChannel=${maxNightChannel}`
  );

  const nightClearSky: SkyFrameState = {
    timeLabel: '01:00',
    weatherLabel: 'clear',
    lightningStrength: 0,
    windStrength: 0.18,
    sunDir: new THREE.Vector3(0.2, -0.45, 0.3).normalize(),
    sunColor: new THREE.Color(0x182230),
    skyTopColor: new THREE.Color(0x050912),
    skyHorizonColor: new THREE.Color(0x111a26),
    dayFactor: 0,
    goldenFactor: 0,
    fogDensity: 0.006,
  };
  sim.reset();
  sim.step(13.0, 0.0, 1 / 60);
  for (let i = 0; i < 25; i++) {
    lakeBundle.updateEnvironment(8.0 + i * 0.04, nightClearSky, 'clear');
    bogBundle.updateEnvironment(8.0 + i * 0.04, nightClearSky, 'clear');
  }
  reflection.render(renderer, sharedScene, shoreCam, false);
  reflection.render(renderer, sharedScene, shoreCam, true);
  const nightClearBankRgba = renderView(sharedScene, shoreCam);
  let maxNightClearBank = 0;
  for (let i = 0; i < nightClearBankRgba.length; i += 4) {
    maxNightClearBank = Math.max(
      maxNightClearBank,
      nightClearBankRgba[i],
      nightClearBankRgba[i + 1],
      nightClearBankRgba[i + 2]
    );
  }
  assert(
    maxNightClearBank < 10,
    `Expected dark shallow lake water near bank at clear night, got maxChannel=${maxNightClearBank}`
  );

  const nightRainSky: SkyFrameState = {
    timeLabel: '01:00',
    weatherLabel: 'rain',
    lightningStrength: 0,
    windStrength: 1.15,
    sunDir: new THREE.Vector3(0.2, -0.45, 0.3).normalize(),
    sunColor: new THREE.Color(0x182230),
    skyTopColor: new THREE.Color(0x050912),
    skyHorizonColor: new THREE.Color(0x111a26),
    dayFactor: 0,
    goldenFactor: 0,
    fogDensity: 0.012,
  };
  sim.reset();
  sim.pushImpulse({ x: 12.6, z: 0.0, radius: 0.35, strength: -0.65, foam: 0.7 });
  for (let i = 0; i < 8; i++) sim.step(13.0, 0.0, 1 / 60);
  for (let i = 0; i < 25; i++) {
    lakeBundle.updateEnvironment(9.0 + i * 0.04, nightRainSky, 'rain');
    bogBundle.updateEnvironment(9.0 + i * 0.04, nightRainSky, 'rain');
  }
  reflection.render(renderer, sharedScene, shoreCam, false);
  reflection.render(renderer, sharedScene, shoreCam, true);
  const nightRainBankRgba = renderView(sharedScene, shoreCam);
  let maxNightRainBank = 0;
  for (let i = 0; i < nightRainBankRgba.length; i += 4) {
    maxNightRainBank = Math.max(
      maxNightRainBank,
      nightRainBankRgba[i],
      nightRainBankRgba[i + 1],
      nightRainBankRgba[i + 2]
    );
  }
  assert(
    maxNightRainBank < 10 && maxNightRainBank <= maxNightClearBank + 1,
    `Expected dark shallow lake water near bank during night rain (clear=${maxNightClearBank}, rain=${maxNightRainBank})`
  );
  lakeLandmark.visible = true;
  sharedScene.background = new THREE.Color(0x1e2c22);

  lines.push(
    `freshwater-lake: reflDiff=${lakeReflDiff} wakeDiff=${lakeWakeDiff} rainShelterDiff=${lakeRainShelterDiff} rainIntensityDiff=${rainIntensityDiff} swellDiff=${swellDiff} shoreBlendPx=${translucentShoreCount} maxNightStormRgb=${maxNightChannel} maxNightClearBankRgb=${maxNightClearBank} maxNightRainBankRgb=${maxNightRainBank}`
  );

  lakeLandmark.geometry.dispose();
  (lakeLandmark.material as THREE.Material).dispose();
  bogBundle.dispose();
  lakeBundle.dispose();
  bogGeo.dispose();
  lakeGeo.dispose();
  bogDepth.dispose();
  lakeDepth.dispose();
  viewRT.dispose();
  shelters.dispose();
  reflection.dispose();
  sim.dispose();
  renderer.dispose();

  const el = document.getElementById('results')!;
  el.textContent = lines.join('\n');
  el.dataset.status = 'passed';
}

verify().catch((err) => {
  const el = document.getElementById('results')!;
  el.textContent = String(err instanceof Error ? err.stack ?? err.message : err);
  el.dataset.status = 'failed';
});
