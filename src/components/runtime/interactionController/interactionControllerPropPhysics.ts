import * as THREE from 'three';
import type { SurfaceMaterial } from '../../../soundscape/types';
import type { CircleCollider, InteractiveEntry } from '../../../world/architectureAndProps';
import {
  moveSphere,
  resolveDynamicSpherePair,
  resolveDynamicVsStaticSphere,
} from '../../../world/spatialPhysics';
import type { StreamBoulderInstanceSpec } from '../../../world/streamBoulderPromotion';
import { getWaterSurfaceAt } from '../../../world/terrainMath';
import {
  computePropSplashImpulse,
  computeStreamBedFloorY,
  isHeavySinkingProp,
  resolveWaterImpactEventType,
} from '../../../world/waterInteraction';
import type {
  InteractionControllerDeps,
  PhysicalOutcomeEvent,
} from './interactionControllerTypes';
import { tryHandleBreakImpact } from './propBreakage';

export interface DynamicPropPhysicsHost {
  readonly deps: InteractionControllerDeps;
  emitPhysicalOutcome(outcome: PhysicalOutcomeEvent): void;
}

export class InteractionPropPhysics {
  private readonly nearbyStreamBoulders: StreamBoulderInstanceSpec[] = [];
  private readonly nearbyVegColliders: CircleCollider[] = [];
  private readonly propInWater = new WeakSet<InteractiveEntry>();

  updateDynamicObjects(dt: number, host: DynamicPropPhysicsHost): void {
    const propsCtx = host.deps.getPropsCtx();
    if (!propsCtx) return;
    const { player } = host.deps;
    const elapsed = host.deps.getElapsed();

    if (propsCtx.rigidBodyWorld) {
      propsCtx.rigidBodyWorld.step({
        dt,
        elapsed,
        carriedEntry: player.carrying,
        playerPos: player.pos,
        vegetation: host.deps.getVegetation(),
        waterDisturbances: host.deps.waterDisturbances,
        windStrength: host.deps.getWindStrength?.(),
        waterSwellStrength: host.deps.getWaterSwellStrength?.(),
        onWaterImpulse: host.deps.onWaterImpulse,
        onWaterEntry: (ev) => {
          const objMaterial = ev.entry.materialType ?? 'wood';
          const waterImpactEvent = resolveWaterImpactEventType(objMaterial);
          host.deps.soundscape.engine.emitEvent({
            type: waterImpactEvent,
            origin: 'environment',
            simulationTimestamp: host.deps.getSimClockMs(),
            position: {
              x: ev.splashImpulse.x,
              y: ev.waterY,
              z: ev.splashImpulse.z,
            },
            intensity: 0.35 + ev.splashEnergy * 0.9,
            dedupeKey: `${waterImpactEvent}_${ev.entry.name}_${Math.floor(elapsed * 6)}`,
            dedupeWindowMs: 140,
            payload: {
              material: objMaterial,
              surface: 'water',
              waterKind: ev.waterKind,
              massKg: Math.round(ev.entry.mass * 100) / 100,
              radiusM: Math.round(ev.entry.radius * 100) / 100,
              impactSpeed: Math.round(ev.impactSpeed * 100) / 100,
              energy: Math.round(ev.splashEnergy * 100) / 100,
            },
          });
        },
        onContactImpact: (ev) => {
          const broken = tryHandleBreakImpact(propsCtx, host, ev, elapsed);
          if (!broken) {
            host.emitPhysicalOutcome({
              type: 'object.impact',
              origin: 'environment',
              x: ev.x,
              y: ev.y,
              z: ev.z,
              intensity: ev.intensity,
              fallbackStrength: ev.intensity,
              material: ev.material,
              breakable: ev.breakable,
              broken: false,
              dedupeKey: `rb_impact_${ev.entry.name}_${Math.floor(elapsed * 9)}`,
            });
          }
          if (ev.entry.pickupItemId === 'firewood') {
            propsCtx.notifyCampfireImpact(ev.x, ev.y, ev.z, ev.intensity);
          }
        },
      });
      propsCtx.feedDynamicFirewoodIntoCampfires(dt, player.carrying);
      return;
    }

    for (let i = 0; i < propsCtx.dynamicObjects.length; i++) {
      const obj = propsCtx.dynamicObjects[i];
      if (obj === player.carrying) {
        this.propInWater.delete(obj);
        continue;
      }
      if (obj.resting) continue;

      propsCtx.invalidateLightShadows();
      obj.vel.y -= 15.0 * dt;
      moveSphere(obj.mesh.position, obj.vel, dt, obj.radius, propsCtx.boxColliders);

      const bodyA = {
        pos: obj.mesh.position,
        vel: obj.vel,
        angVel: obj.angVel,
        radius: obj.radius,
        mass: obj.mass,
        resting: obj.resting,
      };

      for (let j = 0; j < propsCtx.dynamicObjects.length; j++) {
        if (j === i) continue;
        const other = propsCtx.dynamicObjects[j];
        if (other === player.carrying || other.gathered || !other.mesh.visible) continue;
        if (!other.resting && j < i) continue;
        const bodyB = {
          pos: other.mesh.position,
          vel: other.vel,
          angVel: other.angVel,
          radius: other.radius,
          mass: other.mass,
          resting: other.resting,
        };
        const hit = resolveDynamicSpherePair(bodyA, bodyB, 0.44);
        if (!hit) continue;
        obj.resting = bodyA.resting;
        other.resting = bodyB.resting;
        propsCtx.updateInteractivePosition(other);
        if (hit.impactSpeed >= 0.45) {
          const matA = obj.materialType ?? 'wood';
          const matB = other.materialType ?? 'wood';
          const impactMat: SurfaceMaterial =
            matA === 'stone' || matB === 'stone'
              ? 'stone'
              : matA === 'metal' || matB === 'metal'
                ? 'metal'
                : matA;
          const intensity = Math.min(1.25, Math.max(0.25, hit.impactSpeed / 7.2));
          host.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: hit.x,
            y: hit.y,
            z: hit.z,
            intensity,
            fallbackStrength: intensity,
            material: impactMat,
            breakable: Boolean(obj.breakable || other.breakable),
            broken: false,
            dedupeKey: `prop_col_${Math.min(i, j)}_${Math.max(i, j)}_${Math.floor(elapsed * 9)}`,
          });
        }
      }

      const nearbyBoulderCount = propsCtx.queryNearbyStreamBoulders(
        obj.mesh.position.x,
        obj.mesh.position.z,
        obj.radius + 0.15,
        this.nearbyStreamBoulders
      );
      for (let bIdx = 0; bIdx < nearbyBoulderCount; bIdx++) {
        const spec = this.nearbyStreamBoulders[bIdx];
        const dx = obj.mesh.position.x - spec.px;
        const dy = obj.mesh.position.y - spec.py;
        const dz = obj.mesh.position.z - spec.pz;
        const sumR = obj.radius + spec.radius;
        if (dx * dx + dy * dy + dz * dz >= sumR * sumR) continue;

        let impactHit = null;
        if (spec.mobility !== 'immovable' && obj.vel.lengthSq() >= 1.25) {
          const promoted = propsCtx.promoteStreamBoulder(spec.instanceIndex);
          if (promoted) {
            const bodyB = {
              pos: promoted.mesh.position,
              vel: promoted.vel,
              angVel: promoted.angVel,
              radius: promoted.radius,
              mass: promoted.mass,
              resting: promoted.resting,
            };
            impactHit = resolveDynamicSpherePair(bodyA, bodyB, 0.45);
            obj.resting = bodyA.resting;
            promoted.resting = bodyB.resting;
            propsCtx.updateInteractivePosition(promoted);
          }
        }
        if (!impactHit) {
          impactHit = resolveDynamicVsStaticSphere(
            bodyA,
            spec.px,
            spec.py,
            spec.pz,
            spec.radius,
            0.46
          );
        }
        if (impactHit && impactHit.impactSpeed >= 0.45) {
          const intensity = Math.min(1.25, Math.max(0.25, impactHit.impactSpeed / 7.2));
          host.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: impactHit.x,
            y: impactHit.y,
            z: impactHit.z,
            intensity,
            fallbackStrength: intensity,
            material: 'stone',
            breakable: Boolean(obj.breakable),
            broken: false,
            dedupeKey: `boulder_col_${i}_${spec.instanceIndex}_${Math.floor(elapsed * 9)}`,
          });
        }
      }

      for (let cIdx = 0; cIdx < propsCtx.circleColliders.length; cIdx++) {
        const c = propsCtx.circleColliders[cIdx];
        const hit = resolveDynamicVsStaticSphere(
          bodyA,
          c.x,
          obj.mesh.position.y,
          c.z,
          c.r,
          0.42
        );
        if (hit && hit.impactSpeed >= 0.65) {
          const intensity = Math.min(1.2, Math.max(0.25, hit.impactSpeed / 7.5));
          host.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: hit.x,
            y: hit.y,
            z: hit.z,
            intensity,
            fallbackStrength: intensity,
            material: obj.materialType ?? 'stone',
            breakable: Boolean(obj.breakable),
            broken: false,
            dedupeKey: `circle_col_${i}_${cIdx}_${Math.floor(elapsed * 9)}`,
          });
        }
      }

      const vegetation = host.deps.getVegetation();
      if (vegetation) {
        vegetation.queryNearbyColliders(
          obj.mesh.position.x,
          obj.mesh.position.z,
          this.nearbyVegColliders
        );
        for (let vIdx = 0; vIdx < this.nearbyVegColliders.length; vIdx++) {
          const c = this.nearbyVegColliders[vIdx];
          const hit = resolveDynamicVsStaticSphere(
            bodyA,
            c.x,
            obj.mesh.position.y,
            c.z,
            c.r,
            0.4
          );
          if (hit && hit.impactSpeed >= 0.65) {
            const intensity = Math.min(1.2, Math.max(0.25, hit.impactSpeed / 7.5));
            host.emitPhysicalOutcome({
              type: 'object.impact',
              origin: 'environment',
              x: hit.x,
              y: hit.y,
              z: hit.z,
              intensity,
              fallbackStrength: intensity,
              material: obj.materialType === 'stone' ? 'stone' : 'wood',
              breakable: Boolean(obj.breakable),
              broken: false,
              dedupeKey: `veg_col_${i}_${Math.round(c.x)}_${Math.round(c.z)}_${Math.floor(elapsed * 9)}`,
            });
          }
        }
      }

      obj.mesh.rotation.x += obj.angVel.x * dt;
      obj.mesh.rotation.y += obj.angVel.y * dt;
      obj.mesh.rotation.z += obj.angVel.z * dt;

      const rawSurfY = player.getSurfaceHeightAt(obj.mesh.position.x, obj.mesh.position.z);
      const objSurfY = computeStreamBedFloorY(obj.mesh.position.x, obj.mesh.position.z, rawSurfY);
      const objWater = getWaterSurfaceAt(obj.mesh.position.x, obj.mesh.position.z);
      const inWaterNow =
        objWater.hasWater &&
        objWater.depth > 0.02 &&
        obj.mesh.position.y - obj.radius <= objWater.waterY + 0.03;
      const wasInWater = this.propInWater.has(obj);
      const sinksInWater = isHeavySinkingProp(obj.materialType, obj.mass);

      if (inWaterNow && !wasInWater) {
        this.propInWater.add(obj);
        const horizSpeed = Math.hypot(obj.vel.x, obj.vel.z);
        const splash = computePropSplashImpulse(
          obj.radius,
          obj.mass,
          Math.max(0, -obj.vel.y),
          horizSpeed
        );
        if (splash) {
          splash.impulse.x = obj.mesh.position.x;
          splash.impulse.z = obj.mesh.position.z;
          host.deps.onWaterImpulse?.(splash.impulse);
          host.deps.waterDisturbances?.push(
            'prop_impact',
            obj.mesh.position.x,
            objWater.waterY,
            obj.mesh.position.z,
            splash.impulse.radius,
            splash.energy,
            objWater.kind,
            obj.vel.x,
            obj.vel.z
          );
          const objMaterial = obj.materialType ?? 'wood';
          const waterImpactEvent = resolveWaterImpactEventType(objMaterial);
          const impactSpeed = Math.hypot(obj.vel.x, obj.vel.y, obj.vel.z);
          host.deps.soundscape.engine.emitEvent({
            type: waterImpactEvent,
            origin: 'environment',
            simulationTimestamp: host.deps.getSimClockMs(),
            position: {
              x: obj.mesh.position.x,
              y: objWater.waterY,
              z: obj.mesh.position.z,
            },
            intensity: 0.35 + splash.energy * 0.9,
            dedupeKey: `${waterImpactEvent}_${obj.name}_${Math.floor(elapsed * 6)}`,
            dedupeWindowMs: 140,
            payload: {
              material: objMaterial,
              surface: 'water',
              waterKind: objWater.kind,
              massKg: Math.round(obj.mass * 100) / 100,
              radiusM: Math.round(obj.radius * 100) / 100,
              impactSpeed: Math.round(impactSpeed * 100) / 100,
              energy: Math.round(splash.energy * 100) / 100,
            },
          });
          if (obj.vel.y < -0.5) obj.vel.y *= sinksInWater ? 0.55 : 0.4;
          obj.vel.x *= 0.72;
          obj.vel.z *= 0.72;
        }
      } else if (!inWaterNow && wasInWater) {
        this.propInWater.delete(obj);
      }

      if (inWaterNow && sinksInWater && obj.mesh.position.y < objWater.waterY) {
        obj.vel.y += 7.4 * dt;
        if (obj.vel.y < -2.4) {
          obj.vel.y = THREE.MathUtils.lerp(obj.vel.y, -2.4, Math.min(1, dt * 6));
        }
        obj.vel.x *= Math.pow(0.14, dt);
        obj.vel.z *= Math.pow(0.14, dt);
        obj.angVel.multiplyScalar(Math.pow(0.16, dt));
      }

      const floorY = sinksInWater
        ? objSurfY + obj.onGroundYOffset
        : Math.max(
            objSurfY,
            objWater.hasWater ? objWater.waterY - Math.min(0.16, obj.radius * 0.45) : -999
          ) + obj.onGroundYOffset;
      if (obj.mesh.position.y <= floorY) {
        if (obj.vel.y < -2.2 && !inWaterNow) {
          const impactIntensity = Math.min(1.0, Math.abs(obj.vel.y) / 8);
          host.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: obj.mesh.position.x,
            y: obj.mesh.position.y,
            z: obj.mesh.position.z,
            intensity: impactIntensity,
            fallbackStrength: impactIntensity,
            material: obj.materialType ?? 'wood',
            breakable: Boolean(obj.breakable),
            broken: false,
            dedupeKey: `dyn_impact_${obj.name}_${Math.floor(elapsed * 8)}`,
          });
        }
        obj.mesh.position.y = floorY;
        obj.vel.y = !inWaterNow && Math.abs(obj.vel.y) > 1.8 ? -obj.vel.y * 0.3 : 0;
        obj.vel.x *= Math.pow(0.05, dt);
        obj.vel.z *= Math.pow(0.05, dt);
        obj.angVel.multiplyScalar(Math.pow(0.08, dt));

        if (obj.vel.lengthSq() < 0.01 && obj.angVel.lengthSq() < 0.02) {
          obj.vel.set(0, 0, 0);
          obj.angVel.set(0, 0, 0);
          obj.resting = true;
        }
      }
      propsCtx.updateInteractivePosition(obj);
    }
    propsCtx.feedDynamicFirewoodIntoCampfires(dt, player.carrying);
  }
}
