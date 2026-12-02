import { ITEM_CATALOG } from './catalog';
import type { InventoryState, ItemId } from './types';

export function cloneInventory(inv: InventoryState): InventoryState {
  return {
    stacks: { ...inv.stacks },
    bottles: inv.bottles.map((b) => ({ ...b })),
    wornItems: { ...(inv.wornItems ?? {}) },
    flashlightBattery: inv.flashlightBattery,
    lighterUses: inv.lighterUses,
    matchStrikes: inv.matchStrikes,
    nextBottleUid: inv.nextBottleUid,
    debugBallastKg: inv.debugBallastKg,
  };
}

export function addItemToInventory(inv: InventoryState, itemId: ItemId, qty = 1): void {
  if (qty <= 0) return;
  const def = ITEM_CATALOG[itemId];
  if (def.waterContainer) {
    for (let i = 0; i < qty; i++) {
      inv.bottles.push({
        uid: `b${inv.nextBottleUid++}`,
        itemId: itemId as 'bottle_05l' | 'bottle_1l' | 'bottle_2l',
        capacityLiters: def.waterContainer.capacityLiters,
        waterLiters: def.waterContainer.capacityLiters,
        waterQuality: 'clean',
        waterTempC: 11,
      });
    }
    return;
  }

  inv.stacks[itemId] = (inv.stacks[itemId] ?? 0) + qty;
  if (def.lightSource && inv.flashlightBattery <= 0) {
    inv.flashlightBattery = def.lightSource.maxBattery;
  }
  if (def.fireStarter) {
    if (def.fireStarter.kind === 'lighter') {
      inv.lighterUses += qty * def.fireStarter.usesPerItem;
    } else {
      inv.matchStrikes += qty * def.fireStarter.usesPerItem;
    }
  }
}

export function removeStackItem(inv: InventoryState, itemId: ItemId, qty = 1): boolean {
  const cur = inv.stacks[itemId] ?? 0;
  if (cur < qty) return false;
  const next = cur - qty;
  if (next <= 0) {
    delete inv.stacks[itemId];
    if (inv.wornItems?.[itemId]) {
      delete inv.wornItems[itemId];
    }
  } else {
    inv.stacks[itemId] = next;
  }

  const def = ITEM_CATALOG[itemId];
  if (def.lightSource && next <= 0) {
    inv.flashlightBattery = 0;
  }
  if (def.fireStarter) {
    const maxAllowed = next * def.fireStarter.usesPerItem;
    if (def.fireStarter.kind === 'lighter') {
      inv.lighterUses = Math.min(inv.lighterUses, maxAllowed);
    } else {
      inv.matchStrikes = Math.min(inv.matchStrikes, maxAllowed);
    }
  }
  return true;
}

export function dropBottle(inv: InventoryState, uid: string): boolean {
  const idx = inv.bottles.findIndex((b) => b.uid === uid);
  if (idx < 0) return false;
  inv.bottles.splice(idx, 1);
  return true;
}
