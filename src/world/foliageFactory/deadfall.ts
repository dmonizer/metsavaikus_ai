import * as THREE from 'three';
import { CHUNK_SIZE } from '../terrainMath';
import type { DeadfallLogTarget } from '../vegetation/vegetationTypes';
import type { ChunkBucketSource, DeadfallSnapshot } from './chunkCache';

export interface DeadfallKick {
  readonly hit: boolean;
  readonly broken: boolean;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly scale: number;
}

const _kickDummy = new THREE.Object3D();

export class DeadfallState implements DeadfallSnapshot {
  readonly brokenIds = new Set<string>();
  readonly kicksRemaining = new Map<string, number>();
}

export class DeadfallField {
  constructor(
    private readonly chunks: ChunkBucketSource,
    private readonly state: DeadfallState
  ) {}

  findTarget(
    camPos: THREE.Vector3,
    camDir: THREE.Vector3,
    maxDist = 4.8,
    isObstructed?: (hitDist: number) => boolean
  ): DeadfallLogTarget | null {
    const baseVcx = Math.floor(camPos.x / CHUNK_SIZE);
    const baseVcz = Math.floor(camPos.z / CHUNK_SIZE);
    let best: DeadfallLogTarget | null = null;
    let bestProj = maxDist + 1;

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = this.chunks.peek(`${baseVcx + dx}_${baseVcz + dz}`);
        if (!bucket || bucket.deadfallLogs.length === 0) continue;
        const logs = bucket.deadfallLogs;
        for (let i = 0; i < logs.length; i++) {
          const log = logs[i];
          if (log.broken) continue;
          const approxDx = log.x - camPos.x;
          const approxDz = log.z - camPos.z;
          const reach = maxDist + 2.4 * log.scale;
          if (approxDx * approxDx + approxDz * approxDz > reach * reach) continue;

          const ax = Math.cos(log.rotY) * 2.1 * log.scale;
          const az = -Math.sin(log.rotY) * 2.1 * log.scale;
          const ly = log.y + 0.2 * log.scale;
          const hitRadiusSq = (0.64 * log.scale) * (0.64 * log.scale);

          for (let s = -2; s <= 2; s++) {
            const frac = s * 0.45;
            const px = log.x + ax * frac;
            const pz = log.z + az * frac;
            const vx = px - camPos.x;
            const vy = ly - camPos.y;
            const vz = pz - camPos.z;
            const proj = vx * camDir.x + vy * camDir.y + vz * camDir.z;
            if (proj < 0.25 || proj > maxDist || proj >= bestProj) continue;
            const rx = vx - camDir.x * proj;
            const ry = vy - camDir.y * proj;
            const rz = vz - camDir.z * proj;
            if (rx * rx + ry * ry + rz * rz <= hitRadiusSq) {
              if (isObstructed && isObstructed(proj)) continue;
              bestProj = proj;
              best = log;
            }
          }
        }
      }
    }
    return best;
  }

  nearest(px: number, pz: number): DeadfallLogTarget | null {
    const baseVcx = Math.floor(px / CHUNK_SIZE);
    const baseVcz = Math.floor(pz / CHUNK_SIZE);
    let best: DeadfallLogTarget | null = null;
    let bestSq = Infinity;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const bucket = this.chunks.bake(baseVcx + dx, baseVcz + dz);
        for (let i = 0; i < bucket.deadfallLogs.length; i++) {
          const log = bucket.deadfallLogs[i];
          if (log.broken) continue;
          const dSq = (log.x - px) * (log.x - px) + (log.z - pz) * (log.z - pz);
          if (dSq < bestSq) {
            bestSq = dSq;
            best = log;
          }
        }
      }
    }
    return best;
  }

  kick(id: string): DeadfallKick | null {
    const parts = id.split('_');
    if (parts.length < 3) return null;
    const key = `${parts[0]}_${parts[1]}`;
    const bucket = this.chunks.peek(key);
    if (!bucket) return null;
    const log = bucket.deadfallLogs.find((l) => l.id === id);
    if (!log || log.broken) return null;

    log.kicksRemaining -= 1;
    this.state.kicksRemaining.set(id, log.kicksRemaining);
    const slab = bucket.cells[log.cellIdx]?.deadfall;

    if (log.kicksRemaining > 0) {
      log.rotY += 0.12;
      if (slab && log.slabIdx < slab.count) {
        _kickDummy.position.set(log.x, log.y + 0.03, log.z);
        _kickDummy.rotation.set(0.06, log.rotY, 0.1);
        _kickDummy.scale.setScalar(log.scale);
        _kickDummy.updateMatrix();
        _kickDummy.matrix.toArray(slab.matrices, log.slabIdx * 16);
      }
      return {
        hit: true,
        broken: false,
        x: log.x,
        y: log.y,
        z: log.z,
        rotY: log.rotY,
        scale: log.scale,
      };
    }

    log.broken = true;
    this.state.brokenIds.add(id);
    this.state.kicksRemaining.delete(id);
    if (slab && log.slabIdx < slab.count) {
      const mOff = log.slabIdx * 16;
      for (let k = 0; k < 16; k++) slab.matrices[mOff + k] = 0;
      slab.bounds[log.slabIdx * 4 + 3] = 0;
    }
    return {
      hit: true,
      broken: true,
      x: log.x,
      y: log.y,
      z: log.z,
      rotY: log.rotY,
      scale: log.scale,
    };
  }
}
