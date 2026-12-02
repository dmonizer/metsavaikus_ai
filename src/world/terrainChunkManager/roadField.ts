import * as THREE from 'three';
import { getActiveBlueprint } from '../terrainMath';
import {
  ROAD_FIELD_RECENTER_THRESHOLD,
  ROAD_FIELD_RESOLUTION,
  ROAD_FIELD_SNAP_METERS,
  ROAD_FIELD_SPAN_METERS,
  bakeRoadFieldBuffer,
} from '../roadStyles';

export class TerrainRoadField {
  readonly map: THREE.DataTexture;
  readonly bounds: { value: THREE.Vector3 };
  private readonly bytes: Uint8Array;
  private centerX = Infinity;
  private centerZ = Infinity;
  private seed = -1;

  constructor() {
    this.bytes = new Uint8Array(ROAD_FIELD_RESOLUTION * ROAD_FIELD_RESOLUTION * 4);
    this.bytes.fill(255);
    this.map = new THREE.DataTexture(
      this.bytes,
      ROAD_FIELD_RESOLUTION,
      ROAD_FIELD_RESOLUTION,
      THREE.RGBAFormat
    );
    this.map.minFilter = THREE.LinearFilter;
    this.map.magFilter = THREE.LinearFilter;
    this.map.wrapS = THREE.ClampToEdgeWrapping;
    this.map.wrapT = THREE.ClampToEdgeWrapping;
    this.map.generateMipmaps = false;
    this.map.needsUpdate = true;
    this.bounds = { value: new THREE.Vector3(-ROAD_FIELD_SPAN_METERS * 0.5, -ROAD_FIELD_SPAN_METERS * 0.5, ROAD_FIELD_SPAN_METERS) };
  }

  sync(x: number, z: number): void {
    const bp = getActiveBlueprint();
    if (
      this.seed === bp.seed &&
      Math.hypot(x - this.centerX, z - this.centerZ) < ROAD_FIELD_RECENTER_THRESHOLD
    ) {
      return;
    }
    const snappedX = Math.round(x / ROAD_FIELD_SNAP_METERS) * ROAD_FIELD_SNAP_METERS;
    const snappedZ = Math.round(z / ROAD_FIELD_SNAP_METERS) * ROAD_FIELD_SNAP_METERS;
    this.centerX = snappedX;
    this.centerZ = snappedZ;
    this.seed = bp.seed;
    const originX = snappedX - ROAD_FIELD_SPAN_METERS * 0.5;
    const originZ = snappedZ - ROAD_FIELD_SPAN_METERS * 0.5;
    this.bounds.value.set(originX, originZ, ROAD_FIELD_SPAN_METERS);
    bakeRoadFieldBuffer(bp.roadSegments, originX, originZ, this.bytes);
    this.map.needsUpdate = true;
  }

  dispose(): void {
    this.map.dispose();
  }
}
