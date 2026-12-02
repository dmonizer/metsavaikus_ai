import {
  packNearestObstacles,
  type PackedImpulseBuffer,
  type PackedObstacleBuffer,
  type WaterObstacle,
} from '../waterSimulationMath';
import type { WaterSimPassUniformArrays } from './uniformSetup';

export function writeImpulseUniformVectors(
  packed: PackedImpulseBuffer,
  vectors: WaterSimPassUniformArrays
): void {
  const count = packed.count;
  for (let i = 0; i < count; i++) {
    const offset = i * 4;
    vectors.impulses[i].set(
      packed.data[offset],
      packed.data[offset + 1],
      packed.data[offset + 2],
      packed.data[offset + 3]
    );
    vectors.impulseExtra[i].set(
      packed.extra[offset],
      packed.extra[offset + 1],
      packed.extra[offset + 2],
      packed.extra[offset + 3]
    );
  }
}

export function writeObstacleUniformVectors(
  packed: PackedObstacleBuffer,
  obstacles: readonly WaterObstacle[],
  vectors: WaterSimPassUniformArrays,
  focusX: number,
  focusZ: number,
  maxDistance: number,
  distanceScratch: Float32Array
): number {
  const count = packNearestObstacles(
    packed,
    obstacles,
    focusX,
    focusZ,
    maxDistance,
    distanceScratch
  );

  for (let i = 0; i < count; i++) {
    const offset = i * 4;
    vectors.obstacles[i].set(
      packed.data[offset],
      packed.data[offset + 1],
      packed.data[offset + 2],
      packed.data[offset + 3]
    );
    vectors.obstacleVelocities[i].set(
      packed.vel[offset],
      packed.vel[offset + 1],
      packed.vel[offset + 2],
      packed.vel[offset + 3]
    );
  }

  return count;
}
