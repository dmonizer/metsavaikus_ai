import {
  SWAMP_WATER_Y,
  evaluateBaseDryLandFromNoise,
  evaluateRawBogMask,
  fbm,
  smoothstep,
  type WorldBounds2D,
} from '../terrainRelief';
import type { BogLobeBlueprint, HillMassifBlueprint } from '../terrainRelief';
import type { LakeBlueprint, RoadKind, RoadSegmentBlueprint, StreamBlueprint } from './types';
import { distToSegment2D } from './seededGeometry';

export function sampleBaseDryTerrain(
  x: number,
  z: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): number {
  const rawBog = evaluateRawBogMask(x, z, bogLobes, bogBounds);
  const nBase4 = fbm(x * 0.008, z * 0.008, 4);
  const nDetail2 = fbm(x * 0.03, z * 0.03, 2);
  return evaluateBaseDryLandFromNoise(x, z, nBase4, nDetail2, hills, rawBog);
}

/**
 * Samples effective terrain elevation including flat sphagnum bog depression so streams
 * entering the peat bog descend smoothly to SWAMP_WATER_Y at the bog edge instead of floating
 * above the bog plain like a raised aqueduct.
 */
export function sampleStreamGroundTerrain(
  x: number,
  z: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): number {
  const rawBog = evaluateRawBogMask(x, z, bogLobes, bogBounds);
  const nBase4 = fbm(x * 0.008, z * 0.008, 4);
  const nDetail2 = fbm(x * 0.03, z * 0.03, 2);
  let h = evaluateBaseDryLandFromNoise(x, z, nBase4, nDetail2, hills, rawBog);
  if (rawBog > 0.001) {
    const bogH = SWAMP_WATER_Y + 0.22 + nDetail2 * 0.09;
    const bogBlend = smoothstep(0.0, 0.68, rawBog);
    h = h * (1 - bogBlend) + bogH * bogBlend;
  }
  return h;
}

export function estimateLocalSlope(
  x: number,
  z: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): number {
  const hL = sampleBaseDryTerrain(x - 4, z, hills, bogLobes, bogBounds);
  const hR = sampleBaseDryTerrain(x + 4, z, hills, bogLobes, bogBounds);
  const hD = sampleBaseDryTerrain(x, z - 4, hills, bogLobes, bogBounds);
  const hU = sampleBaseDryTerrain(x, z + 4, hills, bogLobes, bogBounds);
  return Math.hypot((hR - hL) / 8, (hU - hD) / 8);
}

export function evaluateLakeNormDist(lk: LakeBlueprint, x: number, z: number): number {
  const dx = x - lk.x;
  const dz = z - lk.z;
  const lx = dx * lk.cosRot + dz * lk.sinRot;
  const lz = -dx * lk.sinRot + dz * lk.cosRot;
  const nx = lx / lk.rx;
  const nz = lz / lk.rz;
  const r = Math.hypot(nx, nz);
  const ang = Math.atan2(nz, nx);
  const wobble =
    1 +
    Math.sin(ang * 2 + lk.wobblePhase1) * lk.wobbleAmp +
    Math.cos(ang * 3 + lk.wobblePhase2) * (lk.wobbleAmp * 0.6);
  return r / wobble;
}

export function findLakeShoreRadiusAlongRay(lk: LakeBlueprint, dirX: number, dirZ: number): number {
  let lo = 4;
  let hi = Math.max(lk.rx, lk.rz) * (1.25 + lk.wobbleAmp * 1.6);
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) * 0.5;
    const nd = evaluateLakeNormDist(lk, lk.x + dirX * mid, lk.z + dirZ * mid);
    if (nd < 1.0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

export function isInsideAnyLake(x: number, z: number, lakes: readonly LakeBlueprint[], pad = 0): boolean {
  for (let i = 0; i < lakes.length; i++) {
    const lk = lakes[i];
    const maxR = Math.max(lk.rx, lk.rz) * (1.15 + lk.wobbleAmp) + pad;
    const dx = x - lk.x;
    const dz = z - lk.z;
    if (dx * dx + dz * dz < maxR * maxR) return true;
  }
  return false;
}

export function minDistToStreams(x: number, z: number, streams: readonly StreamBlueprint[]): number {
  let best = Infinity;
  for (let i = 0; i < streams.length; i++) {
    const st = streams[i];
    if (x < st.minX - 24 || x > st.maxX + 24 || z < st.minZ - 24 || z > st.maxZ + 24) continue;
    for (let j = 0; j < st.points.length - 1; j++) {
      const a = st.points[j];
      const b = st.points[j + 1];
      const d = distToSegment2D(x, z, a.x, a.z, b.x, b.z) - (a.halfWidth + b.halfWidth) * 0.5;
      if (d < best) best = d;
    }
  }
  return best;
}

export function distToRoadSegments(
  x: number,
  z: number,
  roadSegments: readonly RoadSegmentBlueprint[]
): { dist: number; isTrail: boolean; kind: RoadKind } {
  let minGravel = Infinity;
  let minTrack = Infinity;
  let minSingle = Infinity;
  for (let i = 0; i < roadSegments.length; i++) {
    const s = roadSegments[i];
    const currentMin = s.kind === 'gravel_road' ? minGravel : s.kind === 'forest_track' ? minTrack : minSingle;
    const pad = Math.min(currentMin, 14);
    if (x < s.minX - pad || x > s.maxX + pad || z < s.minZ - pad || z > s.maxZ + pad) continue;
    const d = distToSegment2D(x, z, s.ax, s.az, s.bx, s.bz);
    if (s.kind === 'gravel_road') {
      if (d < minGravel) minGravel = d;
    } else if (s.kind === 'forest_track') {
      if (d < minTrack) minTrack = d;
    } else if (d < minSingle) {
      minSingle = d;
    }
  }
  if (minGravel <= 3.6 || (minGravel <= minTrack + 1.2 && minGravel <= minSingle + 2.0)) {
    return { dist: minGravel, isTrail: false, kind: 'gravel_road' };
  }
  if (minTrack <= 1.85 || minTrack <= minSingle + 0.7) {
    return { dist: minTrack, isTrail: true, kind: 'forest_track' };
  }
  return { dist: minSingle, isTrail: true, kind: 'single_track' };
}

export function roadKindPriority(kind: RoadKind): number {
  if (kind === 'gravel_road') return 2;
  if (kind === 'forest_track') return 1;
  return 0;
}
