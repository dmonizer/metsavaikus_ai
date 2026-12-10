import * as THREE from 'three';
import { buildContainerSnapshot } from '../../../game/containerState';
import { addItemToInventory, removeStackItem } from '../../../game/itemCatalog';
import { refillPlayerBottle } from '../refillPlayerBottle';
import { getItemName, t } from '../../../i18n/i18n';
import type { WorldInteractionHandlers } from '../../../world/architectureAndProps';
import type { WorldInteractionHandlerDeps } from './worldActionsBuilderTypes';

const _throwEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _throwDir = new THREE.Vector3();

export function buildWorldInteractionHandlers(
  deps: WorldInteractionHandlerDeps
): WorldInteractionHandlers {
  return {
    onOpenSleep: (spot) => {
      deps.setUiModalOpen(true);
      deps.player.resetIdleMotionFlags();
      if (document.pointerLockElement) document.exitPointerLock?.();
      deps.onPushSurvivalSnapshot();
      deps.getCallbacks().onOpenSleepModal(spot);
    },
    onToggleCampfire: deps.onToggleCampfire,
    onPunchOrienteeringControl: deps.onPunchOrienteeringControl,
    onOpenCampfire: (campfire) => {
      deps.setUiModalOpen(true);
      deps.player.resetIdleMotionFlags();
      if (document.pointerLockElement) document.exitPointerLock?.();
      deps.onPushSurvivalSnapshot();
      deps.getCallbacks().onOpenCampfireModal(campfire);
    },
    onPackUpTent: (tentId) => {
      if (deps.player.seatedTent?.id === tentId) {
        deps.player.exitTentSeat(true);
      }
      addItemToInventory(deps.getInventory(), 'tent', 1);
      deps.sound.playImpact(0.5);
      deps.getCallbacks().onToast(t('prop.tentPackedUp'));
      deps.onFinishInventoryChange();
    },
    onRefillWell: (source, position) => {
      refillPlayerBottle({ ...deps, onToast: deps.getCallbacks().onToast }, source, position);
    },
    onLootCrate: (_crateId, label, loot) => {
      const names: string[] = [];
      for (const entry of loot) {
        addItemToInventory(deps.getInventory(), entry.itemId, entry.qty);
        names.push(`${entry.qty}× ${getItemName(entry.itemId)}`);
      }
      deps.getCallbacks().onToast(t('prop.lootedCrate', { label, items: names.join(', ') }));
      deps.onFinishInventoryChange();
    },
    onOpenContainer: (entry) => {
      if (!entry.container) return;
      deps.setUiModalOpen(true);
      deps.player.resetIdleMotionFlags();
      if (document.pointerLockElement) document.exitPointerLock?.();
      deps.onPushSurvivalSnapshot();
      const label = entry.getName ? entry.getName() : entry.name;
      deps.getCallbacks().onOpenContainerModal?.(buildContainerSnapshot(entry.container, label));
    },
    onDoorToggle: (info) => {
      deps.soundscape.engine.emitEvent({
        type: info.open ? 'object.door.open' : 'object.door.close',
        origin: 'player',
        simulationTimestamp: deps.getSimClockMs(),
        position: { x: info.x, y: info.y, z: info.z },
        sourceEntityId: info.doorId,
        intensity: 0.9,
        dedupeKey: `door_${info.doorId}_${info.open ? 'o' : 'c'}`,
        dedupeWindowMs: 120,
        payload: {
          material: info.abandoned ? 'decrepit_wooden_floor' : 'wooden_floor',
          buildingId: info.buildingId,
          abandoned: info.abandoned,
        },
      });
    },
    onStumpKick: (info) => {
      const elapsed = deps.getElapsed();
      const simClockMs = deps.getSimClockMs();
      const corrId = `stump_${Math.round(info.x)}_${Math.round(info.z)}_${Math.round(simClockMs)}`;
      deps.soundscape.engine.emitEvent({
        type: 'player.kick',
        origin: 'player',
        simulationTimestamp: simClockMs,
        position: { x: info.x, y: info.y, z: info.z },
        intensity: info.broken ? 1.2 : 0.9,
        correlationId: corrId,
        dedupeKey: `kick_stump_${Math.floor(elapsed * 5)}`,
        dedupeWindowMs: 120,
        payload: { material: info.material, broken: info.broken },
      });
      deps.soundscape.engine.emitEvent({
        type: info.broken ? 'object.break' : 'object.impact',
        origin: 'player',
        simulationTimestamp: simClockMs,
        position: { x: info.x, y: info.y, z: info.z },
        intensity: info.broken ? 1.2 : 0.9,
        correlationId: corrId,
        dedupeKey: `stump_act_${Math.floor(elapsed * 5)}`,
        dedupeWindowMs: 120,
        payload: { material: info.material, breakable: true, broken: info.broken },
      });
    },
    hasFirewoodInPack: () => (deps.getInventory().stacks.firewood ?? 0) > 0,
    onThrowFirewoodAtCampfire: (campfire) => {
      const propsCtx = deps.getPropsCtx();
      if (!propsCtx) return;
      const inventory = deps.getInventory();
      if ((inventory.stacks.firewood ?? 0) <= 0) {
        deps.getCallbacks().onToast(t('toast.noFirewoodToThrow'));
        return;
      }
      if (!removeStackItem(inventory, 'firewood', 1)) return;
      _throwEuler.set(deps.player.pitch, deps.player.yaw, 0, 'YXZ');
      _throwDir.set(0, 0, -1).applyEuler(_throwEuler);
      const sx = deps.camera.position.x + _throwDir.x * 0.55;
      const sy = deps.camera.position.y - 0.18 + _throwDir.y * 0.35;
      const sz = deps.camera.position.z + _throwDir.z * 0.55;
      propsCtx.throwFirewoodAtCampfire(campfire.id, sx, sy, sz);
      deps.sound.playImpact(0.32);
      deps.onClearHoverPromptKey();
      deps.debugCtrl.pushDebugEvent('game', 'campfire.throw_log', `Threw firewood toward ${campfire.label}`);
      deps.onFinishInventoryChange();
    },
    onCampfireLogImpact: (campfire, lit, x, y, z) => {
      deps.soundscape.engine.emitEvent({
        type: 'object.impact',
        origin: 'environment',
        simulationTimestamp: deps.getSimClockMs(),
        position: { x, y, z },
        intensity: lit ? 0.9 : 0.55,
        dedupeKey: `campfire_log_${campfire.id}_${Math.floor(deps.getElapsed() * 4)}`,
        dedupeWindowMs: 120,
        payload: { material: 'wood', breakable: false, broken: false },
      });
      deps.getCallbacks().onToast(lit ? t('toast.threwLogLit') : t('toast.threwLogCold'));
      deps.debugCtrl.pushDebugEvent(
        'game',
        'campfire.log_landed',
        `Firewood landed in ${campfire.label} (${lit ? 'lit — spark burst!' : 'cold pit'})`
      );
    },
    onCampfireLogCaughtFire: (campfire) => {
      deps.debugCtrl.pushDebugEvent(
        'game',
        'campfire.log_caught_fire',
        `Thrown log caught fire at ${campfire.label}`
      );
    },
  };
}
