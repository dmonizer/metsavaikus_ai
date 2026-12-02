export type QualityTier = 0 | 1 | 2 | 3 | 4;
export type QualityMode = 'auto' | QualityTier;
export type QualityTierName = 'minimal' | 'low' | 'balanced' | 'high' | 'ultra';

export interface QualityProfile {
  tier: QualityTier;
  name: QualityTierName;
  maxRenderDist: number;
  minRenderDist: number;
  fogDensityScale: number;
  terrainLod0Dist: number;
  terrainLod1Dist: number;
  treeLod0Dist: number;
  treeLod1Dist: number;
  bushDist: number;
  understoryDist: number;
  boulderDist: number;
  bogDist: number;
  mushroomDist: number;
  grassMaxRing: 1 | 2 | 3 | 4;
  grassRing1Step: 1 | 2 | 3;
  grassRing2Step: 1 | 2 | 3;
  grassRing3Step: 1 | 2 | 3;
  grassRing4Step: 1 | 2 | 3;
  shadowExtent: number;
  shadowMinSkip: number;
  shadowMoveThreshSq: number;
  dprBoostMax: number;
  waterSimResolution: 0 | 128 | 256 | 512;
  waterSimSpan: number;
  waterSplashScale: number;
  waterReflectionScale: number;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  0: {
    tier: 0,
    name: 'minimal',
    maxRenderDist: 118,
    minRenderDist: 76,
    fogDensityScale: 1.08,
    terrainLod0Dist: 38,
    terrainLod1Dist: 78,
    treeLod0Dist: 26,
    treeLod1Dist: 58,
    bushDist: 60,
    understoryDist: 42,
    boulderDist: 72,
    bogDist: 74,
    mushroomDist: 28,
    grassMaxRing: 1,
    grassRing1Step: 2,
    grassRing2Step: 3,
    grassRing3Step: 3,
    grassRing4Step: 3,
    shadowExtent: 24,
    shadowMinSkip: 10,
    shadowMoveThreshSq: 4.5,
    dprBoostMax: 0.85,
    waterSimResolution: 0,
    waterSimSpan: 16,
    waterSplashScale: 0,
    waterReflectionScale: 0,
  },
  1: {
    tier: 1,
    name: 'low',
    maxRenderDist: 168,
    minRenderDist: 86,
    fogDensityScale: 1.03,
    terrainLod0Dist: 50,
    terrainLod1Dist: 102,
    treeLod0Dist: 32,
    treeLod1Dist: 78,
    bushDist: 88,
    understoryDist: 62,
    boulderDist: 104,
    bogDist: 108,
    mushroomDist: 36,
    grassMaxRing: 2,
    grassRing1Step: 2,
    grassRing2Step: 3,
    grassRing3Step: 3,
    grassRing4Step: 3,
    shadowExtent: 30,
    shadowMinSkip: 6,
    shadowMoveThreshSq: 3.0,
    dprBoostMax: 0.95,
    waterSimResolution: 128,
    waterSimSpan: 16,
    waterSplashScale: 0.4,
    waterReflectionScale: 0.5,
  },
  2: {
    tier: 2,
    name: 'balanced',
    maxRenderDist: 225,
    minRenderDist: 96,
    fogDensityScale: 1.0,
    terrainLod0Dist: 64,
    terrainLod1Dist: 128,
    treeLod0Dist: 40,
    treeLod1Dist: 100,
    bushDist: 124,
    understoryDist: 86,
    boulderDist: 146,
    bogDist: 150,
    mushroomDist: 46,
    grassMaxRing: 2,
    grassRing1Step: 1,
    grassRing2Step: 2,
    grassRing3Step: 3,
    grassRing4Step: 3,
    shadowExtent: 36,
    shadowMinSkip: 4,
    shadowMoveThreshSq: 2.25,
    dprBoostMax: 1.0,
    waterSimResolution: 256,
    waterSimSpan: 16,
    waterSplashScale: 0.7,
    waterReflectionScale: 0.75,
  },
  3: {
    tier: 3,
    name: 'high',
    maxRenderDist: 248,
    minRenderDist: 110,
    fogDensityScale: 0.92,
    terrainLod0Dist: 84,
    terrainLod1Dist: 164,
    treeLod0Dist: 56,
    treeLod1Dist: 132,
    bushDist: 168,
    understoryDist: 118,
    boulderDist: 188,
    bogDist: 194,
    mushroomDist: 58,
    grassMaxRing: 3,
    grassRing1Step: 1,
    grassRing2Step: 1,
    grassRing3Step: 2,
    grassRing4Step: 3,
    shadowExtent: 48,
    shadowMinSkip: 2,
    shadowMoveThreshSq: 1.2,
    dprBoostMax: 1.1,
    waterSimResolution: 512,
    waterSimSpan: 32,
    waterSplashScale: 1.0,
    waterReflectionScale: 1.0,
  },
  4: {
    tier: 4,
    name: 'ultra',
    maxRenderDist: 264,
    minRenderDist: 124,
    fogDensityScale: 0.86,
    terrainLod0Dist: 104,
    terrainLod1Dist: 192,
    treeLod0Dist: 72,
    treeLod1Dist: 156,
    bushDist: 208,
    understoryDist: 154,
    boulderDist: 220,
    bogDist: 226,
    mushroomDist: 72,
    grassMaxRing: 4,
    grassRing1Step: 1,
    grassRing2Step: 1,
    grassRing3Step: 1,
    grassRing4Step: 2,
    shadowExtent: 60,
    shadowMinSkip: 1,
    shadowMoveThreshSq: 0.7,
    dprBoostMax: 1.18,
    waterSimResolution: 512,
    waterSimSpan: 32,
    waterSplashScale: 1.25,
    waterReflectionScale: 1.0,
  },
};

export const QUALITY_TIER_ORDER: readonly QualityTier[] = [0, 1, 2, 3, 4];

export function clampQualityTier(tier: number): QualityTier {
  if (!Number.isFinite(tier)) return 2;
  const rounded = Math.round(tier);
  if (rounded <= 0) return 0;
  if (rounded >= 4) return 4;
  return rounded as QualityTier;
}

export function parseQualityMode(raw: string | null | undefined): QualityMode {
  if (!raw || raw === 'auto') return 'auto';
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 4) {
    return clampQualityTier(parsed);
  }
  return 'auto';
}

export function getQualityProfile(tier: QualityTier): QualityProfile {
  return QUALITY_PROFILES[clampQualityTier(tier)];
}
