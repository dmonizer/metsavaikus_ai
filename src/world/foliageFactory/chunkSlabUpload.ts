import * as THREE from 'three';
import type { TreeLodFadeBands } from '../../game/qualityGovernor';
import { CHUNK_COUNT } from '../terrainMath';
import type { ActiveChunkSlot } from '../terrainChunkManager';
import {
  classifySphereFrustum,
  commitCompactedInstancedMesh,
  FrustumCullStatus,
  sphereIntersectsFrustum,
} from '../forestFrustumCuller';
import {
  BakedSlab,
  CAP_BOG_PINE,
  CAP_BOULDER,
  CAP_DEADFALL,
  CAP_FERN,
  CAP_HAZEL,
  CAP_JUNIPER,
  CAP_LOD0,
  CAP_LOD1,
  CAP_LOD2,
  CAP_MOSS,
  CAP_REED,
  CAP_SAPLING,
  CAP_SHRUB,
} from '../vegetation/vegetationTypes';
import { compactTreeDrawRanges } from './treeLodDrawRange';
import type { ChunkBucketSource } from './chunkCache';
import type { LayerFadeEnds } from './fadeUniforms';
import type { VegetationLayers } from './instancedLayers';
import type { LayerResources } from './layerResources';

export interface LayerSlabRanges {
  readonly bands: TreeLodFadeBands;
  readonly fogChunkCutoffSq: number;
  readonly fogCellSq: number;
  readonly lod0MaxSq: number;
  readonly lod1MinSq: number;
  readonly lod1MaxSq: number;
  readonly lod2MinSq: number;
  readonly bogSq: number;
  readonly bushSq: number;
  readonly understorySq: number;
  readonly boulderSq: number;
}

export interface SlabUploadRequest {
  readonly chunks: ChunkBucketSource;
  readonly resources: LayerResources;
  readonly layers: VegetationLayers;
  readonly camPos: THREE.Vector3;
  readonly activeSlots: readonly ActiveChunkSlot[];
  readonly chunkSpheres: Float32Array;
  readonly ranges: LayerSlabRanges;
  readonly frustumPlanes?: Float32Array;
}

export interface SlabUploadCounts {
  readonly candidateInstances: number;
  readonly renderedInstances: number;
  readonly treesRendered: number;
  readonly foliageRendered: number;
}

export function layerSlabRanges(
  bands: TreeLodFadeBands,
  ends: LayerFadeEnds,
  fogChunkCutoffSq: number
): LayerSlabRanges {
  const lod0MaxDist = bands.lod0OutEnd + 22;
  const lod1MinDist = Math.max(0, bands.lod0InStart - 22);
  const lod1MaxDist = bands.lod1OutEnd + 22;
  const lod2MinDist = Math.max(0, bands.lod1InStart - 22);
  return {
    bands, fogChunkCutoffSq,
    fogCellSq: (bands.treeFadeEnd + 22) * (bands.treeFadeEnd + 22),
    lod0MaxSq: lod0MaxDist * lod0MaxDist,
    lod1MinSq: lod1MinDist * lod1MinDist,
    lod1MaxSq: lod1MaxDist * lod1MaxDist,
    lod2MinSq: lod2MinDist * lod2MinDist,
    bogSq: (ends.bog + 22) * (ends.bog + 22),
    bushSq: (ends.bush + 22) * (ends.bush + 22),
    understorySq: (ends.understory + 22) * (ends.understory + 22),
    boulderSq: (ends.boulder + 22) * (ends.boulder + 22),
  };
}

function appendSlabBulk(slab: BakedSlab, primary: THREE.InstancedMesh, maxCap: number): number {
  const n = slab.count;
  if (n === 0) return 0;
  const avail = maxCap - primary.count;
  if (avail <= 0) return 0;
  const take = n <= avail ? n : avail;
  const matSrc = take === n ? slab.matrices : slab.matrices.subarray(0, take * 16);
  const colSrc = take === n ? slab.colors : slab.colors.subarray(0, take * 3);

  const matArr = primary.instanceMatrix.array as Float32Array;
  matArr.set(matSrc, primary.count * 16);
  const colArr = primary.instanceColor!.array as Float32Array;
  colArr.set(colSrc, primary.count * 3);
  primary.count += take;
  return take;
}

function appendSlabCulled(
  slab: BakedSlab,
  primary: THREE.InstancedMesh,
  maxCap: number,
  frustumPlanes: Float32Array,
  margin = 6.5
): number {
  const n = slab.count;
  if (n === 0) return 0;
  let dst = primary.count;
  if (dst >= maxCap) return 0;

  const bounds = slab.bounds;
  const srcMat = slab.matrices;
  const srcCol = slab.colors;
  const dstMat = primary.instanceMatrix.array as Float32Array;
  const dstCol = primary.instanceColor!.array as Float32Array;
  let added = 0;

  for (let i = 0; i < n; i++) {
    const bOff = i * 4;
    if (!sphereIntersectsFrustum(frustumPlanes, bounds[bOff], bounds[bOff + 1], bounds[bOff + 2], bounds[bOff + 3] + margin)) {
      continue;
    }
    const sm = i * 16;
    const dm = dst * 16;
    for (let k = 0; k < 16; k++) dstMat[dm + k] = srcMat[sm + k];

    const sc = i * 3;
    const dc = dst * 3;
    dstCol[dc] = srcCol[sc];
    dstCol[dc + 1] = srcCol[sc + 1];
    dstCol[dc + 2] = srcCol[sc + 2];

    dst++;
    added++;
    if (dst >= maxCap) break;
  }
  primary.count = dst;
  return added;
}

function appendSlabSmart(
  slab: BakedSlab,
  primary: THREE.InstancedMesh,
  maxCap: number,
  cellStatus: FrustumCullStatus,
  frustumPlanes?: Float32Array
): number {
  if (slab.count === 0) return 0;
  if (cellStatus === FrustumCullStatus.INSIDE || !frustumPlanes) {
    return appendSlabBulk(slab, primary, maxCap);
  }
  return appendSlabCulled(slab, primary, maxCap, frustumPlanes);
}

export function uploadVisibleSlabs(request: SlabUploadRequest): SlabUploadCounts {
  const { chunks, resources, layers, camPos, activeSlots, chunkSpheres, ranges, frustumPlanes } = request;

  for (let i = 0; i < resources.primaryChunkMeshes.length; i++) {
    resources.primaryChunkMeshes[i].count = 0;
  }

  let candidateInstances = 0;
  let renderedInstances = 0;

  for (let c = 0; c < CHUNK_COUNT; c++) {
    const sb = c * 4;
    if (chunkSpheres[sb + 1] > 9000) continue;

    const cdx = chunkSpheres[sb] - camPos.x;
    const cdz = chunkSpheres[sb + 2] - camPos.z;
    if (cdx * cdx + cdz * cdz > ranges.fogChunkCutoffSq) continue;

    if (
      frustumPlanes &&
      !sphereIntersectsFrustum(
        frustumPlanes,
        chunkSpheres[sb],
        chunkSpheres[sb + 1] + 6.5,
        chunkSpheres[sb + 2],
        chunkSpheres[sb + 3] + 10.5
      )
    ) {
      continue;
    }

    const slot = activeSlots[c];
    const cells = chunks.bake(slot.vcx, slot.vcz).cells;

    for (let qi = 0; qi < cells.length; qi++) {
      const cell = cells[qi];
      candidateInstances += cell.totalInstances;

      const dx = cell.cx - camPos.x;
      const dz = cell.cz - camPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > ranges.fogCellSq) continue;

      let cellStatus = FrustumCullStatus.INSIDE;
      if (frustumPlanes) {
        cellStatus = classifySphereFrustum(frustumPlanes, cell.cx, cell.cy, cell.cz, cell.r + 6.5);
        if (cellStatus === FrustumCullStatus.OUTSIDE) continue;
      }

      if (dSq <= ranges.lod0MaxSq) {
        renderedInstances += appendSlabSmart(cell.birch, layers.birch.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.pine, layers.pine.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.spruce, layers.spruce.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.loneSpruce, layers.loneSpruce.trunk0, CAP_LOD0, cellStatus, frustumPlanes);
      }
      if (dSq >= ranges.lod1MinSq && dSq <= ranges.lod1MaxSq) {
        renderedInstances += appendSlabSmart(cell.birch, layers.birch.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.pine, layers.pine.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.spruce, layers.spruce.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.loneSpruce, layers.loneSpruce.trunk1, CAP_LOD1, cellStatus, frustumPlanes);
      }
      if (dSq >= ranges.lod2MinSq) {
        renderedInstances += appendSlabSmart(cell.birch, layers.birch.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.pine, layers.pine.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.spruce, layers.spruce.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.loneSpruce, layers.loneSpruce.trunk2, CAP_LOD2, cellStatus, frustumPlanes);
      }

      if (dSq < ranges.bogSq) {
        renderedInstances += appendSlabSmart(cell.bogPine, layers.bogPine.trunk, CAP_BOG_PINE, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.reed, layers.reed, CAP_REED, cellStatus, frustumPlanes);
      }
      if (dSq < ranges.bushSq) {
        renderedInstances += appendSlabSmart(cell.hazelBush, layers.hazel.stems, CAP_HAZEL, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.juniperBush, layers.juniper, CAP_JUNIPER, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.sapling, layers.sapling.trunk, CAP_SAPLING, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.deadfall, layers.deadfall, CAP_DEADFALL, cellStatus, frustumPlanes);
      }
      if (dSq < ranges.understorySq) {
        renderedInstances += appendSlabSmart(cell.mossHummock, layers.mossHummock, CAP_MOSS, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.fern, layers.fern, CAP_FERN, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.shrub, layers.shrub, CAP_SHRUB, cellStatus, frustumPlanes);
      }
      if (dSq < ranges.boulderSq) {
        renderedInstances += appendSlabSmart(cell.boulder, layers.boulder, CAP_BOULDER, cellStatus, frustumPlanes);
        renderedInstances += appendSlabSmart(cell.boulderOutcrop, layers.boulderOutcrop, CAP_BOULDER, cellStatus, frustumPlanes);
      }
    }
  }

  for (let i = 0; i < resources.pairedFollowers.length; i++) {
    const pair = resources.pairedFollowers[i];
    pair.follower.count = pair.primary.count;
    pair.follower.visible = pair.primary.count > 0;
  }

  renderedInstances -= compactTreeDrawRanges(layers, ranges.bands, camPos);
  for (let i = 0; i < resources.primaryChunkMeshes.length; i++) {
    commitCompactedInstancedMesh(resources.primaryChunkMeshes[i], false);
  }

  const treesRendered =
    layers.birch.trunk0.count +
    layers.birch.trunk1.count +
    layers.birch.trunk2.count +
    layers.pine.trunk0.count +
    layers.pine.trunk1.count +
    layers.pine.trunk2.count +
    layers.bogPine.trunk.count +
    layers.spruce.trunk0.count +
    layers.spruce.trunk1.count +
    layers.spruce.trunk2.count +
    layers.loneSpruce.trunk0.count +
    layers.loneSpruce.trunk1.count +
    layers.loneSpruce.trunk2.count +
    layers.sapling.trunk.count +
    layers.hazel.stems.count +
    layers.juniper.count;

  const foliageRendered =
    layers.fern.count +
    layers.shrub.count +
    layers.mossHummock.count +
    layers.reed.count +
    layers.boulder.count +
    layers.boulderOutcrop.count +
    layers.deadfall.count;

  return { candidateInstances, renderedInstances, treesRendered, foliageRendered };
}
