import type { QualityProfile } from './qualityProfiles';

export interface TreeLodFadeBands {
  lod0InStart: number;
  lod0InEnd: number;
  lod0OutStart: number;
  lod0OutEnd: number;
  lod1InStart: number;
  lod1InEnd: number;
  lod1OutStart: number;
  lod1OutEnd: number;
  treeFadeStart: number;
  treeFadeEnd: number;
}

export function computeTreeLodFadeBands(
  lod0Dist: number,
  lod1Dist: number,
  fogDist: number
): TreeLodFadeBands {
  const treeFadeEnd = Math.min(Math.max(48, fogDist - 4), 236);
  const treeFadeStart = Math.max(32, treeFadeEnd - 42);

  const lod1Mid = Math.min(lod1Dist, treeFadeStart - 8);
  const lod1Half = Math.min(8, Math.max(3, (treeFadeStart - lod1Mid) * 0.45));
  const lod1InStart = Math.max(20, lod1Mid - lod1Half);
  const lod1InEnd = lod1Mid;
  const lod1OutStart = lod1Mid;
  const lod1OutEnd = lod1Mid + lod1Half;

  const lod0Mid = Math.min(lod0Dist, lod1InStart - 7);
  const lod0Half = Math.min(6, Math.max(2.5, (lod1InStart - lod0Mid) * 0.45));
  const lod0InStart = Math.max(12, lod0Mid - lod0Half);
  const lod0InEnd = lod0Mid;
  const lod0OutStart = lod0Mid;
  const lod0OutEnd = lod0Mid + lod0Half;

  return {
    lod0InStart,
    lod0InEnd,
    lod0OutStart,
    lod0OutEnd,
    lod1InStart,
    lod1InEnd,
    lod1OutStart,
    lod1OutEnd,
    treeFadeStart,
    treeFadeEnd,
  };
}

export interface QualityDistanceState {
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
}

function approachValue(cur: number, target: number, maxStep: number): number {
  const diff = target - cur;
  if (Math.abs(diff) <= maxStep) return target;
  return cur + Math.sign(diff) * maxStep;
}

export function createQualityDistanceState(profile: QualityProfile): QualityDistanceState {
  return {
    maxRenderDist: profile.maxRenderDist,
    minRenderDist: profile.minRenderDist,
    fogDensityScale: profile.fogDensityScale,
    terrainLod0Dist: profile.terrainLod0Dist,
    terrainLod1Dist: profile.terrainLod1Dist,
    treeLod0Dist: profile.treeLod0Dist,
    treeLod1Dist: profile.treeLod1Dist,
    bushDist: profile.bushDist,
    understoryDist: profile.understoryDist,
    boulderDist: profile.boulderDist,
    bogDist: profile.bogDist,
    mushroomDist: profile.mushroomDist,
  };
}

export function snapQualityDistanceState(
  state: QualityDistanceState,
  profile: QualityProfile
): void {
  state.maxRenderDist = profile.maxRenderDist;
  state.minRenderDist = profile.minRenderDist;
  state.fogDensityScale = profile.fogDensityScale;
  state.terrainLod0Dist = profile.terrainLod0Dist;
  state.terrainLod1Dist = profile.terrainLod1Dist;
  state.treeLod0Dist = profile.treeLod0Dist;
  state.treeLod1Dist = profile.treeLod1Dist;
  state.bushDist = profile.bushDist;
  state.understoryDist = profile.understoryDist;
  state.boulderDist = profile.boulderDist;
  state.bogDist = profile.bogDist;
  state.mushroomDist = profile.mushroomDist;
}

export function slewQualityDistanceState(
  state: QualityDistanceState,
  target: QualityProfile,
  dtSec: number,
  rateMps = 28
): void {
  const distStep = Math.max(0.05, rateMps * Math.max(0, dtSec));
  const fogStep = Math.max(0.002, 0.22 * Math.max(0, dtSec));
  state.maxRenderDist = approachValue(state.maxRenderDist, target.maxRenderDist, distStep);
  state.minRenderDist = approachValue(state.minRenderDist, target.minRenderDist, distStep);
  state.fogDensityScale = approachValue(state.fogDensityScale, target.fogDensityScale, fogStep);
  state.terrainLod0Dist = approachValue(state.terrainLod0Dist, target.terrainLod0Dist, distStep);
  state.terrainLod1Dist = approachValue(state.terrainLod1Dist, target.terrainLod1Dist, distStep);
  state.treeLod0Dist = approachValue(state.treeLod0Dist, target.treeLod0Dist, distStep);
  state.treeLod1Dist = approachValue(state.treeLod1Dist, target.treeLod1Dist, distStep);
  state.bushDist = approachValue(state.bushDist, target.bushDist, distStep);
  state.understoryDist = approachValue(state.understoryDist, target.understoryDist, distStep);
  state.boulderDist = approachValue(state.boulderDist, target.boulderDist, distStep);
  state.bogDist = approachValue(state.bogDist, target.bogDist, distStep);
  state.mushroomDist = approachValue(state.mushroomDist, target.mushroomDist, distStep);
}
