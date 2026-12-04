import { ShelterGeometry } from './shelterGeometry';
import * as THREE from 'three';
import { getSwampFactor } from './terrainMath';
import { AmbientShelter, SoundEngine } from './soundEngine';
import { getWeatherWindProfile } from '../game/gameLogic';
import { getWeatherLabel } from '../i18n/i18n';
import { SkyDome, createAtmosphericSkyDome } from './weather/skyDome';
import { SunbeamShafts, createSunbeamShafts } from './weather/sunbeamShafts';
import { Starfield, createProceduralStarfield } from './weather/starfield';
import {
  RainStreaks,
  attachRainShelterCover,
  createRainStreakSystem,
} from './weather/rainStreaks';
import { Fireflies, createNightFireflies } from './weather/fireflies';
import { WaterSwellTracker } from './weather/waterSwellState';

export { createAtmosphericSkyDome } from './weather/skyDome';
export type { SkyDome } from './weather/skyDome';
export { createSunbeamShafts } from './weather/sunbeamShafts';
export type { SunbeamShafts } from './weather/sunbeamShafts';
export { createProceduralStarfield } from './weather/starfield';
export type { Starfield } from './weather/starfield';
export { attachRainShelterCover, createRainStreakSystem } from './weather/rainStreaks';
export type { RainStreaks } from './weather/rainStreaks';
export { createNightFireflies } from './weather/fireflies';
export type { Fireflies } from './weather/fireflies';

export type WeatherId = 'clear' | 'mist' | 'rain' | 'storm';

export const REAL_SECONDS_PER_GAME_DAY = 30 * 60;
export const BASE_GAME_HOURS_PER_SEC = 24 / REAL_SECONDS_PER_GAME_DAY;

export const WEATHER_ORDER: WeatherId[] = ['clear', 'mist', 'rain', 'storm'];

export const WEATHER_LABELS: Record<WeatherId, string> = {
  clear: 'Clear',
  mist: 'Overcast & Bog Mist',
  rain: 'Rain',
  storm: 'Thunderstorm',
};

export interface SkyFrameState {
  timeLabel: string;
  weatherLabel: string;
  lightningStrength: number;
  windStrength: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  skyTopColor: THREE.Color;
  skyHorizonColor: THREE.Color;
  dayFactor: number;
  goldenFactor: number;
  fogDensity: number;
  waterSwellStrength?: number;
}

export class WeatherAndSkySystem {
  readonly group = new THREE.Group();
  readonly hemiLight: THREE.HemisphereLight;
  readonly sunLight: THREE.DirectionalLight;

  private readonly skyDome: SkyDome;
  private readonly sunbeams: SunbeamShafts;
  private readonly stars: Starfield;
  private readonly rain: RainStreaks;
  private readonly fireflies: Fireflies;

  timeOfDay = 9.25; // 09:15 crisp Baltic morning sun
  weatherIdx = 0;
  windOverride: number | null = null;
  private weatherTimer = 95;
  private lightningFlash = 0;
  private elapsed = 0;
  private lastWindStrength = 0;
  private readonly waterSwell = new WaterSwellTracker();

  private readonly isSoftwareGl: boolean;
  private readonly isLowPowerGpu: boolean;
  private readonly shadowRes: number;
  private shadowExtent = 36;
  private shadowTexelSize: number;

  // Reusable colors & vectors (zero per-frame GC allocation)
  private readonly sunDir = new THREE.Vector3(0.5, 0.55, 0.35).normalize();
  private readonly zenithDayClear = new THREE.Color(0x285d96);
  private readonly zenithDayOvercast = new THREE.Color(0x52626d);
  private readonly zenithGolden = new THREE.Color(0x2f5388);
  private readonly zenithNight = new THREE.Color(0x050912);

  private readonly midDayClear = new THREE.Color(0x6c9cc4);
  private readonly midDayOvercast = new THREE.Color(0x74828b);
  private readonly midGolden = new THREE.Color(0xdf8f58);
  private readonly midNight = new THREE.Color(0x0c1422);

  private readonly horizDayClear = new THREE.Color(0xb9d1df);
  private readonly horizDayOvercast = new THREE.Color(0x909ca3);
  private readonly horizGolden = new THREE.Color(0xf7be7c);
  private readonly horizNight = new THREE.Color(0x111a26);

  private readonly curZenith = new THREE.Color();
  private readonly curMid = new THREE.Color();
  private readonly curHorizon = new THREE.Color();
  private readonly curSunCol = new THREE.Color();
  private readonly tmpSunsetTint = new THREE.Color(0xff9a52);
  private readonly tmpCloudBright = new THREE.Color();
  private readonly tmpCloudDark = new THREE.Color();
  private readonly tmpHemiSky = new THREE.Color();
  private readonly tmpHemiGround = new THREE.Color();

  constructor(
    scene: THREE.Scene,
    isSoftwareGl: boolean,
    pixelRatio: number,
    isLowPowerGpu = false
  ) {
    this.isSoftwareGl = isSoftwareGl;
    this.isLowPowerGpu = isLowPowerGpu;
    const shadowRes = isLowPowerGpu ? 768 : 1024;
    this.shadowRes = shadowRes;
    this.shadowTexelSize = (this.shadowExtent * 2) / shadowRes;

    scene.background = new THREE.Color(0xb9d1df);
    scene.fog = new THREE.FogExp2(0xb9d1df, 0.0068);

    this.hemiLight = new THREE.HemisphereLight(0xbcd8ee, 0x38472b, 0.72);
    this.group.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 3.0);
    this.sunLight.castShadow = !isSoftwareGl;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 165;
    const dShadow = this.shadowExtent;
    this.sunLight.shadow.camera.left = -dShadow;
    this.sunLight.shadow.camera.right = dShadow;
    this.sunLight.shadow.camera.top = dShadow;
    this.sunLight.shadow.camera.bottom = -dShadow;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.026;
    this.sunLight.shadow.radius = 1.5;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    this.skyDome = createAtmosphericSkyDome();
    this.group.add(this.skyDome.mesh);

    this.sunbeams = createSunbeamShafts();
    this.group.add(this.sunbeams.mesh);

    this.stars = createProceduralStarfield();
    this.stars.material.uniforms.uPixelRatio.value = pixelRatio;
    this.group.add(this.stars.points);

    this.rain = createRainStreakSystem();
    this.group.add(this.rain.mesh);

    this.fireflies = createNightFireflies();
    this.group.add(this.fireflies.points);

    scene.add(this.group);
  }

  get currentWeather(): WeatherId {
    return WEATHER_ORDER[this.weatherIdx];
  }

  get isSunCastingShadow(): boolean {
    return !this.isSoftwareGl && this.sunLight.shadow.intensity > 0.02;
  }

  get isSunbeamsVisible(): boolean {
    return this.sunbeams.mesh.visible;
  }

  get isRainVisible(): boolean {
    return this.rain.mesh.visible;
  }

  advanceTime(hours = 2): void {
    this.timeOfDay = (this.timeOfDay + hours) % 24;
    if (hours > 0) {
      this.waterSwell.step(hours, this.currentWeather, this.lastWindStrength);
    }
  }

  setTimeOfDay(hour: number): void {
    this.timeOfDay = ((hour % 24) + 24) % 24;
  }

  private readonly cCloudGold = new THREE.Color(0xffcfa0);
  private readonly cCloudOvercastBright = new THREE.Color(0x9ca7b0);
  private readonly cCloudNightBright = new THREE.Color(0x162030);
  private readonly cCloudGoldDark = new THREE.Color(0x8c6258);
  private readonly cCloudOvercastDark = new THREE.Color(0x525d66);
  private readonly cCloudNightDark = new THREE.Color(0x090f18);
  private readonly cHemiSkyDay = new THREE.Color(0xdcebf7);
  private readonly cHemiGroundGold = new THREE.Color(0x4a3f26);
  private readonly cHemiGroundNight = new THREE.Color(0x0b1014);

  setShelterGeometry(shelters: ShelterGeometry): void {
    attachRainShelterCover(this.rain, shelters);
  }

  private snapFogNextFrame = false;
  private onThunderCallback:
    | ((x: number, y: number, z: number, intensity: number) => void)
    | null = null;

  setOnThunderCallback(
    cb: ((x: number, y: number, z: number, intensity: number) => void) | null
  ): void {
    this.onThunderCallback = cb;
  }

  setWeather(weather: WeatherId, instant = false): WeatherId {
    const idx = WEATHER_ORDER.indexOf(weather);
    if (idx >= 0) {
      this.weatherIdx = idx;
      this.weatherTimer = 85;
      if (instant) {
        const targetRain = weather === 'storm' ? 0.84 : weather === 'rain' ? 0.66 : 0.0;
        this.rain.material.uniforms.uOpacity.value = targetRain;
        this.rain.mesh.visible = targetRain > 0.015;
        this.snapFogNextFrame = true;
      }
    }
    return this.currentWeather;
  }

  cycleWeather(): WeatherId {
    this.weatherIdx = (this.weatherIdx + 1) % WEATHER_ORDER.length;
    this.weatherTimer = 85;
    return this.currentWeather;
  }

  setPixelRatio(pr: number): void {
    this.stars.material.uniforms.uPixelRatio.value = pr;
  }

  setShaderCompilePreview(enabled: boolean): void {
    this.stars.points.visible = enabled;
    this.rain.mesh.visible = enabled;
    this.fireflies.points.visible = enabled;
    this.sunbeams.mesh.visible = enabled;
  }

  setShadowExtent(extent: number): boolean {
    const clamped = Math.max(20, Math.min(72, Math.round(extent)));
    if (Math.abs(clamped - this.shadowExtent) < 0.5) return false;
    this.shadowExtent = clamped;
    this.shadowTexelSize = (clamped * 2) / this.shadowRes;
    const cam = this.sunLight.shadow.camera;
    cam.left = -clamped;
    cam.right = clamped;
    cam.top = clamped;
    cam.bottom = -clamped;
    cam.updateProjectionMatrix();
    this.sunLight.shadow.needsUpdate = true;
    return true;
  }

  update(
    dt: number,
    playerPos: THREE.Vector3,
    scene: THREE.Scene,
    sound: SoundEngine,
    flashEl: HTMLElement | null,
    camForward?: THREE.Vector3,
    timeScale = 1,
    shelter: AmbientShelter = 'outdoor',
    fogDensityScale = 1.0
  ): SkyFrameState {
    const scaledCloudDt = dt * (timeScale > 1 ? Math.min(14, timeScale * 0.4) : 1);
    this.elapsed += scaledCloudDt;
    this.timeOfDay = (this.timeOfDay + dt * BASE_GAME_HOURS_PER_SEC * timeScale) % 24;

    if (timeScale <= 1.5) {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherIdx = (this.weatherIdx + 1 + Math.floor(Math.random() * 2)) % WEATHER_ORDER.length;
        this.weatherTimer = 60 + Math.random() * 75;
      }
    }

    const weather = this.currentWeather;
    const sunAngle = ((this.timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    // Authentic Estonian 59°N latitude sun arc tilted toward southern sky (+Z)
    this.sunDir.set(sunX * 0.92, sunY, 0.39).normalize();

    const sunDist = 118;
    // Texel-snap shadow frustum target so ground shadows stay crisp and shimmer-free while walking
    const snap = this.shadowTexelSize;
    const snapX = Math.round(playerPos.x / snap) * snap;
    const snapZ = Math.round(playerPos.z / snap) * snap;
    const snapY = Math.round(playerPos.y / snap) * snap;
    this.sunLight.target.position.set(snapX, snapY, snapZ);
    this.sunLight.position.set(
      snapX + this.sunDir.x * sunDist,
      snapY + Math.max(12, this.sunDir.y * sunDist),
      snapZ + this.sunDir.z * sunDist
    );
    this.sunLight.target.updateMatrixWorld();

    this.skyDome.mesh.position.copy(playerPos);
    this.stars.points.position.copy(playerPos);
    this.sunbeams.mesh.position.set(playerPos.x, playerPos.y, playerPos.z);

    const dayFactor = THREE.MathUtils.clamp((sunY + 0.1) / 0.42, 0, 1);
    const goldenFactor = THREE.MathUtils.clamp(1 - Math.abs(sunY - 0.14) / 0.28, 0, 1);
    const overcastAmt =
      weather === 'clear' ? 0.0 : weather === 'mist' ? 0.55 : weather === 'rain' ? 0.82 : 0.96;

    // 3-stop atmospheric sky palette blended across day/night, golden hour, and cloud cover
    this.curZenith
      .copy(this.zenithDayClear)
      .lerp(this.zenithDayOvercast, overcastAmt)
      .lerp(this.zenithGolden, goldenFactor * (1 - overcastAmt * 0.65) * 0.65);
    this.curZenith.lerp(this.zenithNight, 1 - dayFactor);

    this.curMid
      .copy(this.midDayClear)
      .lerp(this.midDayOvercast, overcastAmt)
      .lerp(this.midGolden, goldenFactor * (1 - overcastAmt * 0.55) * 0.7);
    this.curMid.lerp(this.midNight, 1 - dayFactor);

    this.curHorizon
      .copy(this.horizDayClear)
      .lerp(this.horizDayOvercast, overcastAmt)
      .lerp(this.horizGolden, goldenFactor * (1 - overcastAmt * 0.55) * 0.78);
    this.curHorizon.lerp(this.horizNight, 1 - dayFactor);

    if (weather === 'storm') {
      this.curZenith.multiplyScalar(0.55);
      this.curMid.multiplyScalar(0.58);
      this.curHorizon.multiplyScalar(0.62);
    }

    // Cloud shading colors (zero per-frame allocations)
    this.tmpCloudBright
      .setHex(0xf8fafc)
      .lerp(this.cCloudGold, goldenFactor * (1 - overcastAmt * 0.5) * 0.75)
      .lerp(this.cCloudOvercastBright, overcastAmt * 0.6)
      .lerp(this.cCloudNightBright, 1 - dayFactor);
    this.tmpCloudDark
      .setHex(0x889cb0)
      .lerp(this.cCloudGoldDark, goldenFactor * (1 - overcastAmt * 0.5) * 0.55)
      .lerp(this.cCloudOvercastDark, overcastAmt * 0.75)
      .lerp(this.cCloudNightDark, 1 - dayFactor);
    if (weather === 'storm') {
      this.tmpCloudBright.multiplyScalar(0.56);
      this.tmpCloudDark.multiplyScalar(0.5);
    }

    const skyU = this.skyDome.material.uniforms;
    skyU.uSunDir.value.copy(this.sunDir);
    skyU.uZenithColor.value.copy(this.curZenith);
    skyU.uMidSkyColor.value.copy(this.curMid);
    skyU.uHorizonColor.value.copy(this.curHorizon);
    skyU.uCloudBright.value.copy(this.tmpCloudBright);
    skyU.uCloudDark.value.copy(this.tmpCloudDark);
    const targetCloud =
      weather === 'clear' ? 0.46 : weather === 'mist' ? 0.68 : weather === 'rain' ? 0.88 : 0.96;
    skyU.uCloudCover.value = THREE.MathUtils.lerp(skyU.uCloudCover.value, targetCloud, Math.min(1, dt * 1.2));
    skyU.uDayFactor.value = dayFactor;
    skyU.uGoldenFactor.value = goldenFactor;
    skyU.uTime.value = this.elapsed;

    // Match scene background & exponential fog to exact sky horizon so distant trees dissolve seamlessly
    (scene.background as THREE.Color).copy(this.curHorizon);
    const fog = scene.fog as THREE.FogExp2;
    fog.color.copy(this.curHorizon);

    const swampHere = getSwampFactor(playerPos.x, playerPos.z);
    let targetFog = (0.0052 + swampHere * 0.0095) * fogDensityScale;
    if (weather === 'mist') targetFog += 0.0135 * Math.min(1.04, fogDensityScale);
    else if (weather === 'rain') targetFog += 0.0085;
    else if (weather === 'storm') targetFog += 0.014;
    if (this.snapFogNextFrame) {
      fog.density = targetFog;
      this.snapFogNextFrame = false;
    } else {
      fog.density = THREE.MathUtils.lerp(fog.density, targetFog, Math.min(1, dt * 1.4));
    }

    const overcast = weather === 'rain' || weather === 'storm';
    const weatherDim =
      weather === 'clear' ? 1.0 : weather === 'mist' ? 0.64 : weather === 'rain' ? 0.45 : 0.32;
    this.sunLight.intensity = THREE.MathUtils.lerp(0.12, 3.15 * weatherDim, dayFactor);
    // Fade shadow.intensity uniform instead of toggling castShadow — avoids 27-shader GLSL recompilation freeze on weather change!
    const targetShadowIntensity = !this.isSoftwareGl && !overcast && dayFactor > 0.2 ? 1.0 : 0.0;
    this.sunLight.shadow.intensity = THREE.MathUtils.lerp(
      this.sunLight.shadow.intensity,
      targetShadowIntensity,
      Math.min(1, dt * 3.0)
    );

    if (dayFactor < 0.15) {
      this.curSunCol.setHex(0x6a8cc4);
    } else {
      this.curSunCol.setHex(0xfff4df).lerp(this.tmpSunsetTint, goldenFactor * 0.68);
    }
    this.sunLight.color.copy(this.curSunCol);
    skyU.uSunGlowColor.value.copy(this.curSunCol);

    // Dynamic outdoor hemisphere sky/forest-bounce lighting (crisp sunlit-vs-shadow contrast!)
    this.tmpHemiSky.copy(this.curMid).lerp(this.cHemiSkyDay, 0.36 * dayFactor);
    this.tmpHemiGround
      .setHex(0x303e22)
      .lerp(this.cHemiGroundGold, goldenFactor * 0.45)
      .lerp(this.cHemiGroundNight, 1 - dayFactor);
    this.hemiLight.color.copy(this.tmpHemiSky);
    this.hemiLight.groundColor.copy(this.tmpHemiGround);
    const hemiBoost = this.isLowPowerGpu ? 1.24 : 1.0;
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.14, 0.72 * weatherDim, dayFactor) * hemiBoost;
    scene.environmentIntensity = THREE.MathUtils.lerp(0.08, 0.44 * weatherDim, dayFactor);

    // Volumetric morning / golden-hour sunbeam shafts (disabled in clear midday to avoid zero-value additive overdraw!)
    const beamRaw =
      !overcast && sunY > 0.05 && (goldenFactor > 0.24 || weather === 'mist')
        ? (goldenFactor * 0.08 + (weather === 'mist' ? 0.055 : 0.0) * dayFactor) *
          (0.65 + swampHere * 0.55)
        : 0;
    const beamU = this.sunbeams.material.uniforms;
    beamU.uOpacity.value = THREE.MathUtils.lerp(beamU.uOpacity.value, beamRaw, Math.min(1, dt * 1.8));
    beamU.uSunDir.value.copy(this.sunDir);
    beamU.uColor.value.copy(this.curSunCol);
    beamU.uTime.value = this.elapsed;
    this.sunbeams.mesh.visible = beamU.uOpacity.value > 0.008;

    // Stars & fireflies at dusk/night (hidden behind heavy rain/storm clouds to cut overdraw)
    const starVis = overcast
      ? 0
      : THREE.MathUtils.clamp((1 - dayFactor * 2.1) * (weather === 'clear' ? 0.98 : 0.2), 0, 0.98);
    this.stars.material.uniforms.uOpacity.value = starVis;
    this.stars.material.uniforms.uTime.value = this.elapsed;
    this.stars.points.visible = starVis > 0.02;

    this.fireflies.material.opacity = overcast ? 0 : THREE.MathUtils.clamp(1 - dayFactor * 2.4, 0, 0.88);
    this.fireflies.points.visible = this.fireflies.material.opacity > 0.02;

    const windProfile = getWeatherWindProfile(weather);
    const gustMod =
      0.5 +
      0.5 *
        (Math.sin(this.elapsed * windProfile.gustSpeed) * 0.65 +
          Math.sin(this.elapsed * windProfile.gustSpeed * 2.13 + 1.4) * 0.35);
    const calmWave = 0.5 + 0.5 * Math.sin(this.elapsed * 0.07 - 1.25);
    const calmEnv =
      weather === 'mist'
        ? 0.14 + 0.58 * calmWave
        : weather === 'clear'
          ? 0.12 + 0.88 * Math.pow(calmWave, 1.55)
          : 1.0;
    const computedWind = (windProfile.baseStrength + windProfile.gustAmplitude * gustMod) * calmEnv;
    const windStrength = this.windOverride !== null ? Math.max(0, this.windOverride) : computedWind;
    this.lastWindStrength = windStrength;
    const waterSwellStrength = this.waterSwell.step(
      dt * BASE_GAME_HOURS_PER_SEC * timeScale,
      weather,
      windStrength
    );

    // Forward-frustum GPU-animated rain streaks (dense in view, zero behind-camera waste!)
    const targetRainAlpha = weather === 'storm' ? 0.84 : weather === 'rain' ? 0.66 : 0.0;
    const curRainAlpha = THREE.MathUtils.lerp(
      this.rain.material.uniforms.uOpacity.value,
      targetRainAlpha,
      Math.min(1, dt * 2.2)
    );
    const rainVisible = curRainAlpha > 0.015;
    this.rain.mesh.visible = rainVisible;
    if (rainVisible) {
      const stormCap = this.isLowPowerGpu ? 360 : this.rain.maxCount;
      const rainCap = this.isLowPowerGpu ? 240 : 480;
      this.rain.geometry.instanceCount = weather === 'storm' ? stormCap : rainCap;
      const rainU = this.rain.material.uniforms;
      rainU.uOpacity.value = curRainAlpha;
      rainU.uTime.value = this.elapsed;
      if (camForward) {
        rainU.uCamFwd.value.copy(camForward);
        rainU.uRainCenter.value.set(
          playerPos.x + camForward.x * 6.2,
          playerPos.y + 1.5,
          playerPos.z + camForward.z * 6.2
        );
      } else {
        rainU.uRainCenter.value.set(playerPos.x, playerPos.y + 1.5, playerPos.z);
      }
      rainU.uWindX.value = (weather === 'storm' ? 2.4 : 1.1) * windStrength;
      rainU.uFallSpeed.value = weather === 'storm' ? 28.0 : 21.0;
    } else {
      this.rain.material.uniforms.uOpacity.value = curRainAlpha;
    }

    if (weather === 'storm' && Math.random() < dt * 0.12) {
      this.lightningFlash = 0.85;
      if (this.onThunderCallback) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 95 + Math.random() * 240;
        this.onThunderCallback(
          playerPos.x + Math.cos(ang) * dist,
          playerPos.y + 65,
          playerPos.z + Math.sin(ang) * dist,
          0.95
        );
      } else {
        sound.playThunder();
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);
      if (flashEl) {
        flashEl.style.opacity = String(this.lightningFlash * 0.55);
      }
    } else if (flashEl && flashEl.style.opacity !== '0') {
      flashEl.style.opacity = '0';
    }

    const soundWind = THREE.MathUtils.clamp((windStrength - 0.3) / 2.6, 0.15, 1.0);
    sound.updateAmbience(weather, soundWind, shelter);

    const hrs = Math.floor(this.timeOfDay);
    const mins = Math.floor((this.timeOfDay - hrs) * 60);
    return {
      timeLabel: `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`,
      weatherLabel: getWeatherLabel(weather),
      lightningStrength: this.lightningFlash,
      windStrength,
      sunDir: this.sunDir,
      sunColor: this.curSunCol,
      skyTopColor: this.curZenith,
      skyHorizonColor: this.curHorizon,
      dayFactor,
      goldenFactor,
      fogDensity: fog.density,
      waterSwellStrength,
    };
  }

  dispose(): void {
    this.skyDome.dispose();
    this.sunbeams.dispose();
    this.stars.dispose();
    this.rain.dispose();
    this.fireflies.dispose();
  }
}
