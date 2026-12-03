import * as THREE from 'three';
import { patchZeroIntensityShadowSkip } from '../vegetation/foliageShaders';
import type { TerrainRoadField } from './roadField';

export interface TerrainSplatTextures {
  forestTex: THREE.Texture;
  meadowTex: THREE.Texture;
  roadTex: THREE.Texture;
  trackTex?: THREE.Texture;
  mossTex?: THREE.Texture;
}

export interface TerrainBogMask {
  centerX: number;
  centerZ: number;
  maskRadius: number;
}

export interface TerrainMaterialOptions {
  groundDetailTex: THREE.Texture;
  groundNormalTex?: THREE.Texture;
  splatTextures?: TerrainSplatTextures;
  roadField: Pick<TerrainRoadField, 'map' | 'bounds'>;
  bogMask: TerrainBogMask;
}

export class TerrainChunkMaterial {
  readonly material: THREE.MeshStandardMaterial;
  private readonly roadField: Pick<TerrainRoadField, 'map' | 'bounds'>;
  private readonly sunDayUniform = { value: 1.0 };
  private readonly timeUniform = { value: 0.0 };
  private readonly dappleOffsetUniform = { value: new THREE.Vector2(0.0, 0.06) };
  private readonly windUniform = { value: 0.25 };
  private readonly skyHorizonUniform = { value: new THREE.Color(0xb9d1df) };
  private readonly fallbackShoreDepthTex: THREE.DataTexture;
  private readonly shoreDepthUniform: { value: THREE.DataTexture };
  private readonly bogBoundsUniform = { value: new THREE.Vector3(0, 0, 120) };
  private readonly terrainFadeStartUniform = { value: 196.0 };
  private readonly terrainFadeEndUniform = { value: 236.0 };

  constructor(options: TerrainMaterialOptions) {
    this.roadField = options.roadField;
    this.fallbackShoreDepthTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
    this.fallbackShoreDepthTex.minFilter = THREE.LinearFilter;
    this.fallbackShoreDepthTex.magFilter = THREE.LinearFilter;
    this.fallbackShoreDepthTex.needsUpdate = true;
    this.shoreDepthUniform = { value: this.fallbackShoreDepthTex };
    this.bogBoundsUniform.value.set(options.bogMask.centerX, options.bogMask.centerZ, options.bogMask.maskRadius);
    this.material = this.createMaterial(options.groundDetailTex, options.groundNormalTex, options.splatTextures);
  }

  setBogShoreDepth(
    texture: THREE.DataTexture,
    centerX: number,
    centerZ: number,
    radius: number
  ): void {
    this.shoreDepthUniform.value = texture;
    this.bogBoundsUniform.value.set(centerX, centerZ, radius);
  }

  setLighting(
    dayFactor: number,
    elapsed: number,
    windStrength = 0.25,
    skyHorizon?: THREE.Color
  ): void {
    this.sunDayUniform.value = dayFactor;
    this.timeUniform.value = elapsed;
    this.dappleOffsetUniform.value.set(Math.sin(elapsed * 0.45) * 0.08, Math.cos(elapsed * 0.38) * 0.06);
    this.windUniform.value = windStrength;
    if (skyHorizon) {
      this.skyHorizonUniform.value.copy(skyHorizon);
    }
  }

  setHorizonFade(effectiveFadeMax: number): void {
    this.terrainFadeEndUniform.value = effectiveFadeMax - 2;
    this.terrainFadeStartUniform.value = Math.max(40, effectiveFadeMax - 38);
  }

  dispose(): void {
    this.fallbackShoreDepthTex.dispose();
    this.material.dispose();
  }

  private createMaterial(
    groundDetailTex: THREE.Texture,
    groundNormalTex?: THREE.Texture,
    splatTextures?: TerrainSplatTextures
  ): THREE.MeshStandardMaterial {
    const forestTex = splatTextures?.forestTex ?? groundDetailTex;
    const meadowTex = splatTextures?.meadowTex ?? groundDetailTex;
    const roadTex = splatTextures?.roadTex ?? groundDetailTex;
    const trackTex = splatTextures?.trackTex ?? roadTex;
    const mossTex = splatTextures?.mossTex ?? meadowTex;

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: forestTex,
      normalMap: groundNormalTex ?? null,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.36,
    });
    material.customProgramCacheKey = () => 'terrain_pbr_splat_roads_v11';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMeadowTex = { value: meadowTex };
      shader.uniforms.uRoadTex = { value: roadTex };
      shader.uniforms.uTrackTex = { value: trackTex };
      shader.uniforms.uMossTex = { value: mossTex };
      shader.uniforms.uRoadFieldMap = { value: this.roadField.map };
      shader.uniforms.uRoadFieldBounds = this.roadField.bounds;
      shader.uniforms.uSunDay = this.sunDayUniform;
      shader.uniforms.uTime = this.timeUniform;
      shader.uniforms.uDappleOffset = this.dappleOffsetUniform;
      shader.uniforms.uWindStrength = this.windUniform;
      shader.uniforms.uSkyHorizon = this.skyHorizonUniform;
      shader.uniforms.uShoreDepthMap = this.shoreDepthUniform;
      shader.uniforms.uBogCenterRadius = this.bogBoundsUniform;
      shader.uniforms.uTerrainFadeStart = this.terrainFadeStartUniform;
      shader.uniforms.uTerrainFadeEnd = this.terrainFadeEndUniform;

      shader.vertexShader =
        `attribute vec4 aSplat;\nvarying vec3 vTerrainWorldPos;\nvarying vec4 vSplat;\n` +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vSplat = aSplat;`
        );

      shader.fragmentShader =
        `uniform sampler2D uMeadowTex;\nuniform sampler2D uRoadTex;\nuniform sampler2D uTrackTex;\nuniform sampler2D uMossTex;\nuniform sampler2D uRoadFieldMap;\nuniform vec3 uRoadFieldBounds;\nuniform sampler2D uShoreDepthMap;\nuniform vec3 uBogCenterRadius;\nuniform float uSunDay;\nuniform float uTime;\nuniform vec2 uDappleOffset;\nuniform float uWindStrength;\nuniform vec3 uSkyHorizon;\nuniform float uTerrainFadeStart;\nuniform float uTerrainFadeEnd;\nvarying vec3 vTerrainWorldPos;\nvarying vec4 vSplat;\n` +
        shader.fragmentShader
          .replace(
            '#include <color_fragment>',
            `#if defined( USE_COLOR_ALPHA )
              diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb * 1.45, 0.24);
              diffuseColor.a *= vColor.a;
            #elif defined( USE_COLOR )
              diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb * 1.45, 0.24);
            #endif`
          )
          .replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
              vec2 uvFine = vTerrainWorldPos.xz * 0.24;
              float edgeNoise = sin(vTerrainWorldPos.x * 1.35 + vTerrainWorldPos.z * 0.95) * 0.13
                              + cos(vTerrainWorldPos.x * 2.8 - vTerrainWorldPos.z * 2.1) * 0.07;

              vec2 roadFieldUv = (vTerrainWorldPos.xz - uRoadFieldBounds.xy) / uRoadFieldBounds.z;
              float fieldMargin = min(min(roadFieldUv.x, 1.0 - roadFieldUv.x), min(roadFieldUv.y, 1.0 - roadFieldUv.y));
              float inRoadField = smoothstep(0.015, 0.08, fieldMargin);
              float dGravel = 8.0;
              float dTrack = 6.0;
              float dSingle = 4.0;
              if (inRoadField > 0.001) {
                vec4 roadField = texture2D(uRoadFieldMap, clamp(roadFieldUv, vec2(0.002), vec2(0.998)));
                dGravel = mix(8.0, roadField.r * 8.0, inRoadField);
                dTrack = mix(6.0, roadField.g * 6.0, inRoadField);
                dSingle = mix(4.0, roadField.b * 4.0, inRoadField);
              }

              float gravelMask = 0.0;
              float gravelVerge = 0.0;
              if (dGravel < 4.8) {
                float gEdge = dGravel + edgeNoise * 0.85;
                float gravelCore = 1.0 - smoothstep(2.72, 3.32, gEdge);
                float gravelSkirt = (1.0 - smoothstep(3.15, 3.85, gEdge)) * (1.0 - gravelCore);
                gravelMask = clamp(gravelCore + gravelSkirt * 0.56, 0.0, 1.0);
                gravelVerge = (1.0 - smoothstep(2.95, 4.75, dGravel)) * (1.0 - gravelCore);
              }

              float rutInner = 0.0;
              float trackCenterGrass = 0.0;
              float trackSoilMask = 0.0;
              if (dTrack < 1.65) {
                float rutDist = abs(dTrack - 0.80) + edgeNoise * 0.42;
                float rutMask = 1.0 - smoothstep(0.24, 0.44, rutDist);
                rutInner = 1.0 - smoothstep(0.0, 0.26, rutDist);
                float trackCenterDirt = 0.0;
                float inTrackMedian = 1.0 - smoothstep(0.36, 0.54, dTrack + edgeNoise * 0.28);
                if (inTrackMedian > 0.001) {
                  float rawMedian = sin(vTerrainWorldPos.x * 0.55 + cos(vTerrainWorldPos.z * 0.48)) * 0.42
                                  + cos(vTerrainWorldPos.x * 1.35 - vTerrainWorldPos.z * 1.18) * 0.34
                                  + sin(vTerrainWorldPos.x * 2.75 + vTerrainWorldPos.z * 2.35) * 0.24;
                  float medianPatch = clamp(rawMedian * 0.5 + 0.5, 0.0, 1.0);
                  float medianFoliage = smoothstep(0.34, 0.66, medianPatch);
                  trackCenterDirt = inTrackMedian * (1.0 - medianFoliage * 0.90) * 0.80;
                  trackCenterGrass = inTrackMedian * medianFoliage * (1.0 - gravelMask);
                }
                trackSoilMask = clamp(max(rutMask, trackCenterDirt), 0.0, 1.0) * (1.0 - gravelMask);
              }

              float singleMask = 0.0;
              float singleInner = 0.0;
              if (dSingle < 1.15) {
                float singleHalfW = 0.41 + sin(vTerrainWorldPos.x * 0.48 - vTerrainWorldPos.z * 0.53) * 0.07 + edgeNoise * 0.44;
                singleMask = (1.0 - smoothstep(singleHalfW - 0.14, singleHalfW + 0.17, dSingle))
                           * (1.0 - clamp(gravelMask + trackSoilMask + trackCenterGrass, 0.0, 1.0));
                singleInner = 1.0 - smoothstep(0.0, max(0.12, singleHalfW * 0.7), dSingle);
              }

              float wFarRoad = inRoadField < 0.999 ? smoothstep(0.18, 0.72, vSplat.x + edgeNoise) * (1.0 - inRoadField) : 0.0;
              float wRoadSurface = clamp(max(max(gravelMask, trackSoilMask), max(singleMask, wFarRoad)), 0.0, 1.0);

              float wBog = vSplat.w > -0.1 ? smoothstep(0.12, 0.78, vSplat.w + edgeNoise * 0.7) : 0.0;
              float wMeadow = clamp(vSplat.y + edgeNoise * 0.45, 0.0, 1.0);
              float wForest = clamp(vSplat.z, 0.0, 1.0);

              vec3 baseGround = texture2D(map, uvFine).rgb;
              vec3 colMeadow = baseGround;
              bool sampledMeadow = false;
              if ((wMeadow > 0.02 && wRoadSurface < 0.98) || gravelVerge > 0.02 || trackCenterGrass > 0.02) {
                colMeadow = texture2D(uMeadowTex, uvFine * 1.12).rgb;
                sampledMeadow = true;
                if (wMeadow > 0.02 && wRoadSurface < 0.98) {
                  baseGround = mix(baseGround, colMeadow, wMeadow / max(0.001, wMeadow + wForest));
                }
              }

              if (wRoadSurface < 0.94) {
                float mossMacro = sin(vTerrainWorldPos.x * 0.46 + cos(vTerrainWorldPos.z * 0.38)) * 0.5 + 0.5;
                float mossMicro = cos(vTerrainWorldPos.x * 1.65 - vTerrainWorldPos.z * 1.42) * 0.5 + 0.5;
                float mossPatch = smoothstep(0.24, 0.78, mossMacro * 0.65 + mossMicro * 0.35);
                float mossAmt = mossPatch * (1.0 - wRoadSurface) * mix(0.42, 0.68, wForest);
                if (mossAmt > 0.02) {
                  vec3 colMoss = texture2D(uMossTex, vTerrainWorldPos.xz * 0.34).rgb;
                  baseGround = mix(baseGround, colMoss, mossAmt);
                }
              }

              if (gravelVerge > 0.02 && sampledMeadow) {
                baseGround = mix(baseGround, colMeadow * vec3(0.92, 1.10, 0.74), gravelVerge * 0.52);
              }
              if (trackCenterGrass > 0.02 && sampledMeadow) {
                baseGround = mix(baseGround, colMeadow * vec3(0.94, 1.14, 0.74), trackCenterGrass * 0.62);
              }

              if (wBog > 0.02) {
                vec3 colBog = mix(baseGround * vec3(0.46, 0.40, 0.24), vec3(0.085, 0.068, 0.038), 0.48);
                baseGround = mix(baseGround, colBog, wBog);
              }

              if (singleMask > 0.01) {
                vec3 colSingle = texture2D(uTrackTex, vTerrainWorldPos.xz * 0.46).rgb;
                colSingle *= vec3(0.84, 0.67, 0.46) * mix(0.92, 1.04, singleInner);
                baseGround = mix(baseGround, colSingle, singleMask);
              }

              if (trackSoilMask > 0.01) {
                vec3 colTrack = texture2D(uTrackTex, vTerrainWorldPos.xz * 0.36).rgb;
                float trackLum = dot(colTrack, vec3(0.299, 0.587, 0.114));
                colTrack = mix(colTrack, vec3(trackLum), 0.28) * vec3(1.16, 1.09, 0.96) * mix(0.90, 1.08, rutInner);
                baseGround = mix(baseGround, colTrack, trackSoilMask);
              }

              float gravelBlend = clamp(max(gravelMask, wFarRoad), 0.0, 1.0);
              float gravelTireLane = 0.0;
              if (gravelBlend > 0.01) {
                vec3 colGravel = texture2D(uRoadTex, vTerrainWorldPos.xz * 0.34).rgb;
                vec3 colGravelCoarse = texture2D(uRoadTex, vTerrainWorldPos.xz * 0.17 + vec2(0.37, 0.61)).rgb;
                float outerWindrow = smoothstep(2.05, 2.95, dGravel);
                colGravel = mix(colGravel, colGravelCoarse * vec3(0.90, 0.86, 0.80), outerWindrow * 0.55);
                gravelTireLane = exp(-pow((dGravel - 1.25) / 0.58, 2.0)) * gravelMask;
                if (gravelMask > 0.01 && gravelTireLane > 0.005) {
                  float tStep = 1.0 / 512.0;
                  float gx = texture2D(uRoadFieldMap, clamp(roadFieldUv + vec2(tStep, 0.0), vec2(0.002), vec2(0.998))).r
                           - texture2D(uRoadFieldMap, clamp(roadFieldUv - vec2(tStep, 0.0), vec2(0.002), vec2(0.998))).r;
                  float gz = texture2D(uRoadFieldMap, clamp(roadFieldUv + vec2(0.0, tStep), vec2(0.002), vec2(0.998))).r
                           - texture2D(uRoadFieldMap, clamp(roadFieldUv - vec2(0.0, tStep), vec2(0.002), vec2(0.998))).r;
                  vec2 gGrad = vec2(gx, gz);
                  float gLen = length(gGrad);
                  vec2 gTang = gLen > 0.0005 ? vec2(-gGrad.y, gGrad.x) / gLen : vec2(0.0, 1.0);
                  float alongCoord = dot(vTerrainWorldPos.xz, gTang);
                  float tireGroove = sin(dGravel * 24.0 + sin(alongCoord * 0.35) * 1.4) * 0.5 + 0.5;
                  colGravel *= mix(0.95, 1.05, tireGroove * gravelTireLane);
                }
                colGravel *= vec3(1.16, 1.06, 0.88) * mix(1.0, 1.09, gravelTireLane * 0.65);
                baseGround = mix(baseGround, colGravel, gravelBlend);
              }

              float macroVar = 0.89
                + 0.08 * sin(vTerrainWorldPos.x * 0.16 + vTerrainWorldPos.z * 0.11)
                + 0.07 * cos(vTerrainWorldPos.x * 0.39 - vTerrainWorldPos.z * 0.33);
              baseGround *= macroVar;

              float roadDappleSuppress = clamp(gravelMask * 0.88 + wFarRoad * 0.72 + trackSoilMask * 0.24 + singleMask * 0.08, 0.0, 0.92);
              float forestDappleAmt = wForest * (1.0 - roadDappleSuppress) * (1.0 - wBog * 0.8) * uSunDay;
              if (forestDappleAmt > 0.001) {
                vec2 dappleUv = vTerrainWorldPos.xz * 0.31 + uDappleOffset;
                float canopyRaw = sin(dappleUv.x * 1.7 + sin(dappleUv.y * 1.3))
                                * cos(dappleUv.y * 1.9 - cos(dappleUv.x * 1.1));
                float dappleMask = smoothstep(-0.18, 0.55, canopyRaw);
                vec3 dappleTint = mix(vec3(0.68, 0.74, 0.78), vec3(1.24, 1.18, 0.96), dappleMask);
                baseGround *= mix(vec3(1.0), dappleTint, forestDappleAmt * 0.52);
              }

            #endif

              float swashWaterMask = 0.0;
              float residualFilm = 0.0;
              float wetGloss = 0.0;
              float bogShoreMask = 0.0;
              vec2 sp = vTerrainWorldPos.xz;
              vec2 bogDelta = sp - uBogCenterRadius.xy;
              float bogOuter = uBogCenterRadius.z + 4.0;
              if (dot(bogDelta, bogDelta) < bogOuter * bogOuter) {
                float bogDist = length(bogDelta);
                bogShoreMask = 1.0 - smoothstep(uBogCenterRadius.z - 12.0, bogOuter, bogDist);
              }
              if (bogShoreMask > 0.005) {
                float shoreWindNorm = clamp((uWindStrength - 0.14) / 2.15, 0.0, 1.0);
                vec2 shoreUv = clamp((sp - (uBogCenterRadius.xy - vec2(uBogCenterRadius.z))) / (2.0 * uBogCenterRadius.z), vec2(0.002), vec2(0.998));
                float smoothDepth = texture2D(uShoreDepthMap, shoreUv).r * 2.55 - 0.65;
                float edgeCurve = sin(sp.x * 0.42 + sp.y * 0.35) * 0.018 + cos(sp.x * 0.91 - sp.y * 0.77) * 0.009;
                float hAboveWater = -smoothDepth - edgeCurve;

                float swashFreq = mix(1.25, 2.25, shoreWindNorm);
                float shorePhase = uTime * swashFreq
                  + sin(sp.x * 0.27 + sp.y * 0.19) * 1.65
                  + cos(sp.x * 0.14 - sp.y * 0.31) * 1.15;
                float swashCyc = fract(shorePhase * 0.15915494);
                float activeWave = smoothstep(0.0, 0.34, swashCyc) * (1.0 - smoothstep(0.34, 0.80, swashCyc));
                float swashAmp = mix(0.052, 0.105, shoreWindNorm);
                float swashReachH = mix(0.072, 0.135, shoreWindNorm);
                float activeSwashH = (activeWave - 0.32) * swashAmp + 0.036;

                swashWaterMask = (1.0 - smoothstep(activeSwashH - 0.016, activeSwashH + 0.018, hAboveWater))
                  * smoothstep(-0.14, -0.02, hAboveWater) * bogShoreMask;
                float swashMeniscus = smoothstep(activeSwashH - 0.018, activeSwashH - 0.002, hAboveWater)
                  * (1.0 - smoothstep(activeSwashH - 0.002, activeSwashH + 0.014, hAboveWater))
                  * smoothstep(0.06, 0.32, activeWave) * bogShoreMask;

                float drainProgress = smoothstep(0.34, 0.96, swashCyc);
                float reachNorm = clamp((hAboveWater + 0.01) / max(0.001, swashReachH), 0.0, 1.0);
                float residualDrain = 1.0 - smoothstep(0.0, 0.84, drainProgress + reachNorm * 0.44 - 0.16);
                float residualReach = (1.0 - smoothstep(swashReachH - 0.014, swashReachH + 0.020, hAboveWater))
                  * smoothstep(-0.04, 0.002, hAboveWater);
                residualFilm = residualReach * smoothstep(0.08, 0.30, swashCyc) * residualDrain * bogShoreMask;

                wetGloss = (1.0 - smoothstep(-0.04, 0.34, hAboveWater)) * bogShoreMask;
                #ifdef USE_MAP
                float wetShore = (1.0 - smoothstep(-0.04, 0.36, hAboveWater)) * bogShoreMask;
                float dynamicWet = clamp(max(swashWaterMask, residualFilm), 0.0, 1.0);
                baseGround *= mix(1.0, 0.42, max(wetShore * 0.80, dynamicWet));

                vec3 viewDirShore = normalize(cameraPosition - vTerrainWorldPos);
                float shoreFres = pow(1.0 - clamp(viewDirShore.y, 0.0, 1.0), 2.8);
                vec3 shallowReflect = mix(vec3(0.075, 0.088, 0.078), uSkyHorizon * 0.90, 0.38 + 0.56 * shoreFres);
                baseGround = mix(baseGround, shallowReflect, clamp(swashWaterMask * (0.58 + 0.34 * shoreFres) + residualFilm * (0.18 + 0.28 * shoreFres), 0.0, 0.88));
                baseGround = mix(baseGround, mix(uSkyHorizon, vec3(0.88, 0.91, 0.89), 0.35), swashMeniscus * 0.32);
                #endif
              }

            #ifdef USE_MAP
              diffuseColor.rgb *= baseGround;
            #endif`
          )
          .replace(
            '#include <roughnessmap_fragment>',
            `#include <roughnessmap_fragment>
            #ifdef USE_MAP
              roughnessFactor = mix(roughnessFactor, 0.96, gravelBlend);
              roughnessFactor = mix(roughnessFactor, 0.88, gravelTireLane * 0.7);
              roughnessFactor = mix(roughnessFactor, 0.91, clamp(trackSoilMask + singleMask, 0.0, 1.0));
            #endif
            if (bogShoreMask > 0.005) {
              roughnessFactor = mix(roughnessFactor, 0.52, wetGloss);
              roughnessFactor = mix(roughnessFactor, 0.14, residualFilm);
              roughnessFactor = mix(roughnessFactor, 0.06, swashWaterMask);
            }`
          )
          .replace(
            '#include <fog_fragment>',
            `#include <fog_fragment>
            #ifdef USE_FOG
              float terrainEdgeDist = length(vTerrainWorldPos.xz - cameraPosition.xz);
              float terrainHorizonFade = smoothstep(uTerrainFadeStart, max(uTerrainFadeStart + 1.0, uTerrainFadeEnd), terrainEdgeDist);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, terrainHorizonFade);
            #endif`
          );
      patchZeroIntensityShadowSkip(shader);
    };

    return material;
  }
}
