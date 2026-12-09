import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContainerSnapshot,
  computeContainerTotalMassKg,
  createPropContainerState,
  generateRandomCrateLoot,
  isContainerEmpty,
  lootAllFromContainer,
  storeBottleInContainer,
  storeStackInContainer,
  takeBottleFromContainer,
  takeStackFromContainer,
} from './containerState';
import { createDefaultPackingSelection, createInventoryFromPacking } from './itemCatalog';
import {
  computeCarryHoldLerpAlpha,
  computeKickImpulseMagnitude,
  computeThrowExertionCost,
  computeThrowLaunchSpeed,
} from './throwPhysics';

test('container state updates mass on loot, store, and bottle transfers without losing bottle state', () => {
  const inv = createInventoryFromPacking(createDefaultPackingSelection());
  const crate = createPropContainerState('crate_0', 'Supply Box', 2.4, 15, [
    { itemId: 'rye_bread', qty: 2 },
    { itemId: 'smoked_sausage', qty: 1 },
  ]);

  const fullMass = computeContainerTotalMassKg(crate);
  assert.ok(fullMass > 2.4, 'filled crate must weigh more than empty mass');
  assert.equal(isContainerEmpty(crate), false);

  const taken = lootAllFromContainer(crate, inv);
  assert.equal(taken.length, 2);
  assert.equal(isContainerEmpty(crate), true);
  assert.equal(computeContainerTotalMassKg(crate), 2.4);

  const bottle = inv.bottles[0];
  bottle.waterLiters = 0.42;
  bottle.waterQuality = 'bog';
  bottle.waterTempC = 37;
  const bottleUid = bottle.uid;

  assert.equal(storeBottleInContainer(crate, inv, bottleUid), true);
  assert.equal(inv.bottles.some((b) => b.uid === bottleUid), false);
  const snap = buildContainerSnapshot(crate);
  assert.equal(snap.bottles.length, 1);
  assert.equal(snap.bottles[0].waterLiters, 0.42);
  assert.equal(snap.bottles[0].waterQuality, 'bog');
  assert.ok(snap.totalMassKg > 2.4);

  assert.equal(takeBottleFromContainer(crate, inv, snap.bottles[0].uid), true);
  const restored = inv.bottles.at(-1)!;
  assert.equal(restored.waterLiters, 0.42);
  assert.equal(restored.waterQuality, 'bog');
  assert.equal(restored.waterTempC, 37);

  assert.equal(storeStackInContainer(crate, inv, 'rye_bread', 1), true);
  assert.equal(takeStackFromContainer(crate, inv, 'rye_bread', 1), true);
  assert.equal(isContainerEmpty(crate), true);
});

test('container capacity rejects items that exceed capacityKg', () => {
  const inv = createInventoryFromPacking(createDefaultPackingSelection());
  inv.stacks.firewood = 20;
  const smallCrate = createPropContainerState('small', 'Small Crate', 1.8, 2.0);
  assert.equal(storeStackInContainer(smallCrate, inv, 'firewood', 2), true);
  assert.equal(storeStackInContainer(smallCrate, inv, 'firewood', 2), false);
});

test('biomechanical throw speed decreases with mass and fatigue while heavy objects resist hold lerp', () => {
  const stoneSpeed = computeThrowLaunchSpeed({
    massKg: 1.2,
    physicalTiredness: 0,
    energy: 100,
    isGentleDrop: false,
  });
  const emptyCrateSpeed = computeThrowLaunchSpeed({
    massKg: 1.8,
    physicalTiredness: 0,
    energy: 100,
    isGentleDrop: false,
  });
  const fullCrateSpeed = computeThrowLaunchSpeed({
    massKg: 12.0,
    physicalTiredness: 0,
    energy: 100,
    isGentleDrop: false,
  });
  const tiredSpeed = computeThrowLaunchSpeed({
    massKg: 1.8,
    physicalTiredness: 90,
    energy: 20,
    isGentleDrop: false,
  });

  assert.ok(stoneSpeed > emptyCrateSpeed);
  assert.ok(emptyCrateSpeed > fullCrateSpeed * 2);
  assert.ok(tiredSpeed < emptyCrateSpeed);
  assert.ok(computeThrowExertionCost(12, false) > computeThrowExertionCost(1.8, false));
  assert.ok(computeKickImpulseMagnitude(12) > computeKickImpulseMagnitude(1.0));
  assert.ok(computeCarryHoldLerpAlpha(1 / 60, 12) < computeCarryHoldLerpAlpha(1 / 60, 1.0));
});

test('generateRandomCrateLoot respects container capacity and returns valid entries', () => {
  let seed = 0.17;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const items = generateRandomCrateLoot(24, rng);
  assert.ok(items.length >= 1);
  const crate = createPropContainerState('rand_1', 'Random Crate', 1.8, 24, items);
  assert.ok(computeContainerTotalMassKg(crate) <= 24 + 1.8 + 1e-4);

  const tightItems = generateRandomCrateLoot(0.5, () => 0.1);
  const tightCrate = createPropContainerState('rand_2', 'Tight Crate', 1.8, 0.5, tightItems);
  assert.ok(computeContainerTotalMassKg(tightCrate) <= 0.5 + 1.8 + 1e-4);
});
