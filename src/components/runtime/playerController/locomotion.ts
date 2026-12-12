import { stepVerticalMotion } from './verticalMotion';
import { computeStrideVeerDeltaYaw, getStrideTerrainScale } from '../../../game/strideVeer';
import type { NEUTRAL_GAMEPAD_INPUT } from '../../../game/gamepadInput';
import * as THREE from 'three';
import { computeWeightBurden, LocomotionState } from '../../../game/survivalEngine';
import { getGroundMovementSpeedMps, getSwimmingSpeedMps } from '../../../game/playerMovementSpeed';
import { evaluatePlayerWaterState, SWIM_EYE_ABOVE_WATER } from '../../../game/waterPhysics';
import type { FootstepSurface } from '../../../world/soundEngine';
import { computeSwimIdleSway } from '../../../world/waterInteraction';
import {
  distToRoadDetail,
  getActiveBlueprint,
  getSwampFactor,
  getTerrainHeight,
  getWaterSurfaceAt,
  WORLD_HALF,
} from '../../../world/terrainMath';
import type { PlayerController, PlayerControllerDeps } from '../playerController';
import { applyCarriedItemHold } from './carriedItem';

const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _move = new THREE.Vector3();
const UPHILL_SAMPLE_DISTANCE_M = 1;
const PLAYER_PACE_MULTIPLIER = 1.5625;

export interface PlayerLocomotionOptions {
  noClip: boolean;
  moveSpeedMult: number;
  gamepad: typeof NEUTRAL_GAMEPAD_INPUT;
  gamepadJumpPressed: boolean;
  hour: number;
}

export function stepPlayerLocomotion(
  controller: PlayerController,
  deps: PlayerControllerDeps,
  dt: number,
  opts: PlayerLocomotionOptions
): { locomotion: LocomotionState; jumped: boolean } {
  const { camera, keysHeld, keysJustPressed, sound, soundscape } = deps;
  const survival = deps.getSurvival();
  const uiModalOpen = deps.getUiModalOpen();
  const elapsed = deps.getElapsed();
  const simClockMs = deps.getSimClockMs();
  const propsCtx = deps.getPropsCtx();

  if (controller.seatedTent) {
    controller.playerWaterObstacle = null;
    controller.waterWaker.reset();
    if (!uiModalOpen) {
      if (keysHeld.has('ArrowLeft')) controller.yaw += 1.5 * dt;
      if (keysHeld.has('ArrowRight')) controller.yaw -= 1.5 * dt;
      const rel = THREE.MathUtils.clamp(controller.yaw - controller.seatedBaseYaw, -1.48, 1.48);
      controller.yaw = controller.seatedBaseYaw + rel;
      if (keysHeld.has('ArrowUp')) {
        controller.pitch = THREE.MathUtils.clamp(controller.pitch + 1.1 * dt, -0.46, 0.52);
      }
      if (keysHeld.has('ArrowDown')) {
        controller.pitch = THREE.MathUtils.clamp(controller.pitch - 1.1 * dt, -0.46, 0.52);
      }
    }
    keysJustPressed.clear();
    controller.seatedBlend = Math.min(1, controller.seatedBlend + dt * 4.5);
    const ease = controller.seatedBlend * controller.seatedBlend * (3 - 2 * controller.seatedBlend);
    const breathY = Math.sin(elapsed * 1.45) * 0.008;
    camera.position.lerpVectors(controller.seatedStartPos, controller.seatedCamPos, ease);
    camera.position.y += breathY;
    camera.rotation.set(controller.pitch, controller.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    return { locomotion: 'idle', jumped: false };
  }

  if (uiModalOpen) {
    controller.lastIsMoving = false;
    controller.lastWantRun = false;
    controller.lastCrouching = false;
    controller.playerSpeedMps = 0;
    camera.position.set(controller.pos.x, controller.pos.y + controller.currentEye, controller.pos.z);
    camera.rotation.set(controller.pitch, controller.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    return { locomotion: 'idle', jumped: false };
  }

  if (keysHeld.has('ArrowLeft')) controller.yaw += 1.7 * dt;
  if (keysHeld.has('ArrowRight')) controller.yaw -= 1.7 * dt;
  if (keysHeld.has('ArrowUp')) {
    controller.pitch = THREE.MathUtils.clamp(controller.pitch + 1.2 * dt, -Math.PI * 0.48, Math.PI * 0.48);
  }
  if (keysHeld.has('ArrowDown')) {
    controller.pitch = THREE.MathUtils.clamp(controller.pitch - 1.2 * dt, -Math.PI * 0.48, Math.PI * 0.48);
  }

  const crouching = keysHeld.has('KeyC') || opts.gamepad.crouch;
  const sprintHeld = keysHeld.has('ShiftLeft') || keysHeld.has('ShiftRight') || opts.gamepad.sprint;
  const sprintRequested = sprintHeld && survival.physicalTiredness < 94 && survival.energy > 5;
  const wantRun = sprintRequested && !crouching;

  const replayInput = controller.replayWalkingInput?.(dt, controller.pos.x, controller.pos.z, controller.yaw);
  if (replayInput) controller.yaw = replayInput.yaw;
  _fwd.set(-Math.sin(controller.yaw), 0, -Math.cos(controller.yaw));
  _right.set(Math.cos(controller.yaw), 0, -Math.sin(controller.yaw));
  _move.set(0, 0, 0);

  if (replayInput) {
    _move.copy(_fwd);
  } else {
    if (keysHeld.has('KeyW')) _move.add(_fwd);
    if (keysHeld.has('KeyS')) _move.sub(_fwd);
    if (keysHeld.has('KeyD')) _move.add(_right);
    if (keysHeld.has('KeyA')) _move.sub(_right);
    if (_move.lengthSq() === 0) {
      _move.addScaledVector(_fwd, -opts.gamepad.move.y);
      _move.addScaledVector(_right, opts.gamepad.move.x);
    }
    _move.clampLength(0, 1);
  }

  const inputMagnitude = _move.length();
  const moving = inputMagnitude > 0;

  if (opts.noClip) {
    const wantRunFly = sprintHeld;
    const flySpeed = 11.5 * opts.moveSpeedMult * (wantRunFly ? 2.2 : 1.0);
    const vertSpeed = 8.5 * opts.moveSpeedMult * (wantRunFly ? 1.8 : 1.0);
    const prevX = controller.pos.x;
    const prevZ = controller.pos.z;
    controller.pos.addScaledVector(_move, flySpeed * dt);
    if (keysHeld.has('Space') || opts.gamepad.jump) controller.pos.y += vertSpeed * dt;
    if (crouching) controller.pos.y -= vertSpeed * dt;
    const limit = WORLD_HALF - 10;
    controller.pos.x = THREE.MathUtils.clamp(controller.pos.x, -limit, limit);
    controller.pos.z = THREE.MathUtils.clamp(controller.pos.z, -limit, limit);
    controller.vel.set(0, 0, 0);
    controller.onGround = false;
    const frameMovedM = Math.hypot(controller.pos.x - prevX, controller.pos.z - prevZ);
    controller.totalDistanceMoved += frameMovedM;
    controller.playerSpeedMps = dt > 0.0001 ? frameMovedM / dt : 0;
    controller.lastIsMoving = false;
    controller.lastWantRun = false;
    controller.lastCrouching = false;
    controller.lastIsSwimming = false;
    controller.lastIsSwampWading = false;
    controller.lastOnBoardwalk = false;
    controller.lastWaterDepthM = 0;
    controller.playerWaterObstacle = null;
    controller.waterWaker.reset();
    keysJustPressed.clear();
    camera.position.set(controller.pos.x, controller.pos.y + controller.currentEye, controller.pos.z);
    camera.rotation.set(controller.pitch, controller.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    return { locomotion: 'idle', jumped: false };
  }

  const onBoardwalk = controller.isOnBoardwalk(controller.pos.x, controller.pos.z);
  const rawGroundY = getTerrainHeight(controller.pos.x, controller.pos.z);
  const curSurfaceY = controller.getSurfaceHeightAt(controller.pos.x, controller.pos.z);
  const activeBpNow = getActiveBlueprint();
  const curWater = getWaterSurfaceAt(controller.pos.x, controller.pos.z, activeBpNow, rawGroundY);
  const waterState = evaluatePlayerWaterState({
    rawGroundY,
    surfaceY: curSurfaceY,
    onBoardwalk,
    swampFactor: getSwampFactor(controller.pos.x, controller.pos.z),
    crouching,
    wasSwimming: controller.lastIsSwimming,
    eyeHeight: controller.eyeHeight,
    crouchEyeHeight: controller.crouchEyeHeight,
    inWaterBasin: curWater.hasWater,
    waterY: curWater.waterY,
  });
  const wasSwimming = controller.lastIsSwimming;
  const waterDepth = waterState.waterDepth;
  const isSwimming = waterState.isSwimming;
  const isSwampWading = waterState.isSwampWading;

  const carriedKg = controller.carrying ? Math.max(0, controller.carrying.mass) : 0;
  const burden = computeWeightBurden(
    survival.backpackWeightKg + carriedKg,
    survival.waterStomachLoadL,
    deps.getWeightThresholds()
  );
  const tirednessSpeedMult =
    survival.physicalTiredness > 72
      ? THREE.MathUtils.lerp(1.0, 0.68, (survival.physicalTiredness - 72) / 28)
      : 1.0;

  let uphillGrade = 0;
  if (
    moving && controller.onGround && !replayInput &&
    !onBoardwalk && !waterState.isInWater && !isSwampWading && curSurfaceY === rawGroundY
  ) {
    const sampleScale = UPHILL_SAMPLE_DISTANCE_M / inputMagnitude;
    const aheadY = getTerrainHeight(
      controller.pos.x + _move.x * sampleScale,
      controller.pos.z + _move.z * sampleScale
    );
    uphillGrade = (aheadY - rawGroundY) / UPHILL_SAMPLE_DISTANCE_M;
  }
  const conditionMultiplier = burden.moveSpeedMultiplier * tirednessSpeedMult;
  const speedMps = isSwimming
    ? getSwimmingSpeedMps(sprintRequested, conditionMultiplier)
    : getGroundMovementSpeedMps({
        gait: crouching ? 'crouch' : wantRun ? 'run' : 'walk',
        water: waterState,
        inBog: isSwampWading || (waterState.isWadingWater && curWater.kind === 'bog'),
        hour: opts.hour,
        uphillGrade,
        conditionMultiplier,
        forwardAlignment: moving ? _move.dot(_fwd) / inputMagnitude : 0,
      });

  let locomotion: LocomotionState = 'idle';
  if (isSwimming) locomotion = 'swim';
  else if (moving) {
    if (waterState.isWadingWater || isSwampWading) locomotion = 'swamp';
    else if (wantRun) locomotion = 'run';
    else locomotion = 'walk';
  }

  const wasGrounded = controller.onGround;
  const prevX = controller.pos.x;
  const prevZ = controller.pos.z;
  const movementSpeedMps = replayInput?.speedMps ?? speedMps * PLAYER_PACE_MULTIPLIER * opts.moveSpeedMult;
  controller.pos.addScaledVector(_move, movementSpeedMps * dt);
  controller.resolvePlayerCollisions(controller.pos);

  const frameMovedM = Math.hypot(controller.pos.x - prevX, controller.pos.z - prevZ);
  controller.totalDistanceMoved += frameMovedM;
  controller.playerSpeedMps = dt > 0.0001 ? frameMovedM / dt : 0;
  controller.lastIsMoving = moving;
  controller.lastWantRun = wantRun;
  controller.lastCrouching = crouching;
  controller.lastIsSwimming = isSwimming;
  controller.lastIsSwampWading = isSwampWading;
  controller.lastOnBoardwalk = onBoardwalk;
  controller.lastWaterDepthM = waterDepth;

  if (isSwimming && !wasSwimming) {
    if (deps.getUiModalOpen()) {
      deps.onCloseModals();
    }
    deps.onSyncHudAndSnapshot();
  } else if (!isSwimming && wasSwimming) {
    deps.onSyncHudAndSnapshot();
  }

  const targetExertion = isSwimming
    ? moving
      ? 0.78
      : 0.48
    : moving && wantRun
      ? survival.physicalTiredness > 60
        ? 0.94
        : 0.68
      : moving
        ? 0.25 + (survival.physicalTiredness / 100) * 0.28 + (carriedKg > 0 ? Math.min(0.28, carriedKg * 0.022) : 0)
        : Math.max(
            0.05,
            (survival.physicalTiredness / 100) * 0.35 + ((100 - survival.energy) / 100) * 0.22
          );
  const exRate = targetExertion > controller.playerExertion ? dt * 0.45 : dt * 0.22;
  controller.playerExertion += (targetExertion - controller.playerExertion) * Math.min(1, exRate);

  let jumped = false;
  if ((keysJustPressed.has('Space') || opts.gamepadJumpPressed) && controller.onGround && !crouching && !isSwimming) {
    controller.vel.y = 6.4;
    controller.onGround = false;
    jumped = true;
    controller.fallPeakY = controller.pos.y;
    controller.fallFromJump = true;
    controller.waterFallEmitted = false;
    controller.climbingOutOfWater = false;
    const jumpSurface = controller.resolveSurfaceMaterialAt(
      controller.pos.x,
      controller.pos.z,
      onBoardwalk,
      waterState.isInWater,
      isSwampWading
    );
    soundscape.engine.emitEvent({
      type: 'player.jump',
      origin: 'player',
      simulationTimestamp: simClockMs,
      position: { x: controller.pos.x, y: controller.pos.y, z: controller.pos.z },
      intensity: 0.8,
      payload: { surface: jumpSurface, material: jumpSurface },
    });
  }
  keysJustPressed.clear();

  if (controller.onGround && !controller.prevInWater && !controller.climbingOutOfWater) {
    controller.fallPeakY = controller.pos.y;
  } else if (!controller.onGround) {
    controller.fallPeakY = Math.max(controller.fallPeakY, controller.pos.y);
  }

  const { newOnBoardwalk, newRawGroundY, postWater, activeWaterY, postWaterState } = stepVerticalMotion(
    controller, deps, dt, activeBpNow, crouching, isSwimming
  );

  const groundedTravel = moving && wasGrounded && controller.onGround && !jumped &&
    !isSwimming && !postWaterState.isSwimming;
  const groundSteps = groundedTravel ? controller.paceTracker.recordGroundTravel(frameMovedM, {
    running: wantRun, crouching, wet: postWaterState.isWadingWater || postWaterState.isSwampWading,
    grade: uphillGrade,
  }) : 0;

  if (moving && wasGrounded && controller.onGround && !jumped && !isSwimming && !postWaterState.isSwimming && !replayInput) {
    const road = distToRoadDetail(controller.pos.x, controller.pos.z);
    const crossGrade = getTerrainHeight(
      controller.pos.x - _move.z / inputMagnitude,
      controller.pos.z + _move.x / inputMagnitude
    ) - newRawGroundY;
    const scale = getStrideTerrainScale(
      newOnBoardwalk || road.dist < (road.isTrail ? 1.5 : 3.3),
      postWaterState.isWadingWater || postWaterState.isSwampWading,
      Math.max(Math.abs(uphillGrade), Math.abs(crossGrade))
    );
    const delta = computeStrideVeerDeltaYaw(deps.getStrideHand?.() ?? 'off', frameMovedM, controller.strideDistanceM, scale);
    controller.yaw += delta;
    controller.strideVeerTotalRad += delta;
    controller.strideDistanceM += frameMovedM;
  }

  const invDt = dt > 0.0001 ? 1 / dt : 0;
  controller.playerWaterObstacle = controller.waterWaker.step(
    {
      dt,
      x: controller.pos.x,
      z: controller.pos.z,
      vx: (controller.pos.x - prevX) * invDt,
      vz: (controller.pos.z - prevZ) * invDt,
      yaw: controller.yaw,
      speedMps: controller.playerSpeedMps,
      onGround: controller.onGround,
      onBoardwalk: newOnBoardwalk,
      inWater: postWaterState.isInWater,
      isSwimming: postWaterState.isSwimming,
      waterDepth: postWaterState.waterDepth,
      waterY: activeWaterY,
      waterKind: postWater.kind,
    },
    deps.onWaterImpulse,
    deps.waterDisturbances
  );

  controller.currentEye = THREE.MathUtils.lerp(
    controller.currentEye,
    postWaterState.targetEyeHeight,
    Math.min(1, dt * 8.5)
  );

  let bobY = 0;
  let swimSwayLat = 0;
  let swimSwayRoll = 0;
  const isIdleSwimming = isSwimming && !moving;
  const blendRate = isIdleSwimming ? 3.2 : 5.5;
  controller.swimIdleBlend = THREE.MathUtils.lerp(
    controller.swimIdleBlend,
    isIdleSwimming ? 1 : 0,
    Math.min(1, dt * blendRate)
  );
  if (controller.swimIdleBlend > 0.001) {
    controller.swimSwayPhase += dt * 1.95;
    const sway = computeSwimIdleSway(controller.swimSwayPhase, controller.swimIdleBlend);
    bobY += sway.y;
    swimSwayLat = sway.lateral;
    swimSwayRoll = sway.roll;
  }

  if (isSwimming) {
    if (moving) {
      controller.bobPhase += dt * 5.2;
      bobY += Math.sin(controller.bobPhase) * 0.032 * (1 - controller.swimIdleBlend);
      controller.stepTimer += dt * 1.15;
      if (controller.stepTimer >= 1) {
        controller.stepTimer = 0;
        if (!sound.getSoundscapeEngine()) sound.playFootstep('swim');
      }
    }
  } else if (moving && controller.onGround) {
    const freq = wantRun ? 13 : 8.5;
    controller.bobPhase += dt * freq;
    bobY = Math.sin(controller.bobPhase) * (wantRun ? 0.065 : 0.038);
    if (groundSteps > 0) {
      let surf: FootstepSurface = 'grass';
      if (onBoardwalk) surf = 'wood';
      else if (waterState.isWadingWater) surf = 'water';
      else if (isSwampWading) surf = 'swamp';
      else {
        const roadInfo = distToRoadDetail(controller.pos.x, controller.pos.z);
        if (!roadInfo.isTrail && roadInfo.dist < 3.3) surf = 'road';
      }
      if (!sound.getSoundscapeEngine()) sound.playFootstep(surf);
    }
  }

  let shiverX = 0;
  let shiverY = 0;
  if (survival.bodyTempC < 35.4) {
    const amp = THREE.MathUtils.clamp((35.4 - survival.bodyTempC) / 1.8, 0.15, 1) * 0.011;
    shiverX = Math.sin(elapsed * 29.0) * amp;
    shiverY = Math.cos(elapsed * 33.0) * amp * 0.8;
  }
  let vomitPitchOffset = 0;
  if (controller.vomitLurchTimer > 0) {
    controller.vomitLurchTimer = Math.max(0, controller.vomitLurchTimer - dt);
    vomitPitchOffset = -Math.sin(controller.vomitLurchTimer * Math.PI) * 0.24;
  }

  const rawCamY = controller.pos.y + controller.currentEye + bobY + shiverY;
  const safeCamY = postWaterState.isInWater
    ? Math.max(activeWaterY + SWIM_EYE_ABOVE_WATER - 0.085, rawCamY)
    : rawCamY;

  camera.position.set(
    controller.pos.x + shiverX + _right.x * swimSwayLat,
    safeCamY,
    controller.pos.z + _right.z * swimSwayLat
  );
  camera.rotation.set(
    THREE.MathUtils.clamp(controller.pitch + vomitPitchOffset, -Math.PI * 0.48, Math.PI * 0.48),
    controller.yaw,
    swimSwayRoll,
    'YXZ'
  );
  camera.updateMatrixWorld();
  if (controller.carrying) {
    applyCarriedItemHold(
      propsCtx,
      controller.carrying,
      camera,
      controller.pitch,
      controller.yaw,
      postWaterState.isInWater,
      activeWaterY,
      dt
    );
  }

  return { locomotion, jumped };
}
