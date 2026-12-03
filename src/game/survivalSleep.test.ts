import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeInventoryWeightKg,
  computePackingWeightKg,
  computeSleepGearBonuses,
  createInventoryFromPacking,
  hasSleepingBag,
  hasTent,
  PackingSelection,
} from './itemCatalog';
import {
  createInitialSurvivalState,
  previewSleepOutcome,
  stepSleepSlice,
  stepSurvivalTick,
} from './survivalEngine';

describe('Sleep Recovery Caps & Sleep Preview Fidelity', () => {
  it('prevents sleep from refilling energy to 100% if stomach is empty, empties mid-sleep, or sleeping cold', () => {
    const inv = createInventoryFromPacking({});

    // Case 1: Well-fed, warm sheltered bed -> reaches ~100%
    const warmFed = createInitialSurvivalState();
    warmFed.energy = 25;
    warmFed.stomachFullness = 85;
    const warmOutcome = previewSleepOutcome(warmFed, inv, 8, 22, 'clear', 0.4, 'warm_house', 0);
    assert.ok(
      warmOutcome.projectedEnergy >= 96,
      `warm fed sleep should fill energy, got ${warmOutcome.projectedEnergy}`
    );

    // Case 2: Empty stomach -> capped well below 100%
    const hungry = createInitialSurvivalState();
    hungry.energy = 25;
    hungry.stomachFullness = 0;
    const hungryOutcome = previewSleepOutcome(hungry, inv, 8, 22, 'clear', 0.4, 'warm_house', 0);
    assert.ok(
      hungryOutcome.projectedEnergy <= 70,
      `hungry sleep must cap energy, got ${hungryOutcome.projectedEnergy}`
    );
    assert.equal(hungryOutcome.stomachEmptyDuringSleep, true);

    // Case 3: Empties mid-sleep -> capped below 100%
    const midEmpty = createInitialSurvivalState();
    midEmpty.energy = 25;
    midEmpty.stomachFullness = 14;
    const midOutcome = previewSleepOutcome(midEmpty, inv, 8, 22, 'clear', 0.4, 'warm_house', 0);
    assert.ok(
      midOutcome.projectedEnergy < 85,
      `mid-sleep hunger should cap energy, got ${midOutcome.projectedEnergy}`
    );
    assert.equal(midOutcome.stomachEmptyDuringSleep, true);

    // Case 4: Cold storm outdoors without fire -> capped well below 100%
    const cold = createInitialSurvivalState();
    cold.energy = 25;
    cold.stomachFullness = 90;
    cold.wetness = 75;
    const coldOutcome = previewSleepOutcome(cold, inv, 8, 1, 'storm', 3.0, 'outdoor', 0);
    assert.ok(
      coldOutcome.projectedEnergy <= 75,
      `cold sleep must cap energy, got ${coldOutcome.projectedEnergy}`
    );
    assert.equal(coldOutcome.coldDuringSleep, true);

    // Direct stepSleepSlice matches preview logic identically for equivalent inputs
    const invGear = createInventoryFromPacking({ rain_jacket: 1, tent: 1, sleeping_bag: 1 });
    const simPreviewBase = createInitialSurvivalState();
    simPreviewBase.energy = 32;
    simPreviewBase.stomachFullness = 65;
    simPreviewBase.hydration = 72;
    simPreviewBase.bodyTempC = 36.1;
    simPreviewBase.wetness = 35;
    const expectedPreview = previewSleepOutcome(
      simPreviewBase,
      invGear,
      4,
      22,
      'rain',
      1.8,
      'tent',
      0.3
    );
    const stepLive = {
      ...simPreviewBase,
      poisons: [...simPreviewBase.poisons],
      deathFactors: [...simPreviewBase.deathFactors],
    };
    const steps = Math.max(1, Math.round(4 * 2));
    const slice = 4 / steps;
    for (let i = 0; i < steps; i++) {
      stepSleepSlice(stepLive, slice, (22 + i * slice) % 24, 'rain', 1.8, 'tent', 0.3, 0, 8.5);
    }
    assert.equal(Math.round(stepLive.energy), expectedPreview.projectedEnergy);
    assert.equal(Math.round(stepLive.stomachFullness), expectedPreview.projectedFullness);
    assert.equal(Math.round(stepLive.hydration), expectedPreview.projectedHydration);
    assert.equal(Math.round(stepLive.bodyTempC * 10) / 10, expectedPreview.projectedBodyTempC);
  });
});

describe('Field Tent & Insulated Sleeping Bag', () => {
  it('tracks tent and sleeping bag pack weight and sleep gear bonuses accurately', () => {
    const emptyInv = createInventoryFromPacking({});
    assert.equal(hasTent(emptyInv), false);
    assert.equal(hasSleepingBag(emptyInv), false);
    assert.equal(computeSleepGearBonuses(emptyInv).warmthBonusC, 0);

    const campPack: PackingSelection = { tent: 1, sleeping_bag: 1 };
    const campWeight = computePackingWeightKg(campPack);
    assert.ok(Math.abs(campWeight - 3.0) < 0.001, `expected 3.00 kg, got ${campWeight}`);

    const campInv = createInventoryFromPacking(campPack);
    assert.equal(hasTent(campInv), true);
    assert.equal(hasSleepingBag(campInv), true);
    const bonuses = computeSleepGearBonuses(campInv);
    assert.equal(bonuses.warmthBonusC, 8.5);
    assert.equal(bonuses.hasSleepingBag, true);
    assert.ok(Math.abs(computeInventoryWeightKg(campInv) - 3.0) < 0.001);
  });

  it('wets clothes, warns, and caps energy when sleeping outdoors in rain, while a pitched tent stays dry and dries damp gear', () => {
    const plainInv = createInventoryFromPacking({});

    // Outdoor sleep in rain
    const outdoorState = createInitialSurvivalState();
    outdoorState.energy = 30;
    outdoorState.stomachFullness = 90;
    outdoorState.wetness = 10;
    const outdoorPreview = previewSleepOutcome(
      outdoorState,
      plainInv,
      6,
      23,
      'rain',
      1.6,
      'outdoor',
      0
    );
    assert.equal(outdoorPreview.exposedToRain, true);
    assert.ok(
      outdoorPreview.warnings.some((w) => w.toLowerCase().includes('rain')),
      'outdoor rain sleep must include a rain warning'
    );

    const outdoorLive = createInitialSurvivalState();
    outdoorLive.energy = 30;
    outdoorLive.stomachFullness = 90;
    outdoorLive.wetness = 10;
    for (let i = 0; i < 6; i++) {
      stepSleepSlice(outdoorLive, 1, (23 + i) % 24, 'rain', 1.6, 'outdoor', 0, 0);
    }
    assert.ok(
      outdoorLive.wetness > 75,
      `outdoor rain sleep should soak clothes, got wetness=${outdoorLive.wetness}`
    );

    // Pitched tent sleep in the exact same rainstorm
    const tentState = createInitialSurvivalState();
    tentState.energy = 30;
    tentState.stomachFullness = 90;
    tentState.wetness = 45;
    const tentPreview = previewSleepOutcome(
      tentState,
      plainInv,
      6,
      23,
      'rain',
      1.6,
      'tent',
      0
    );
    assert.equal(tentPreview.exposedToRain, false);
    assert.equal(
      tentPreview.warnings.some((w) => w.toLowerCase().includes('rain')),
      false,
      'pitched tent sleep in rain must NOT warn about rain exposure'
    );
    assert.ok(
      tentPreview.projectedEnergy > outdoorPreview.projectedEnergy + 15,
      `tent sleep (${tentPreview.projectedEnergy}) should recover far more energy than outdoor rain sleep (${outdoorPreview.projectedEnergy})`
    );

    const tentLive = createInitialSurvivalState();
    tentLive.energy = 30;
    tentLive.stomachFullness = 90;
    tentLive.wetness = 45;
    for (let i = 0; i < 6; i++) {
      stepSleepSlice(tentLive, 1, (23 + i) % 24, 'rain', 1.6, 'tent', 0, 0);
    }
    assert.ok(
      tentLive.wetness < 10,
      `pitched tent should keep rain out and dry damp clothes, got wetness=${tentLive.wetness}`
    );
  });

  it('adds insulated sleeping bag warmth inside a pitched tent for full warm recovery on a cold rainy night', () => {
    const noBagInv = createInventoryFromPacking({});
    const withBagInv = createInventoryFromPacking({ sleeping_bag: 1 });

    const baseState = createInitialSurvivalState();
    baseState.energy = 25;
    baseState.stomachFullness = 92;
    baseState.bodyTempC = 36.2;

    const bagOutcome = previewSleepOutcome(
      baseState,
      withBagInv,
      6,
      23,
      'rain',
      2.0,
      'tent',
      0
    );
    const noBagOutdoor = previewSleepOutcome(
      baseState,
      noBagInv,
      6,
      23,
      'rain',
      2.0,
      'outdoor',
      0
    );

    assert.equal(bagOutcome.hasSleepingBag, true);
    assert.equal(bagOutcome.sleepGearWarmthBonusC, 8.5);
    assert.equal(bagOutcome.exposedToRain, false);
    assert.equal(bagOutcome.coldDuringSleep, false);
    assert.equal(bagOutcome.warnings.length, 0);
    assert.ok(
      bagOutcome.projectedEnergy >= 96,
      `tent + sleeping bag in cold rain should give full rest, got ${bagOutcome.projectedEnergy}`
    );
    assert.ok(
      bagOutcome.projectedBodyTempC > noBagOutdoor.projectedBodyTempC + 0.5,
      `tent + sleeping bag (${bagOutcome.projectedBodyTempC}) must keep core body temperature significantly warmer than outdoor (${noBagOutdoor.projectedBodyTempC})`
    );
  });

  it('keeps the player dry, dries damp gear faster, and recovers physical tiredness faster while seated inside a pitched tent during rain', () => {
    const inv = createInventoryFromPacking({});

    const seated = createInitialSurvivalState();
    seated.wetness = 48;
    seated.physicalTiredness = 65;

    const standing = createInitialSurvivalState();
    standing.wetness = 48;
    standing.physicalTiredness = 65;

    for (let i = 0; i < 60; i++) {
      stepSurvivalTick(
        seated,
        inv,
        {
          locomotion: 'idle',
          weather: 'storm',
          windStrength: 2.8,
          hourOfDay: 15,
          shelter: 'tent',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
          seatedInTent: true,
        },
        1,
        0.04
      );
      stepSurvivalTick(
        standing,
        inv,
        {
          locomotion: 'idle',
          weather: 'storm',
          windStrength: 2.8,
          hourOfDay: 15,
          shelter: 'outdoor',
          nearLitCampfireFactor: 0,
          flashlightActive: false,
          seatedInTent: false,
        },
        1,
        0.04
      );
    }

    assert.ok(
      seated.wetness < 44,
      `seated in tent should dry damp clothes even during a storm, got ${seated.wetness}`
    );
    assert.ok(
      standing.wetness > 55,
      `standing outdoors in storm should soak clothes, got ${standing.wetness}`
    );
    assert.ok(
      seated.physicalTiredness < standing.physicalTiredness - 5,
      `sitting inside tent should rest muscles faster (seated=${seated.physicalTiredness.toFixed(1)}, standing=${standing.physicalTiredness.toFixed(1)})`
    );
  });
});
