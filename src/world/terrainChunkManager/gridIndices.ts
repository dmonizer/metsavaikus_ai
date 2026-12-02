import * as THREE from 'three';
import { LOD_SEGS, SHORE_LOD0_SEGS, type TerrainLod } from '../terrainChunkGeometry';

export function buildGridIndices(segs: number): Uint16Array {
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

export class TerrainChunkIndices {
  private readonly lodIndices: readonly THREE.BufferAttribute[];
  private readonly shoreIndices: THREE.BufferAttribute;

  constructor() {
    this.lodIndices = LOD_SEGS.map(
      (segs) => new THREE.BufferAttribute(buildGridIndices(segs), 1)
    );
    this.shoreIndices = new THREE.BufferAttribute(buildGridIndices(SHORE_LOD0_SEGS), 1);
  }

  forChunk(segs: number, lod: TerrainLod): THREE.BufferAttribute {
    return segs === SHORE_LOD0_SEGS ? this.shoreIndices : this.lodIndices[lod];
  }
}
