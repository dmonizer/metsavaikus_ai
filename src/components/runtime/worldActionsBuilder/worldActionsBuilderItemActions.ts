import * as THREE from 'three';
import {
  CAMPFIRE_WOOD_COST,
  dropBottle,
  hasFlashlight,
  hasRainJacket,
  hasTent,
  removeStackItem,
  toggleWearClothing,
} from '../../../game/itemCatalog';
import type { ItemId, WaterBottleInstance } from '../../../game/itemCatalog';
import { moveSphere } from '../../../world/spatialPhysics';
import {
  boilBottleAtCampfire,
  cookCampfireRecipe,
  drinkFromBottle,
  eatFoodItem,
  loadFlashlightBattery,
  tryIgniteCampfire,
  type CampfireRecipe,
} from '../../../game/survivalEngine';
import { getItemName, t } from '../../../i18n/i18n';
import type { CampfireInfo } from '../../../world/architectureAndProps';
import type { WorldActions } from '../../worldRuntimeContracts';
import type { WorldActionsBuilderDeps } from './worldActionsBuilderTypes';

const COOKING_EVENTS = {
  seared_steak: 'player.campfire.sear_meat',
  roasted_mushrooms: 'player.campfire.roast_mushrooms',
  toasted_rye_bread: 'player.campfire.toast_bread',
} satisfies Record<CampfireRecipe, string>;

export function buildWorldItemActions(
  deps: WorldActionsBuilderDeps
): Pick<
  WorldActions,
  | 'eatItem'
  | 'drinkBottle'
  | 'loadBattery'
  | 'dropItem'
  | 'dropBottleByUid'
  | 'dropBallast'
  | 'igniteCampfire'
  | 'bankCampfire'
  | 'throwFirewoodIntoCampfire'
  | 'placeCampfireFromWood'
  | 'pitchTent'
  | 'toggleWearItem'
  | 'cookAtCampfire'
  | 'boilBottle'
> {
  const getLitCampfire = (id: string) => {
    const campfire = deps.getPropsCtx()?.getCampfireInfo(id);
    if (campfire?.lit) return campfire;
    deps.getCallbacks().onToast(t('surv.fireMustBeLit'));
    return null;
  };

  const emitCampfireEvent = (
    type: string, { id, x, y, z }: CampfireInfo, payload: Record<string, unknown>
  ) => {
    deps.soundscape.engine.emitEvent({
      type,
      origin: 'player',
      simulationTimestamp: deps.getSimClockMs(),
      position: { x, y, z },
      sourceEntityId: id,
      payload,
    });
  };

  const _dropPos = new THREE.Vector3();
  const _dropOffset = new THREE.Vector3();

  const spawnDroppedItemNextToPlayer = (itemId: ItemId, bottle?: WaterBottleInstance) => {
    const propsCtx = deps.getPropsCtx();
    if (!propsCtx) return;
    const { player, camera } = deps;
    const fwdX = -Math.sin(player.yaw);
    const fwdZ = -Math.cos(player.yaw);
    const sideJitter = (Math.random() - 0.5) * 0.35;
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);
    _dropPos.copy(camera.position);
    _dropOffset.set(
      fwdX * 0.9 + rightX * sideJitter,
      -0.36,
      fwdZ * 0.9 + rightZ * sideJitter
    );
    moveSphere(_dropPos, _dropOffset, 1, 0.22, propsCtx.boxColliders, 0);
    propsCtx.spawnPickupItemAt(_dropPos.x, _dropPos.z, itemId, {
      yOverride: _dropPos.y,
      vx: player.vel.x + fwdX * 1.45,
      vy: 0.75,
      vz: player.vel.z + fwdZ * 1.45,
      resting: false,
      bottle,
    });
    deps.sound.playImpact(0.28);
  };

  return {
    eatItem: (itemId: ItemId) => {
      if (deps.onRejectIfSwimming()) return;
      const res = eatFoodItem(deps.getSurvival(), deps.getInventory(), itemId);
      if (res.ok) {
        deps.sound.playEatCrunch();
        if (res.poisoned) deps.player.vomitLurchTimer = 0.6;
      }
      deps.getCallbacks().onToast(res.message);
      if (res.ok) deps.onFinishInventoryChange();
    },
    drinkBottle: (uid: string) => {
      if (deps.onRejectIfSwimming()) return;
      const res = drinkFromBottle(deps.getSurvival(), deps.getInventory(), uid);
      if (res.ok) {
        deps.sound.playDrinkSip();
        if (res.poisoned) deps.player.vomitLurchTimer = 0.7;
      }
      deps.getCallbacks().onToast(res.message);
      if (res.ok) deps.onFinishInventoryChange();
    },
    loadBattery: () => {
      if (deps.onRejectIfSwimming()) return;
      const res = loadFlashlightBattery(deps.getInventory());
      if (res.ok) deps.sound.playImpact(0.35);
      deps.getCallbacks().onToast(res.message);
      if (res.ok) deps.onFinishInventoryChange();
    },
    dropItem: (itemId: ItemId) => {
      if (deps.onRejectIfSwimming()) return;
      const inventory = deps.getInventory();
      if (removeStackItem(inventory, itemId, 1)) {
        if (itemId === 'flashlight' && !hasFlashlight(inventory) && deps.getFlashlightOn()) {
          deps.setFlashlight(false);
        }
        spawnDroppedItemNextToPlayer(itemId);
        deps.hudBridge.resetMinimapCache();
        deps.getCallbacks().onToast(t('toast.droppedItem', { name: getItemName(itemId) }));
        deps.onFinishInventoryChange();
      }
    },
    dropBottleByUid: (uid: string) => {
      if (deps.onRejectIfSwimming()) return;
      const inventory = deps.getInventory();
      const idx = inventory.bottles.findIndex((b) => b.uid === uid);
      if (idx < 0) return;
      const bottleSnapshot = { ...inventory.bottles[idx] };
      if (dropBottle(inventory, uid)) {
        spawnDroppedItemNextToPlayer(bottleSnapshot.itemId, bottleSnapshot);
        deps.getCallbacks().onToast(t('toast.droppedBottle'));
        deps.onFinishInventoryChange();
      }
    },
    dropBallast: () => {
      if (deps.onRejectIfSwimming()) return;
      deps.getInventory().debugBallastKg = 0;
      deps.debugCtrl.pushDebugEvent('debug', 'debug.ballast', 'Cleared debug ballast (0.00 kg)');
      deps.onFinishInventoryChange();
    },
    igniteCampfire: (campfireId: string) => {
      const propsCtx = deps.getPropsCtx();
      if (!propsCtx?.getCampfireInfo(campfireId)) return null;
      const res = tryIgniteCampfire(
        deps.getInventory(),
        deps.weatherSky.currentWeather,
        deps.getSurvival().wetness
      );
      deps.sound.playFireIgnite(res.ok);
      if (res.ok && propsCtx) {
        propsCtx.setCampfireLit(campfireId, true);
      }
      deps.getCallbacks().onToast(res.message);
      if (res.used) deps.onFinishInventoryChange();
      return propsCtx ? propsCtx.getCampfireInfo(campfireId) : null;
    },
    bankCampfire: (campfireId: string) => {
      const propsCtx = deps.getPropsCtx();
      if (propsCtx) {
        propsCtx.setCampfireLit(campfireId, false);
      }
      deps.sound.playImpact(0.45);
      deps.getCallbacks().onToast(t('toast.bankedFire'));
      deps.onPushSurvivalSnapshot();
      return propsCtx ? propsCtx.getCampfireInfo(campfireId) : null;
    },
    throwFirewoodIntoCampfire: (campfireId: string) => {
      const propsCtx = deps.getPropsCtx();
      if (!propsCtx) return null;
      const inventory = deps.getInventory();
      if ((inventory.stacks.firewood ?? 0) <= 0) {
        deps.getCallbacks().onToast(t('toast.noFirewoodToThrow'));
        return propsCtx.getCampfireInfo(campfireId);
      }
      if (removeStackItem(inventory, 'firewood', 1)) {
        deps.onFinishInventoryChange(() => {
          propsCtx.feedCampfireWithLog(campfireId);
        });
      }
      return propsCtx.getCampfireInfo(campfireId);
    },
    placeCampfireFromWood: () => {
      const propsCtx = deps.getPropsCtx();
      if (!propsCtx || deps.onRejectIfSwimming()) return null;
      const inventory = deps.getInventory();
      const woodHave = inventory.stacks.firewood ?? 0;
      if (woodHave < CAMPFIRE_WOOD_COST) {
        deps.getCallbacks().onToast(
          t('toast.needWood', { cost: CAMPFIRE_WOOD_COST, have: woodHave })
        );
        return null;
      }
      const { player } = deps;
      const fx = player.pos.x - Math.sin(player.yaw) * 2.3;
      const fz = player.pos.z - Math.cos(player.yaw) * 2.3;
      const placed = propsCtx.placePlayerCampfire(fx, fz);
      if (!placed.ok || !placed.campfire) {
        deps.getCallbacks().onToast(placed.message);
        return null;
      }
      removeStackItem(inventory, 'firewood', CAMPFIRE_WOOD_COST);
      deps.getCallbacks().onToast(placed.message);
      deps.onFinishInventoryChange();
      return placed.campfire;
    },
    pitchTent: () => {
      const propsCtx = deps.getPropsCtx();
      if (!propsCtx || deps.onRejectIfSwimming()) return null;
      const inventory = deps.getInventory();
      if (!hasTent(inventory)) {
        deps.getCallbacks().onToast(t('toast.noTent'));
        return null;
      }
      const { player } = deps;
      const tx = player.pos.x - Math.sin(player.yaw) * 3.85;
      const tz = player.pos.z - Math.cos(player.yaw) * 3.85;
      const placed = propsCtx.placePlayerTent(tx, tz, player.yaw + 0.42);
      if (!placed.ok || !placed.tent) {
        deps.getCallbacks().onToast(placed.message);
        return null;
      }
      removeStackItem(inventory, 'tent', 1);
      deps.getCallbacks().onToast(placed.message);
      deps.onFinishInventoryChange();
      return placed.tent;
    },
    toggleWearItem: (itemId: ItemId) => {
      if (deps.onRejectIfSwimming()) return;
      const inventory = deps.getInventory();
      if (itemId === 'rain_jacket' && !hasRainJacket(inventory)) {
        deps.getCallbacks().onToast(t('toast.noRainJacket'));
        return;
      }
      const nowWorn = toggleWearClothing(inventory, itemId);
      if (nowWorn === null) return;
      deps.sound.init();
      deps.sound.resume();
      deps.sound.playFabricRustle(nowWorn);
      deps.getCallbacks().onToast(
        nowWorn ? t('toast.woreRainJacket') : t('toast.tookOffRainJacket')
      );
      deps.onFinishInventoryChange();
    },
    cookAtCampfire: (campfireId, recipe) => {
      const fire = getLitCampfire(campfireId);
      if (!fire) return false;
      const res = cookCampfireRecipe(deps.getInventory(), recipe);
      deps.getCallbacks().onToast(res.message);
      if (!res.ok) return false;
      emitCampfireEvent(COOKING_EVENTS[recipe], fire, { itemId: recipe });
      if (recipe !== 'toasted_rye_bread') deps.sound.playCookSizzle();
      deps.onFinishInventoryChange();
      return true;
    },
    boilBottle: (campfireId, uid) => {
      const fire = getLitCampfire(campfireId);
      if (!fire) return;
      const res = boilBottleAtCampfire(deps.getInventory(), uid);
      deps.getCallbacks().onToast(res.message);
      if (!res.ok) return;
      emitCampfireEvent(res.boiled ? 'player.campfire.boil_water' : 'player.campfire.warm_water', fire, {
        bottleUid: uid,
      });
      deps.onFinishInventoryChange();
    },
  };
}
