import type * as THREE from 'three';
import type { SurfaceMaterial } from '../../soundscape/types';
import type { InteractiveEntry } from '../props/propTypes';
import type { WaterBodyKind, WaterDisturbanceQueue } from '../waterInteraction';
import type { WaterImpulse } from '../waterSimulationMath';
import type { WaterSplashWaveBuffer } from '../waterWaveField';

export type RigidBodyPrimitiveShape =
  | { kind: 'cuboid'; hx: number; hy: number; hz: number }
  | { kind: 'cylinder'; halfHeight: number; radius: number; axis?: 'x' | 'y' | 'z' }
  | { kind: 'capsule'; halfHeight: number; radius: number; axis?: 'x' | 'y' | 'z' }
  | { kind: 'sphere'; radius: number };

export type RigidBodyShapeSpec =
  | RigidBodyPrimitiveShape
  | { kind: 'convexHull'; vertices: Float32Array; fallbackRadius: number }
  | {
      kind: 'compound';
      parts: ReadonlyArray<{
        offset: readonly [number, number, number];
        shape: RigidBodyPrimitiveShape;
        densityScale?: number;
      }>;
    };

export interface RigidBodyPropSpec {
  shape: RigidBodyShapeSpec;
  restitution?: number;
  friction?: number;
  linearDamping?: number;
  angularDamping?: number;
  groundLinearDamping?: number;
  groundAngularDamping?: number;
  dragAreaM2?: number;
  dragCoeff?: number;
  ccdEnabled?: boolean;
}

export interface RigidBodyContactImpact {
  entry: InteractiveEntry;
  otherEntry?: InteractiveEntry;
  x: number;
  y: number;
  z: number;
  intensity: number;
  impactSpeed: number;
  material: SurfaceMaterial;
  breakable: boolean;
}

export interface RigidBodyWaterEntry {
  entry: InteractiveEntry;
  waterY: number;
  waterKind: WaterBodyKind;
  splashImpulse: WaterImpulse;
  splashEnergy: number;
  impactSpeed: number;
}

export interface VegetationColliderQuery {
  queryNearbyColliders(x: number, z: number, out: Array<{ x: number; z: number; r: number }>): void;
}

export interface StepRigidBodyWorldParams {
  dt: number;
  elapsed: number;
  carriedEntry: InteractiveEntry | null;
  playerPos?: THREE.Vector3 | null;
  vegetation?: VegetationColliderQuery | null;
  waterDisturbances?: WaterDisturbanceQueue;
  splashWaves?: WaterSplashWaveBuffer;
  windStrength?: number;
  waterSwellStrength?: number;
  onWaterImpulse?: (impulse: WaterImpulse) => void;
  onWaterEntry?: (event: RigidBodyWaterEntry) => void;
  onContactImpact?: (event: RigidBodyContactImpact) => void;
  getSurfaceHeightAt?: (x: number, z: number) => number;
}
