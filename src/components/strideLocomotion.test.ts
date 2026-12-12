import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PlayerController, type PlayerControllerDeps } from './runtime/playerController';
import { stepPlayerLocomotion } from './runtime/playerController/locomotion';
import { NEUTRAL_GAMEPAD_INPUT } from '../game/gamepadInput';
import { createInitialSurvivalState } from '../game/survivalEngine';
import { getTerrainHeight, setActiveWorldSeed } from '../world/terrainMath';

function createWalker() {
  setActiveWorldSeed(2026);
  let modal = false;
  const keys = new Set<string>();
  const deps = {
    camera: new THREE.PerspectiveCamera(),
    keysHeld: keys,
    keysJustPressed: new Set<string>(),
    sound: { getSoundscapeEngine: () => true },
    soundscape: { engine: { emitEvent: () => {} } },
    getPropsCtx: () => null,
    getSurvival: () => createInitialSurvivalState(),
    getWeightThresholds: () => ({ lightMaxKg: 12, mediumMaxKg: 20, heavyMaxKg: 30 }),
    getElapsed: () => 0,
    getSimClockMs: () => 0,
    getUiModalOpen: () => modal,
    getStrideHand: () => 'right',
    onSyncHudAndSnapshot: () => {},
  } as unknown as PlayerControllerDeps;
  const player = new PlayerController(deps);
  player.resolvePlayerCollisions = () => {};
  player.getSurfaceHeightAt = (x, z) => getTerrainHeight(x, z);
  const opts = { noClip: false, moveSpeedMult: 1, gamepad: NEUTRAL_GAMEPAD_INPUT,
    gamepadJumpPressed: false, hour: 12 };
  return { player, keys, deps, opts, setModal: (value: boolean) => { modal = value; } };
}

test('real locomotion applies additive stride yaw only during grounded movement', () => {
  const w = createWalker();
  const step = () => stepPlayerLocomotion(w.player, w.deps, 1 / 60, w.opts);
  const yaw = w.player.yaw;
  step();
  assert.equal(w.player.yaw, yaw);
  w.keys.add('KeyW');
  for (let i = 0; i < 10; i++) step();
  assert.ok(w.player.strideVeerTotalRad > 0);
  assert.ok(w.player.yaw > yaw);
  const drift = w.player.strideVeerTotalRad;
  w.setModal(true);
  step();
  assert.equal(w.player.strideVeerTotalRad, drift);
  w.setModal(false);
  w.opts.noClip = true;
  step();
  assert.equal(w.player.strideVeerTotalRad, drift);
  w.opts.noClip = false;
  w.player.pos.y += 10;
  w.player.onGround = false;
  step();
  assert.equal(w.player.strideVeerTotalRad, drift);
});
