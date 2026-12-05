import { detectInitialQualityTier, type HardwareCapabilities } from './qualityGovernor/hardwareTier';
import {
  clampQualityTier,
  QUALITY_PROFILES,
  type QualityMode,
  type QualityProfile,
  type QualityTier,
} from './qualityGovernor/qualityProfiles';

export type {
  QualityMode,
  QualityProfile,
  QualityTier,
  QualityTierName,
} from './qualityGovernor/qualityProfiles';
export {
  clampQualityTier,
  getQualityProfile,
  parseQualityMode,
  QUALITY_PROFILES,
  QUALITY_TIER_ORDER,
} from './qualityGovernor/qualityProfiles';
export type { HardwareCapabilities } from './qualityGovernor/hardwareTier';
export { detectInitialQualityTier } from './qualityGovernor/hardwareTier';
export type { QualityDistanceState, TreeLodFadeBands } from './qualityGovernor/distanceSmoothing';
export {
  computeTreeLodFadeBands,
  createQualityDistanceState,
  slewQualityDistanceState,
  snapQualityDistanceState,
} from './qualityGovernor/distanceSmoothing';

export interface QualitySample {
  nowMs: number;
  rawDtMs: number;
  fpsEma: number;
  fpsInstant: number;
  frameCpuMs?: number;
  isPlaying: boolean;
  isHidden?: boolean;
}

export interface QualityGovernorOptions {
  hardware: HardwareCapabilities;
  initialMode?: QualityMode;
  warmupMs?: number;
  upgradeHoldBaseMs?: number;
  upgradeHoldUpperMs?: number;
  probationWindowMs?: number;
  probationRollbackFps?: number;
  lockoutMs?: number;
  constantLowFps?: number;
  constantLowHoldMs?: number;
  severeLowFps?: number;
  severeLowHoldMs?: number;
  oftenDipFps?: number;
  dipWindowMs?: number;
  oftenMinSamples?: number;
  oftenMinDips?: number;
  oftenDipRatio?: number;
  upgradeMinFpsEma?: number;
  upgradeMinFpsInstant?: number;
  upgradeMaxCpuMs?: number;
  downgradeSettleMs?: number;
  downgradeToUpgradeCooldownMs?: number;
  sampleIntervalMs?: number;
}

export interface QualityTransition {
  fromTier: QualityTier;
  toTier: QualityTier;
  reason:
    | 'manual'
    | 'headroom_upgrade'
    | 'probation_rollback'
    | 'constant_low_fps'
    | 'frequent_low_fps'
    | 'severe_low_fps';
}

interface DipSample {
  ts: number;
  isDip: boolean;
}

const AUTO_QUALITY_TARGET_FPS = 30;

function isPlausibleFrameTime(rawDtMs: number): boolean {
  return Number.isFinite(rawDtMs) && rawDtMs > 0 && rawDtMs <= 250;
}

export class AdaptiveQualityGovernor {
  private mode: QualityMode;
  private tier: QualityTier;
  private readonly hardware: HardwareCapabilities;
  private readonly minTier: QualityTier;
  private readonly maxTier: QualityTier;

  private readonly warmupMs: number;
  private readonly upgradeHoldBaseMs: number;
  private readonly upgradeHoldUpperMs: number;
  private readonly probationWindowMs: number;
  private readonly probationRollbackFps: number;
  private readonly lockoutMs: number;
  private readonly constantLowFps: number;
  private readonly constantLowHoldMs: number;
  private readonly severeLowFps: number;
  private readonly severeLowHoldMs: number;
  private readonly oftenDipFps: number;
  private readonly dipWindowMs: number;
  private readonly oftenMinSamples: number;
  private readonly oftenMinDips: number;
  private readonly oftenDipRatio: number;
  private readonly upgradeMinFpsEma: number;
  private readonly upgradeMinFpsInstant: number;
  private readonly upgradeMaxCpuMs: number;
  private readonly downgradeSettleMs: number;
  private readonly downgradeToUpgradeCooldownMs: number;
  private readonly sampleIntervalMs: number;

  private activePlayingMs = 0;
  private healthyHoldMs = 0;
  private constantLowMs = 0;
  private severeLowMs = 0;
  private cpuMsEma = 0;
  private hasCpuSample = false;
  private lastSampleWindowTs = -Infinity;
  private lastUpgradeMs = -Infinity;
  private lastDowngradeMs = -Infinity;
  private upgradeCooldownUntilMs = -Infinity;
  private probationDips = 0;
  private readonly dipSamples: DipSample[] = [];
  private readonly tierLockoutUntil = new Map<QualityTier, number>();

  constructor(options: QualityGovernorOptions) {
    this.hardware = options.hardware;
    this.minTier = 0;
    this.maxTier = options.hardware.isSoftwareGl ? 0 : 4;
    this.mode = options.initialMode ?? 'auto';
    this.tier =
      this.mode === 'auto' ? detectInitialQualityTier(options.hardware) : this.mode;

    this.warmupMs = options.warmupMs ?? 1500;
    this.upgradeHoldBaseMs = options.upgradeHoldBaseMs ?? 2200;
    this.upgradeHoldUpperMs = options.upgradeHoldUpperMs ?? 3200;
    this.probationWindowMs = options.probationWindowMs ?? 5000;
    this.probationRollbackFps = options.probationRollbackFps ?? AUTO_QUALITY_TARGET_FPS - 3;
    this.lockoutMs = options.lockoutMs ?? 45_000;
    this.constantLowFps = options.constantLowFps ?? AUTO_QUALITY_TARGET_FPS - 2;
    this.constantLowHoldMs = options.constantLowHoldMs ?? 1800;
    this.severeLowFps = options.severeLowFps ?? AUTO_QUALITY_TARGET_FPS - 10;
    this.severeLowHoldMs = options.severeLowHoldMs ?? 800;
    this.oftenDipFps = options.oftenDipFps ?? AUTO_QUALITY_TARGET_FPS - 4;
    this.dipWindowMs = options.dipWindowMs ?? 10_000;
    this.oftenMinSamples = options.oftenMinSamples ?? 12;
    this.oftenMinDips = options.oftenMinDips ?? 4;
    this.oftenDipRatio = options.oftenDipRatio ?? 0.28;
    this.upgradeMinFpsEma = options.upgradeMinFpsEma ?? AUTO_QUALITY_TARGET_FPS - 1;
    this.upgradeMinFpsInstant = options.upgradeMinFpsInstant ?? AUTO_QUALITY_TARGET_FPS - 3;
    this.upgradeMaxCpuMs = options.upgradeMaxCpuMs ?? (1000 / AUTO_QUALITY_TARGET_FPS) * 0.9;
    this.downgradeSettleMs = options.downgradeSettleMs ?? 2200;
    this.downgradeToUpgradeCooldownMs = options.downgradeToUpgradeCooldownMs ?? 20_000;
    this.sampleIntervalMs = options.sampleIntervalMs ?? 220;
  }

  getMode(): QualityMode {
    return this.mode;
  }

  getTier(): QualityTier {
    return this.tier;
  }

  getProfile(): QualityProfile {
    return QUALITY_PROFILES[this.tier];
  }

  getAutoFloorTier(): QualityTier {
    return this.minTier;
  }

  getAutoCeilingTier(): QualityTier {
    return this.maxTier;
  }

  setMode(mode: QualityMode): QualityTransition | null {
    const prevTier = this.tier;
    this.mode = mode;
    this.resetAdaptiveTimers();
    if (mode === 'auto') {
      const nextTier = detectInitialQualityTier(this.hardware);
      this.tier = nextTier;
      this.tierLockoutUntil.clear();
      this.activePlayingMs = 0;
      if (nextTier !== prevTier) {
        return { fromTier: prevTier, toTier: nextTier, reason: 'manual' };
      }
      return null;
    }

    const nextTier = clampQualityTier(mode);
    this.tier = nextTier;
    if (nextTier !== prevTier) {
      return { fromTier: prevTier, toTier: nextTier, reason: 'manual' };
    }
    return null;
  }

  private resetAdaptiveTimers(): void {
    this.healthyHoldMs = 0;
    this.constantLowMs = 0;
    this.severeLowMs = 0;
    this.probationDips = 0;
    this.dipSamples.length = 0;
    this.lastSampleWindowTs = -Infinity;
  }

  observe(sample: QualitySample): QualityTransition | null {
    if (this.mode !== 'auto') return null;
    if (this.minTier === this.maxTier) return null;
    if (!sample.isPlaying || sample.isHidden) {
      this.healthyHoldMs = Math.max(0, this.healthyHoldMs - 250);
      return null;
    }
    if (!isPlausibleFrameTime(sample.rawDtMs)) return null;

    const dtMs = sample.rawDtMs;
    this.activePlayingMs += dtMs;
    if (sample.frameCpuMs !== undefined && Number.isFinite(sample.frameCpuMs)) {
      this.cpuMsEma = this.hasCpuSample
        ? this.cpuMsEma * 0.88 + sample.frameCpuMs * 0.12
        : sample.frameCpuMs;
      this.hasCpuSample = true;
    }

    if (this.activePlayingMs < this.warmupMs) {
      return null;
    }

    const nowMs = sample.nowMs;
    const sampledNow = this.trySampleDipWindow(sample, nowMs);

    return (
      this.checkProbationRollback(sample, nowMs, sampledNow) ??
      this.checkDegradeTriggers(sample, nowMs, dtMs) ??
      this.checkUpgradeTrigger(sample, nowMs, dtMs)
    );
  }

  private trySampleDipWindow(sample: QualitySample, nowMs: number): boolean {
    if (nowMs - this.lastSampleWindowTs < this.sampleIntervalMs) return false;
    this.lastSampleWindowTs = nowMs;
    const isDip = sample.fpsInstant < this.oftenDipFps || sample.fpsEma < this.oftenDipFps;
    this.dipSamples.push({ ts: nowMs, isDip });
    const cutoff = nowMs - this.dipWindowMs;
    while (this.dipSamples.length > 0 && this.dipSamples[0].ts < cutoff) {
      this.dipSamples.shift();
    }
    return true;
  }

  private checkProbationRollback(
    sample: QualitySample,
    nowMs: number,
    sampledNow: boolean
  ): QualityTransition | null {
    const inProbation =
      this.lastUpgradeMs > -Infinity &&
      nowMs - this.lastUpgradeMs <= this.probationWindowMs;
    if (!inProbation || this.tier <= this.minTier) return null;
    if (sampledNow && sample.fpsInstant < this.oftenDipFps) {
      this.probationDips++;
    }
    if (sample.fpsEma >= this.probationRollbackFps && this.probationDips < 2) return null;

    const prev = this.tier;
    const next = (prev - 1) as QualityTier;
    this.tier = next;
    this.tierLockoutUntil.set(prev, nowMs + this.lockoutMs);
    this.lastUpgradeMs = -Infinity;
    this.lastDowngradeMs = nowMs;
    this.upgradeCooldownUntilMs = nowMs + this.downgradeToUpgradeCooldownMs;
    this.resetAdaptiveTimers();
    return { fromTier: prev, toTier: next, reason: 'probation_rollback' };
  }

  private checkDegradeTriggers(
    sample: QualitySample,
    nowMs: number,
    dtMs: number
  ): QualityTransition | null {
    if (this.tier <= this.minTier) return null;

    if (sample.fpsEma < this.severeLowFps) {
      this.severeLowMs += dtMs;
    } else {
      this.severeLowMs = Math.max(0, this.severeLowMs - dtMs * 0.5);
    }

    if (sample.fpsEma < this.constantLowFps) {
      this.constantLowMs += dtMs;
    } else {
      this.constantLowMs = Math.max(0, this.constantLowMs - dtMs * 0.5);
    }

    const settledFromPrevDowngrade =
      nowMs - this.lastDowngradeMs >= this.downgradeSettleMs;

    if (this.severeLowMs >= this.severeLowHoldMs && nowMs - this.lastDowngradeMs >= 900) {
      return this.stepDown(nowMs, 'severe_low_fps');
    }

    if (settledFromPrevDowngrade && this.constantLowMs >= this.constantLowHoldMs) {
      return this.stepDown(nowMs, 'constant_low_fps');
    }

    if (settledFromPrevDowngrade && this.dipSamples.length >= this.oftenMinSamples) {
      let dipCount = 0;
      for (let i = 0; i < this.dipSamples.length; i++) {
        if (this.dipSamples[i].isDip) dipCount++;
      }
      const ratio = dipCount / this.dipSamples.length;
      if (dipCount >= this.oftenMinDips && ratio >= this.oftenDipRatio) {
        return this.stepDown(nowMs, 'frequent_low_fps');
      }
    }

    return null;
  }

  private checkUpgradeTrigger(
    sample: QualitySample,
    nowMs: number,
    dtMs: number
  ): QualityTransition | null {
    if (this.tier >= this.maxTier) return null;

    const nextTier = (this.tier + 1) as QualityTier;
    const lockedUntil = this.tierLockoutUntil.get(nextTier) ?? -Infinity;
    const canConsiderUpgrade =
      nowMs >= this.upgradeCooldownUntilMs &&
      nowMs >= lockedUntil &&
      nowMs - this.lastDowngradeMs >= this.downgradeToUpgradeCooldownMs;

    if (!canConsiderUpgrade) {
      this.healthyHoldMs = 0;
      return null;
    }

    let recentDips = 0;
    for (let i = 0; i < this.dipSamples.length; i++) {
      if (this.dipSamples[i].isDip) recentDips++;
    }
    const recentDipRatio =
      this.dipSamples.length > 0 ? recentDips / this.dipSamples.length : 0;

    const cpuHealthy =
      !this.hasCpuSample || this.cpuMsEma <= this.upgradeMaxCpuMs;
    const frameHealthy =
      sample.fpsEma >= this.upgradeMinFpsEma &&
      sample.fpsInstant >= this.upgradeMinFpsInstant &&
      cpuHealthy &&
      recentDipRatio < 0.05;

    if (!frameHealthy) {
      this.healthyHoldMs = Math.max(0, this.healthyHoldMs - dtMs * 0.5);
      return null;
    }

    this.healthyHoldMs += dtMs;
    const requiredHoldMs =
      this.tier <= 2 ? this.upgradeHoldBaseMs : this.upgradeHoldUpperMs;
    if (this.healthyHoldMs < requiredHoldMs) return null;

    const prev = this.tier;
    this.tier = nextTier;
    this.lastUpgradeMs = nowMs;
    this.resetAdaptiveTimers();
    return { fromTier: prev, toTier: nextTier, reason: 'headroom_upgrade' };
  }

  private stepDown(
    nowMs: number,
    reason: 'constant_low_fps' | 'frequent_low_fps' | 'severe_low_fps'
  ): QualityTransition {
    const prev = this.tier;
    const next = Math.max(this.minTier, prev - 1) as QualityTier;
    this.tier = next;
    this.lastDowngradeMs = nowMs;
    this.lastUpgradeMs = -Infinity;
    this.upgradeCooldownUntilMs = nowMs + this.downgradeToUpgradeCooldownMs;
    this.resetAdaptiveTimers();
    return { fromTier: prev, toTier: next, reason };
  }
}
