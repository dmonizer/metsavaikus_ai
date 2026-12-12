import {
  buildSpawnCatalog,
  type DebugActions,
  type DebugEventEntry,
  type DebugEventSource,
  type DebugPerfPoint,
  type DebugSnapshot,
  type DebugTargetHit,
  type WaterDebugMode,
} from '../../game/debugTypes';
import { cloneInventory } from '../../game/itemCatalog';
import { PerfCapture } from '../../game/perfCapture';
import {
  DEFAULT_WEIGHT_THRESHOLDS,
  formatGameHour,
  type WeightTierThresholds,
} from '../../game/survivalEngine';
import type { WeatherId } from '../../world/weatherAndSky';
import { ReplayProbe } from './replayProbe';
import { buildDebugActions } from './debugController/debugControllerActions';
import {
  createDebugInspection,
  type DebugInspection,
} from './debugController/debugControllerInspection';
import { createInstanceDebugApi } from './debugController/debugControllerInstanceApi';
import { buildDebugPerfSnapshot } from './debugController/debugControllerPerf';
import {
  collectTeleportLocations,
  teleportDebugPlayer,
} from './debugController/debugControllerTeleport';
import type { DebugControllerDeps, MetsavaikusDebugApi } from './debugController/debugControllerTypes';

export type { DebugControllerDeps, MetsavaikusDebugApi };
export { createInitialPerfSample } from './debugController/debugControllerPerf';

export class DebugController {
  debugOverlayEnabled = false;
  debugSimPaused = false;
  godMode = false;
  noClip = false;
  moveSpeedMult = 1.0;
  clockSpeedMult = 1.0;
  pickTargetActive = false;
  autoSpawnOnPick = false;
  readonly spawnCatalog = buildSpawnCatalog();
  selectedSpawnId: string;
  weatherOverride: WeatherId | null = null;
  windOverride: number | null = null;
  weightThresholds: WeightTierThresholds = { ...DEFAULT_WEIGHT_THRESHOLDS };
  centerHit: DebugTargetHit | null = null;
  pickedHit: DebugTargetHit | null = null;
  readonly debugEvents: DebugEventEntry[] = [];
  readonly perfHistory: DebugPerfPoint[] = [];
  replayProbe: ReplayProbe | null = null;
  interactiveProbe: ReplayProbe | null = null;
  completedCapture = '';
  readonly perfCapture: PerfCapture;
  perfReflectionsEnabled = true;
  waterDebugMode: WaterDebugMode = 'off';

  private nextDebugEventId = 1;
  private readonly inspection: DebugInspection;
  readonly actions: DebugActions;

  constructor(readonly deps: DebugControllerDeps) {
    this.perfCapture = new PerfCapture(deps.worldSeed, deps.perfSample.gpuRenderer ?? 'unknown');
    this.selectedSpawnId = this.spawnCatalog[0]?.id ?? 'mushroom:kukeseen';
    this.inspection = createDebugInspection(this);
    this.actions = buildDebugActions(this);
  }

  createCaptureProbe() {
    const { renderer, scene, camera, perfLogger } = this.deps;
    const terrain = this.deps.getTerrainMgr();
    const vegetation = this.deps.getVegetation();
    if (!terrain || !vegetation) return null;
    terrain.consumeDiagnostics();
    vegetation.consumeDiagnostics();
    return new ReplayProbe(renderer, scene, camera, vegetation.group, terrain, perfLogger);
  }

  getCaptureProbe() {
    return this.replayProbe ?? (this.interactiveProbe ??= this.createCaptureProbe());
  }

  finishInteractiveCapture() {
    if (this.replayProbe) return;
    this.perfCapture.stop();
    const measured = this.interactiveProbe?.finish();
    this.interactiveProbe = null;
    this.completedCapture = this.perfCapture.dumpText(measured, navigator.userAgent);
    if (this.completedCapture) console.log(this.completedCapture);
  }

  pushDebugEvent(
    source: DebugEventSource,
    type: string,
    summary: string,
    payload?: Record<string, unknown>
  ): void {
    this.debugEvents.push({
      id: this.nextDebugEventId++,
      timestampMs: Date.now(),
      simTimeStr: formatGameHour(this.deps.weatherSky.timeOfDay),
      source,
      type,
      summary,
      payload,
    });
    if (this.debugEvents.length > 250) {
      this.debugEvents.splice(0, this.debugEvents.length - 250);
    }
  }

  inspectAtNdc(ndcX: number, ndcY: number, source: 'center' | 'cursor'): DebugTargetHit | null {
    return this.inspection.inspectAtNdc(ndcX, ndcY, source);
  }

  teleportPlayer(x: number, z: number, label?: string): void {
    teleportDebugPlayer(this, x, z, label);
  }

  createInstanceDebugApi(): MetsavaikusDebugApi {
    return createInstanceDebugApi(this);
  }

  buildDebugSnapshot(): DebugSnapshot {
    const survival = this.deps.getSurvival();
    const { player, weatherSky, fogOfWar } = this.deps;
    return {
      simDay: this.deps.getSimDay(),
      hourOfDay: weatherSky.timeOfDay,
      simTimeStr: formatGameHour(weatherSky.timeOfDay),
      clockSpeedMultiplier: this.clockSpeedMult,
      simPaused: this.debugSimPaused,
      godMode: this.godMode,
      noClip: this.noClip,
      moveSpeedMultiplier: this.moveSpeedMult,
      overlayEnabled: this.debugOverlayEnabled,
      pickTargetActive: this.pickTargetActive,
      autoSpawnOnPick: this.autoSpawnOnPick,
      selectedSpawnId: this.selectedSpawnId,
      weather: weatherSky.currentWeather,
      weatherOverride: this.weatherOverride,
      windStrength: this.deps.getLastWindStrength(),
      windOverride: this.windOverride,
      weightThresholds: { ...this.weightThresholds },
      playerPos: { x: player.pos.x, y: player.pos.y, z: player.pos.z },
      playerYaw: player.yaw,
      playerPitch: player.pitch,
      isSwimming: player.lastIsSwimming,
      onBoardwalk: player.lastOnBoardwalk,
      waterDepthM: player.lastWaterDepthM,
      discoveredPercent: fogOfWar.getExploredPercent(),
      survival: {
        ...survival,
        poisons: survival.poisons.map((p) => ({ ...p })),
        deathFactors: [...survival.deathFactors],
      },
      inventory: cloneInventory(this.deps.getInventory()),
      centerHit: this.centerHit,
      pickedHit: this.pickedHit,
      events: this.debugEvents.slice(),
      perf: buildDebugPerfSnapshot(this),
      perfCapture: this.perfCapture.getStatus(),
      perfReflectionsEnabled: this.perfReflectionsEnabled,
      waterDebugMode: this.waterDebugMode,
      waterSim: (() => {
        const sim = this.deps.getWaterSim();
        if (!sim) return null;
        const st = sim.getStatus();
        return {
          enabled: st.enabled,
          gpuSupported: st.gpuSupported,
          resolution: st.resolution,
          span: st.span,
          cellSize: st.cellSize,
          activeImpulses: st.activeImpulses,
          activeObstacles: st.activeObstacles,
          hasStreamFlow: st.hasStreamFlow,
          testObstacleActive: sim.getTestObstacle() !== null,
          waterSimMs: this.deps.getWaterSimMs?.() ?? 0,
          splashParticles: this.deps.getWaterSplashParticles?.() ?? 0,
        };
      })(),
      navigationUiStyle: this.deps.hudBridge.getNavigationUiStyle(),
      alwaysShowCompass: this.deps.hudBridge.getAlwaysShowCompass(),
      dominantHand: this.deps.hudBridge.dominantHand,
      compassDeclinationEnabled: this.deps.hudBridge.compassInstrument.declinationEnabled,
      compassShowNumericBearing: this.deps.hudBridge.compassInstrument.showNumericBearing,
      compassBezelDeg: this.deps.hudBridge.compassInstrument.bezelBearingDeg,
      navigationCourse:
        this.deps.getNavigationCourseCtrl?.()?.getSnapshot() ??
        this.deps.hudBridge.getNavigationCourseSnapshot(),
      teleportLocations: collectTeleportLocations(this),
    };
  }
}
