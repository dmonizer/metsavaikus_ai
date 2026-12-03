import * as THREE from 'three';
import { applyHorizonDistanceClip, type HorizonFadeUniforms } from '../horizonClip';
import type { StreamBoulderInstanceSpec } from '../streamBoulderPromotion';
import {
  createFallenMossyLogGeometry,
  createMossyStreamBoulderGeometry,
  createStreamTwigGeometry,
  createSubmergedPebbleGeometry,
} from './decorationAssets';
import type { InstanceTransform, StreamBoulderBatchAssets } from './streamTypes';

export interface StreamDecorationInstances {
  boulders: readonly InstanceTransform[];
  pebbles: readonly InstanceTransform[];
  twigs: readonly InstanceTransform[];
  logs: readonly InstanceTransform[];
}

export interface CreateStreamDecorationBatchesOptions {
  instances: StreamDecorationInstances;
  stoneTexture: THREE.Texture;
  barkTexture: THREE.Texture;
  boulderSpecs: StreamBoulderInstanceSpec[];
  horizonUniforms: HorizonFadeUniforms;
}

export interface StreamDecorationBatches {
  meshes: THREE.InstancedMesh[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  boulderAssets: StreamBoulderBatchAssets;
}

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

export function createStreamDecorationBatches(
  options: CreateStreamDecorationBatchesOptions
): StreamDecorationBatches {
  const { instances, stoneTexture, barkTexture, boulderSpecs, horizonUniforms } = options;
  const { boulders, pebbles, twigs, logs } = instances;
  const meshes: THREE.InstancedMesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const boulderGeo = createMossyStreamBoulderGeometry();
  const boulderMat = new THREE.MeshStandardMaterial({
    map: stoneTexture,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.04,
  });
  applyHorizonDistanceClip(boulderMat, horizonUniforms, { instancedVertexCull: true });
  const promotedBoulderMat = new THREE.MeshStandardMaterial({
    map: stoneTexture,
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
    map: stoneTexture,
    roughness: 0.36,
    metalness: 0.05,
  });
  applyHorizonDistanceClip(pebbleMat, horizonUniforms, { instancedVertexCull: true });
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
  applyHorizonDistanceClip(twigMat, horizonUniforms, { instancedVertexCull: true });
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
    map: barkTexture,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
  });
  applyHorizonDistanceClip(logMat, horizonUniforms, { instancedVertexCull: true });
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
    boulderAssets: {
      batch: boulderBatch,
      geometry: boulderBatch ? boulderGeo : null,
      material: boulderBatch ? promotedBoulderMat : null,
      specs: boulderSpecs,
    },
  };
}
