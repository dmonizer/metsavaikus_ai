import * as THREE from 'three';
import { PaceTracker } from '../../game/paceTracker';
import { LocomotionState, PlayerSurvivalState, WeightTierThresholds } from '../../game/survivalEngine';
import { t } from '../../i18n/i18n';
import type { SurfaceMaterial } from '../../soundscape/types';
import type {
  CircleCollider,
  InteractiveEntry,
  TentInfo,
  WorldPropsContext,
} from '../../world/architectureAndProps';
import type { WorldVegetationSystem } from '../../world/foliageFactory';
import type { SoundEngine } from '../../world/soundEngine';
import type { SimulatorSoundscape } from '../../world/soundscapeAdapter';
import { PlayerWaterWaker, type WaterDisturbanceQueue } from '../../world/waterInteraction';
import type { WaterImpulse, WaterObstacle } from '../../world/waterSimulationMath';
import { resolveSurfaceMaterial } from '../../world/surfaceMaterial';
import { isPointOnBoardwalkZone } from '../../world/architectureAndProps';
import {
  distToRoadDetail,
  getActiveBlueprint,
  getBiomeInfo,
  getTerrainHeight,
  SWAMP_WATER_Y,
} from '../../world/terrainMath';
import { releaseCarriedItem } from './playerController/carriedItem';
import { resolveWorldCollisions } from './playerController/collision';
import { stepPlayerLocomotion, type PlayerLocomotionOptions } from './playerController/locomotion';

export function computeTentSeatWorldPos(tent: TentInfo, out: THREE.Vector3): void {
  const lx = -0.04;
  const lz = -0.18;
  const cosY = Math.cos(tent.yaw);
  const sinY = Math.sin(tent.yaw);
  out.set(
    tent.x + lx * cosY + lz * sinY,
    tent.y + 0.56,
    tent.z - lx * sinY + lz * cosY
  );
}

export interface PlayerControllerDeps {
  camera: THREE.PerspectiveCamera;
  sound: SoundEngine;
  soundscape: SimulatorSoundscape;
  keysHeld: Set<string>;
  keysJustPressed: Set<string>;
  getPropsCtx: () => WorldPropsContext | null;
  getVegetation: () => WorldVegetationSystem | null;
  getPropCircleColliders: () => CircleCollider[];
  getSurvival: () => PlayerSurvivalState;
  getWeightThresholds: () => WeightTierThresholds;
  getElapsed: () => number;
  getSimClockMs: () => number;
  getStrideHand?: () => import('../../game/strideVeer').DominantHand;
  getUiModalOpen: () => boolean;
  setUiModalOpen: (open: boolean) => void;
  onCloseModals: () => void;
  onToast: (msg: string) => void;
  onCarryChange: (label: string) => void;
  onSyncHudAndSnapshot: () => void;
  onClearHoverPrompt: () => void;
  onWaterImpulse?: (impulse: WaterImpulse) => void;
  waterDisturbances?: WaterDisturbanceQueue;
}

export type ReplayWalkingInput = (dt: number, x: number, z: number, yaw: number) => {
  yaw: number;
  speedMps: number;
};

export class PlayerController {
  readonly paceTracker = new PaceTracker();
  replayWalkingInput?: ReplayWalkingInput;
  spawnZ = 6;
  spawnX = 0;
  spawnYaw = 0.05;

  readonly pos: THREE.Vector3;
  readonly vel = new THREE.Vector3();
  yaw = 0.05;
  pitch = -0.04;
  readonly eyeHeight = 1.7;
  readonly crouchEyeHeight = 1.05;
  currentEye = 1.7;
  onGround = true;
  carrying: InteractiveEntry | null = null;
  stepTimer = 0;
  bobPhase = 0;

  strideDistanceM = 0;
  strideVeerTotalRad = 0;
  totalDistanceMoved = 0;
  playerExertion = 0;
  prevOnGround = true;
  fallPeakY: number;
  fallFromJump = false;
  waterFallEmitted = false;
  prevInWater = false;
  climbingOutOfWater = false;
  playerSpeedMps = 0;
  lastIsMoving = false;
  lastWantRun = false;
  lastCrouching = false;
  lastIsSwimming = false;
  lastIsSwampWading = false;
  lastOnBoardwalk = false;
  lastWaterDepthM = 0;
  lastWaterY = SWAMP_WATER_Y;
  lastLocomotion: LocomotionState = 'idle';

  seatedTent: TentInfo | null = null;
  seatedBaseYaw = 0;
  seatedBlend = 0;
  readonly seatedCamPos = new THREE.Vector3();
  readonly seatedStartPos = new THREE.Vector3();

  vomitLurchTimer = 0;
  swimIdleBlend = 0;
  swimSwayPhase = 0;

  readonly waterWaker = new PlayerWaterWaker();
  playerWaterObstacle: WaterObstacle | null = null;

  getWaterObstacle(): WaterObstacle | null {
    return this.playerWaterObstacle;
  }

  constructor(private readonly deps: PlayerControllerDeps) {
    const bp = getActiveBlueprint();
    this.spawnX = bp.spawnX;
    this.spawnZ = bp.spawnZ;
    this.spawnYaw = bp.spawnYaw;
    this.yaw = bp.spawnYaw;
    this.pos = new THREE.Vector3(this.spawnX, getTerrainHeight(this.spawnX, this.spawnZ), this.spawnZ);
    this.fallPeakY = this.pos.y;
  }

  getSurfaceHeightAt(x: number, z: number): number {
    let h = getTerrainHeight(x, z);
    const propsCtx = this.deps.getPropsCtx();
    if (!propsCtx) return h;
    h = propsCtx.shelters.floorHeight(x, z, h);
    for (let i = 0; i < propsCtx.boardwalkZones.length; i++) {
      const b = propsCtx.boardwalkZones[i];
      if (isPointOnBoardwalkZone(b, x, z) && b.y > h) {
        h = b.y;
      }
    }
    return h;
  }

  isOnBoardwalk(x: number, z: number): boolean {
    const propsCtx = this.deps.getPropsCtx();
    if (!propsCtx) return false;
    for (let i = 0; i < propsCtx.boardwalkZones.length; i++) {
      if (isPointOnBoardwalkZone(propsCtx.boardwalkZones[i], x, z)) return true;
    }
    return false;
  }

  resolveSurfaceMaterialAt(
    x: number,
    z: number,
    onBoardwalkNow: boolean,
    inWaterNow: boolean,
    swampWadingNow: boolean
  ): SurfaceMaterial {
    const propsCtx = this.deps.getPropsCtx();
    return resolveSurfaceMaterial({
      onBoardwalk: onBoardwalkNow,
      inWater: inWaterNow,
      swampWading: swampWadingNow,
      get structure() {
        return propsCtx?.getStructureAcousticsAt(x, z) ?? null;
      },
      get road() {
        return distToRoadDetail(x, z);
      },
      get biomeId() {
        return getBiomeInfo(x, z).id;
      },
    });
  }

  resolvePlayerCollisions(pos: THREE.Vector3): void {
    resolveWorldCollisions(pos, this.deps, this.currentEye, this.carrying);
  }

  dropCarried(throwImpulse: number): void {
    if (!this.carrying) return;
    const item = this.carrying;
    this.carrying = null;
    releaseCarriedItem(
      item,
      this.deps.camera,
      this.pitch,
      this.yaw,
      this.vel,
      this.deps.getPropsCtx,
      throwImpulse,
      this.deps.onCarryChange,
      this.deps.getSurvival()
    );
  }

  resetIdleMotionFlags(stopMovementAudio = true): void {
    this.lastIsMoving = false;
    this.lastWantRun = false;
    this.lastCrouching = false;
    this.playerSpeedMps = 0;
    this.lastLocomotion = 'idle';
    if (stopMovementAudio) {
      this.deps.soundscape.engine.stopMovementLoops();
    }
    this.deps.keysHeld.clear();
    this.deps.keysJustPressed.clear();
  }

  resetForRestart(stopHard = true): void {
    const bp = getActiveBlueprint();
    this.spawnX = bp.spawnX;
    this.spawnZ = bp.spawnZ;
    this.spawnYaw = bp.spawnYaw;
    this.pos.set(this.spawnX, getTerrainHeight(this.spawnX, this.spawnZ), this.spawnZ);
    this.vel.set(0, 0, 0);
    this.yaw = this.spawnYaw;
    this.pitch = -0.04;
    this.currentEye = this.eyeHeight;
    this.lastWaterY = SWAMP_WATER_Y;
    if (this.carrying) this.dropCarried(0);
    this.seatedTent = null;
    this.totalDistanceMoved = 0;
    this.playerExertion = 0;
    this.prevOnGround = true;
    this.fallPeakY = this.pos.y;
    this.fallFromJump = false;
    this.waterFallEmitted = false;
    this.prevInWater = false;
    this.climbingOutOfWater = false;
    this.lastIsMoving = false;
    this.lastWantRun = false;
    this.lastCrouching = false;
    this.lastIsSwimming = false;
    this.lastIsSwampWading = false;
    this.lastOnBoardwalk = false;
    this.lastWaterDepthM = 0;
    this.playerSpeedMps = 0;
    this.lastLocomotion = 'idle';
    this.playerWaterObstacle = null;
    this.swimIdleBlend = 0;
    this.swimSwayPhase = 0;
    this.waterWaker.reset();
    this.deps.keysHeld.clear();
    this.deps.keysJustPressed.clear();
    if (stopHard) {
      this.deps.soundscape.engine.stopMovementLoops(true);
    }
  }

  enterTentSeat(tent: TentInfo): void {
    const { sound, soundscape, camera, keysHeld, keysJustPressed } = this.deps;
    sound.init();
    sound.resume();
    if (this.carrying) this.dropCarried(0);
    this.seatedTent = tent;
    this.lastIsMoving = false;
    this.lastWantRun = false;
    this.lastCrouching = false;
    this.playerSpeedMps = 0;
    keysHeld.clear();
    keysJustPressed.clear();
    soundscape.engine.stopMovementLoops();
    this.seatedBaseYaw = tent.yaw + Math.PI;
    this.seatedBlend = 0;
    computeTentSeatWorldPos(tent, this.seatedCamPos);
    this.seatedStartPos.set(this.seatedCamPos.x, this.seatedCamPos.y + 0.16, this.seatedCamPos.z);
    this.pos.set(tent.x, tent.y, tent.z);
    this.vel.set(0, 0, 0);
    this.yaw = this.seatedBaseYaw;
    this.pitch = -0.03;
    camera.position.copy(this.seatedStartPos);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    camera.updateMatrixWorld();
    this.deps.setUiModalOpen(false);
    this.deps.onClearHoverPrompt();
    sound.playFabricRustle(true);
    this.deps.onToast(t('toast.satInTent'));
    this.deps.onSyncHudAndSnapshot();
  }

  exitTentSeat(silent = false): void {
    if (!this.seatedTent) return;
    const tent = this.seatedTent;
    this.seatedTent = null;
    const exitDist = 2.25;
    const ex = tent.x + Math.sin(tent.yaw) * exitDist;
    const ez = tent.z + Math.cos(tent.yaw) * exitDist;
    const ey = this.getSurfaceHeightAt(ex, ez);
    this.pos.set(ex, ey, ez);
    this.vel.set(0, 0, 0);
    this.yaw = tent.yaw + Math.PI;
    this.pitch = -0.04;
    this.currentEye = this.eyeHeight;
    this.resolvePlayerCollisions(this.pos);
    if (!silent) {
      this.deps.sound.playFabricRustle(false);
      this.deps.onToast(t('toast.stoodUpTent'));
    }
    this.deps.onSyncHudAndSnapshot();
  }

  step(
    dt: number,
    opts: PlayerLocomotionOptions
  ): { locomotion: LocomotionState; jumped: boolean } {
    return stepPlayerLocomotion(this, this.deps, dt, opts);
  }
}
