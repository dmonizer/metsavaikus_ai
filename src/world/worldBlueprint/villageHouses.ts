import { evaluateRawBogMask, type BogLobeBlueprint, type HillMassifBlueprint, type WorldBounds2D } from '../terrainRelief';
import { makeRoadSegment, nearestPointOnSegments, randRange, subdivideCatmullRom } from './seededGeometry';
import { isInsideAnyLake, sampleBaseDryTerrain } from './terrainSampling';
import type { BuildingBlueprint, HutDecayState, LakeBlueprint, RoadKind, RoadSegmentBlueprint } from './types';

export interface VillageGenerationSite {
  hills: readonly HillMassifBlueprint[];
  bogLobes: readonly BogLobeBlueprint[];
  bogBounds: WorldBounds2D;
  lakes: readonly LakeBlueprint[];
  roadSegments: RoadSegmentBlueprint[];
}

export function pickDecayState(
  rng: () => number,
  villageAbandoned: boolean,
  isStarterHouse: boolean
): { decayState: HutDecayState; abandoned: boolean } {
  if (isStarterHouse) return { decayState: 'intact', abandoned: false };
  const roll = rng();
  if (villageAbandoned) {
    if (roll < 0.38) return { decayState: 'sagging', abandoned: true };
    if (roll < 0.72) return { decayState: 'roofless', abandoned: true };
    return { decayState: 'ruins', abandoned: true };
  }
  // Non-abandoned rural villages still contain a realistic mix of lived-in homes and decaying outbuildings/neighbors
  if (roll < 0.48) return { decayState: 'intact', abandoned: false };
  if (roll < 0.72) return { decayState: 'sagging', abandoned: true };
  if (roll < 0.88) return { decayState: 'roofless', abandoned: true };
  return { decayState: 'ruins', abandoned: true };
}

export function makeBuilding(
  rng: () => number,
  site: VillageGenerationSite,
  id: string,
  offsetX: number,
  offsetZ: number,
  worldX: number,
  worldZ: number,
  rotY: number,
  decayState: HutDecayState,
  abandoned: boolean,
  label: string,
  isPrimaryHouse: boolean
): BuildingBlueprint {
  const flattenHeight = sampleBaseDryTerrain(worldX, worldZ, site.hills, site.bogLobes, site.bogBounds);
  const roofStyle: BuildingBlueprint['roofStyle'] =
    decayState === 'roofless' || decayState === 'ruins'
      ? 'collapsed'
      : rng() < 0.52
        ? 'thatch'
        : 'shingle';
  return {
    id,
    offsetX,
    offsetZ,
    w: isPrimaryHouse ? randRange(rng, 8.2, 9.6) : randRange(rng, 6.2, 8.6),
    d: isPrimaryHouse ? randRange(rng, 6.0, 7.0) : randRange(rng, 5.0, 6.6),
    h: isPrimaryHouse ? randRange(rng, 2.9, 3.25) : randRange(rng, 2.55, 3.1),
    rotY,
    hasDoor: decayState !== 'ruins',
    hasChimney: decayState === 'intact' || (decayState === 'sagging' && rng() < 0.6),
    roofStyle,
    abandoned,
    decayState,
    label,
    clearingRadius: isPrimaryHouse ? randRange(rng, 18, 22) : randRange(rng, 14, 19),
    flattenHeight,
  };
}

function appendCurvedConnector(
  site: VillageGenerationSite,
  startX: number,
  startZ: number,
  midX: number,
  midZ: number,
  endX: number,
  endZ: number,
  kind: RoadKind
): void {
  const span = Math.hypot(endX - startX, endZ - startZ);
  const dx = (endX - startX) / Math.max(1, span);
  const dz = (endZ - startZ) / Math.max(1, span);
  const perpX = -dz;
  const perpZ = dx;
  const waveSign = Math.sin(startX * 0.031 + endZ * 0.027) >= 0 ? 1 : -1;
  const wiggle = kind === 'single_track' ? Math.min(8.5, span * 0.085) : Math.min(5.5, span * 0.045);

  const anchors =
    span > 46
      ? [
          { x: startX, z: startZ },
          {
            x: startX * 0.72 + midX * 0.28 + perpX * wiggle * waveSign,
            z: startZ * 0.72 + midZ * 0.28 + perpZ * wiggle * waveSign,
          },
          { x: midX, z: midZ },
          {
            x: midX * 0.28 + endX * 0.72 - perpX * wiggle * 0.85 * waveSign,
            z: midZ * 0.28 + endZ * 0.72 - perpZ * wiggle * 0.85 * waveSign,
          },
          { x: endX, z: endZ },
        ]
      : [
          { x: startX, z: startZ },
          { x: midX + perpX * wiggle * 0.45 * waveSign, z: midZ + perpZ * wiggle * 0.45 * waveSign },
          { x: endX, z: endZ },
        ];

  const stepsPerSpan = kind === 'single_track' ? 4 : 3;
  const smooth = subdivideCatmullRom(anchors, stepsPerSpan);
  for (let i = 0; i < smooth.length - 1; i++) {
    const a = smooth[i];
    const b = smooth[i + 1];
    const sx = (a.x + b.x) * 0.5;
    const sz = (a.z + b.z) * 0.5;
    if (evaluateRawBogMask(sx, sz, site.bogLobes, site.bogBounds) > 0.2) continue;
    if (isInsideAnyLake(sx, sz, site.lakes, 4)) continue;
    site.roadSegments.push(makeRoadSegment(a.x, a.z, b.x, b.z, kind));
  }
}

export function computeRoadFacingYaw(
  mainRoadSegs: readonly RoadSegmentBlueprint[],
  roadSegments: readonly RoadSegmentBlueprint[],
  hx: number,
  hz: number,
  fallbackYaw: number
): number {
  const nearestMain = nearestPointOnSegments(hx, hz, mainRoadSegs, true);
  const nearestAny = nearestPointOnSegments(hx, hz, roadSegments, false);
  const target = nearestMain.dist <= 135 ? nearestMain : nearestAny;
  if (!Number.isFinite(target.dist) || target.dist < 0.5) return fallbackYaw;
  return Math.atan2(target.x - hx, target.z - hz);
}

export function connectHouseTrail(
  rng: () => number,
  site: VillageGenerationSite,
  hx: number,
  hz: number,
  w: number,
  d: number,
  rotY: number,
  kind: RoadKind
): void {
  const nearest = nearestPointOnSegments(hx, hz, site.roadSegments, false);
  if (nearest.dist < 14 || nearest.dist > 260) return;
  const midJitterX = randRange(rng, -10, 10);
  const midJitterZ = randRange(rng, -10, 10);

  const fwdX = Math.sin(rotY);
  const fwdZ = Math.cos(rotY);
  const rightX = Math.cos(rotY);
  const rightZ = -Math.sin(rotY);
  const frontOffset = d * 0.5 + (kind === 'forest_track' ? 6.5 : 4.8);
  const frontX = hx + fwdX * frontOffset;
  const frontZ = hz + fwdZ * frontOffset;

  const toNearestX = nearest.x - hx;
  const toNearestZ = nearest.z - hz;
  const toNearestLen = Math.hypot(toNearestX, toNearestZ) || 1;
  const frontDot = (toNearestX * fwdX + toNearestZ * fwdZ) / toNearestLen;

  let mx: number;
  let mz: number;
  if (frontDot < -0.1) {
    const sideSign = toNearestX * rightX + toNearestZ * rightZ >= 0 ? 1 : -1;
    const sideClear = w * 0.5 + (kind === 'forest_track' ? 6.8 : 4.8);
    mx = hx + rightX * sideClear * sideSign + fwdX * (d * 0.35);
    mz = hz + rightZ * sideClear * sideSign + fwdZ * (d * 0.35);
  } else {
    mx = (frontX + nearest.x) * 0.5 + midJitterX;
    mz = (frontZ + nearest.z) * 0.5 + midJitterZ;
    const houseClear = Math.hypot(w * 0.5, d * 0.5) + 4.5;
    const md = Math.hypot(mx - hx, mz - hz);
    if (md < houseClear) {
      mx = frontX + fwdX * 4.5;
      mz = frontZ + fwdZ * 4.5;
    }
  }

  if (evaluateRawBogMask(mx, mz, site.bogLobes, site.bogBounds) > 0.15) return;
  if (isInsideAnyLake(mx, mz, site.lakes, 6)) return;
  appendCurvedConnector(site, nearest.x, nearest.z, mx, mz, frontX, frontZ, kind);
}
