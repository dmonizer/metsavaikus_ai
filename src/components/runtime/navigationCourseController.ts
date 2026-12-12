import { addItemToInventory, type InventoryState } from '../../game/itemCatalog';
import {
  advanceCourseToNextLeg,
  buildNavigationCourseSnapshot,
  createNavigationCourseState,
  DEFAULT_NAVIGATION_DIFFICULTY,
  getActiveCourseLeg,
  openCurrentLegDebrief,
  punchCourseControl,
  recordCourseBreadcrumb,
  resetActiveLegRun,
  type NavigationCourseSnapshot,
  type NavigationCourseState,
  type NavigationDifficulty,
  type OrienteeringLeg,
} from '../../game/navigationCourse';
import {
  DEFAULT_NAVIGATION_COURSE_CONFIG,
  normalizeCourseConfig,
  type NavigationCourseConfig,
} from '../../game/navigationCourseConfig';
import { generateNavigationCourse } from '../../game/navigationCourseGenerator';
import { getStoredDominantHand } from '../app/appSettings';
import { t } from '../../i18n/i18n';
import type { WorldPropsContext } from '../../world/architectureAndProps';
import type { FullMapCourseOverlay } from '../../world/minimapMath';
import { SoundEngine } from '../../world/soundEngine';
import { getActiveBlueprint, getTerrainHeight } from '../../world/terrainMath';
import type { WeatherAndSkySystem, WeatherId } from '../../world/weatherAndSky';
import type { WorldCallbacks } from '../worldRuntimeContracts';
import type { HudBridge } from './hudBridge';
import type { PlayerController } from './playerController';

export interface NavigationCourseControllerDeps {
  player: PlayerController;
  weatherSky: WeatherAndSkySystem;
  sound: SoundEngine;
  hudBridge: HudBridge;
  getPropsCtx: () => WorldPropsContext | null;
  getInventory: () => InventoryState;
  getSimElapsed: () => number;
  getCallbacks: () => WorldCallbacks;
  onFinishInventoryChange: () => void;
  onSyncHudAndSnapshot: () => void;
  onSetObservedWeather: (w: WeatherId) => void;
}

export class NavigationCourseController {
  private legStrideStartRad = 0;
  private readonly state: NavigationCourseState;

  constructor(private readonly deps: NavigationCourseControllerDeps) {
    const bp = getActiveBlueprint();
    const config = normalizeCourseConfig(DEFAULT_NAVIGATION_COURSE_CONFIG);
    const legs = generateNavigationCourse(bp, config);
    this.state = createNavigationCourseState(legs, false, DEFAULT_NAVIGATION_DIFFICULTY, 0, config);
    this.syncHudBridge();
  }

  private getLegStrideYaw(): number {
    return this.deps.player.strideVeerTotalRad - this.legStrideStartRad;
  }

  private syncHudBridge(): void {
    this.deps.hudBridge.setNavigationCourseSnapshot(buildNavigationCourseSnapshot(this.state));
  }

  getSnapshot(): NavigationCourseSnapshot {
    return buildNavigationCourseSnapshot(this.state);
  }

  getMapOverlay(): FullMapCourseOverlay | null {
    if (!this.state.active) return null;
    return {
      difficulty: this.state.difficulty,
      activeLegIndex: this.state.activeLegIndex,
      legs: this.state.legs,
      debrief: this.state.activeDebrief,
    };
  }

  isActive(): boolean {
    return this.state.active;
  }

  private ensureTrainingKit(): void {
    const inv = this.deps.getInventory();
    let changed = false;
    if ((inv.stacks.paper_map ?? 0) <= 0) {
      addItemToInventory(inv, 'paper_map', 1);
      changed = true;
    }
    if ((inv.stacks.compass ?? 0) <= 0) {
      addItemToInventory(inv, 'compass', 1);
      changed = true;
    }
    if (changed) {
      this.deps.onFinishInventoryChange();
    }
  }

  private movePlayerToLegStart(leg: OrienteeringLeg, applyWeather: boolean): void {
    const { player, weatherSky } = this.deps;
    const y = getTerrainHeight(leg.startX, leg.startZ);
    player.seatedTent = null;
    player.pos.set(leg.startX, y, leg.startZ);
    player.vel.set(0, 0, 0);
    player.paceTracker.act('reset');
    player.onGround = true;
    player.prevOnGround = true;
    player.fallPeakY = y;
    player.yaw = leg.startYaw;
    player.pitch = -0.02;
    if (applyWeather) {
      weatherSky.setWeather(leg.recommendedWeather, true);
      this.deps.onSetObservedWeather(leg.recommendedWeather);
      if (weatherSky.timeOfDay < 8 || weatherSky.timeOfDay > 17.5) {
        weatherSky.setTimeOfDay(11);
      }
    }
  }

  private rebuildCourseForConfig(configInput?: Partial<NavigationCourseConfig>): void {
    const nextConfig = normalizeCourseConfig(configInput ?? this.state.config);
    const nextLegs = generateNavigationCourse(getActiveBlueprint(), nextConfig);
    this.state.config = nextConfig;
    this.state.legs = nextLegs;
    this.deps.getPropsCtx()?.setNavigationCourseLegs(nextLegs);
  }

  private activateCourseCore(
    difficulty: NavigationDifficulty,
    legIndex: number,
    configInput?: Partial<NavigationCourseConfig>
  ): void {
    this.deps.hudBridge.setDominantHand(getStoredDominantHand());
    this.deps.hudBridge.setNavigationUiStyle('realistic');
    this.deps.hudBridge.setCompassDeclinationEnabled(true);
    this.ensureTrainingKit();
    if (configInput) {
      this.rebuildCourseForConfig(configInput);
    } else {
      this.deps.getPropsCtx()?.setNavigationCourseLegs(this.state.legs);
    }
    this.state.difficulty = difficulty;
    this.legStrideStartRad = this.deps.player.strideVeerTotalRad;
    const leg = resetActiveLegRun(this.state, legIndex, this.deps.getSimElapsed());
    this.deps.getPropsCtx()?.setNavigationCourseVisible(true);
    if (leg) {
      this.movePlayerToLegStart(leg, true);
    }
    this.syncHudBridge();
    this.deps.onSyncHudAndSnapshot();
  }

  startCourse(difficulty: NavigationDifficulty, configInput?: Partial<NavigationCourseConfig>): void {
    this.activateCourseCore(difficulty, 0, configInput ?? this.state.config);
    const leg = getActiveCourseLeg(this.state);
    if (leg) {
      this.deps.getCallbacks().onToast(
        t('navCourse.toastStarted', { leg: leg.index + 1, code: leg.targetCode })
      );
    }
  }

  stopCourse(): void {
    this.resetInactive();
    this.deps.onSyncHudAndSnapshot();
    this.deps.getCallbacks().onToast(t('navCourse.toastStopped'));
  }

  resetInactive(): void {
    this.state.active = false;
    this.state.activeDebrief = null;
    this.deps.getPropsCtx()?.setNavigationCourseVisible(false);
    this.syncHudBridge();
  }

  setDifficulty(difficulty: NavigationDifficulty): void {
    this.state.difficulty = difficulty;
    this.syncHudBridge();
    this.deps.onSyncHudAndSnapshot();
  }

  jumpToLeg(legIndex: number): void {
    this.activateCourseCore(this.state.difficulty, legIndex);
    const leg = getActiveCourseLeg(this.state);
    if (leg) {
      this.deps.getCallbacks().onToast(
        t('navCourse.toastLegJumped', { leg: leg.index + 1, code: leg.targetCode })
      );
    }
  }

  advanceLeg(): void {
    const simSec = this.deps.getSimElapsed();
    this.legStrideStartRad = this.deps.player.strideVeerTotalRad;
    const { finishedCourse, nextLeg } = advanceCourseToNextLeg(this.state, simSec);
    if (finishedCourse) {
      this.deps.getPropsCtx()?.setNavigationCourseVisible(false);
      this.syncHudBridge();
      this.deps.onSyncHudAndSnapshot();
      this.deps.getCallbacks().onToast(t('navCourse.toastCompleted'));
      return;
    }
    if (nextLeg) {
      if (nextLeg.unknownStart) {
        this.movePlayerToLegStart(nextLeg, true);
      } else {
        this.deps.weatherSky.setWeather(nextLeg.recommendedWeather, true);
        this.deps.onSetObservedWeather(nextLeg.recommendedWeather);
      }
      this.syncHudBridge();
      this.deps.onSyncHudAndSnapshot();
      this.deps.getCallbacks().onToast(
        t('navCourse.toastLegStarted', { leg: nextLeg.index + 1, code: nextLeg.targetCode })
      );
    }
  }

  retryLeg(): void {
    const simSec = this.deps.getSimElapsed();
    this.legStrideStartRad = this.deps.player.strideVeerTotalRad;
    const leg = resetActiveLegRun(this.state, this.state.activeLegIndex, simSec);
    if (leg) {
      this.movePlayerToLegStart(leg, true);
    }
    this.syncHudBridge();
    this.deps.onSyncHudAndSnapshot();
  }

  openDebriefCheck(): void {
    if (!this.state.active) return;
    const { pos } = this.deps.player;
    openCurrentLegDebrief(this.state, pos.x, pos.z, this.deps.getSimElapsed(), this.getLegStrideYaw());
    this.syncHudBridge();
    this.deps.onSyncHudAndSnapshot();
    this.deps.getCallbacks().onOpenCourseDebrief?.();
  }

  dismissDebrief(): void {
    if (!this.state.activeDebrief) return;
    this.state.activeDebrief = null;
    this.syncHudBridge();
    this.deps.onSyncHudAndSnapshot();
  }

  recordBreadcrumbIfMoved(): void {
    if (!this.state.active) return;
    const { pos } = this.deps.player;
    recordCourseBreadcrumb(this.state, pos.x, pos.z, this.deps.getSimElapsed(), false, this.getLegStrideYaw());
  }

  handlePunchControl(code: string, x: number, z: number): void {
    const outcome = punchCourseControl(this.state, code, x, z, this.deps.getSimElapsed(), this.getLegStrideYaw());
    if (outcome.kind === 'target') {
      this.deps.sound.playImpact(0.7);
      this.syncHudBridge();
      this.deps.onSyncHudAndSnapshot();
      this.deps.getCallbacks().onToast(
        t('navCourse.toastPunchedTarget', {
          code,
          eff: outcome.debrief.routeEfficiencyPct,
        })
      );
      this.deps.getCallbacks().onOpenCourseDebrief?.();
      return;
    }
    if (outcome.kind === 'decoy') {
      this.deps.sound.playImpact(0.25);
      this.syncHudBridge();
      this.deps.onSyncHudAndSnapshot();
      this.deps.getCallbacks().onToast(t('navCourse.toastDecoy', { code }));
      return;
    }
    if (outcome.kind === 'wrong_leg') {
      this.deps.sound.playImpact(0.25);
      this.deps.getCallbacks().onToast(
        t('navCourse.toastWrongLeg', { code, expected: outcome.expectedCode })
      );
      return;
    }
    if (outcome.kind === 'already_done') {
      this.deps.getCallbacks().onToast(t('navCourse.toastAlreadyDone', { code }));
    }
  }
}
