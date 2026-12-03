import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeInventoryWeightKg,
  createInventoryFromPacking,
  getBottleWeightKg,
} from './itemCatalog';
import {
  boilBottleAtCampfire,
  computeWeightBurden,
  cookCampfireRecipe,
  createInitialSurvivalState,
  DiscoveryTracker,
  drinkFromBottle,
  eatFoodItem,
  loadFlashlightBattery,
  refillBottlesFromSource,
  refreshInventoryBurden,
  stepSurvivalTick,
  tryIgniteCampfire,
} from './survivalEngine';

describe('Hydration, Dynamic Bottle Weight & Water Quality', () => {
  it('fills only the bottle with the least water on each action', () => {
    const inventory = createInventoryFromPacking({ bottle_05l: 1, bottle_2l: 1 });
    const [small, large] = inventory.bottles;
    small.waterLiters = 0.3;
    large.waterLiters = 0.4;
    const result = refillBottlesFromSource(inventory, 'bog_lake');
    assert.equal(result.refilledCount, 1);
    assert.deepEqual(inventory.bottles.map((b) => [b.waterLiters, b.waterQuality]), [[0.5, 'bog'], [0.4, 'clean']]);
    assert.equal(refillBottlesFromSource(inventory, 'stale_well').refilledCount, 1);
    assert.equal(large.waterLiters, 2);
    assert.equal(large.waterQuality, 'stale');
  });

  it('chooses among tied bottles and preserves clean-well replacement of unsafe water', () => {
    const inventory = createInventoryFromPacking({ bottle_1l: 2 });
    const [first, second] = inventory.bottles;
    first.waterLiters = second.waterLiters = 0.2;
    const result = refillBottlesFromSource(inventory, 'stale_well', () => 0.75);
    assert.equal(result.refilledCount && result.bottle.uid, second.uid);
    assert.equal(first.waterLiters, 0.2);
    assert.equal(refillBottlesFromSource(inventory, 'clean_well').refilledCount, 1);
    assert.equal(second.waterQuality, 'stale');
    assert.equal(refillBottlesFromSource(inventory, 'clean_well').refilledCount, 1);
    assert.equal(second.waterQuality, 'clean');
    assert.equal(refillBottlesFromSource(inventory, 'clean_well').refilledCount, 0);
  });

  it('turns one rye bread into an edible toast that warms the player', () => {
    const inventory = createInventoryFromPacking({ rye_bread: 2 });
    assert.equal(cookCampfireRecipe(inventory, 'toasted_rye_bread').ok, true);
    assert.equal(inventory.stacks.rye_bread, 1);
    assert.equal(inventory.stacks.toasted_rye_bread, 1);

    const state = createInitialSurvivalState();
    const before = state.bodyTempC;
    assert.equal(eatFoodItem(state, inventory, 'toasted_rye_bread').ok, true);
    assert.ok(state.bodyTempC > before);
    assert.equal(inventory.stacks.toasted_rye_bread ?? 0, 0);
  });

  it('makes full bottles heavier than empty ones, lightens on drinking, and blocks drinking empty bottles', () => {
    const inv = createInventoryFromPacking({ bottle_1l: 1 });
    const state = createInitialSurvivalState();
    state.hydration = 50;
    const bottle = inv.bottles[0];
    const fullWeight = getBottleWeightKg(bottle);
    assert.ok(fullWeight > 1.05, `full 1L bottle should weigh > 1.05 kg, got ${fullWeight}`);

    // Drink 4 sips of 0.25L to empty the 1.0L bottle
    for (let i = 0; i < 4; i++) {
      const res = drinkFromBottle(state, inv, bottle.uid);
      assert.equal(res.ok, true);
    }
    assert.equal(bottle.waterLiters, 0);
    const emptyWeight = getBottleWeightKg(bottle);
    assert.ok(emptyWeight < 0.25, 'empty 1L bottle should weigh < 0.25 kg');
    assert.ok(fullWeight - emptyWeight >= 0.99);

    // Empty bottle cannot be drunk from
    const emptyAttempt = drinkFromBottle(state, inv, bottle.uid);
    assert.equal(emptyAttempt.ok, false);
  });

  it('adds water stomach heaviness when drinking rapidly and drops body temp with cold water', () => {
    const inv = createInventoryFromPacking({ bottle_2l: 1 });
    const state = createInitialSurvivalState();
    const bottle = inv.bottles[0];
    bottle.waterTempC = 5; // cold spring water
    const startTemp = state.bodyTempC;
    const startBurden = computeWeightBurden(computeInventoryWeightKg(inv), 0);

    for (let i = 0; i < 5; i++) {
      drinkFromBottle(state, inv, bottle.uid);
    }

    assert.ok(state.waterStomachLoadL > 1.0, 'rapid drinking should fill water stomach load');
    assert.ok(state.bodyTempC < startTemp - 0.2, 'cold water should lower core body temperature');

    const heavyBurden = computeWeightBurden(computeInventoryWeightKg(inv), state.waterStomachLoadL);
    assert.ok(heavyBurden.tiringMultiplier > startBurden.tiringMultiplier);
    assert.ok(heavyBurden.energyLoadMultiplier > startBurden.energyLoadMultiplier);

    // Compare energy drain with water-slosh stomach vs dry stomach at same pack weight
    const dryState = createInitialSurvivalState();
    const heavyState = createInitialSurvivalState();
    heavyState.waterStomachLoadL = 1.5;

    stepSurvivalTick(
      dryState,
      inv,
      {
        locomotion: 'run',
        weather: 'clear',
        windStrength: 0.5,
        hourOfDay: 12,
        shelter: 'outdoor',
        nearLitCampfireFactor: 0,
        flashlightActive: false,
      },
      12,
      0.4
    );
    stepSurvivalTick(
      heavyState,
      inv,
      {
        locomotion: 'run',
        weather: 'clear',
        windStrength: 0.5,
        hourOfDay: 12,
        shelter: 'outdoor',
        nearLitCampfireFactor: 0,
        flashlightActive: false,
      },
      12,
      0.4
    );
    assert.ok(
      heavyState.energy < dryState.energy,
      'drinking a lot should drain energy faster while moving'
    );
  });

  it('refills decrepit wells with stale water that causes vomiting/illness similar to Punane kärbseseen, and campfire boiling purifies it', () => {
    const inv = createInventoryFromPacking({ bottle_1l: 1 });
    inv.bottles[0].waterLiters = 0;

    const refill = refillBottlesFromSource(inv, 'stale_well');
    assert.equal(refill.refilledCount, 1);
    assert.equal(inv.bottles[0].waterQuality, 'stale');

    // Drinking unboiled stale water poisons the player
    const sickState = createInitialSurvivalState();
    sickState.hydration = 60;
    drinkFromBottle(sickState, inv, inv.bottles[0].uid);
    assert.ok(
      sickState.poisons.some((p) => p.kind === 'stale_water'),
      'stale well water must apply stale_water poison'
    );

    // Advance time and verify vomiting & health damage occur
    let vomited = false;
    for (let i = 0; i < 40; i++) {
      const ev = stepSurvivalTick(
        sickState,
        inv,
        {
          locomotion: 'idle',
          weather: 'clear',
          windStrength: 0.5,
          hourOfDay: 12,
          shelter: 'warm_house',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        1,
        0.05
      );
      if (ev.vomited) vomited = true;
    }
    assert.equal(vomited, true, 'stale well water should induce vomiting');
    assert.ok(sickState.health < 95, 'stale well water should reduce health');

    // Boiling the same bottle at a lit campfire purifies it to safe warm water
    const boiled = boilBottleAtCampfire(inv, inv.bottles[0].uid);
    assert.equal(boiled.ok, true);
    assert.equal(inv.bottles[0].waterQuality, 'clean');
    assert.ok(inv.bottles[0].waterTempC >= 40);

    const healthyState = createInitialSurvivalState();
    healthyState.bodyTempC = 36.2;
    drinkFromBottle(healthyState, inv, inv.bottles[0].uid);
    assert.equal(healthyState.poisons.length, 0);
    assert.ok(healthyState.bodyTempC > 36.2, 'warm boiled water should gently warm core temp');
  });
});

describe('Consumption, Cooking & Campfire Provisioning', () => {
  it('gives seared steak long fullness longevity, chocolate quick short fullness, and raw mushroom small fullness', () => {
    const inv = createInventoryFromPacking({
      raw_steak: 1,
      chocolate_bar: 1,
    });
    inv.stacks.mushroom_kukeseen = 1;

    // Cook steak first
    const cooked = cookCampfireRecipe(inv, 'seared_steak');
    assert.equal(cooked.ok, true);

    const steakState = createInitialSurvivalState();
    steakState.stomachFullness = 20;
    eatFoodItem(steakState, inv, 'seared_steak');

    const chocState = createInitialSurvivalState();
    chocState.stomachFullness = 20;
    eatFoodItem(chocState, inv, 'chocolate_bar');

    const mushState = createInitialSurvivalState();
    mushState.stomachFullness = 20;
    eatFoodItem(mushState, inv, 'mushroom_kukeseen');

    assert.ok(
      steakState.stomachFullness > mushState.stomachFullness + 30,
      'steak should fill stomach much more than a single mushroom'
    );

    // Step 1.5 game hours and check fullness decay: chocolate burns noticeably faster than steak
    const steakBefore = steakState.stomachFullness;
    const chocBefore = chocState.stomachFullness;
    const emptyInv = createInventoryFromPacking({});
    for (let i = 0; i < 30; i++) {
      stepSurvivalTick(
        steakState,
        emptyInv,
        {
          locomotion: 'walk',
          weather: 'clear',
          windStrength: 0.5,
          hourOfDay: 12,
          shelter: 'outdoor',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        1,
        0.05
      );
      stepSurvivalTick(
        chocState,
        emptyInv,
        {
          locomotion: 'walk',
          weather: 'clear',
          windStrength: 0.5,
          hourOfDay: 12,
          shelter: 'outdoor',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        1,
        0.05
      );
    }
    const steakDrop = steakBefore - steakState.stomachFullness;
    const chocDrop = chocBefore - chocState.stomachFullness;
    assert.ok(
      chocDrop > steakDrop * 1.6,
      `chocolate should fade faster than steak (chocDrop=${chocDrop.toFixed(1)}, steakDrop=${steakDrop.toFixed(1)})`
    );
  });

  it('supports flashlight battery reloading, campfire ignition, and discovery tracking', () => {
    const inv = createInventoryFromPacking({
      flashlight: 1,
      extra_battery: 1,
      lighter: 1,
    });
    inv.flashlightBattery = 15;
    const reload = loadFlashlightBattery(inv);
    assert.equal(reload.ok, true);
    assert.equal(inv.flashlightBattery, 100);
    assert.equal(inv.stacks.extra_battery ?? 0, 0);

    const ign = tryIgniteCampfire(inv, 'clear', 0.6, 0.2);
    assert.equal(ign.ok, true);
    assert.equal(ign.used, 'lighter');

    const tracker = new DiscoveryTracker();
    assert.equal(tracker.getDiscoveredPercent(), 0);
    tracker.markAroundWorldPos(0, 0);
    assert.ok(tracker.getDiscoveredPercent() > 0);
  });

  it('increases backpack weight and tiring load when gathering firewood, then lightens when stacking a campfire to light and cook', () => {
    const inv = createInventoryFromPacking({
      bottle_1l: 1,
      raw_steak: 1,
      lighter: 1,
    });
    const baseKg = computeInventoryWeightKg(inv);
    const baseBurden = computeWeightBurden(baseKg, 0);

    // Gather 4 pieces of split firewood (4 * 0.75 kg = +3.00 kg)
    inv.stacks.firewood = (inv.stacks.firewood ?? 0) + 4;
    const loadedKg = computeInventoryWeightKg(inv);
    const loadedBurden = computeWeightBurden(loadedKg, 0);
    assert.ok(Math.abs(loadedKg - (baseKg + 3.0)) < 0.001, '4 wood pieces should add 3.0 kg');
    assert.ok(
      loadedBurden.tiringMultiplier > baseBurden.tiringMultiplier,
      'carrying gathered wood should increase tiring speed'
    );

    // Place campfire (consumes 3 wood pieces = -2.25 kg)
    inv.stacks.firewood -= 3;
    const afterPlaceKg = computeInventoryWeightKg(inv);
    assert.ok(Math.abs(afterPlaceKg - (baseKg + 0.75)) < 0.001);

    // Light the placed campfire with lighter and sear raw steak
    const lit = tryIgniteCampfire(inv, 'clear', 0, 0.1);
    assert.equal(lit.ok, true);
    assert.equal(lit.used, 'lighter');
    const cooked = cookCampfireRecipe(inv, 'seared_steak');
    assert.equal(cooked.ok, true);
    assert.equal(inv.stacks.seared_steak, 1);
    assert.equal(inv.stacks.raw_steak ?? 0, 0);
  });
});

describe('Inventory burden refresh', () => {
  it('refreshes all derived fields immediately after consuming a spare battery', () => {
    const inventory = createInventoryFromPacking({ flashlight: 1, extra_battery: 1 });
    inventory.flashlightBattery = 20;
    const state = createInitialSurvivalState();
    state.waterStomachLoadL = 0.8;
    const thresholds = { moderateKg: 0.5, heavyKg: 1.4, overburdenedKg: 1.8 };
    refreshInventoryBurden(state, inventory, thresholds);
    const before = state.backpackWeightKg;
    assert.equal(loadFlashlightBattery(inventory).ok, true);

    refreshInventoryBurden(state, inventory, thresholds);
    assert.ok(state.backpackWeightKg < before);
    assert.equal(state.backpackWeightKg, computeInventoryWeightKg(inventory));
    const burden = computeWeightBurden(state.backpackWeightKg, state.waterStomachLoadL, thresholds);
    assert.equal(state.totalEffectiveWeightKg, burden.effectiveWeightKg);
    assert.equal(state.loadTier, burden.loadTier);
    assert.equal(state.tiringMultiplier, burden.tiringMultiplier);
    assert.equal(state.stomachDrainMultiplier, burden.stomachDrainMultiplier);
    assert.equal(state.energyLoadMultiplier, burden.energyLoadMultiplier);
  });

  it('accounts for a final lighter charge consumed by an unsuccessful ignition', () => {
    const inventory = createInventoryFromPacking({ lighter: 1 });
    inventory.lighterUses = 1;
    const state = createInitialSurvivalState(computeInventoryWeightKg(inventory));
    const result = tryIgniteCampfire(inventory, 'storm', 80, 1);
    assert.equal(result.ok, false);
    assert.equal(result.used, 'lighter');
    refreshInventoryBurden(state, inventory);
    assert.equal(inventory.lighterUses, 0);
    assert.equal(state.backpackWeightKg, 0);
    assert.equal(state.totalEffectiveWeightKg, 0);
    assert.equal(state.loadTier, 'light');

    const withoutFuel = tryIgniteCampfire(inventory, 'storm', 80, 1);
    assert.equal(withoutFuel.ok, false);
    assert.equal(withoutFuel.used, null);
    assert.equal(computeInventoryWeightKg(inventory), 0);
  });

  it('keeps bottle water and the stomach load distinct after drinking and refilling', () => {
    const inventory = createInventoryFromPacking({ bottle_1l: 1 });
    const bottle = inventory.bottles[0];
    const state = createInitialSurvivalState(computeInventoryWeightKg(inventory));
    const fullPackWeight = state.backpackWeightKg;

    assert.equal(drinkFromBottle(state, inventory, bottle.uid).ok, true);
    refreshInventoryBurden(state, inventory);
    assert.ok(state.backpackWeightKg < fullPackWeight);
    assert.ok(state.totalEffectiveWeightKg > state.backpackWeightKg);
    assert.ok(state.waterStomachLoadL > 0);

    assert.equal(refillBottlesFromSource(inventory, 'clean_well').refilledCount, 1);
    refreshInventoryBurden(state, inventory);
    assert.equal(state.backpackWeightKg, fullPackWeight);
    assert.ok(state.totalEffectiveWeightKg > fullPackWeight);
    assert.equal(refillBottlesFromSource(inventory, 'clean_well').refilledCount, 0);
  });
});
