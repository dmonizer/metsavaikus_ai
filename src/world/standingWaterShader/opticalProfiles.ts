export type StandingWaterPresetId = 'bogPool' | 'freshwaterLake' | 'trailPuddle';

export interface StandingWaterPresetConfig {
  id: StandingWaterPresetId;
  /** 1.0 for lakes & bog pools; strictly 0.0 for sheltered trail rainwater puddles. */
  windWaveScale: number;
  /** 1.0 for terrain-synced bog swash, moderate for lakes, 0.0 for puddles. */
  swashScale: number;
  /** World-space organic multi-octave shoreline jitter amplitude (meters). */
  organicEdgeAmp: number;
  rainRippleScale: number;
  simNormalScale: number;
  shallowColor: [number, number, number];
  midColor: [number, number, number];
  deepColor: [number, number, number];
  foamTint: [number, number, number];
  shallowDepthM: number;
  deepDepthM: number;
  visibilityDepthM: number;
  minShallowAlpha: number;
  maxBodyAlpha: number;
  edgeFeatherM: number;
  fresnelMin: number;
  reflectionWeight: number;
  depthWrite: boolean;
}

export interface StandingWaterOpticalOverrides {
  shallowColor: [number, number, number];
  midColor: [number, number, number];
  deepColor: [number, number, number];
  foamTint: [number, number, number];
  shallowDepthM: number;
  deepDepthM: number;
  visibilityDepthM: number;
  minShallowAlpha: number;
  maxBodyAlpha: number;
}

export interface LakeOpticalProfile {
  clarity: number;
  visibilityDepthM: number;
  overrides: StandingWaterOpticalOverrides;
}

function hashLakeSeed(id: string, x: number, z: number): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const ix = Math.round(x * 13) | 0;
  const iz = Math.round(z * 17) | 0;
  h ^= ix >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  h ^= iz >>> 0;
  h = Math.imul(h, 16777619) >>> 0;
  return (h >>> 0) / 0x100000000;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): [number, number, number] {
  return [lerpNum(a[0], b[0], t), lerpNum(a[1], b[1], t), lerpNum(a[2], b[2], t)];
}

export function computeLakeOpticalProfile(
  lake: { id: string; x: number; z: number },
  lakeIndex: number,
  totalLakes: number
): LakeOpticalProfile {
  const h1 = hashLakeSeed(lake.id, lake.x, lake.z);

  let clarity: number;
  if (totalLakes >= 2) {
    const clampedIndex = Math.max(0, Math.min(totalLakes - 1, lakeIndex));
    const baseBand = clampedIndex / (totalLakes - 1);
    const jitter = (h1 - 0.5) * (0.42 / totalLakes);
    clarity = Math.max(0, Math.min(1, baseBand * 0.88 + 0.06 + jitter));
  } else {
    clarity = h1;
  }

  const visibilityDepthM = lerpNum(0.52, 2.35, Math.pow(clarity, 1.18));
  const shallowDepthM = lerpNum(0.22, 0.62, clarity);
  const deepDepthM = lerpNum(0.62, 2.45, clarity);
  const minShallowAlpha = lerpNum(0.36, 0.2, clarity);
  const maxBodyAlpha = lerpNum(0.995, 0.96, clarity);

  const murkyShallow: [number, number, number] = [0.076, 0.078, 0.042];
  const clearShallow: [number, number, number] = [0.068, 0.128, 0.106];
  const murkyMid: [number, number, number] = [0.036, 0.046, 0.026];
  const clearMid: [number, number, number] = [0.034, 0.084, 0.086];
  const murkyDeep: [number, number, number] = [0.015, 0.023, 0.016];
  const clearDeep: [number, number, number] = [0.016, 0.052, 0.072];
  const murkyFoam: [number, number, number] = [0.62, 0.59, 0.49];
  const clearFoam: [number, number, number] = [0.72, 0.78, 0.76];

  return {
    clarity,
    visibilityDepthM,
    overrides: {
      shallowColor: lerpRgb(murkyShallow, clearShallow, clarity),
      midColor: lerpRgb(murkyMid, clearMid, clarity),
      deepColor: lerpRgb(murkyDeep, clearDeep, clarity),
      foamTint: lerpRgb(murkyFoam, clearFoam, clarity),
      shallowDepthM,
      deepDepthM,
      visibilityDepthM,
      minShallowAlpha,
      maxBodyAlpha,
    },
  };
}

export const STANDING_WATER_PRESETS: Record<StandingWaterPresetId, StandingWaterPresetConfig> = {
  bogPool: {
    id: 'bogPool',
    windWaveScale: 1.0,
    swashScale: 1.0,
    organicEdgeAmp: 0.018,
    rainRippleScale: 1.0,
    simNormalScale: 1.65,
    shallowColor: [0.062, 0.031, 0.011],
    midColor: [0.028, 0.014, 0.005],
    deepColor: [0.013, 0.007, 0.003],
    foamTint: [0.56, 0.46, 0.36],
    shallowDepthM: 0.22,
    deepDepthM: 0.95,
    visibilityDepthM: 0.45,
    minShallowAlpha: 1.0,
    maxBodyAlpha: 1.0,
    edgeFeatherM: 0.036,
    fresnelMin: 0.035,
    reflectionWeight: 1.0,
    depthWrite: true,
  },
  freshwaterLake: {
    id: 'freshwaterLake',
    windWaveScale: 1.0,
    swashScale: 0.65,
    organicEdgeAmp: 0.046,
    rainRippleScale: 1.0,
    simNormalScale: 1.85,
    shallowColor: [0.072, 0.118, 0.092],
    midColor: [0.036, 0.076, 0.074],
    deepColor: [0.018, 0.048, 0.062],
    foamTint: [0.68, 0.74, 0.72],
    shallowDepthM: 0.42,
    deepDepthM: 1.5,
    visibilityDepthM: 1.15,
    minShallowAlpha: 0.26,
    maxBodyAlpha: 0.985,
    edgeFeatherM: 0.18,
    fresnelMin: 0.04,
    reflectionWeight: 0.94,
    depthWrite: false,
  },
  trailPuddle: {
    id: 'trailPuddle',
    windWaveScale: 0.0,
    swashScale: 0.0,
    organicEdgeAmp: 0.025,
    rainRippleScale: 1.15,
    simNormalScale: 1.9,
    shallowColor: [0.095, 0.074, 0.048],
    midColor: [0.056, 0.044, 0.030],
    deepColor: [0.034, 0.028, 0.020],
    foamTint: [0.64, 0.58, 0.48],
    shallowDepthM: 0.08,
    deepDepthM: 0.28,
    visibilityDepthM: 0.35,
    minShallowAlpha: 0.52,
    maxBodyAlpha: 0.88,
    edgeFeatherM: 0.045,
    fresnelMin: 0.055,
    reflectionWeight: 0.96,
    depthWrite: false,
  },
};
