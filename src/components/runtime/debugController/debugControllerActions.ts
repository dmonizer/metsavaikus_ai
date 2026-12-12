import * as THREE from 'three';
import type {
  DebugActions,
  DebugEventEntry,
  DebugEventSource,
  DebugTargetHit,
  SpawnCatalogEntry,
  WaterDebugMode,
} from '../../../game/debugTypes';
import { generateRandomCrateLoot } from '../../../game/containerState';
import {
  addItemToInventory,
  hasFlashlight,
  ITEM_CATALOG,
  type ItemId,
  removeStackItem,
} from '../../../game/itemCatalog';
import type { PerfCapture } from '../../../game/perfCapture';
import {
  classifyHypothermia,
  createPoisonEffect,
  formatGameHour,
  type WeightTierThresholds,
} from '../../../game/survivalEngine';
import type { DynamicFloraKind } from '../../../world/foliageFactory';
import { WORLD_HALF } from '../../../world/terrainMath';
import type { WeatherId } from '../../../world/weatherAndSky';
import type { DebugControllerDeps } from './debugControllerTypes';

export interface DebugActionsHost {
  readonly deps: DebugControllerDeps;
  readonly spawnCatalog: SpawnCatalogEntry[];
  readonly perfCapture: PerfCapture;
  readonly debugEvents: DebugEventEntry[];
  readonly completedCapture: string;
  debugSimPaused: boolean;
  godMode: boolean;
  noClip: boolean;
  moveSpeedMult: number;
  clockSpeedMult: number;
  debugOverlayEnabled: boolean;
  pickTargetActive: boolean;
  autoSpawnOnPick: boolean;
  selectedSpawnId: string;
  weatherOverride: WeatherId | null;
  windOverride: number | null;
  weightThresholds: WeightTierThresholds;
  centerHit: DebugTargetHit | null;
  readonly pickedHit: DebugTargetHit | null;
  perfReflectionsEnabled: boolean;
  waterDebugMode: WaterDebugMode;
  pushDebugEvent(
    source: DebugEventSource,
    type: string,
    summary: string,
    payload?: Record<string, unknown>
  ): void;
  inspectAtNdc(ndcX: number, ndcY: number, source: 'center' | 'cursor'): DebugTargetHit | null;
  teleportPlayer(x: number, z: number, label?: string): void;
  finishInteractiveCapture(): void;
}

export function buildDebugActions(host: DebugActionsHost): DebugActions {
  return {
    setSimPaused: (paused: boolean) => {
      host.debugSimPaused = paused;
      if (paused) {
        host.deps.soundscape.engine.stopMovementLoops(false);
      }
      host.pushDebugEvent('debug', 'debug.sim_pause', paused ? 'Simulation paused' : 'Simulation resumed');
    },
    setGodMode: (enabled: boolean) => {
      host.godMode = enabled;
      if (enabled) {
        const survival = host.deps.getSurvival();
        survival.deathCause = null;
        survival.deathFactors = [];
      }
      host.pushDebugEvent('debug', 'debug.god_mode', `God Mode ${enabled ? 'ENABLED' : 'disabled'}`);
    },
    setNoClip: (enabled: boolean) => {
      host.noClip = enabled;
      if (!enabled) {
        const { player } = host.deps;
        const sy = player.getSurfaceHeightAt(player.pos.x, player.pos.z);
        if (player.pos.y < sy) player.pos.y = sy;
        player.vel.set(0, 0, 0);
      }
      host.pushDebugEvent('debug', 'debug.noclip', `No-Clip ${enabled ? 'ENABLED' : 'disabled'}`);
    },
    setMoveSpeedMultiplier: (mult: number) => {
      host.moveSpeedMult = THREE.MathUtils.clamp(mult, 0.25, 6);
    },
    setOverlayEnabled: (enabled: boolean) => {
      host.debugOverlayEnabled = enabled;
      if (enabled && !host.centerHit) {
        host.centerHit = host.inspectAtNdc(0, 0, 'center');
      }
    },
    setPickTargetActive: (active: boolean) => {
      host.pickTargetActive = active;
      if (active && document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    },
    setAutoSpawnOnPick: (enabled: boolean) => {
      host.autoSpawnOnPick = enabled;
    },
    setSelectedSpawnId: (spawnId: string) => {
      host.selectedSpawnId = spawnId;
    },
    setClockSpeedMultiplier: (mult: number) => {
      host.clockSpeedMult = THREE.MathUtils.clamp(mult, 0, 300);
      host.pushDebugEvent('debug', 'debug.clock_speed', `Clock speed ${host.clockSpeedMult}x`);
    },
    setTimeOfDayHour: (hour: number) => {
      host.deps.weatherSky.setTimeOfDay(hour);
      const curH = host.deps.weatherSky.timeOfDay;
      const simClockMs = ((host.deps.getSimDay() - 1) * 24 + curH) * 3_600_000;
      host.deps.setSimClockAndPrevHour(simClockMs, curH);
      host.pushDebugEvent('game', 'debug.time_set', `Time jumped to ${formatGameHour(curH)}`);
      host.deps.onPushSurvivalSnapshot();
    },
    setWeatherOverride: (w: WeatherId | null) => {
      host.weatherOverride = w;
      if (w !== null) {
        host.deps.weatherSky.setWeather(w, true);
        host.deps.onSetObservedWeather(w);
      }
      host.pushDebugEvent('game', 'debug.weather', `Weather override: ${w ?? 'Auto'}`);
      host.deps.onPushSurvivalSnapshot();
    },
    setWindOverride: (w: number | null) => {
      host.windOverride = w !== null ? THREE.MathUtils.clamp(w, 0, 2) : null;
      host.deps.weatherSky.windOverride = host.windOverride;
      host.pushDebugEvent(
        'game',
        'debug.wind',
        `Wind override: ${host.windOverride !== null ? host.windOverride.toFixed(2) : 'Auto'}`
      );
    },
    setVitalsPatch: (patch) => {
      const survival = host.deps.getSurvival();
      const inventory = host.deps.getInventory();
      if (patch.health !== undefined) survival.health = THREE.MathUtils.clamp(patch.health, 0, 100);
      if (patch.energy !== undefined) survival.energy = THREE.MathUtils.clamp(patch.energy, 0, 100);
      if (patch.hydration !== undefined) survival.hydration = THREE.MathUtils.clamp(patch.hydration, 0, 100);
      if (patch.stomachFullness !== undefined) {
        survival.stomachFullness = THREE.MathUtils.clamp(patch.stomachFullness, 0, 100);
      }
      if (patch.physicalTiredness !== undefined) {
        survival.physicalTiredness = THREE.MathUtils.clamp(patch.physicalTiredness, 0, 100);
      }
      if (patch.bodyTempC !== undefined) {
        survival.bodyTempC = THREE.MathUtils.clamp(patch.bodyTempC, 30, 38.5);
        survival.hypothermiaStage = classifyHypothermia(survival.bodyTempC);
      }
      if (patch.wetness !== undefined) survival.wetness = THREE.MathUtils.clamp(patch.wetness, 0, 100);
      if (patch.nausea !== undefined) survival.nausea = THREE.MathUtils.clamp(patch.nausea, 0, 100);
      if (patch.awakeHours !== undefined) survival.awakeHours = THREE.MathUtils.clamp(patch.awakeHours, 0, 48);
      if (patch.digestionBurnRate !== undefined) {
        survival.digestionBurnRate = THREE.MathUtils.clamp(patch.digestionBurnRate, 0.3, 3.0);
      }
      if (patch.waterStomachLoadL !== undefined) {
        survival.waterStomachLoadL = THREE.MathUtils.clamp(patch.waterStomachLoadL, 0, 2.5);
      }
      if (patch.flashlightBattery !== undefined) {
        inventory.flashlightBattery = THREE.MathUtils.clamp(patch.flashlightBattery, 0, 100);
      }
      host.deps.onFinishInventoryChange();
    },
    applyStatePreset: (preset) => {
      const survival = host.deps.getSurvival();
      switch (preset) {
        case 'soaked':
          survival.wetness = 95;
          break;
        case 'hypothermic':
          survival.bodyTempC = 33.5;
          survival.wetness = Math.max(survival.wetness, 65);
          survival.hypothermiaStage = classifyHypothermia(33.5);
          break;
        case 'exhausted':
          survival.energy = 8;
          survival.physicalTiredness = 92;
          survival.awakeHours = 26;
          break;
        case 'starving':
          survival.stomachFullness = 0;
          break;
        case 'dehydrated':
          survival.hydration = 0;
          break;
        case 'poisoned':
          survival.poisons.push(createPoisonEffect('fly_agaric', 1.0));
          survival.nausea = Math.max(survival.nausea, 48);
          break;
        case 'cleanse':
          survival.health = 100;
          survival.energy = 100;
          survival.hydration = 100;
          survival.stomachFullness = 100;
          survival.physicalTiredness = 0;
          survival.bodyTempC = 37.0;
          survival.hypothermiaStage = 'normal';
          survival.wetness = 0;
          survival.nausea = 0;
          survival.awakeHours = 4;
          survival.waterStomachLoadL = 0;
          survival.poisons = [];
          survival.deathCause = null;
          survival.deathFactors = [];
          break;
      }
      host.pushDebugEvent('survival', `debug.preset.${preset}`, `Applied state preset: ${preset}`);
      host.deps.onFinishInventoryChange();
    },
    adjustInventoryItem: (itemId: ItemId, delta: number) => {
      const inventory = host.deps.getInventory();
      if (delta > 0) {
        addItemToInventory(inventory, itemId, delta);
      } else if (delta < 0) {
        const def = ITEM_CATALOG[itemId];
        if (def.waterContainer) {
          for (let i = 0; i < Math.abs(delta); i++) {
            const idx = inventory.bottles.map((b) => b.itemId as ItemId).lastIndexOf(itemId);
            if (idx >= 0) inventory.bottles.splice(idx, 1);
          }
        } else {
          removeStackItem(inventory, itemId, Math.abs(delta));
          if (itemId === 'flashlight' && !hasFlashlight(inventory)) {
            host.deps.onTurnOffFlashlight();
          }
        }
      }
      host.deps.hudBridge.resetMinimapCache();
      host.pushDebugEvent('debug', 'debug.inventory', `${delta >= 0 ? '+' : ''}${delta} ${itemId}`);
      host.deps.onFinishInventoryChange();
    },
    setBottleState: (uid, patch) => {
      const b = host.deps.getInventory().bottles.find((item) => item.uid === uid);
      if (!b) return;
      if (patch.waterLiters !== undefined) {
        b.waterLiters = THREE.MathUtils.clamp(patch.waterLiters, 0, b.capacityLiters);
      }
      if (patch.waterQuality !== undefined) b.waterQuality = patch.waterQuality;
      if (patch.waterTempC !== undefined) b.waterTempC = patch.waterTempC;
      host.deps.onFinishInventoryChange();
    },
    adjustDebugBallastKg: (deltaKg: number) => {
      const inventory = host.deps.getInventory();
      const next = Math.round(((inventory.debugBallastKg ?? 0) + deltaKg) * 100) / 100;
      inventory.debugBallastKg = Math.abs(next) < 0.005 ? 0 : next;
      host.pushDebugEvent('debug', 'debug.ballast', `Ballast adjusted to ${inventory.debugBallastKg.toFixed(2)} kg`);
      host.deps.onFinishInventoryChange();
    },
    setDebugBallastKg: (kg: number) => {
      const inventory = host.deps.getInventory();
      const rounded = Math.round(kg * 100) / 100;
      inventory.debugBallastKg = Math.abs(rounded) < 0.005 ? 0 : rounded;
      host.pushDebugEvent('debug', 'debug.ballast', `Ballast set to ${inventory.debugBallastKg.toFixed(2)} kg`);
      host.deps.onFinishInventoryChange();
    },
    setWeightThresholds: (patch) => {
      const moderateKg = Math.max(0.5, patch.moderateKg ?? host.weightThresholds.moderateKg);
      const heavyKg = Math.max(moderateKg + 0.5, patch.heavyKg ?? host.weightThresholds.heavyKg);
      const overburdenedKg = Math.max(
        heavyKg + 0.5,
        patch.overburdenedKg ?? host.weightThresholds.overburdenedKg
      );
      host.weightThresholds = { moderateKg, heavyKg, overburdenedKg };
      host.pushDebugEvent(
        'debug',
        'debug.weight_thresholds',
        `Thresholds: mod=${moderateKg}kg, heavy=${heavyKg}kg, over=${overburdenedKg}kg`
      );
      host.deps.onFinishInventoryChange();
    },
    spawnEntry: (spawnId, target, opts) => {
      const entry = host.spawnCatalog.find((e) => e.id === spawnId);
      if (!entry) return { ok: false, message: `Unknown spawn ID: ${spawnId}` };
      const { player } = host.deps;
      const propsCtx = host.deps.getPropsCtx();
      const vegetation = host.deps.getVegetation();
      let tx = player.pos.x - Math.sin(player.yaw) * 3.5;
      let tz = player.pos.z - Math.cos(player.yaw) * 3.5;
      if (target === 'picked') {
        const hit = host.pickedHit ?? host.centerHit;
        if (hit) {
          tx = hit.point.x;
          tz = hit.point.z;
        }
      } else if (target === 'coords' && opts?.x !== undefined && opts?.z !== undefined) {
        tx = opts.x;
        tz = opts.z;
      }
      const limit = WORLD_HALF - 15;
      tx = THREE.MathUtils.clamp(tx, -limit, limit);
      tz = THREE.MathUtils.clamp(tz, -limit, limit);

      if (entry.category === 'mushroom' && entry.mushroomSpecies && propsCtx) {
        propsCtx.spawnMushroomAt(tx, tz, entry.mushroomSpecies);
      } else if (entry.category === 'flora' && entry.floraKind && vegetation) {
        vegetation.spawnDynamicProp(entry.floraKind as DynamicFloraKind, tx, tz, opts?.scale);
      } else if (entry.category === 'structure' && propsCtx) {
        if (entry.hutDecay) {
          propsCtx.spawnHutAt(tx, tz, player.yaw + Math.PI, entry.hutDecay, entry.label);
          host.deps.weatherSky.setShelterGeometry(propsCtx.shelters);
          host.deps.soundscape.spatialQuery.setBoxColliders(propsCtx.boxColliders);
          host.deps.onUpdatePropCircleColliders(propsCtx.circleColliders);
          host.deps.renderer.shadowMap.needsUpdate = true;
        } else if (entry.campfireLit !== undefined) {
          propsCtx.spawnCampfireAt(tx, tz, entry.campfireLit);
          host.deps.renderer.shadowMap.needsUpdate = true;
        } else if (entry.crateMode) {
          const hit = target === 'picked' ? (host.pickedHit ?? host.centerHit) : null;
          const yOverride = hit ? hit.point.y : player.getSurfaceHeightAt(tx, tz);
          propsCtx.spawnCrateAt(tx, tz, {
            yOverride,
            items: entry.crateMode === 'random' ? generateRandomCrateLoot(24) : [],
          });
          host.deps.renderer.shadowMap.needsUpdate = true;
        }
      } else if (entry.category === 'item' && entry.itemId && propsCtx) {
        propsCtx.spawnPickupItemAt(tx, tz, entry.itemId);
      } else {
        return { ok: false, message: 'World systems still initializing.' };
      }

      const msg = `Spawned ${entry.label} at (${tx.toFixed(1)}, ${tz.toFixed(1)})`;
      host.pushDebugEvent('debug', 'debug.spawn', msg, { spawnId, x: tx, z: tz });
      return { ok: true, message: msg };
    },
    revealFullMap: () => {
      host.deps.fogOfWar.revealAll();
      host.deps.discovery.revealAll();
      host.deps.hudBridge.drawMinimapImmediate(
        host.deps.getMinimap(),
        host.deps.getInventory(),
        host.deps.fogOfWar,
        host.deps.player.pos.x,
        host.deps.player.pos.z,
        host.deps.player.yaw
      );
      host.pushDebugEvent('game', 'debug.reveal_map', 'Revealed 100% of countryside fog-of-war map');
      host.deps.onPushSurvivalSnapshot();
    },
    setNavigationUiStyle: (style) => {
      host.deps.hudBridge.setNavigationUiStyle(style);
      host.deps.hudBridge.drawMinimapImmediate(
        host.deps.getMinimap(),
        host.deps.getInventory(),
        host.deps.fogOfWar,
        host.deps.player.pos.x,
        host.deps.player.pos.z,
        host.deps.player.yaw,
        true
      );
      host.pushDebugEvent('debug', 'debug.nav_ui_style', `Navigation UI style: ${style}`, { style });
      host.deps.onPushSurvivalSnapshot();
    },
    setAlwaysShowCompass: (alwaysShow) => {
      host.deps.hudBridge.setAlwaysShowCompass(alwaysShow);
      host.deps.hudBridge.drawMinimapImmediate(
        host.deps.getMinimap(),
        host.deps.getInventory(),
        host.deps.fogOfWar,
        host.deps.player.pos.x,
        host.deps.player.pos.z,
        host.deps.player.yaw,
        true
      );
      host.pushDebugEvent(
        'debug',
        'debug.always_show_compass',
        `Always-visible HUD compass: ${alwaysShow ? 'on' : 'map table only'}`,
        { alwaysShow }
      );
      host.deps.onPushSurvivalSnapshot();
    },
    setDominantHand: (hand) => {
      host.deps.hudBridge.setDominantHand(hand);
      host.deps.onPushSurvivalSnapshot();
    },
    setCompassDeclinationEnabled: (enabled) => {
      host.deps.hudBridge.setCompassDeclinationEnabled(enabled);
      host.deps.hudBridge.drawMinimapImmediate(
        host.deps.getMinimap(),
        host.deps.getInventory(),
        host.deps.fogOfWar,
        host.deps.player.pos.x,
        host.deps.player.pos.z,
        host.deps.player.yaw,
        true
      );
      host.pushDebugEvent(
        'debug',
        'debug.compass_declination',
        `Estonian magnetic declination: ${enabled ? '+8.5° E' : '0° (Grid North)'}`,
        { enabled }
      );
      host.deps.onPushSurvivalSnapshot();
    },
    setCompassShowNumericBearing: (show) => {
      host.deps.hudBridge.setCompassShowNumericBearing(show);
      host.deps.hudBridge.drawMinimapImmediate(
        host.deps.getMinimap(),
        host.deps.getInventory(),
        host.deps.fogOfWar,
        host.deps.player.pos.x,
        host.deps.player.pos.z,
        host.deps.player.yaw,
        true
      );
      host.pushDebugEvent(
        'debug',
        'debug.compass_numeric_readout',
        `Numeric bearing readout: ${show ? 'shown' : 'hidden'}`,
        { show }
      );
      host.deps.onPushSurvivalSnapshot();
    },
    setCompassBezelBearing: (deg) => {
      host.deps.hudBridge.setCompassBezelBearing(deg);
      host.deps.hudBridge.drawMinimapImmediate(
        host.deps.getMinimap(),
        host.deps.getInventory(),
        host.deps.fogOfWar,
        host.deps.player.pos.x,
        host.deps.player.pos.z,
        host.deps.player.yaw,
        true
      );
      host.deps.onPushSurvivalSnapshot();
    },
    startNavigationCourse: (difficulty, config) => {
      host.deps.getNavigationCourseCtrl?.()?.startCourse(difficulty, config);
    },
    stopNavigationCourse: () => {
      host.deps.getNavigationCourseCtrl?.()?.stopCourse();
    },
    setNavigationDifficulty: (difficulty) => {
      host.deps.getNavigationCourseCtrl?.()?.setDifficulty(difficulty);
    },
    jumpToNavigationCourseLeg: (legIndex) => {
      host.deps.getNavigationCourseCtrl?.()?.jumpToLeg(legIndex);
    },
    openNavigationDebriefCheck: () => {
      host.deps.getNavigationCourseCtrl?.()?.openDebriefCheck();
    },
    teleportTo: (x, z, label) => {
      host.teleportPlayer(x, z, label);
    },
    clearEvents: () => {
      host.debugEvents.length = 0;
    },
    emitDebugEvent: (type, payload, intensity = 1) => {
      host.deps.sound.init();
      host.deps.sound.resume();
      const { player } = host.deps;
      host.deps.soundscape.engine.emitEvent({
        type,
        origin: 'player',
        simulationTimestamp: host.deps.getSimClockMs(),
        position: { x: player.pos.x, y: player.pos.y + 0.5, z: player.pos.z },
        intensity,
        payload: payload ?? {},
      });
    },
    dumpPerfText: () => {
      return host.deps.perfLogger.dumpText(
        host.deps.getHasLivePerfSample() ? host.deps.perfSample : undefined
      );
    },
    startPerfCapture: () => host.perfCapture.start(),
    stopPerfCapture: () => host.finishInteractiveCapture(),
    dumpPerfCaptureText: () => host.perfCapture.active ? host.perfCapture.dumpText() : host.completedCapture,
    setPerfReflectionsEnabled: (enabled) => {
      if (!host.perfCapture.active) host.perfReflectionsEnabled = enabled;
    },
    setWaterSimEnabled: (enabled) => {
      const sim = host.deps.getWaterSim();
      if (!sim) return;
      sim.setEnabled(enabled);
      host.pushDebugEvent('debug', 'debug.water_sim', enabled ? 'Water GPU sim enabled' : 'Water GPU sim disabled');
    },
    setWaterDebugMode: (mode) => {
      host.waterDebugMode = mode;
      host.pushDebugEvent('debug', 'debug.water_view', `Water debug PIP: ${mode}`);
    },
    triggerTestWaterRipple: () => {
      const sim = host.deps.getWaterSim();
      if (!sim) return;
      const { player } = host.deps;
      const target = host.pickedHit?.point;
      const tx = target ? target.x : player.pos.x - Math.sin(player.yaw) * 2.2;
      const tz = target ? target.z : player.pos.z - Math.cos(player.yaw) * 2.2;
      sim.pushImpulse({ x: tx, z: tz, radius: 0.42, strength: -0.9, foam: 0.85 });
      host.pushDebugEvent('debug', 'debug.water_ripple', `Test ripple at (${tx.toFixed(1)}, ${tz.toFixed(1)})`);
    },
    toggleTestWaterObstacle: () => {
      const sim = host.deps.getWaterSim();
      if (!sim) return;
      if (sim.getTestObstacle()) {
        sim.setTestObstacle(null);
        host.pushDebugEvent('debug', 'debug.water_obstacle', 'Test water obstacle removed');
      } else {
        const { player } = host.deps;
        const target = host.pickedHit?.point;
        const tx = target ? target.x : player.pos.x - Math.sin(player.yaw) * 2.4;
        const tz = target ? target.z : player.pos.z - Math.cos(player.yaw) * 2.4;
        sim.setTestObstacle({ x: tx, z: tz, radius: 0.35, submerged: 1.0 });
        host.pushDebugEvent('debug', 'debug.water_obstacle', `Test water obstacle placed at (${tx.toFixed(1)}, ${tz.toFixed(1)})`);
      }
    },
  };
}
