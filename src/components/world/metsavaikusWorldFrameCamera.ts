import * as THREE from 'three';
import {
  computeClothingBonuses,
  computeSleepGearBonuses,
} from '../../game/itemCatalog';
import { stepSleepSlice } from '../../game/survivalEngine';
import { getTerrainHeight } from '../../world/terrainMath';
import { BASE_GAME_HOURS_PER_SEC } from '../../world/weatherAndSky';
import { finishSleep, pushSurvivalSnapshot } from './metsavaikusWorldRuntimeOperations';
import { COLLAPSE_DURATION_SEC, type WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrame } from './metsavaikusWorldFrameState';

export function updateWorldFrameCamera(runtime: WorldRuntime, frame: WorldFrame): void {
  if (frame.curPhase === 'title' || frame.curPhase === 'packing') {
    runtime.titleOrbit += frame.dt * 0.08;
    const fwdX = -Math.sin(runtime.player.spawnYaw);
    const fwdZ = -Math.cos(runtime.player.spawnYaw);
    const rightX = Math.cos(runtime.player.spawnYaw);
    const rightZ = -Math.sin(runtime.player.spawnYaw);
    const orbitSide = Math.sin(runtime.titleOrbit) * 18;
    const orbitBack = 8 + Math.cos(runtime.titleOrbit) * 7;
    const camX = runtime.player.spawnX + rightX * orbitSide - fwdX * orbitBack;
    const camZ = runtime.player.spawnZ + rightZ * orbitSide - fwdZ * orbitBack;
    const camY = getTerrainHeight(camX, camZ) + 6.5;
    const lookX = runtime.player.spawnX + fwdX * 28 + rightX * 2;
    const lookZ = runtime.player.spawnZ + fwdZ * 28 + rightZ * 2;
    runtime.camera.position.set(camX, camY, camZ);
    runtime.camera.lookAt(lookX, getTerrainHeight(lookX, lookZ) + 2.2, lookZ);
    runtime.camera.updateMatrixWorld();
  } else if (frame.curPhase === 'playing' && runtime.debugCtrl.debugSimPaused) {
    runtime.camera.position.set(runtime.player.pos.x, runtime.player.pos.y + runtime.player.currentEye, runtime.player.pos.z);
    runtime.camera.rotation.set(runtime.player.pitch, runtime.player.yaw, 0, 'YXZ');
    runtime.camera.updateMatrixWorld();
  } else if (frame.curPhase === 'playing') {
    frame.skyTimeScale = runtime.debugCtrl.clockSpeedMult;
    for (let step = 0; step < frame.timing.stepCount; step++) {
      const t0 = performance.now();
      const { x: lookX, y: lookY } = frame.gamepadInput.look;
      if (lookX || lookY) {
        runtime.input.applyPlayerLook(lookX * 2.5 * frame.timing.stepSec, lookY * 2 * frame.timing.stepSec);
      }
      const moveRes = runtime.player.step(frame.timing.stepSec, {
        gamepad: frame.gamepadInput,
        gamepadJumpPressed: step === 0 && frame.gamepadInput.jumpPressed,
        noClip: runtime.debugCtrl.noClip,
        moveSpeedMult: runtime.debugCtrl.moveSpeedMult,
        hour: runtime.weatherSky.timeOfDay,
      });
      runtime.player.lastLocomotion = moveRes.locomotion;
      frame.jumpedThisFrame ||= moveRes.jumped;
      const t1 = performance.now();
      runtime.interaction.updateDynamicObjects(frame.timing.stepSec);
      const t2 = performance.now();
      frame.playerMs += t1 - t0;
      frame.propsMs += t2 - t1;
    }
    const hoverStart = performance.now();
    runtime.interaction.updateInteractionHover();
    frame.propsMs += performance.now() - hoverStart;
  } else if (frame.curPhase === 'sleeping' && runtime.sleepSession) {
    const wallDt = frame.dt;
    const hrsPerRealSec = runtime.sleepSession.totalHours / runtime.sleepSession.realDurationSec;
    const hrsStep = Math.min(
      runtime.sleepSession.totalHours - runtime.sleepSession.elapsedHours,
      hrsPerRealSec * wallDt
    );
    runtime.sleepSession.elapsedHours += hrsStep;
    frame.skyTimeScale = Math.max(1, hrsStep / Math.max(0.001, frame.dt) / BASE_GAME_HOURS_PER_SEC);

    const clothing = computeClothingBonuses(runtime.inventory);
    const sleepGear = computeSleepGearBonuses(runtime.inventory);
    stepSleepSlice(
      runtime.survival,
      hrsStep,
      runtime.weatherSky.timeOfDay,
      runtime.weatherSky.currentWeather,
      runtime.lastWindStrength,
      runtime.sleepSession.spot.shelter,
      runtime.sleepSession.nearFireFactor,
      clothing.warmthBonusC,
      sleepGear.warmthBonusC
    );

    runtime.sleepSession.orbitAngle += wallDt * (runtime.sleepSession.spot.kind === 'bed' ? 0.32 : 0.42);
    const rad =
      runtime.sleepSession.spot.kind === 'bed'
        ? 1.55
        : runtime.sleepSession.spot.kind === 'tent'
          ? 3.7
          : runtime.sleepSession.spot.kind === 'sleeping_bag'
            ? 2.8
            : 3.9;
    const camHeight =
      runtime.sleepSession.spot.kind === 'bed'
        ? 1.15
        : runtime.sleepSession.spot.kind === 'tent'
          ? 1.85
          : 2.15;
    const cx = runtime.sleepSession.spot.x + Math.sin(runtime.sleepSession.orbitAngle) * rad;
    const cz = runtime.sleepSession.spot.z + Math.cos(runtime.sleepSession.orbitAngle) * rad;
    const cy = runtime.sleepSession.spot.y + camHeight;
    runtime.camera.position.set(cx, cy, cz);
    runtime.camera.lookAt(runtime.sleepSession.spot.x, runtime.sleepSession.spot.y + 0.45, runtime.sleepSession.spot.z);
    runtime.camera.updateMatrixWorld();

    if (runtime.sleepSession.elapsedHours >= runtime.sleepSession.totalHours - 0.001) {
      finishSleep(runtime, false);
    }
  } else if (frame.curPhase === 'collapsing') {
    runtime.collapseTimer = Math.max(0, (frame.now - runtime.collapseStartMs) / 1000);
    const p = Math.min(1, runtime.collapseTimer / COLLAPSE_DURATION_SEC);
    const ease = p * p * (3 - 2 * p);
    const droopEye = THREE.MathUtils.lerp(runtime.collapseStartEye, 0.52, ease);
    const droopPitch = THREE.MathUtils.lerp(runtime.collapseStartPitch, -0.52, ease);
    runtime.camera.position.set(runtime.player.pos.x, runtime.player.pos.y + droopEye, runtime.player.pos.z);
    runtime.camera.rotation.set(droopPitch, runtime.player.yaw, ease * 0.28, 'YXZ');
    runtime.camera.updateMatrixWorld();
    if (runtime.snapshotTimer >= 0.04) {
      runtime.snapshotTimer = 0;
      pushSurvivalSnapshot(runtime);
    }
    if (p >= 1) {
      runtime.soundscape.engine.stopMovementLoops(true);
      runtime.sound.suspend();
      runtime.phaseRef.current = 'collapsed';
      runtime.prevTickPhase = 'collapsed';
      runtime.callbacksRef.current.onPhaseChange('collapsed');
      pushSurvivalSnapshot(runtime);
    }
  } else {
    runtime.camera.position.set(runtime.player.pos.x, runtime.player.pos.y + runtime.player.currentEye, runtime.player.pos.z);
    runtime.camera.rotation.set(runtime.player.pitch, runtime.player.yaw, 0, 'YXZ');
    runtime.camera.updateMatrixWorld();
  }
}
