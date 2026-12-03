import {
  InventoryState,
  isWearingItem,
  ITEM_CATALOG,
  ItemId,
  WaterBottleInstance,
} from '../../game/itemCatalog';
import type { TranslationKey } from '../../i18n/i18n';

export type TranslationFunction = (
  key: TranslationKey,
  params?: Record<string, string | number>
) => string;

export type WheelSlot =
  | {
      key: string;
      kind: 'bottle';
      itemId: ItemId;
      bottle: WaterBottleInstance;
      badge: string;
      accent: 'water' | 'warn' | 'danger';
    }
  | {
      key: string;
      kind: 'food' | 'gear';
      label?: string;
      itemId: ItemId;
      qty: number;
      badge: string;
      accent: 'food' | 'gear' | 'worn' | 'danger' | 'warn';
    }
  | {
      key: string;
      kind: 'ballast';
      ballastKg: number;
      badge: string;
      accent: 'warn' | 'water';
    };

export const WHEEL_SIZE = 468;
export const WHEEL_CX = WHEEL_SIZE / 2;
export const WHEEL_CY = WHEEL_SIZE / 2;
export const WHEEL_HUB_RADIUS = 122;
export const WHEEL_RING_RADIUS = 180;
export const WHEEL_OUTER_WEDGE_RADIUS = 224;

export function getWheelNodeSize(slotCount: number): number {
  return slotCount > 12 ? 52 : slotCount > 9 ? 58 : 64;
}

export function getWheelStepAngle(slotCount: number): number {
  return slotCount > 0 ? (Math.PI * 2) / slotCount : Math.PI * 2;
}

export function getSlotAngle(index: number, stepAngle: number): number {
  return -Math.PI / 2 + index * stepAngle;
}

export function describeSectorPath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): string {
  const x1 = cx + Math.cos(startAngle) * outerR;
  const y1 = cy + Math.sin(startAngle) * outerR;
  const x2 = cx + Math.cos(endAngle) * outerR;
  const y2 = cy + Math.sin(endAngle) * outerR;
  const x3 = cx + Math.cos(endAngle) * innerR;
  const y3 = cy + Math.sin(endAngle) * innerR;
  const x4 = cx + Math.cos(startAngle) * innerR;
  const y4 = cy + Math.sin(startAngle) * innerR;
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function buildWheelSlots(inventory: InventoryState, t: TranslationFunction): WheelSlot[] {
  const list: WheelSlot[] = [];

  for (const b of inventory.bottles) {
    const empty = b.waterLiters <= 0.001;
    list.push({
      key: `bottle:${b.uid}`,
      kind: 'bottle',
      itemId: b.itemId,
      bottle: b,
      badge: empty ? '0L' : `${b.waterLiters.toFixed(1)}L`,
      accent: empty
        ? 'warn'
        : b.waterQuality === 'stale'
          ? 'danger'
          : b.waterQuality === 'bog'
            ? 'warn'
            : 'water',
    });
  }

  const foodEntries: Array<{ id: ItemId; qty: number }> = [];
  const gearEntries: Array<{ id: ItemId; qty: number }> = [];
  for (const [rawId, qty] of Object.entries(inventory.stacks)) {
    if (!qty || qty <= 0) continue;
    const id = rawId as ItemId;
    const def = ITEM_CATALOG[id];
    if (!def) continue;
    if (def.food) foodEntries.push({ id, qty });
    else gearEntries.push({ id, qty });
  }

  for (const { id, qty } of foodEntries) {
    const food = ITEM_CATALOG[id].food!;
    list.push({
      key: `stack:${id}`,
      kind: 'food',
      itemId: id,
      qty,
      badge: `×${qty}`,
      accent: food.poison ? 'danger' : 'food',
    });
  }

  for (const { id, qty } of gearEntries) {
    const def = ITEM_CATALOG[id];
    const worn = !!(def.clothing && isWearingItem(inventory, id));
    let badge = `×${qty}`;
    if (id === 'flashlight') badge = `${Math.round(inventory.flashlightBattery)}%`;
    else if (id === 'lighter') badge = `${inventory.lighterUses}`;
    else if (id === 'matches') badge = `${inventory.matchStrikes}`;
    else if (worn) badge = t('backpack.badgeWorn');
    list.push({
      key: `stack:${id}`,
      kind: 'gear',
      itemId: id,
      qty,
      badge,
      accent: worn ? 'worn' : 'gear',
    });
  }

  if (inventory.debugBallastKg && Math.abs(inventory.debugBallastKg) >= 0.01) {
    const kg = inventory.debugBallastKg;
    list.push({
      key: 'debug:ballast',
      kind: 'ballast',
      ballastKg: kg,
      badge: `${kg >= 0 ? '+' : ''}${kg.toFixed(1)}kg`,
      accent: kg < 0 ? 'water' : 'warn',
    });
  }

  return list;
}
