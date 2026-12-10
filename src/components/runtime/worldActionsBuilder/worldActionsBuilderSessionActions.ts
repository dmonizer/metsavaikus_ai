import * as THREE from 'three';
import {
  computeInventoryWeightKg,
  createDefaultPackingSelection,
  createInventoryFromPacking,
  hasSleepingBag,
} from '../../../game/itemCatalog';
import type { PackingSelection } from '../../../game/itemCatalog';
import { createInitialSurvivalState } from '../../../game/survivalEngine';
import { t } from '../../../i18n/i18n';
import { getTerrainHeight, getWaterSurfaceAt } from '../../../world/terrainMath';
import type { SleepSpotInfo } from '../../../world/architectureAndProps';
import type { WorldActions } from '../../worldRuntimeContracts';
import type { WorldActionsBuilderDeps } from './worldActionsBuilderTypes';

export function buildWorldSessionActions(
  deps: WorldActionsBuilderDeps
): Pick<
  WorldActions,
  | 'startPlaying'
  | 'resumePlaying'
  | 'restartWorld'
  | 'sitInTent'
  | 'standUpFromTent'
  | 'openSleepForSeatedTent'
  | 'sleepInSleepingBag'
  | 'startSleep'
  | 'wakeEarly'
> {
  return {
    startPlaying: (packingSelection: PackingSelection) => {
      const { player, hudBridge, discovery, fogOfWar, weatherSky, sound } = deps;
      sound.init();
      sound.resume();
      const nextInv = createInventoryFromPacking(packingSelection);
      deps.setInventory(nextInv);
      deps.setSurvival(createInitialSurvivalState(computeInventoryWeightKg(nextInv)));
      discovery.reset();
      discovery.markAroundWorldPos(player.pos.x, player.pos.z, 1);
      fogOfWar.reset();
      fogOfWar.revealAt(player.pos.x, player.pos.z);
      deps.onSetLastFogReveal(player.pos.x, player.pos.z);
      deps.setFlashlight(false);
      deps.setUiModalOpen(false);
      deps.navigationCourseCtrl.resetInactive();
      deps.setSleepSession(null);
      player.seatedTent = null;
      deps.setCollapseTimer(0);
      hudBridge.invalidateBars();
      hudBridge.resetMinimapCache();
      player.resetIdleMotionFlags(false);
      player.prevOnGround = true;
      player.fallPeakY = player.pos.y;
      player.fallFromJump = false;
      player.waterFallEmitted = false;
      player.prevInWater = false;
      player.climbingOutOfWater = false;
      deps.getCallbacks().onPhaseChange('playing');
      deps.renderer.domElement.focus({ preventScroll: true });
      deps.onSyncHudAndSnapshot();
      window.requestAnimationFrame(() => {
        if (deps.isDisposedOrCleaned()) return;
        hudBridge.syncBiomeAndWeatherLabels(
          player.pos.x,
          player.pos.z,
          weatherSky.timeOfDay,
          weatherSky.currentWeather
        );
        hudBridge.drawMinimapImmediate(
          deps.getMinimap(),
          deps.getInventory(),
          fogOfWar,
          player.pos.x,
          player.pos.z,
          player.yaw
        );
      });
    },
    resumePlaying: () => {
      deps.sound.init();
      deps.sound.resume();
      deps.setUiModalOpen(false);
      deps.player.resetIdleMotionFlags(false);
      deps.getCallbacks().onPhaseChange('playing');
      deps.renderer.domElement.focus({ preventScroll: true });
    },
    restartWorld: (packingSelection?: PackingSelection) => {
      const { player, hudBridge, discovery, fogOfWar, soundscape, sound } = deps;
      player.resetForRestart(true);
      const nextInv = createInventoryFromPacking(
        packingSelection ?? deps.getInitialPacking() ?? createDefaultPackingSelection()
      );
      deps.setInventory(nextInv);
      deps.setSurvival(createInitialSurvivalState(computeInventoryWeightKg(nextInv)));
      discovery.reset();
      discovery.markAroundWorldPos(player.pos.x, player.pos.z, 1);
      fogOfWar.reset();
      fogOfWar.revealAt(player.pos.x, player.pos.z);
      deps.onSetLastFogReveal(player.pos.x, player.pos.z);
      deps.setFlashlight(false);
      deps.setUiModalOpen(false);
      deps.navigationCourseCtrl.resetInactive();
      deps.setSleepSession(null);
      deps.setCollapseTimer(0);
      hudBridge.invalidateBars();
      hudBridge.resetMinimapCache();
      soundscape.engine.stopAuditionSounds();
      sound.resume();
      deps.getCallbacks().onPhaseChange('playing');
      deps.renderer.domElement.focus({ preventScroll: true });
      deps.onSyncHudAndSnapshot();
    },
    sitInTent: (tentId?: string) => {
      const list = deps.getPropsCtx()?.getTents() ?? [];
      const target = tentId ? list.find((tt) => tt.id === tentId) : list[0];
      if (!target) return false;
      deps.player.enterTentSeat(target);
      return true;
    },
    standUpFromTent: () => {
      deps.player.exitTentSeat(false);
    },
    openSleepForSeatedTent: () => {
      const tt = deps.player.seatedTent;
      if (!tt) return;
      deps.setUiModalOpen(true);
      deps.player.resetIdleMotionFlags();
      if (document.pointerLockElement) document.exitPointerLock?.();
      deps.onPushSurvivalSnapshot();
      deps.getCallbacks().onOpenSleepModal({
        kind: 'tent',
        label: t('prop.tentSpotLabel'),
        x: tt.x,
        y: tt.y + 0.15,
        z: tt.z,
        shelter: 'tent',
        tentId: tt.id,
      });
    },
    sleepInSleepingBag: () => {
      if (deps.onRejectIfSwimming()) return;
      const inventory = deps.getInventory();
      if (!hasSleepingBag(inventory)) {
        deps.getCallbacks().onToast(t('toast.noSleepingBag'));
        return;
      }
      const { player } = deps;
      const groundY = getTerrainHeight(player.pos.x, player.pos.z);
      const waterAt = getWaterSurfaceAt(player.pos.x, player.pos.z, undefined, groundY);
      if (waterAt.hasWater || groundY <= waterAt.waterY + 0.08 && waterAt.kind !== 'none') {
        deps.getCallbacks().onToast(t('toast.cannotSleepInWater'));
        return;
      }
      const envNow = deps.getPropsCtx()?.getEnvironmentStateAt(player.pos.x, player.pos.z);
      deps.setUiModalOpen(true);
      player.resetIdleMotionFlags();
      if (document.pointerLockElement) document.exitPointerLock?.();
      deps.onPushSurvivalSnapshot();
      deps.getCallbacks().onOpenSleepModal({
        kind: 'sleeping_bag',
        label: t('prop.sleepingBagSpotLabel'),
        x: player.pos.x,
        y: groundY + 0.12,
        z: player.pos.z,
        shelter: envNow?.shelter ?? 'outdoor',
      });
    },
    startSleep: (spot: SleepSpotInfo, hours: number) => {
      if (document.pointerLockElement) document.exitPointerLock?.();
      const { player } = deps;
      const propsCtx = deps.getPropsCtx();
      player.resetIdleMotionFlags();
      deps.setUiModalOpen(false);
      if (player.seatedTent && spot.kind !== 'tent') {
        player.exitTentSeat(true);
      }
      const clampedHrs = THREE.MathUtils.clamp(Math.round(hours), 1, 10);
      const envNow = propsCtx?.getEnvironmentStateAt(spot.x, spot.z);
      const fireFactor =
        spot.kind === 'campfire' && spot.campfireId && propsCtx?.getCampfireInfo(spot.campfireId)?.lit
          ? 0.95
          : envNow?.nearLitCampfireFactor ?? 0;
      deps.setSleepSession({
        spot,
        totalHours: clampedHrs,
        elapsedHours: 0,
        realDurationSec: Math.max(5.2, clampedHrs * 1.0),
        orbitAngle: Math.atan2(player.pos.x - spot.x, player.pos.z - spot.z),
        nearFireFactor: fireFactor,
      });
      deps.getCallbacks().onPhaseChange('sleeping');
      deps.onPushSurvivalSnapshot();
    },
    wakeEarly: () => {
      deps.onFinishSleep(true);
    },
  };
}
