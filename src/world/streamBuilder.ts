import * as THREE from 'three';
import {
  applyHorizonDistanceClip,
  createHorizonFadeUniforms,
  type HorizonFadeUniforms,
} from './horizonClip';
import { createSeededRandom } from './seededRandom';
import { ShelterGeometry, shelterShader } from './shelterGeometry';
import { getTerrainHeight } from './terrainMath';
import { smoothstep } from './terrainRelief';
import {
  classifyStreamBoulderMobility,
  type StreamBoulderInstanceSpec,
} from './streamBoulderPromotion';
import {
  createFallenMossyLogGeometry,
  createGraniteStoneTexture,
  createMossyBarkTexture,
  createMossyStreamBoulderGeometry,
  createStreamTwigGeometry,
  createSubmergedPebbleGeometry,
} from './streamBuilder/decorationAssets';
import { STREAM_FRAGMENT, STREAM_VERTEX } from './streamBuilder/shaderSources';
import { buildCulvertMeshes } from './streamBuilder/streamCulverts';
import { populateStreamProps } from './streamBuilder/propPlacement';
import { hash2, tileNoise } from './streamBuilder/streamNoise';
import {
  buildStreambedGeometry,
  createStreambedTexture,
  patchStreambedCaustics,
} from './streamBuilder/streambedMesh';
import {
  lateralOffset,
  resampleStreamCenterline,
  type DenseStreamSample,
} from './streamBuilder/streamSampling';
import { buildStreamWaterGeometry } from './streamBuilder/streamWaterMesh';
import type {
  InstanceTransform,
  RockWakeSource,
  StreamBoulderBatchAssets,
  StreamShaderUniforms,
  StreamVisualBuildResult,
} from './streamBuilder/streamTypes';
import { StreamObstacleRegistry } from './waterFlow';
import {
  createNeutralWaterSimUniforms,
  type WaterSimSharedUniforms,
} from './waterSimulation';
import { StreamBlueprint } from './worldBlueprint';

export type {
  StreamBoulderBatchAssets,
  StreamShaderUniforms,
  StreamVisualBuildResult,
} from './streamBuilder/streamTypes';

function buildInstancedBatch(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly InstanceTransform[],
  castShadow = false,
  receiveShadow = true
): THREE.InstancedMesh | null {
  if (items.length === 0) return null;
  const inst = new THREE.InstancedMesh(geometry, material, items.length);
  inst.name = name;
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.px, it.py, it.pz);
    dummy.rotation.set(it.rx, it.ry, it.rz);
    dummy.scale.set(it.sx, it.sy, it.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    color.setRGB(it.r, it.g, it.b);
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

export interface BuildStreamVisualsOptions {
  shelters?: ShelterGeometry;
  waterSimUniforms?: WaterSimSharedUniforms;
  horizonUniforms?: HorizonFadeUniforms;
}

/**
 * Builds all narrow woodland stream visuals:
 * - High-resolution textured 3D streambed ribbons (crisp <=1m channels, +Y normals, sunlit caustics)
 * - Translucent bubbling water ribbons with 2D flow advection, live obstacle wakes & rain ripples
 * - 4 batched InstancedMeshes shared across all streams (smooth mossy granite boulders,
 *   submerged pebbles, submerged twigs, fallen mossy bark logs)
 */
export function buildAllStreamVisuals(
  streams: readonly StreamBlueprint[],
  sharedUniforms: StreamShaderUniforms,
  options?: BuildStreamVisualsOptions
): StreamVisualBuildResult {
  const meshes: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const obstacles = new StreamObstacleRegistry();
  const boulderSpecs: StreamBoulderInstanceSpec[] = [];

  if (streams.length === 0) {
    return {
      meshes,
      geometries,
      materials,
      textures,
      obstacles,
      boulderAssets: { batch: null, geometry: null, material: null, specs: boulderSpecs },
    };
  }

  let shelterUniforms: ShelterGeometry['uniforms'];
  if (options?.shelters) {
    shelterUniforms = options.shelters.uniforms;
  } else {
    const emptyData = new THREE.DataTexture(new Float32Array(12), 3, 1, THREE.RGBAFormat, THREE.FloatType);
    const emptyCells = new THREE.DataTexture(new Float32Array(2), 1, 1, THREE.RGFormat, THREE.FloatType);
    textures.push(emptyData, emptyCells);
    shelterUniforms = {
      uShelterData: { value: emptyData },
      uShelterCount: { value: 0 },
      uShelterCells: { value: emptyCells },
    };
  }

  let simUniforms = options?.waterSimUniforms;
  if (!simUniforms) {
    const neutral = createNeutralWaterSimUniforms();
    textures.push(neutral.uniforms.uWaterSimHeight.value);
    simUniforms = neutral.uniforms;
  }
  const horizonUniforms = options?.horizonUniforms ?? createHorizonFadeUniforms(240);

  const bedTex = createStreambedTexture();
  const stoneTex = createGraniteStoneTexture();
  const barkTex = createMossyBarkTexture();
  textures.push(bedTex, stoneTex, barkTex);

  const bedMat = new THREE.MeshStandardMaterial({
    map: bedTex,
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  patchStreambedCaustics(bedMat, sharedUniforms, shelterUniforms);
  applyHorizonDistanceClip(bedMat, horizonUniforms);
  materials.push(bedMat);

  const streamWaterMat = new THREE.ShaderMaterial({
    vertexShader: STREAM_VERTEX,
    fragmentShader: STREAM_FRAGMENT,
    uniforms: {
      ...sharedUniforms,
      ...shelterUniforms,
      ...simUniforms,
      ...horizonUniforms,
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(streamWaterMat);

  const boulders: InstanceTransform[] = [];
  const pebbles: InstanceTransform[] = [];
  const twigs: InstanceTransform[] = [];
  const logs: InstanceTransform[] = [];

  for (let sIdx = 0; sIdx < streams.length; sIdx++) {
    const stream = streams[sIdx];
    if (stream.points.length < 2) continue;

    const samples = resampleStreamCenterline(stream, sIdx);
    const wakes = populateStreamProps(
      sIdx,
      stream,
      samples,
      boulders,
      pebbles,
      twigs,
      logs,
      obstacles,
      boulderSpecs
    );

    const bedGeo = buildStreambedGeometry(samples, stream);
    geometries.push(bedGeo);
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.name = `${stream.name}_bed`;
    bedMesh.receiveShadow = true;
    bedMesh.castShadow = false;
    bedMesh.userData = {
      debugLayer: 'terrain',
      debugName: `${stream.name} (Streambed)`,
    };
    meshes.push(bedMesh);

    const waterGeo = buildStreamWaterGeometry(samples, wakes);
    geometries.push(waterGeo);
    const waterMesh = new THREE.Mesh(waterGeo, streamWaterMat);
    waterMesh.renderOrder = 3;
    waterMesh.name = stream.name;
    waterMesh.userData = {
      debugLayer: 'water',
      debugName: `${stream.name} (Stream, ${stream.regime})`,
      debugMeta: { kind: 'stream', regime: stream.regime, targetKind: stream.targetKind },
    };
    meshes.push(waterMesh);
  }

  // Drainage pipe culverts underneath any rare road/trail crossing (adds headwall riprap to boulders)
  buildCulvertMeshes(streams, boulders, stoneTex, meshes, geometries, materials, horizonUniforms);

  // 4 batched InstancedMeshes across all streams (only 4 draw calls total!)
  const boulderGeo = createMossyStreamBoulderGeometry();
  const boulderMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.04,
  });
  applyHorizonDistanceClip(boulderMat, horizonUniforms);
  const promotedBoulderMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.04,
  });
  const boulderBatch = buildInstancedBatch('stream_boulders', boulderGeo, boulderMat, boulders, true, true);
  if (boulderBatch) {
    boulderBatch.userData = { debugLayer: 'props', debugName: 'Stream Mossy Boulders' };
    geometries.push(boulderGeo);
    materials.push(boulderMat, promotedBoulderMat);
    meshes.push(boulderBatch);
  } else {
    boulderGeo.dispose();
    boulderMat.dispose();
    promotedBoulderMat.dispose();
  }

  const pebbleGeo = createSubmergedPebbleGeometry();
  const pebbleMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.36,
    metalness: 0.05,
  });
  applyHorizonDistanceClip(pebbleMat, horizonUniforms);
  const pebbleBatch = buildInstancedBatch('stream_pebbles', pebbleGeo, pebbleMat, pebbles, false, true);
  if (pebbleBatch) {
    pebbleBatch.userData = { debugLayer: 'props', debugName: 'Submerged Stream Pebbles' };
    geometries.push(pebbleGeo);
    materials.push(pebbleMat);
    meshes.push(pebbleBatch);
  } else {
    pebbleGeo.dispose();
    pebbleMat.dispose();
  }

  const twigGeo = createStreamTwigGeometry();
  const twigMat = new THREE.MeshStandardMaterial({
    roughness: 0.76,
    metalness: 0.02,
  });
  applyHorizonDistanceClip(twigMat, horizonUniforms);
  const twigBatch = buildInstancedBatch('stream_twigs', twigGeo, twigMat, twigs, false, true);
  if (twigBatch) {
    twigBatch.userData = { debugLayer: 'props', debugName: 'Submerged Stream Twigs' };
    geometries.push(twigGeo);
    materials.push(twigMat);
    meshes.push(twigBatch);
  } else {
    twigGeo.dispose();
    twigMat.dispose();
  }

  const logGeo = createFallenMossyLogGeometry();
  const logMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
  });
  applyHorizonDistanceClip(logMat, horizonUniforms);
  const logBatch = buildInstancedBatch('stream_logs', logGeo, logMat, logs, true, true);
  if (logBatch) {
    logBatch.userData = { debugLayer: 'props', debugName: 'Fallen Mossy Stream Logs' };
    geometries.push(logGeo);
    materials.push(logMat);
    meshes.push(logBatch);
  } else {
    logGeo.dispose();
    logMat.dispose();
  }

  return {
    meshes,
    geometries,
    materials,
    textures,
    obstacles,
    boulderAssets: {
      batch: boulderBatch,
      geometry: boulderBatch ? boulderGeo : null,
      material: boulderBatch ? promotedBoulderMat : null,
      specs: boulderSpecs,
    },
  };
}
