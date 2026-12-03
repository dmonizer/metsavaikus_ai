import * as THREE from 'three';
import { CHUNK_SIZE, getTerrainHeight } from '../terrainMath';
import {
  BakedSlab,
  DeadfallLogTarget,
  EMPTY_SLAB,
  InstanceRecord,
  SubCellBaked,
} from './vegetationTypes';

const bakeDummy = new THREE.Object3D();

export type QuadrantBuckets<T> = [T[], T[], T[], T[]];

export type BakeableLayerKey = Exclude<
  keyof SubCellBaked,
  'cx' | 'cy' | 'cz' | 'r' | 'totalInstances'
>;

export type VegetationRecordBuckets = { [K in BakeableLayerKey]: InstanceRecord[] };

export type BakedLayerSlabs = { [K in BakeableLayerKey]: BakedSlab };

export type LayerQuadrants = { [K in BakeableLayerKey]: QuadrantBuckets<InstanceRecord> };

export interface VegetationLayerBakeSpec {
  key: BakeableLayerKey;
  centerYOffset: number;
  boundRadius: number;
}

export interface VegetationCellLayout {
  cells: SubCellBaked[];
  deadfallLogs: DeadfallLogTarget[];
}

export interface VegetationCellBakeRequest {
  vcx: number;
  vcz: number;
  minX: number;
  minZ: number;
  centerX: number;
  centerZ: number;
  deadfallKicksRemaining: ReadonlyMap<string, number>;
}

const VEGETATION_LAYER_BAKE_SPECS: readonly VegetationLayerBakeSpec[] = [
  { key: 'birch', centerYOffset: 6.6, boundRadius: 8.4 },
  { key: 'pine', centerYOffset: 8.0, boundRadius: 9.4 },
  { key: 'bogPine', centerYOffset: 1.6, boundRadius: 2.5 },
  { key: 'spruce', centerYOffset: 7.2, boundRadius: 8.8 },
  { key: 'loneSpruce', centerYOffset: 7.0, boundRadius: 9.4 },
  { key: 'sapling', centerYOffset: 1.3, boundRadius: 2.0 },
  { key: 'hazelBush', centerYOffset: 1.1, boundRadius: 1.9 },
  { key: 'juniperBush', centerYOffset: 0.9, boundRadius: 1.6 },
  { key: 'fern', centerYOffset: 0.4, boundRadius: 1.2 },
  { key: 'shrub', centerYOffset: 0.35, boundRadius: 1.1 },
  { key: 'mossHummock', centerYOffset: 0.25, boundRadius: 1.2 },
  { key: 'reed', centerYOffset: 0.7, boundRadius: 1.4 },
  { key: 'boulder', centerYOffset: 0.4, boundRadius: 1.8 },
  { key: 'boulderOutcrop', centerYOffset: 0.35, boundRadius: 1.9 },
  { key: 'deadfall', centerYOffset: 0.35, boundRadius: 2.2 },
];

export function bakeRecords(
  records: InstanceRecord[],
  centerYOffset: number,
  boundRadius: number
): BakedSlab {
  const n = records.length;
  if (n === 0) return EMPTY_SLAB;
  const matrices = new Float32Array(n * 16);
  const colors = new Float32Array(n * 3);
  const bounds = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const rec = records[i];
    bakeDummy.position.set(rec.x, rec.y, rec.z);
    bakeDummy.rotation.set(0, rec.rotY, 0);
    bakeDummy.scale.setScalar(rec.scale);
    bakeDummy.updateMatrix();
    bakeDummy.matrix.toArray(matrices, i * 16);
    colors[i * 3] = rec.r;
    colors[i * 3 + 1] = rec.g;
    colors[i * 3 + 2] = rec.b;
    const bOff = i * 4;
    bounds[bOff] = rec.x;
    bounds[bOff + 1] = rec.y + centerYOffset * rec.scale;
    bounds[bOff + 2] = rec.z;
    bounds[bOff + 3] = boundRadius * rec.scale;
  }
  return { count: n, matrices, colors, bounds };
}

function quadrantIndexFor(rec: InstanceRecord, midX: number, midZ: number): number {
  return (rec.z >= midZ ? 2 : 0) + (rec.x >= midX ? 1 : 0);
}

export function partitionByQuadrant(
  records: InstanceRecord[],
  midX: number,
  midZ: number
): QuadrantBuckets<InstanceRecord> {
  const quadrants: QuadrantBuckets<InstanceRecord> = [[], [], [], []];
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    quadrants[quadrantIndexFor(rec, midX, midZ)].push(rec);
  }
  return quadrants;
}

function partitionRecordBuckets(
  buckets: VegetationRecordBuckets,
  midX: number,
  midZ: number
): LayerQuadrants {
  const quadrants = {} as LayerQuadrants;
  for (const spec of VEGETATION_LAYER_BAKE_SPECS) {
    quadrants[spec.key] = partitionByQuadrant(buckets[spec.key], midX, midZ);
  }
  return quadrants;
}

function partitionDeadfallIds(
  records: InstanceRecord[],
  ids: readonly string[],
  midX: number,
  midZ: number
): QuadrantBuckets<string> {
  const quadrants: QuadrantBuckets<string> = [[], [], [], []];
  for (let i = 0; i < records.length; i++) {
    quadrants[quadrantIndexFor(records[i], midX, midZ)].push(ids[i]);
  }
  return quadrants;
}

function bakeQuadrantSlabs(quadrants: LayerQuadrants, quadrantIndex: number): BakedLayerSlabs {
  const slabs = {} as BakedLayerSlabs;
  for (const spec of VEGETATION_LAYER_BAKE_SPECS) {
    slabs[spec.key] = bakeRecords(
      quadrants[spec.key][quadrantIndex],
      spec.centerYOffset,
      spec.boundRadius
    );
  }
  return slabs;
}

function totalBakedInstances(slabs: BakedLayerSlabs): number {
  let total = 0;
  for (const spec of VEGETATION_LAYER_BAKE_SPECS) total += slabs[spec.key].count;
  return total;
}

export function bakeVegetationCells(
  buckets: VegetationRecordBuckets,
  deadfallIds: readonly string[],
  request: VegetationCellBakeRequest
): VegetationCellLayout {
  const quadrants = partitionRecordBuckets(buckets, request.centerX, request.centerZ);
  const deadfallIdQuadrants = partitionDeadfallIds(
    buckets.deadfall,
    deadfallIds,
    request.centerX,
    request.centerZ
  );

  const quarter = CHUNK_SIZE * 0.25;
  const cells: SubCellBaked[] = [];
  const deadfallLogs: DeadfallLogTarget[] = [];
  for (let q = 0; q < 4; q++) {
    const slabs = bakeQuadrantSlabs(quadrants, q);
    const totalInstances = totalBakedInstances(slabs);
    if (totalInstances === 0) continue;

    const cellIdx = cells.length;
    const quadrantDeadfall = quadrants.deadfall[q];
    const quadrantDeadfallIds = deadfallIdQuadrants[q];
    for (let di = 0; di < quadrantDeadfall.length; di++) {
      const rec = quadrantDeadfall[di];
      const id = quadrantDeadfallIds[di];
      deadfallLogs.push({
        id,
        vcx: request.vcx,
        vcz: request.vcz,
        cellIdx,
        slabIdx: di,
        x: rec.x,
        y: rec.y,
        z: rec.z,
        scale: rec.scale,
        rotY: rec.rotY,
        kicksRemaining: request.deadfallKicksRemaining.get(id) ?? 2,
        broken: false,
      });
    }

    const qx = request.minX + ((q & 1) ? quarter * 3 : quarter);
    const qz = request.minZ + ((q & 2) ? quarter * 3 : quarter);
    const baseH = getTerrainHeight(qx, qz);
    const hasTallTrees =
      slabs.birch.count + slabs.pine.count + slabs.spruce.count + slabs.loneSpruce.count > 0;
    const cy = baseH + (hasTallTrees ? 7.5 : 1.5);
    const r = hasTallTrees ? 22.5 : 18.5;

    cells.push({
      cx: qx,
      cy,
      cz: qz,
      r,
      birch: slabs.birch,
      pine: slabs.pine,
      bogPine: slabs.bogPine,
      spruce: slabs.spruce,
      loneSpruce: slabs.loneSpruce,
      sapling: slabs.sapling,
      hazelBush: slabs.hazelBush,
      juniperBush: slabs.juniperBush,
      fern: slabs.fern,
      shrub: slabs.shrub,
      mossHummock: slabs.mossHummock,
      reed: slabs.reed,
      boulder: slabs.boulder,
      boulderOutcrop: slabs.boulderOutcrop,
      deadfall: slabs.deadfall,
      totalInstances,
    });
  }

  return { cells, deadfallLogs };
}
