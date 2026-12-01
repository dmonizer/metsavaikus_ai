import * as THREE from 'three';
import {
  ACTIVE_GRID,
  CHUNK_COUNT,
  CHUNK_SIZE,
  getActiveBlueprint,
  getTerrainHeight,
  WORLD_HALF,
  worldToVirtualChunk,
} from './terrainMath';
import {
  ROAD_FIELD_RECENTER_THRESHOLD,
  ROAD_FIELD_RESOLUTION,
  ROAD_FIELD_SNAP_METERS,
  ROAD_FIELD_SPAN_METERS,
  bakeRoadFieldBuffer,
} from './roadStyles';
import { ComputeEngine } from './wasmCompute';
import {
  buildTerrainChunk, LOD_SEGS, SHORE_LOD0_SEGS, type TerrainLod, type TerrainChunkData,
} from './terrainChunkGeometry';
import { TerrainChunkPrefetch, type PrefetchJob } from './terrainChunkPrefetch';

const MAX_GEO_CACHE = 420;
const TERRAIN_LODS = [0, 1, 2] as const;

function buildGridIndices(segs: number): Uint16Array {
  const dim = segs + 1;
  const indices = new Uint16Array(segs * segs * 6);
  let ptr = 0;
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * dim + ix;
      const b = a + 1;
      const c = a + dim;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }
  return indices;
}

export interface ChunkVisibilityStats {
  visibleChunks: number;
  lod0: number;
  lod1: number;
  lod2: number;
}

export interface ActiveChunkSlot {
  slotIdx: number;
  vcx: number;
  vcz: number;
  centerX: number;
  centerZ: number;
}

export class TerrainChunkManager {
  readonly group = new THREE.Group();
  readonly chunkSpheres = new Float32Array(CHUNK_COUNT * 4);
  readonly chunkLods = new Int32Array(CHUNK_COUNT);
  readonly activeSlots: ActiveChunkSlot[] = [];

  private readonly meshes: THREE.Mesh[] = [];
  private readonly sharedIndices: THREE.BufferAttribute[];
  private readonly shoreIndices: THREE.BufferAttribute;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly compute: ComputeEngine;
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMatrix = new THREE.Matrix4();
  readonly frustumPlanes = new Float32Array(24);
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();

  private readonly sunDayUniform = { value: 1.0 };
  private readonly timeUniform = { value: 0.0 };
  private readonly windUniform = { value: 0.25 };
  private readonly skyHorizonUniform = { value: new THREE.Color(0xb9d1df) };
  private readonly fallbackShoreDepthTex: THREE.DataTexture;
  private readonly shoreDepthUniform: { value: THREE.DataTexture };
  private readonly roadFieldBytes: Uint8Array;
  private readonly roadFieldTex: THREE.DataTexture;
  private readonly roadFieldBoundsUniform = {
    value: new THREE.Vector3(-ROAD_FIELD_SPAN_METERS * 0.5, -ROAD_FIELD_SPAN_METERS * 0.5, ROAD_FIELD_SPAN_METERS),
  };
  private roadFieldCenterX = Infinity;
  private roadFieldCenterZ = Infinity;
  private roadFieldSeed = -1;
  private readonly bogBoundsUniform = { value: new THREE.Vector3(0, 0, 120) };
  private readonly terrainFadeStartUniform = { value: 196.0 };
  private readonly terrainFadeEndUniform = { value: 236.0 };

  private prefetch: TerrainChunkPrefetch | null = null;
  private plannedX = Infinity;
  private plannedZ = Infinity;
  private plannedRange = Infinity;
  private plannedLod0 = Infinity;
  private plannedLod1 = Infinity;

  private centerVcx = 99999;
  private centerVcz = 99999;
  onMeasuredBuild?: (key: string, source: 'main' | 'worker', buildMs: number, vertices: number) => void;
  private diagGeoBuilds = 0;
  private diagWorkerBuilds = 0;
  private diagGeoEvictions = 0;
  private diagRecenters = 0;

  constructor(
    compute: ComputeEngine,
    groundDetailTex: THREE.Texture,
    groundNormalTex?: THREE.Texture,
    splatTextures?: {
      forestTex: THREE.Texture;
      meadowTex: THREE.Texture;
      roadTex: THREE.Texture;
      trackTex?: THREE.Texture;
      mossTex?: THREE.Texture;
    }
  ) {
    this.compute = compute;
    this.sharedIndices = LOD_SEGS.map(
      (s) => new THREE.BufferAttribute(buildGridIndices(s), 1)
    );
    this.shoreIndices = new THREE.BufferAttribute(buildGridIndices(SHORE_LOD0_SEGS), 1);

    this.fallbackShoreDepthTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
    this.fallbackShoreDepthTex.minFilter = THREE.LinearFilter;
    this.fallbackShoreDepthTex.magFilter = THREE.LinearFilter;
    this.fallbackShoreDepthTex.needsUpdate = true;
    this.shoreDepthUniform = { value: this.fallbackShoreDepthTex };

    this.roadFieldBytes = new Uint8Array(ROAD_FIELD_RESOLUTION * ROAD_FIELD_RESOLUTION * 4);
    this.roadFieldBytes.fill(255);
    this.roadFieldTex = new THREE.DataTexture(
      this.roadFieldBytes,
      ROAD_FIELD_RESOLUTION,
      ROAD_FIELD_RESOLUTION,
      THREE.RGBAFormat
    );
    this.roadFieldTex.minFilter = THREE.LinearFilter;
    this.roadFieldTex.magFilter = THREE.LinearFilter;
    this.roadFieldTex.wrapS = THREE.ClampToEdgeWrapping;
    this.roadFieldTex.wrapT = THREE.ClampToEdgeWrapping;
    this.roadFieldTex.generateMipmaps = false;
    this.roadFieldTex.needsUpdate = true;

    const initBp = getActiveBlueprint();
    this.bogBoundsUniform.value.set(initBp.bogCenterX, initBp.bogCenterZ, initBp.bogRadius + 28);
    this.syncRoadField(initBp.spawnX, initBp.spawnZ);

    const forestTex = splatTextures?.forestTex ?? groundDetailTex;
    const meadowTex = splatTextures?.meadowTex ?? groundDetailTex;
    const roadTex = splatTextures?.roadTex ?? groundDetailTex;
    const trackTex = splatTextures?.trackTex ?? roadTex;
    const mossTex = splatTextures?.mossTex ?? meadowTex;

    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: forestTex,
      normalMap: groundNormalTex ?? null,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.36,
    });
    this.material.customProgramCacheKey = () => 'terrain_pbr_splat_roads_v10';
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uMeadowTex = { value: meadowTex };
      shader.uniforms.uRoadTex = { value: roadTex };
      shader.uniforms.uTrackTex = { value: trackTex };
      shader.uniforms.uMossTex = { value: mossTex };
      shader.uniforms.uRoadFieldMap = { value: this.roadFieldTex };
      shader.uniforms.uRoadFieldBounds = this.roadFieldBoundsUniform;
      shader.uniforms.uSunDay = this.sunDayUniform;
      shader.uniforms.uTime = this.timeUniform;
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
        `uniform sampler2D uMeadowTex;\nuniform sampler2D uRoadTex;\nuniform sampler2D uTrackTex;\nuniform sampler2D uMossTex;\nuniform sampler2D uRoadFieldMap;\nuniform vec3 uRoadFieldBounds;\nuniform sampler2D uShoreDepthMap;\nuniform vec3 uBogCenterRadius;\nuniform float uSunDay;\nuniform float uTime;\nuniform float uWindStrength;\nuniform vec3 uSkyHorizon;\nuniform float uTerrainFadeStart;\nuniform float uTerrainFadeEnd;\nvarying vec3 vTerrainWorldPos;\nvarying vec4 vSplat;\n` +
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
              vec4 roadField = texture2D(uRoadFieldMap, clamp(roadFieldUv, vec2(0.002), vec2(0.998)));
              float dGravel = mix(8.0, roadField.r * 8.0, inRoadField);
              float dTrack = mix(6.0, roadField.g * 6.0, inRoadField);
              float dSingle = mix(4.0, roadField.b * 4.0, inRoadField);

              float gEdge = dGravel + edgeNoise * 0.85;
              float gravelCore = 1.0 - smoothstep(2.72, 3.32, gEdge);
              float gravelSkirt = (1.0 - smoothstep(3.15, 3.85, gEdge)) * (1.0 - gravelCore);
              float gravelMask = clamp(gravelCore + gravelSkirt * 0.56, 0.0, 1.0);
              float gravelVerge = (1.0 - smoothstep(2.95, 4.75, dGravel)) * (1.0 - gravelCore);

              float rutDist = abs(dTrack - 0.80) + edgeNoise * 0.42;
              float rutMask = 1.0 - smoothstep(0.24, 0.44, rutDist);
              float rutInner = 1.0 - smoothstep(0.0, 0.26, rutDist);
              float rawMedian = sin(vTerrainWorldPos.x * 0.55 + cos(vTerrainWorldPos.z * 0.48)) * 0.42
                              + cos(vTerrainWorldPos.x * 1.35 - vTerrainWorldPos.z * 1.18) * 0.34
                              + sin(vTerrainWorldPos.x * 2.75 + vTerrainWorldPos.z * 2.35) * 0.24;
              float medianPatch = clamp(rawMedian * 0.5 + 0.5, 0.0, 1.0);
              float inTrackMedian = 1.0 - smoothstep(0.36, 0.54, dTrack + edgeNoise * 0.28);
              float medianFoliage = smoothstep(0.34, 0.66, medianPatch);
              float trackCenterDirt = inTrackMedian * (1.0 - medianFoliage * 0.90) * 0.80;
              float trackCenterGrass = inTrackMedian * medianFoliage * (1.0 - gravelMask);
              float trackSoilMask = clamp(max(rutMask, trackCenterDirt), 0.0, 1.0) * (1.0 - gravelMask);

              float singleHalfW = 0.41 + sin(vTerrainWorldPos.x * 0.48 - vTerrainWorldPos.z * 0.53) * 0.07 + edgeNoise * 0.44;
              float singleMask = (1.0 - smoothstep(singleHalfW - 0.14, singleHalfW + 0.17, dSingle))
                               * (1.0 - clamp(gravelMask + trackSoilMask + trackCenterGrass, 0.0, 1.0));
              float singleInner = 1.0 - smoothstep(0.0, max(0.12, singleHalfW * 0.7), dSingle);

              float wFarRoad = smoothstep(0.18, 0.72, vSplat.x + edgeNoise) * (1.0 - inRoadField);
              float wRoadSurface = clamp(max(max(gravelMask, trackSoilMask), max(singleMask, wFarRoad)), 0.0, 1.0);

              float wBog = smoothstep(0.12, 0.78, vSplat.w + edgeNoise * 0.7);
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
                if (gravelMask > 0.01) {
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

              vec2 dappleUv = vTerrainWorldPos.xz * 0.31 + vec2(sin(uTime * 0.45) * 0.08, cos(uTime * 0.38) * 0.06);
              float canopyRaw = sin(dappleUv.x * 1.7 + sin(dappleUv.y * 1.3))
                              * cos(dappleUv.y * 1.9 - cos(dappleUv.x * 1.1));
              float dappleMask = smoothstep(-0.18, 0.55, canopyRaw);
              float roadDappleSuppress = clamp(gravelMask * 0.88 + wFarRoad * 0.72 + trackSoilMask * 0.24 + singleMask * 0.08, 0.0, 0.92);
              float forestDappleAmt = wForest * (1.0 - roadDappleSuppress) * (1.0 - wBog * 0.8) * uSunDay;
              vec3 dappleTint = mix(vec3(0.68, 0.74, 0.78), vec3(1.24, 1.18, 0.96), dappleMask);
              baseGround *= mix(vec3(1.0), dappleTint, forestDappleAmt * 0.52);

            #endif

              float swashWaterMask = 0.0;
              float residualFilm = 0.0;
              float wetGloss = 0.0;
              vec2 sp = vTerrainWorldPos.xz;
              float bogDist = length(sp - uBogCenterRadius.xy);
              float bogShoreMask = 1.0 - smoothstep(uBogCenterRadius.z - 12.0, uBogCenterRadius.z + 4.0, bogDist);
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
    };

    this.group.userData.debugLayer = 'terrain';
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.userData.debugLayer = 'terrain';
      mesh.userData.debugName = 'Procedural Terrain';
      this.meshes.push(mesh);
      this.group.add(mesh);
      this.activeSlots.push({
        slotIdx: i,
        vcx: 0,
        vcz: 0,
        centerX: 0,
        centerZ: 0,
      });
    }

    this.recenterWindow(0, 0);
  }

  private getOrCreateLodGeo(vcx: number, vcz: number, lod: 0 | 1 | 2): THREE.BufferGeometry {
    const key = `${vcx}_${vcz}_${lod}`;
    const existing = this.geoCache.get(key);
    if (existing) {
      this.geoCache.delete(key);
      this.geoCache.set(key, existing);
      return existing;
    }

    // A cold teleport or a missed prefetch deadline still requires the exact visible mesh.
    return this.cacheGeometry(key, lod, buildTerrainChunk(this.compute, { vcx, vcz, lod }), 'main');
  }

  private cacheGeometry(key: string, lod: TerrainLod, data: TerrainChunkData, source: 'main' | 'worker'): THREE.BufferGeometry {
    const { positions, normals, colors, uvs, splats, segs } = data;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
    geo.setIndex(segs === SHORE_LOD0_SEGS ? this.shoreIndices : this.sharedIndices[lod]);
    geo.computeBoundingSphere();

    this.geoCache.set(key, geo);
    this.diagGeoBuilds++;
    this.onMeasuredBuild?.(key, source, data.buildMs, positions.length / 3);
    if (this.geoCache.size > MAX_GEO_CACHE) {
      for (const [oldKey, oldGeo] of this.geoCache) {
        if (this.geoCache.size <= MAX_GEO_CACHE) break;
        const inUse = this.meshes.some((m) => m.geometry === oldGeo);
        if (!inUse) {
          this.geoCache.delete(oldKey);
          oldGeo.dispose();
          this.diagGeoEvictions++;
        }
      }
    }
    return geo;
  }

  private recenterWindow(pcx: number, pcz: number): void {
    if (pcx === this.centerVcx && pcz === this.centerVcz) return;
    this.centerVcx = pcx;
    this.centerVcz = pcz;
    this.diagRecenters++;

    const half = Math.floor(ACTIVE_GRID / 2);
    let idx = 0;
    for (let dz = -half; dz <= half; dz++) {
      for (let dx = -half; dx <= half; dx++) {
        const vcx = pcx + dx;
        const vcz = pcz + dz;
        const minX = vcx * CHUNK_SIZE;
        const minZ = vcz * CHUNK_SIZE;
        const centerX = minX + CHUNK_SIZE * 0.5;
        const centerZ = minZ + CHUNK_SIZE * 0.5;

        const outOfWorld =
          centerX < -WORLD_HALF - CHUNK_SIZE ||
          centerX > WORLD_HALF + CHUNK_SIZE ||
          centerZ < -WORLD_HALF - CHUNK_SIZE ||
          centerZ > WORLD_HALF + CHUNK_SIZE;

        const slot = this.activeSlots[idx];
        slot.vcx = vcx;
        slot.vcz = vcz;
        slot.centerX = centerX;
        slot.centerZ = centerZ;

        const sb = idx * 4;
        if (outOfWorld) {
          this.chunkSpheres[sb] = centerX;
          this.chunkSpheres[sb + 1] = 99999;
          this.chunkSpheres[sb + 2] = centerZ;
          this.chunkSpheres[sb + 3] = 0.01;
        } else {
          let minH = Infinity;
          let maxH = -Infinity;
          for (let sz = 0; sz <= 2; sz++) {
            for (let sx = 0; sx <= 2; sx++) {
              const h = getTerrainHeight(
                minX + (sx / 2) * CHUNK_SIZE,
                minZ + (sz / 2) * CHUNK_SIZE
              );
              if (h < minH) minH = h;
              if (h > maxH) maxH = h;
            }
          }
          const centerY = (minH + maxH) * 0.5;
          const halfY = (maxH - minH) * 0.5 + 1.8;
          const halfXZ = CHUNK_SIZE * 0.5;
          this.chunkSpheres[sb] = centerX;
          this.chunkSpheres[sb + 1] = centerY;
          this.chunkSpheres[sb + 2] = centerZ;
          this.chunkSpheres[sb + 3] = Math.hypot(halfXZ, halfY, halfXZ);
        }
        this.chunkLods[idx] = -1;
        idx++;
      }
    }
  }

  // Refresh before the camera can exhaust the lead distance in any direction.
  private planTerrain(x: number, z: number, range: number, lod0: number, lod1: number): void {
    if (!this.prefetch?.available) return;
    if (Math.hypot(x - this.plannedX, z - this.plannedZ) < 8 &&
        Math.abs(range - this.plannedRange) < 8 && Math.abs(lod0 - this.plannedLod0) < 4 &&
        Math.abs(lod1 - this.plannedLod1) < 4) return;
    this.plannedX = x;
    this.plannedZ = z;
    this.plannedRange = range;
    this.plannedLod0 = lod0;
    this.plannedLod1 = lod1;

    // Overlap adjacent detail bands so a turn or LOD transition is already cached.
    const lead = CHUNK_SIZE / 2;
    const radius = range + lead;
    const jobs: PrefetchJob[] = [];
    const minChunk = worldToVirtualChunk(x - radius, z - radius);
    const maxChunk = worldToVirtualChunk(x + radius, z + radius);
    for (let vcz = minChunk.vcz; vcz <= maxChunk.vcz; vcz++) {
      for (let vcx = minChunk.vcx; vcx <= maxChunk.vcx; vcx++) {
        const cx = (vcx + 0.5) * CHUNK_SIZE;
        const cz = (vcz + 0.5) * CHUNK_SIZE;
        if (Math.max(Math.abs(cx), Math.abs(cz)) > WORLD_HALF + CHUNK_SIZE) continue;
        const distance = Math.hypot(cx - x, cz - z);
        if (distance > radius) continue;
        const nearestLod = distance < lod0 ? 0 : distance < lod1 ? 1 : 2;
        for (const lod of TERRAIN_LODS) {
          if (lod === 0 && distance > lod0 + lead) continue;
          if (lod === 1 && (distance < lod0 - lead || distance > lod1 + lead)) continue;
          if (lod === 2 && distance < lod1 - lead) continue;
          const key = `${vcx}_${vcz}_${lod}`;
          if (!this.geoCache.has(key)) {
            jobs.push({ vcx, vcz, lod, key, priority: distance + (lod === nearestLod ? 0 : lead) });
          }
        }
      }
    }
    this.prefetch.schedule(jobs);
  }

  private syncRoadField(x: number, z: number): void {
    const bp = getActiveBlueprint();
    if (
      this.roadFieldSeed === bp.seed &&
      Math.hypot(x - this.roadFieldCenterX, z - this.roadFieldCenterZ) < ROAD_FIELD_RECENTER_THRESHOLD
    ) {
      return;
    }
    const snappedX = Math.round(x / ROAD_FIELD_SNAP_METERS) * ROAD_FIELD_SNAP_METERS;
    const snappedZ = Math.round(z / ROAD_FIELD_SNAP_METERS) * ROAD_FIELD_SNAP_METERS;
    this.roadFieldCenterX = snappedX;
    this.roadFieldCenterZ = snappedZ;
    this.roadFieldSeed = bp.seed;
    const originX = snappedX - ROAD_FIELD_SPAN_METERS * 0.5;
    const originZ = snappedZ - ROAD_FIELD_SPAN_METERS * 0.5;
    this.roadFieldBoundsUniform.value.set(originX, originZ, ROAD_FIELD_SPAN_METERS);
    bakeRoadFieldBuffer(bp.roadSegments, originX, originZ, this.roadFieldBytes);
    this.roadFieldTex.needsUpdate = true;
  }

  async prewarmAround(x: number, z: number, range = 225, lod0 = 58, lod1 = 118): Promise<void> {
    this.syncRoadField(x, z);
    this.prefetch ??= new TerrainChunkPrefetch(
      getActiveBlueprint().seed, this.compute.isWasmActive,
      key => this.geoCache.has(key),
      (job, data) => {
        this.cacheGeometry(job.key, job.lod, data, 'worker');
        this.diagWorkerBuilds++;
      }
    );
    if (this.prefetch.available) {
      this.planTerrain(x, z, range, lod0, lod1);
      await this.prefetch.whenIdle();
      if (!this.prefetch || this.prefetch.available) return;
    }
    // Worker unavailable: retain the original synchronous startup coverage.
    const { vcx, vcz } = worldToVirtualChunk(x, z);
    this.recenterWindow(vcx, vcz);
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const slot = this.activeSlots[i];
      const d = Math.hypot(slot.centerX - x, slot.centerZ - z);
      if (d < 56) this.getOrCreateLodGeo(slot.vcx, slot.vcz, 0);
      else if (d < 96) this.getOrCreateLodGeo(slot.vcx, slot.vcz, 1);
    }
  }

  setBogShoreDepthMap(
    texture: THREE.DataTexture,
    centerX: number,
    centerZ: number,
    radius: number
  ): void {
    this.shoreDepthUniform.value = texture;
    this.bogBoundsUniform.value.set(centerX, centerZ, radius);
  }

  setLightingState(
    dayFactor: number,
    elapsed: number,
    windStrength = 0.25,
    skyHorizon?: THREE.Color
  ): void {
    this.sunDayUniform.value = dayFactor;
    this.timeUniform.value = elapsed;
    this.windUniform.value = windStrength;
    if (skyHorizon) {
      this.skyHorizonUniform.value.copy(skyHorizon);
    }
  }

  update(
    camera: THREE.PerspectiveCamera,
    stats?: ChunkVisibilityStats,
    maxRenderDist = 225,
    lod0Dist = 58,
    lod1Dist = 118
  ): void {
    this.syncRoadField(camera.position.x, camera.position.z);
    const { vcx, vcz } = worldToVirtualChunk(camera.position.x, camera.position.z);
    this.recenterWindow(vcx, vcz);

    camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    for (let p = 0; p < 6; p++) {
      const pl = this.frustum.planes[p];
      const pb = p * 4;
      this.frustumPlanes[pb] = pl.normal.x;
      this.frustumPlanes[pb + 1] = pl.normal.y;
      this.frustumPlanes[pb + 2] = pl.normal.z;
      this.frustumPlanes[pb + 3] = pl.constant;
    }

    const clampedMax = Math.max(72, Math.min(264, maxRenderDist));
    this.planTerrain(camera.position.x, camera.position.z, clampedMax, lod0Dist, lod1Dist);
    const effectiveFadeMax = Math.min(clampedMax, 238);
    this.terrainFadeEndUniform.value = effectiveFadeMax - 2;
    this.terrainFadeStartUniform.value = Math.max(40, effectiveFadeMax - 38);
    const vis = this.compute.cullChunks(
      this.chunkSpheres,
      CHUNK_COUNT,
      this.frustumPlanes,
      camera.position.x,
      camera.position.y,
      camera.position.z,
      clampedMax * clampedMax,
      lod0Dist * lod0Dist,
      lod1Dist * lod1Dist,
      this.chunkLods
    );

    let lod0 = 0;
    let lod1 = 0;
    let lod2 = 0;
    let finalVis = vis;

    const px = camera.position.x;
    const pz = camera.position.z;

    for (let i = 0; i < CHUNK_COUNT; i++) {
      const sb = i * 4;
      if (this.chunkSpheres[sb + 1] > 9000) {
        this.meshes[i].visible = false;
        this.chunkLods[i] = -1;
        continue;
      }

      const dx = this.chunkSpheres[sb] - px;
      const dz = this.chunkSpheres[sb + 2] - pz;
      // Only keep the immediate underfoot terrain chunk forced visible (26m) so behind-camera chunks stay culled
      const nearPlayer = dx * dx + dz * dz < 26 * 26;

      let lod = this.chunkLods[i];
      if (nearPlayer) {
        if (lod < 0) finalVis++;
        lod = 0;
        this.chunkLods[i] = 0;
      }

      const mesh = this.meshes[i];
      if (lod < 0) {
        mesh.visible = false;
        continue;
      }

      mesh.visible = true;
      const typedLod = lod as 0 | 1 | 2;
      if (typedLod === 0) lod0++;
      else if (typedLod === 1) lod1++;
      else lod2++;

      const slot = this.activeSlots[i];
      const targetGeo = this.getOrCreateLodGeo(slot.vcx, slot.vcz, typedLod);
      if (mesh.geometry !== targetGeo) {
        mesh.geometry = targetGeo;
      }
    }

    if (stats) {
      stats.visibleChunks = finalVis;
      stats.lod0 = lod0;
      stats.lod1 = lod1;
      stats.lod2 = lod2;
    }
  }

  consumeDiagnostics(): {
    cacheSize: number;
    geoBuilds: number;
    workerBuilds: number;
    geoEvictions: number;
    recenters: number;
    centerVcx: number;
    centerVcz: number;
  } {
    const out = {
      cacheSize: this.geoCache.size,
      geoBuilds: this.diagGeoBuilds,
      workerBuilds: this.diagWorkerBuilds,
      geoEvictions: this.diagGeoEvictions,
      recenters: this.diagRecenters,
      centerVcx: this.centerVcx,
      centerVcz: this.centerVcz,
    };
    this.diagGeoBuilds = 0;
    this.diagWorkerBuilds = 0;
    this.diagGeoEvictions = 0;
    this.diagRecenters = 0;
    return out;
  }

  dispose(): void {
    this.prefetch?.dispose();
    this.prefetch = null;
    this.fallbackShoreDepthTex.dispose();
    this.roadFieldTex.dispose();
    this.material.dispose();
    for (const g of this.geoCache.values()) {
      g.dispose();
    }
    this.geoCache.clear();
  }
}
