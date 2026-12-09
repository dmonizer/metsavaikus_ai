import {
  buildContainerSnapshot,
  lootAllFromContainer,
  storeBottleInContainer,
  storeStackInContainer,
  takeBottleFromContainer,
  takeStackFromContainer,
  type ContainerSnapshot,
} from '../../../game/containerState';
import { hasFlashlight, type ItemId } from '../../../game/itemCatalog';
import { getItemName, t } from '../../../i18n/i18n';
import type { WorldActions } from '../../worldRuntimeContracts';
import type { WorldActionsBuilderDeps } from './worldActionsBuilderTypes';

export function buildWorldContainerActions(
  deps: WorldActionsBuilderDeps
): Pick<
  WorldActions,
  | 'takeFromContainer'
  | 'storeInContainer'
  | 'takeBottleFromContainer'
  | 'storeBottleInContainer'
  | 'lootAllContainer'
  | 'carryContainer'
> {
  const resolveEntry = (containerId: string) => {
    const entry = deps.getPropsCtx()?.getContainerEntryById(containerId);
    if (!entry || !entry.container) return null;
    return { entry, container: entry.container };
  };

  const toSnapshot = (containerId: string): ContainerSnapshot | null => {
    const resolved = resolveEntry(containerId);
    if (!resolved) return null;
    const label = resolved.entry.getName ? resolved.entry.getName() : resolved.entry.name;
    return buildContainerSnapshot(resolved.container, label);
  };

  const finishContainerMutation = (resolved: NonNullable<ReturnType<typeof resolveEntry>>) => {
    resolved.entry.onContainerChanged?.();
    deps.sound.playImpact(0.38);
    deps.onFinishInventoryChange();
    const label = resolved.entry.getName ? resolved.entry.getName() : resolved.entry.name;
    return buildContainerSnapshot(resolved.container, label);
  };

  return {
    takeFromContainer: (containerId: string, itemId: ItemId, qty = 1) => {
      const resolved = resolveEntry(containerId);
      if (!resolved) return null;
      if (!takeStackFromContainer(resolved.container, deps.getInventory(), itemId, qty)) {
        return toSnapshot(containerId);
      }
      return finishContainerMutation(resolved);
    },
    storeInContainer: (containerId: string, itemId: ItemId, qty = 1) => {
      const resolved = resolveEntry(containerId);
      if (!resolved) return null;
      const inventory = deps.getInventory();
      if (!storeStackInContainer(resolved.container, inventory, itemId, qty)) {
        deps.getCallbacks().onToast(t('container.full'));
        return toSnapshot(containerId);
      }
      if (itemId === 'flashlight' && !hasFlashlight(inventory) && deps.getFlashlightOn()) {
        deps.setFlashlight(false);
      }
      deps.hudBridge.resetMinimapCache();
      return finishContainerMutation(resolved);
    },
    takeBottleFromContainer: (containerId: string, uid: string) => {
      const resolved = resolveEntry(containerId);
      if (!resolved) return null;
      if (!takeBottleFromContainer(resolved.container, deps.getInventory(), uid)) {
        return toSnapshot(containerId);
      }
      return finishContainerMutation(resolved);
    },
    storeBottleInContainer: (containerId: string, uid: string) => {
      const resolved = resolveEntry(containerId);
      if (!resolved) return null;
      if (!storeBottleInContainer(resolved.container, deps.getInventory(), uid)) {
        deps.getCallbacks().onToast(t('container.full'));
        return toSnapshot(containerId);
      }
      return finishContainerMutation(resolved);
    },
    lootAllContainer: (containerId: string) => {
      const resolved = resolveEntry(containerId);
      if (!resolved) return null;
      const moved = lootAllFromContainer(resolved.container, deps.getInventory());
      if (moved.length === 0) {
        deps.getCallbacks().onToast(t('prop.crateEmpty'));
        return toSnapshot(containerId);
      }
      const names = moved.map((m) => `${m.qty}× ${getItemName(m.itemId)}`);
      const label = resolved.entry.getName ? resolved.entry.getName() : resolved.entry.name;
      deps.getCallbacks().onToast(t('prop.lootedCrate', { label, items: names.join(', ') }));
      return finishContainerMutation(resolved);
    },
    carryContainer: (containerId: string) => {
      const resolved = resolveEntry(containerId);
      if (!resolved || !resolved.entry.carryable) return false;
      if (deps.player.carrying) {
        deps.player.dropCarried(0);
      }
      deps.setUiModalOpen(false);
      deps.player.carrying = resolved.entry;
      const label = resolved.entry.getName ? resolved.entry.getName() : resolved.entry.name;
      deps.getCallbacks().onCarryChange(t('hud.carrying', { name: label }));
      deps.sound.playImpact(0.35);
      deps.onRestoreGameFocus();
      return true;
    },
  };
}
