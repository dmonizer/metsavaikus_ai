import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClothingBonuses,
  computeInventoryWeightKg,
  computePackingWeightKg,
  createDefaultPackingSelection,
  createInventoryFromPacking,
  getNavigationMode,
  hasRainJacket,
  isWearingRainJacket,
  PackingSelection,
  removeStackItem,
  toggleWearClothing,
} from './itemCatalog';
import { computeAmbientSoundscapeProfile } from '../world/soundEngine';
import {
  classifyHypothermia,
  computeFeelsLikeTempC,
  computePoisonVulnerability,
  computeWeightBurden,
  createInitialSurvivalState,
  createPoisonEffect,
  eatFoodItem,
  LocomotionState,
  stepSurvivalTick,
} from './survivalEngine';

describe('Item Catalog & Packing Weight', () => {
  it('calculates packing weight with multiples and dynamic water bottle mass', () => {
    const empty: PackingSelection = {};
    assert.equal(computePackingWeightKg(empty), 0);

    const packed: PackingSelection = {
      bottle_2l: 2,
      chocolate_bar: 3,
      compass: 1,
    };
    const kg = computePackingWeightKg(packed);
    assert.ok(kg > 4.5 && kg < 5.5, `expected ~4.94kg, got ${kg}`);

    const inv = createInventoryFromPacking(packed);
    assert.equal(inv.bottles.length, 2);
    assert.ok(Math.abs(computeInventoryWeightKg(inv) - kg) < 0.001);
  });

  it('derives all four diegetic navigation modes from compass and paper map presence', () => {
    assert.equal(getNavigationMode(createInventoryFromPacking({})), 'none');
    assert.equal(getNavigationMode(createInventoryFromPacking({ compass: 1 })), 'compass');
    assert.equal(getNavigationMode(createInventoryFromPacking({ paper_map: 1 })), 'map');
    assert.equal(
      getNavigationMode(createInventoryFromPacking({ compass: 1, paper_map: 1 })),
      'both'
    );
  });
});

describe('Thermoregulation, Rain/Storm Wetting, Windchill & Hypothermia', () => {
  it('wets faster in storm than rain, accounts for windchill, and drives hypothermia to lethal collapse', () => {
    const inv = createInventoryFromPacking(createDefaultPackingSelection());
    const rainState = createInitialSurvivalState();
    const stormState = createInitialSurvivalState();

    stepSurvivalTick(
      rainState,
      inv,
      {
        locomotion: 'walk',
        weather: 'rain',
        windStrength: 1.5,
        hourOfDay: 14,
        shelter: 'outdoor',
        nearLitCampfireFactor: 0,
        flashlightActive: false,
      },
      10,
      0.2
    );
    stepSurvivalTick(
      stormState,
      inv,
      {
        locomotion: 'walk',
        weather: 'storm',
        windStrength: 3.0,
        hourOfDay: 14,
        shelter: 'outdoor',
        nearLitCampfireFactor: 0,
        flashlightActive: false,
      },
      10,
      0.2
    );

    assert.ok(stormState.wetness > rainState.wetness, 'storm must wet clothes faster than rain');
    const calmFeels = computeFeelsLikeTempC(2, 'clear', 0.5, 0, 'outdoor', 0);
    const windyFeels = computeFeelsLikeTempC(2, 'storm', 3.4, 80, 'outdoor', 0);
    assert.ok(
      windyFeels.feelsLikeC < calmFeels.feelsLikeC - 4,
      'windchill + wetness should significantly lower feels-like temp'
    );

    // Sustained severe exposure in cold storm while soaked should reach hypothermia and lethal collapse
    const exposed = createInitialSurvivalState();
    exposed.wetness = 95;
    let collapsed = false;
    for (let i = 0; i < 300; i++) {
      const ev = stepSurvivalTick(
        exposed,
        inv,
        {
          locomotion: 'swim',
          weather: 'storm',
          windStrength: 3.4,
          hourOfDay: 2,
          shelter: 'outdoor',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        12,
        0.05
      );
      if (ev.died) {
        collapsed = true;
        break;
      }
    }
    assert.ok(exposed.bodyTempC < 34.0, 'core temperature should drop into hypothermia');
    assert.notEqual(classifyHypothermia(exposed.bodyTempC), 'normal');
    assert.equal(collapsed, true, 'severe hypothermia must be lethal');
  });
});

describe('Energy, Locomotion & Poison Vulnerability', () => {
  it('drains energy fastest in run/swim, more in swamp than walking, and scales with pack weight', () => {
    const lightInv = createInventoryFromPacking({});
    const heavyInv = createInventoryFromPacking({ bottle_2l: 4, raw_steak: 4 });

    const runStep = (loco: LocomotionState, inv = lightInv) => {
      const s = createInitialSurvivalState();
      const startEnergy = s.energy;
      stepSurvivalTick(
        s,
        inv,
        {
          locomotion: loco,
          weather: 'clear',
          windStrength: 0.5,
          hourOfDay: 12,
          shelter: 'outdoor',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        20,
        0.25
      );
      return startEnergy - s.energy;
    };

    const walkDrain = runStep('walk');
    const swampDrain = runStep('swamp');
    const runDrain = runStep('run');
    const swimDrain = runStep('swim');
    const heavyWalkDrain = runStep('walk', heavyInv);

    assert.ok(swampDrain > walkDrain, 'walking in swamp drains more energy than dry walking');
    assert.ok(runDrain > swampDrain, 'running drains more energy than swamp walking');
    assert.ok(
      Math.abs(swimDrain - runDrain) / runDrain < 0.25,
      'swimming drains roughly the same energy as running'
    );
    assert.ok(heavyWalkDrain > walkDrain, 'heavier backpack accelerates tiring');
  });

  it('amplifies mushroom poison when cold, hungry, or sleep-deprived and makes Valge kärbseseen lethal', () => {
    const healthy = createInitialSurvivalState();
    const stressed = createInitialSurvivalState();
    stressed.stomachFullness = 5;
    stressed.bodyTempC = 34.8;
    stressed.awakeHours = 28;
    stressed.hydration = 20;

    assert.ok(
      computePoisonVulnerability(stressed) > computePoisonVulnerability(healthy) * 1.8,
      'vulnerability multiplier should compound cold + hunger + sleep deprivation'
    );

    // Valge kärbseseen kills the player over time
    const inv = createInventoryFromPacking({});
    inv.stacks.mushroom_valgekarbseseen = 1;
    const victim = createInitialSurvivalState();
    victim.stomachFullness = 15;
    eatFoodItem(victim, inv, 'mushroom_valgekarbseseen');

    let died = false;
    for (let i = 0; i < 400; i++) {
      const ev = stepSurvivalTick(
        victim,
        inv,
        {
          locomotion: 'idle',
          weather: 'clear',
          windStrength: 0.4,
          hourOfDay: 14,
          shelter: 'warm_house',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        1,
        0.06
      );
      if (ev.died) {
        died = true;
        break;
      }
    }
    assert.equal(died, true, 'Valge kärbseseen should be able to kill the player');
  });
});

describe('Waterproof Rain Jacket (Wear & Take Off)', () => {
  it('only grants rain & warmth protection when actively worn, and clears worn state when removed or dropped', () => {
    const inv = createInventoryFromPacking({ rain_jacket: 1 });
    assert.equal(hasRainJacket(inv), true);
    assert.equal(isWearingRainJacket(inv), false);
    assert.equal(computeClothingBonuses(inv).rainResistance, 0);
    assert.equal(computeClothingBonuses(inv).warmthBonusC, 0);

    // Put on rain jacket
    const wearRes = toggleWearClothing(inv, 'rain_jacket');
    assert.equal(wearRes, true);
    assert.equal(isWearingRainJacket(inv), true);
    assert.ok(computeClothingBonuses(inv).rainResistance >= 0.85);
    assert.ok(computeClothingBonuses(inv).warmthBonusC >= 1.2);

    // Compare soaking in rain: worn jacket vs stowed in pack
    const wornState = createInitialSurvivalState();
    const stowedInv = createInventoryFromPacking({ rain_jacket: 1 });
    const stowedState = createInitialSurvivalState();

    for (let i = 0; i < 60; i++) {
      stepSurvivalTick(
        wornState,
        inv,
        {
          locomotion: 'walk',
          weather: 'rain',
          windStrength: 1.5,
          hourOfDay: 13,
          shelter: 'outdoor',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        1,
        0.04
      );
      stepSurvivalTick(
        stowedState,
        stowedInv,
        {
          locomotion: 'walk',
          weather: 'rain',
          windStrength: 1.5,
          hourOfDay: 13,
          shelter: 'outdoor',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
        },
        1,
        0.04
      );
    }

    assert.ok(
      wornState.wetness < stowedState.wetness * 0.25,
      `wearing rain jacket must block most rain soaking (worn=${wornState.wetness.toFixed(1)}, stowed=${stowedState.wetness.toFixed(1)})`
    );

    // Take off jacket -> bonuses drop back to 0
    const offRes = toggleWearClothing(inv, 'rain_jacket');
    assert.equal(offRes, false);
    assert.equal(isWearingRainJacket(inv), false);
    assert.equal(computeClothingBonuses(inv).rainResistance, 0);

    // Wearing then dropping jacket clears worn state cleanly
    toggleWearClothing(inv, 'rain_jacket');
    assert.equal(isWearingRainJacket(inv), true);
    removeStackItem(inv, 'rain_jacket', 1);
    assert.equal(hasRainJacket(inv), false);
    assert.equal(isWearingRainJacket(inv), false);
    assert.equal(computeClothingBonuses(inv).rainResistance, 0);
  });
});

describe('Dynamic 3D Ambient Soundscape Ecology', () => {
  it('triggers forest birds at dawn/day, crickets at dusk/night, and buzzing insects in swamp/mist, while muting insects inside a tent', () => {
    const forestDawn = computeAmbientSoundscapeProfile('forest', 'clear', 6.5, 'outdoor');
    const forestNight = computeAmbientSoundscapeProfile('forest', 'clear', 23.0, 'outdoor');
    const forestStorm = computeAmbientSoundscapeProfile('forest', 'storm', 10.0, 'outdoor');
    const villageNight = computeAmbientSoundscapeProfile('village', 'clear', 22.5, 'outdoor');
    const swampMist = computeAmbientSoundscapeProfile('swamp', 'mist', 17.5, 'outdoor');
    const swampTent = computeAmbientSoundscapeProfile('swamp', 'mist', 17.5, 'tent');

    assert.ok(
      forestDawn.birdRatePerMin > 8 && forestDawn.birdRatePerMin > forestNight.birdRatePerMin * 5,
      `birds should sing strongly at dawn in forest (dawn=${forestDawn.birdRatePerMin}, night=${forestNight.birdRatePerMin})`
    );
    assert.equal(forestStorm.birdRatePerMin, 0, 'birds should take cover during thunderstorms');
    assert.ok(
      villageNight.cricketRatePerMin > 10 && villageNight.cricketRatePerMin > forestDawn.cricketRatePerMin * 3,
      `crickets should chirp actively at night (night=${villageNight.cricketRatePerMin}, dawn=${forestDawn.cricketRatePerMin})`
    );
    assert.ok(
      swampMist.insectRatePerMin > 10 && swampMist.insectRatePerMin > forestDawn.insectRatePerMin,
      `buzzing insects should peak in misty peat bog (swamp=${swampMist.insectRatePerMin})`
    );
    assert.equal(
      swampTent.insectRatePerMin,
      0,
      'zipped tent shelter should keep buzzing insects outside'
    );
    assert.ok(
      swampTent.birdGain < swampMist.birdGain,
      'tent canvas should gently muffle outdoor bird calls'
    );
  });
});

describe('Debug Survival Overrides & Ballast Thresholds', () => {
  it('prevents collapse under lethal conditions when godMode is enabled', () => {
    const inv = createInventoryFromPacking({});
    const state = createInitialSurvivalState(100);
    state.health = 0;
    state.bodyTempC = 28.0;
    state.hydration = 0;
    state.stomachFullness = 0;
    state.nausea = 95;
    state.poisons.push(createPoisonEffect('destroying_angel', 1.0));

    const ev = stepSurvivalTick(
      state,
      inv,
      {
        locomotion: 'swim',
        weather: 'storm',
        windStrength: 1.5,
        hourOfDay: 3,
        shelter: 'outdoor',
        nearLitCampfireFactor: 0,
        flashlightActive: false,
        godMode: true,
      },
      1.0,
      0.5
    );

    assert.equal(ev.died, false, 'godMode must prevent death/collapse even when health is 0');
    assert.equal(classifyHypothermia(state.bodyTempC), 'severe');
  });

  it('includes positive and negative debugBallastKg clamped at zero and honors custom weightThresholds', () => {
    const inv = createInventoryFromPacking({ chocolate_bar: 2, compass: 1 });
    const baseWeight = computeInventoryWeightKg(inv);
    assert.ok(baseWeight > 0);

    inv.debugBallastKg = 10;
    assert.ok(Math.abs(computeInventoryWeightKg(inv) - (baseWeight + 10)) < 0.001);

    // Negative ballast reduces total pack weight and clamps cleanly at 0 kg
    inv.debugBallastKg = -999;
    assert.equal(computeInventoryWeightKg(inv), 0);

    // Custom thresholds shift load tiers dynamically
    const lightWithHighCap = computeWeightBurden(18, 0, {
      moderateKg: 20,
      heavyKg: 25,
      overburdenedKg: 30,
    });
    assert.equal(lightWithHighCap.loadTier, 'light');

    const overburdenedWithLowCap = computeWeightBurden(6.5, 0, {
      moderateKg: 2,
      heavyKg: 4,
      overburdenedKg: 6,
    });
    assert.equal(overburdenedWithLowCap.loadTier, 'overburdened');
    assert.ok(overburdenedWithLowCap.moveSpeedMultiplier < 1.0);
  });
});
