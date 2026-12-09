import type { ItemId } from '../../../game/itemCatalog';
import { t } from '../../../i18n/i18n';
import type { InteractiveEntry, WorldPropsContext } from '../../../world/architectureAndProps';
import type { RigidBodyContactImpact } from '../../../world/rigidBodyWorld';
import type { DynamicPropPhysicsHost } from './interactionControllerPropPhysics';

const MAX_SPILLED_CRATE_PICKUPS = 8;

export function spillBrokenCrateContents(
  propsCtx: WorldPropsContext,
  entry: InteractiveEntry,
  x: number,
  y: number,
  z: number
): void {
  const container = entry.container;
  if (!container) return;
  let spawned = 0;
  let idx = 0;

  const spawnScattered = (
    itemId: ItemId,
    bottle?: NonNullable<InteractiveEntry['container']>['bottles'][number]
  ) => {
    if (spawned >= MAX_SPILLED_CRATE_PICKUPS) return;
    const angle = idx * 2.39996 + entry.mesh.rotation.y;
    const r = 0.24 + (idx % 3) * 0.14;
    const ox = Math.cos(angle) * r;
    const oz = Math.sin(angle) * r;
    idx++;
    spawned++;
    propsCtx.spawnPickupItemAt(x + ox, z + oz, itemId, {
      yOverride: y + 0.16,
      vx: ox * 5.2,
      vy: 2.2 + (idx % 2) * 1.1,
      vz: oz * 5.2,
      resting: false,
      bottle,
    });
  };

  for (let b = 0; b < container.bottles.length && spawned < MAX_SPILLED_CRATE_PICKUPS; b++) {
    const bottle = container.bottles[b];
    spawnScattered(bottle.itemId, bottle);
  }
  for (const [id, qty] of Object.entries(container.stacks)) {
    if (!qty || qty <= 0) continue;
    const count = Math.min(qty, 3);
    for (let c = 0; c < count && spawned < MAX_SPILLED_CRATE_PICKUPS; c++) {
      spawnScattered(id as ItemId);
    }
  }
  container.stacks = {};
  container.bottles = [];
}

export function tryHandleBreakImpact(
  propsCtx: WorldPropsContext,
  host: DynamicPropPhysicsHost,
  ev: RigidBodyContactImpact,
  elapsed: number
): boolean {
  const { entry } = ev;
  if (!entry.breakable || entry.gathered || !entry.breakSpeedThreshold) return false;
  if (ev.impactSpeed < entry.breakSpeedThreshold) return false;
  if (!entry.onBreakImpact?.(ev.impactSpeed)) return false;

  if (entry.container) {
    spillBrokenCrateContents(propsCtx, entry, ev.x, ev.y, ev.z);
    propsCtx.shatterWoodAt(ev.x, ev.y + 0.1, ev.z, entry.mesh.rotation.y, 3);
    host.emitPhysicalOutcome({
      type: 'object.break',
      origin: 'environment',
      x: ev.x,
      y: ev.y,
      z: ev.z,
      intensity: Math.max(1.0, ev.intensity),
      fallbackStrength: 1.35,
      material: 'wood',
      breakable: true,
      broken: true,
      dedupeKey: `rb_break_${entry.name}_${Math.floor(elapsed * 5)}`,
    });
    host.deps.onToast(t('toast.crateSmashed'));
    return true;
  }

  host.emitPhysicalOutcome({
    type: 'object.break',
    origin: 'environment',
    x: ev.x,
    y: ev.y,
    z: ev.z,
    intensity: Math.max(0.9, ev.intensity),
    fallbackStrength: 1.1,
    material: 'glass',
    breakable: true,
    broken: true,
    dedupeKey: `rb_break_${entry.name}_${Math.floor(elapsed * 5)}`,
  });
  return true;
}
