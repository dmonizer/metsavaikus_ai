import * as THREE from 'three';
import { SoundEngine } from '../../world/soundEngine';
import {
  createSimulatorSoundscape,
  loadSoundscapeSnapshotFromStorage,
} from '../../world/soundscapeAdapter';
import { WeatherAndSkySystem } from '../../world/weatherAndSky';
import type { WebAudioHybridBackend } from '../../soundscape/audioBackend';
import { createOutdoorEnvScene } from '../runtime/gpuAndQuality';
import type { WorldRuntime } from './metsavaikusWorldRuntime';

export function createWorldRenderer(): THREE.WebGLRenderer {
  return new THREE.WebGLRenderer({
    alpha: false,
    antialias: false,
    stencil: false,
    powerPreference: 'high-performance',
  });
}

export function reportDisplayMetrics(runtime: WorldRuntime): void {
  runtime.callbacksRef.current.onDisplayMetrics?.({
    autoDpr: runtime.qualityCtrl.dprSteps[0],
    viewportW: window.innerWidth,
    viewportH: window.innerHeight,
  });
}

export function attachWorldRenderResources(runtime: WorldRuntime): void {

  runtime.renderer.setSize(window.innerWidth, window.innerHeight);
  runtime.renderer.setPixelRatio(runtime.qualityCtrl.currentDpr);
  runtime.renderer.outputColorSpace = THREE.SRGBColorSpace;
  runtime.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  runtime.renderer.toneMappingExposure = 1.12;
  runtime.renderer.shadowMap.enabled = true;
  runtime.renderer.shadowMap.type = THREE.PCFShadowMap;
  runtime.renderer.shadowMap.autoUpdate = false;
  runtime.renderer.shadowMap.needsUpdate = true;
  runtime.renderer.domElement.tabIndex = 0;
  runtime.renderer.domElement.style.display = 'block';
  runtime.renderer.domElement.style.width = '100%';
  runtime.renderer.domElement.style.height = '100%';
  runtime.renderer.domElement.dataset.worldSeed = String(runtime.worldSeed);
  runtime.mountEl.appendChild(runtime.renderer.domElement);

  runtime.scene = new THREE.Scene();
  runtime.camera = new THREE.PerspectiveCamera(
    72,
    window.innerWidth / window.innerHeight,
    0.1,
    460
  );

  runtime.envTarget = null;
  if (!runtime.gpu.isLowPowerGpu) {
    const pmremGenerator = new THREE.PMREMGenerator(runtime.renderer);
    const outdoorEnv = createOutdoorEnvScene();
    runtime.envTarget = pmremGenerator.fromScene(outdoorEnv, 0.03);
    runtime.scene.environment = runtime.envTarget.texture;
    outdoorEnv.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (m.material as THREE.Material).dispose();
    });
    pmremGenerator.dispose();
  }

  // Keep flashlight visible=true forever (intensity=0 when off) so NUM_SPOT_LIGHTS never recompiles
  runtime.flashlight = new THREE.SpotLight(0xfff1cc, 0, 38, Math.PI / 5.5, 0.45, 1.4);
  runtime.flashlight.visible = true;
  runtime.flashlight.position.set(0, 0, 0);
  runtime.camera.add(runtime.flashlight);
  runtime.camera.add(runtime.flashlight.target);
  runtime.flashlight.target.position.set(0, -0.05, -5);
}

export function attachWorldAudioWeatherResources(runtime: WorldRuntime): void {
  runtime.sound = new SoundEngine();
  runtime.soundscape = createSimulatorSoundscape({ seed: runtime.worldSeed });
  runtime.audioBackend = runtime.soundscape.backend as WebAudioHybridBackend;
  runtime.sound.attachSoundscapeEngine(runtime.soundscape.engine, runtime.audioBackend);
  loadSoundscapeSnapshotFromStorage(runtime.worldSeed, runtime.soundscape.engine);

  runtime.weatherSky = new WeatherAndSkySystem(
    runtime.scene,
    runtime.gpu.isSoftwareGl,
    runtime.qualityCtrl.currentDpr,
    runtime.gpu.isLowPowerGpu
  );

  runtime.refreshQualitySceneNow = null;
  runtime.qualityCtrl.applyQualityProfileToScene(
    runtime.qualityCtrl.governor.getProfile(),
    runtime.renderer,
    runtime.weatherSky,
    runtime.refreshQualitySceneNow,
    true
  );

  runtime.simClockMs = runtime.weatherSky.timeOfDay * 3_600_000;
  runtime.simDay = 1;
  runtime.prevSkyHour = runtime.weatherSky.timeOfDay;
  runtime.lastSnapshotSaveSec = 0;

  runtime.weatherSky.setOnThunderCallback((tx, ty, tz, intensity) => {
    runtime.soundscape.engine.emitEvent({
      type: 'weather.thunder',
      origin: 'environment',
      simulationTimestamp: runtime.simClockMs,
      position: { x: tx, y: ty, z: tz },
      intensity,
      correlationId: `thunder_${Math.round(runtime.simClockMs)}`,
      dedupeKey: `thunder_${Math.floor(runtime.simClockMs / 250)}`,
      dedupeWindowMs: 250,
      payload: { weather: runtime.weatherSky.currentWeather },
    });
  });

  runtime.simClockMs = runtime.weatherSky.timeOfDay * 3_600_000;
  runtime.simDay = 1;
  runtime.prevSkyHour = runtime.weatherSky.timeOfDay;
  runtime.lastSnapshotSaveSec = 0;
  runtime.lastObservedWeather = runtime.weatherSky.currentWeather;
}
