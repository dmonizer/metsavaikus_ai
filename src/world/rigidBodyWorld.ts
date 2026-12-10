import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { BoardwalkZone, CampfireEntry, CircleCollider, InteractiveEntry } from './props/propTypes';
import type { ShelterGeometry } from './shelterGeometry';
import type { BoxCollider } from './spatialPhysics';
import type { StreamBoulderInstanceSpec } from './streamBoulderPromotion';
import type { WaterImpulse } from './waterSimulationMath';
import { WaterSplashWaveBuffer } from './waterWaveField';
import { DynamicPropBodies } from './rigidBodyWorld/propBodies';
import { getRapier, initRigidBodyPhysics, isRigidBodyPhysicsReady } from './rigidBodyWorld/rapierLoader';
import { extractGeometryVertices } from './rigidBodyWorld/shapeFactory';
import { StaticColliderBridge } from './rigidBodyWorld/staticBridge';
import type {
  RigidBodyContactImpact,
  RigidBodyPropSpec,
  RigidBodyShapeSpec,
  RigidBodyWaterEntry,
  StepRigidBodyWorldParams,
} from './rigidBodyWorld/types';

export { extractGeometryVertices, initRigidBodyPhysics, isRigidBodyPhysicsReady };
export type {
  RigidBodyContactImpact,
  RigidBodyPropSpec,
  RigidBodyShapeSpec,
  RigidBodyWaterEntry,
  StepRigidBodyWorldParams,
};

export interface CreateRigidBodyWorldOptions {
  boxColliders: BoxCollider[];
  circleColliders: CircleCollider[];
  boardwalkZones: BoardwalkZone[];
  shelters: ShelterGeometry;
  campfires?: readonly CampfireEntry[];
  dynamicObjects: InteractiveEntry[];
  updateInteractivePosition: (entry: InteractiveEntry) => void;
  invalidateLightShadows: () => void;
  queryNearbyStreamBoulders: (
    x: number,
    z: number,
    searchRadius: number,
    out: StreamBoulderInstanceSpec[]
  ) => number;
  promoteStreamBoulder: (instanceIndex: number) => InteractiveEntry | null;
}

export class RigidBodyWorld {
  private readonly world: RAPIER.World;
  private readonly eventQueue: RAPIER.EventQueue;
  private readonly staticBridge: StaticColliderBridge;
  private readonly propBodies: DynamicPropBodies;
  private readonly splashWaves = new WaterSplashWaveBuffer();
  private disposed = false;

  constructor(options: CreateRigidBodyWorldOptions) {
    const rapier = getRapier();
    if (!rapier) {
      throw new Error('RigidBodyWorld created before initRigidBodyPhysics() resolved.');
    }
    this.world = new rapier.World({ x: 0, y: -15.0, z: 0 });
    this.eventQueue = new rapier.EventQueue(true);
    this.staticBridge = new StaticColliderBridge({
      rapier,
      world: this.world,
      boxColliders: options.boxColliders,
      circleColliders: options.circleColliders,
      boardwalkZones: options.boardwalkZones,
      shelters: options.shelters,
      campfires: options.campfires ?? [],
      queryNearbyStreamBoulders: options.queryNearbyStreamBoulders,
    });
    this.propBodies = new DynamicPropBodies({
      rapier,
      world: this.world,
      eventQueue: this.eventQueue,
      staticBridge: this.staticBridge,
      dynamicObjects: options.dynamicObjects,
      updateInteractivePosition: options.updateInteractivePosition,
      invalidateLightShadows: options.invalidateLightShadows,
      promoteStreamBoulder: options.promoteStreamBoulder,
      splashWaves: this.splashWaves,
    });
  }

  pushWaterImpulse(impulse: WaterImpulse, elapsed: number): boolean {
    if (this.disposed) return false;
    return this.splashWaves.pushFromImpulse(impulse, elapsed);
  }

  step(params: StepRigidBodyWorldParams): void {
    if (this.disposed) return;
    this.propBodies.step(params);
  }

  getBodyForEntry(entry: InteractiveEntry): RAPIER.RigidBody | undefined {
    if (this.disposed) return undefined;
    return this.propBodies.getBodyForEntry(entry);
  }

  applyImpulseAtPoint(
    entry: InteractiveEntry,
    impulse: THREE.Vector3,
    worldPoint: THREE.Vector3
  ): boolean {
    if (this.disposed) return false;
    return this.propBodies.applyImpulseAtPoint(entry, impulse, worldPoint);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.splashWaves.clear();
    this.propBodies.clear();
    this.staticBridge.clear();
    this.eventQueue.free();
    this.world.free();
  }
}

export function createRigidBodyWorldIfReady(
  options: CreateRigidBodyWorldOptions
): RigidBodyWorld | null {
  if (!isRigidBodyPhysicsReady()) return null;
  return new RigidBodyWorld(options);
}
