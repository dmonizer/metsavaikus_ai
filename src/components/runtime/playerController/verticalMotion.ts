import * as THREE from 'three';
import { evaluatePlayerWaterState } from '../../../game/waterPhysics';
import { emitPlayerPlungeDisturbance } from '../../../world/waterInteraction';
import { getTerrainHeight, getWaterSurfaceAt, getSwampFactor, SWAMP_WATER_Y, type getActiveBlueprint } from '../../../world/terrainMath';
import type { PlayerController, PlayerControllerDeps } from '../playerController';

export function stepVerticalMotion(
  controller: PlayerController,
  deps: PlayerControllerDeps,
  dt: number,
  activeBpNow: ReturnType<typeof getActiveBlueprint>,
  crouching: boolean,
  isSwimming: boolean
) {
  const { soundscape } = deps;
  const simClockMs = deps.getSimClockMs();
  const preLandVelY = controller.vel.y;
  if (!controller.climbingOutOfWater) {
    controller.vel.y -= 16.5 * dt;
    controller.pos.y += controller.vel.y * dt;
  }

  const newOnBoardwalk = controller.isOnBoardwalk(controller.pos.x, controller.pos.z);
  const newRawGroundY = getTerrainHeight(controller.pos.x, controller.pos.z);
  const newSurfaceY = controller.getSurfaceHeightAt(controller.pos.x, controller.pos.z);
  const postWater = getWaterSurfaceAt(controller.pos.x, controller.pos.z, activeBpNow, newRawGroundY);
  const activeWaterY = postWater.hasWater ? postWater.waterY : SWAMP_WATER_Y;
  controller.lastWaterY = activeWaterY;
  const postWaterState = evaluatePlayerWaterState({
    rawGroundY: newRawGroundY,
    surfaceY: newSurfaceY,
    onBoardwalk: newOnBoardwalk,
    swampFactor: getSwampFactor(controller.pos.x, controller.pos.z),
    crouching,
    wasSwimming: isSwimming,
    eyeHeight: controller.eyeHeight,
    crouchEyeHeight: controller.crouchEyeHeight,
    inWaterBasin: postWater.hasWater,
    waterY: activeWaterY,
  });

  const minFloorY = postWaterState.minFloorY;

  if (
    postWaterState.isInWater &&
    !controller.waterFallEmitted &&
    (controller.pos.y <= activeWaterY + 0.08 || controller.pos.y <= minFloorY)
  ) {
    const dropToWaterM = Math.max(0, controller.fallPeakY - activeWaterY);
    if (dropToWaterM >= 0.2 || (!controller.prevInWater && preLandVelY < -1.6) || controller.fallFromJump) {
      const distanceM = Math.max(0.2, Math.round(dropToWaterM * 100) / 100);
      const impactSpeed = Math.max(Math.abs(preLandVelY), Math.sqrt(2 * 16.5 * distanceM));
      soundscape.engine.emitEvent({
        type: 'player.fall',
        origin: 'player',
        simulationTimestamp: simClockMs,
        position: { x: controller.pos.x, y: activeWaterY, z: controller.pos.z },
        intensity: THREE.MathUtils.clamp(0.48 + distanceM * 0.45, 0.48, 1.35),
        payload: {
          distanceM,
          surface: 'water',
          material: 'water',
          impactSpeed: Math.round(impactSpeed * 100) / 100,
          fromJump: controller.fallFromJump,
          waterDepthM: Math.round(postWaterState.waterDepth * 100) / 100,
        },
      });
      emitPlayerPlungeDisturbance(
        controller.pos.x,
        activeWaterY,
        controller.pos.z,
        impactSpeed,
        postWaterState.waterDepth,
        postWater.kind,
        deps.onWaterImpulse,
        deps.waterDisturbances
      );
      if (controller.vel.y < 0) controller.vel.y *= 0.42;
      controller.waterFallEmitted = true;
      controller.fallFromJump = false;
    }
  }

  if (controller.prevInWater && !postWaterState.isInWater && minFloorY - controller.pos.y > 0.16) {
    controller.climbingOutOfWater = true;
  }
  if (postWaterState.isInWater) {
    controller.climbingOutOfWater = false;
  }

  if (controller.climbingOutOfWater) {
    controller.pos.y = THREE.MathUtils.lerp(controller.pos.y, minFloorY, Math.min(1, dt * 11.5));
    if (Math.abs(minFloorY - controller.pos.y) < 0.025) {
      controller.pos.y = minFloorY;
      controller.climbingOutOfWater = false;
    }
    controller.vel.y = 0;
    controller.onGround = true;
    controller.fallPeakY = controller.pos.y;
    controller.fallFromJump = false;
    controller.waterFallEmitted = false;
  } else if (controller.pos.y <= minFloorY) {
    if (postWaterState.isSwimming && controller.pos.y < minFloorY - 0.01) {
      controller.pos.y = THREE.MathUtils.lerp(controller.pos.y, minFloorY, Math.min(1, dt * 8));
    } else {
      controller.pos.y = minFloorY;
    }
    controller.vel.y = 0;
    controller.onGround = true;

    if (!controller.prevOnGround && !postWaterState.isInWater) {
      const landingSurface = controller.resolveSurfaceMaterialAt(
        controller.pos.x,
        controller.pos.z,
        newOnBoardwalk,
        false,
        postWaterState.isSwampWading
      );
      const fallDistanceM = Math.max(0, controller.fallPeakY - controller.pos.y);
      if (fallDistanceM >= 0.25 || preLandVelY < -2.4) {
        const roundedDist = Math.round(fallDistanceM * 100) / 100;
        soundscape.engine.emitEvent({
          type: 'player.fall',
          origin: 'player',
          simulationTimestamp: simClockMs,
          position: { x: controller.pos.x, y: controller.pos.y, z: controller.pos.z },
          intensity: THREE.MathUtils.clamp(0.4 + roundedDist * 0.42, 0.4, 1.35),
          payload: {
            distanceM: roundedDist,
            surface: landingSurface,
            material: landingSurface,
            impactSpeed: Math.round(Math.abs(preLandVelY) * 100) / 100,
            fromJump: controller.fallFromJump,
            waterDepthM: 0,
          },
        });
      }
      if (preLandVelY < -2.4) {
        soundscape.engine.emitEvent({
          type: 'player.land',
          origin: 'player',
          simulationTimestamp: simClockMs,
          position: { x: controller.pos.x, y: controller.pos.y, z: controller.pos.z },
          intensity: Math.min(1.2, Math.abs(preLandVelY) / 8),
          payload: {
            impactSpeed: Math.abs(preLandVelY),
            surface: landingSurface,
            material: landingSurface,
          },
        });
      }
    }

    if (!postWaterState.isInWater) {
      controller.waterFallEmitted = false;
      controller.fallPeakY = controller.pos.y;
      controller.fallFromJump = false;
    }
  } else {
    controller.onGround = false;
  }
  controller.prevOnGround = controller.onGround;
  controller.prevInWater = postWaterState.isInWater;

  return { newOnBoardwalk, newRawGroundY, postWater, activeWaterY, postWaterState };
}
