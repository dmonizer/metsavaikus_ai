import * as THREE from 'three';
import type { TerrainChunkData, TerrainChunkRequest, TerrainLod } from '../terrainChunkGeometry';
import type { TerrainChunkIndices } from './gridIndices';

const MAX_CACHED_GEOMETRIES = 420;

export type TerrainGeometrySource = 'main' | 'worker';

export interface TerrainGeometryBuild {
  key: string;
  source: TerrainGeometrySource;
  buildMs: number;
  vertices: number;
}

export interface TerrainGeometryCacheCounters {
  geoBuilds: number;
  workerBuilds: number;
  geoEvictions: number;
}

export interface TerrainGeometryCacheOptions {
  indices: TerrainChunkIndices;
  build: (request: TerrainChunkRequest) => TerrainChunkData;
  isInUse: (geometry: THREE.BufferGeometry) => boolean;
  onBuilt?: (build: TerrainGeometryBuild) => void;
}

export function chunkGeometryKey({ vcx, vcz, lod }: TerrainChunkRequest): string {
  return `${vcx}_${vcz}_${lod}`;
}

export class TerrainChunkGeometryCache {
  private readonly entries = new Map<string, THREE.BufferGeometry>();
  private readonly options: TerrainGeometryCacheOptions;
  private geoBuilds = 0;
  private workerBuilds = 0;
  private geoEvictions = 0;

  constructor(options: TerrainGeometryCacheOptions) {
    this.options = options;
  }

  get size(): number {
    return this.entries.size;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  acquire(request: TerrainChunkRequest): THREE.BufferGeometry {
    const key = chunkGeometryKey(request);
    const existing = this.entries.get(key);
    if (existing) {
      this.entries.delete(key);
      this.entries.set(key, existing);
      return existing;
    }
    return this.insert(key, request.lod, this.options.build(request), 'main');
  }

  insert(key: string, lod: TerrainLod, data: TerrainChunkData, source: TerrainGeometrySource): THREE.BufferGeometry {
    const { positions, normals, colors, uvs, splats, segs } = data;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
    geometry.setIndex(this.options.indices.forChunk(segs, lod));
    geometry.computeBoundingSphere();

    this.entries.set(key, geometry);
    this.geoBuilds++;
    if (source === 'worker') this.workerBuilds++;
    this.options.onBuilt?.({
      key,
      source,
      buildMs: data.buildMs,
      vertices: positions.length / 3,
    });
    this.evictOverflow();
    return geometry;
  }

  consumeCounters(): TerrainGeometryCacheCounters {
    const counters = {
      geoBuilds: this.geoBuilds,
      workerBuilds: this.workerBuilds,
      geoEvictions: this.geoEvictions,
    };
    this.geoBuilds = 0;
    this.workerBuilds = 0;
    this.geoEvictions = 0;
    return counters;
  }

  disposeAll(): void {
    for (const geometry of this.entries.values()) {
      geometry.dispose();
    }
    this.entries.clear();
  }

  private evictOverflow(): void {
    if (this.entries.size <= MAX_CACHED_GEOMETRIES) return;
    for (const [key, geometry] of this.entries) {
      if (this.entries.size <= MAX_CACHED_GEOMETRIES) break;
      if (this.options.isInUse(geometry)) continue;
      this.entries.delete(key);
      geometry.dispose();
      this.geoEvictions++;
    }
  }
}
