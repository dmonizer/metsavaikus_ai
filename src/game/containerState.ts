import {
  addItemToInventory,
  getBottleWeightKg,
  ITEM_CATALOG,
  removeStackItem,
  type InventoryState,
  type ItemId,
  type WaterBottleInstance,
} from './itemCatalog';

const RANDOM_CRATE_POOL: ReadonlyArray<ItemId> = [
  'rye_bread',
  'smoked_sausage',
  'chocolate_bar',
  'dried_berries',
  'raw_steak',
  'matches',
  'lighter',
  'extra_battery',
  'firewood',
  'bottle_05l',
  'bottle_1l',
  'mushroom_kukeseen',
  'mushroom_kivipuravik',
];

export interface ContainerLootItem {
  itemId: ItemId;
  qty: number;
}

export interface PropContainerState {
  id: string;
  label: string;
  emptyMassKg: number;
  capacityKg: number;
  stacks: Partial<Record<ItemId, number>>;
  bottles: WaterBottleInstance[];
}

export interface ContainerSnapshot {
  id: string;
  label: string;
  emptyMassKg: number;
  contentsMassKg: number;
  totalMassKg: number;
  capacityKg: number;
  stacks: Partial<Record<ItemId, number>>;
  bottles: WaterBottleInstance[];
  isEmpty: boolean;
}

export function createPropContainerState(
  id: string,
  label: string,
  emptyMassKg: number,
  capacityKg: number,
  initialItems: ReadonlyArray<ContainerLootItem> = []
): PropContainerState {
  const stacks: Partial<Record<ItemId, number>> = {};
  const bottles: WaterBottleInstance[] = [];
  let bottleCounter = 1;

  for (let i = 0; i < initialItems.length; i++) {
    const entry = initialItems[i];
    if (entry.qty <= 0) continue;
    const def = ITEM_CATALOG[entry.itemId];
    if (!def) continue;
    if (def.waterContainer) {
      for (let k = 0; k < entry.qty; k++) {
        bottles.push({
          uid: `${id}_b${bottleCounter++}`,
          itemId: entry.itemId as WaterBottleInstance['itemId'],
          capacityLiters: def.waterContainer.capacityLiters,
          waterLiters: def.waterContainer.capacityLiters,
          waterQuality: 'clean',
          waterTempC: 10,
        });
      }
    } else {
      stacks[entry.itemId] = (stacks[entry.itemId] ?? 0) + entry.qty;
    }
  }

  return {
    id,
    label,
    emptyMassKg,
    capacityKg,
    stacks,
    bottles,
  };
}

export function computeContainerContentsMassKg(container: PropContainerState): number {
  let total = 0;
  for (const [id, qty] of Object.entries(container.stacks)) {
    if (!qty || qty <= 0) continue;
    const def = ITEM_CATALOG[id as ItemId];
    if (def) total += def.weightKg * qty;
  }
  for (let i = 0; i < container.bottles.length; i++) {
    total += getBottleWeightKg(container.bottles[i]);
  }
  return Math.round(total * 100) / 100;
}

export function computeContainerTotalMassKg(container: PropContainerState): number {
  return Math.round((container.emptyMassKg + computeContainerContentsMassKg(container)) * 100) / 100;
}

export function isContainerEmpty(container: PropContainerState): boolean {
  if (container.bottles.length > 0) return false;
  for (const qty of Object.values(container.stacks)) {
    if (qty && qty > 0) return false;
  }
  return true;
}

export function buildContainerSnapshot(
  container: PropContainerState,
  labelOverride?: string
): ContainerSnapshot {
  const contentsMassKg = computeContainerContentsMassKg(container);
  const stacks: Partial<Record<ItemId, number>> = {};
  for (const [id, qty] of Object.entries(container.stacks)) {
    if (qty && qty > 0) stacks[id as ItemId] = qty;
  }
  return {
    id: container.id,
    label: labelOverride ?? container.label,
    emptyMassKg: container.emptyMassKg,
    contentsMassKg,
    totalMassKg: Math.round((container.emptyMassKg + contentsMassKg) * 100) / 100,
    capacityKg: container.capacityKg,
    stacks,
    bottles: container.bottles.map((b) => ({ ...b })),
    isEmpty: isContainerEmpty(container),
  };
}

export function takeStackFromContainer(
  container: PropContainerState,
  inventory: InventoryState,
  itemId: ItemId,
  qty = 1
): boolean {
  const have = container.stacks[itemId] ?? 0;
  const take = Math.min(have, Math.max(0, Math.floor(qty)));
  if (take <= 0) return false;
  const next = have - take;
  if (next <= 0) delete container.stacks[itemId];
  else container.stacks[itemId] = next;
  addItemToInventory(inventory, itemId, take);
  return true;
}

export function storeStackInContainer(
  container: PropContainerState,
  inventory: InventoryState,
  itemId: ItemId,
  qty = 1
): boolean {
  const def = ITEM_CATALOG[itemId];
  if (!def || def.waterContainer) return false;
  const count = Math.max(0, Math.floor(qty));
  if (count <= 0 || (inventory.stacks[itemId] ?? 0) < count) return false;
  const addedWeight = def.weightKg * count;
  if (computeContainerContentsMassKg(container) + addedWeight > container.capacityKg + 1e-4) {
    return false;
  }
  if (!removeStackItem(inventory, itemId, count)) return false;
  container.stacks[itemId] = (container.stacks[itemId] ?? 0) + count;
  return true;
}

export function takeBottleFromContainer(
  container: PropContainerState,
  inventory: InventoryState,
  uid: string
): boolean {
  const idx = container.bottles.findIndex((b) => b.uid === uid);
  if (idx < 0) return false;
  const [bottle] = container.bottles.splice(idx, 1);
  inventory.bottles.push({
    ...bottle,
    uid: `b${inventory.nextBottleUid++}`,
  });
  return true;
}

export function storeBottleInContainer(
  container: PropContainerState,
  inventory: InventoryState,
  uid: string
): boolean {
  const idx = inventory.bottles.findIndex((b) => b.uid === uid);
  if (idx < 0) return false;
  const bottle = inventory.bottles[idx];
  const addedWeight = getBottleWeightKg(bottle);
  if (computeContainerContentsMassKg(container) + addedWeight > container.capacityKg + 1e-4) {
    return false;
  }
  inventory.bottles.splice(idx, 1);
  container.bottles.push({ ...bottle });
  return true;
}

export function lootAllFromContainer(
  container: PropContainerState,
  inventory: InventoryState
): Array<{ itemId: ItemId; qty: number }> {
  const taken: Array<{ itemId: ItemId; qty: number }> = [];
  for (const [id, qty] of Object.entries(container.stacks)) {
    if (!qty || qty <= 0) continue;
    const itemId = id as ItemId;
    if (takeStackFromContainer(container, inventory, itemId, qty)) {
      taken.push({ itemId, qty });
    }
  }
  while (container.bottles.length > 0) {
    const b = container.bottles[0];
    if (!takeBottleFromContainer(container, inventory, b.uid)) break;
    const existing = taken.find((entry) => entry.itemId === b.itemId);
    if (existing) existing.qty += 1;
    else taken.push({ itemId: b.itemId, qty: 1 });
  }
  return taken;
}

export function generateRandomCrateLoot(
  capacityKg = 24,
  rng: () => number = Math.random
): ContainerLootItem[] {
  const targetPicks = 3 + Math.floor(rng() * 4);
  const picked = new Map<ItemId, number>();
  let totalKg = 0;

  for (let i = 0; i < targetPicks; i++) {
    const itemId = RANDOM_CRATE_POOL[Math.floor(rng() * RANDOM_CRATE_POOL.length) % RANDOM_CRATE_POOL.length];
    const def = ITEM_CATALOG[itemId];
    if (!def) continue;
    const unitKg = def.waterContainer
      ? def.weightKg + def.waterContainer.capacityLiters
      : def.weightKg;
    const maxQty = def.waterContainer || def.fireStarter ? 1 : 2;
    const desiredQty = maxQty > 1 && rng() < 0.45 ? 2 : 1;
    for (let q = 0; q < desiredQty; q++) {
      if (totalKg + unitKg > capacityKg + 1e-4) break;
      totalKg += unitKg;
      picked.set(itemId, (picked.get(itemId) ?? 0) + 1);
    }
  }

  return Array.from(picked.entries()).map(([itemId, qty]) => ({ itemId, qty }));
}
