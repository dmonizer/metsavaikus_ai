import {
  WORLD_HALF,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { minDistToSegments, randRange } from './seededGeometry';
import { estimateLocalSlope, isInsideAnyLake, minDistToStreams, sampleBaseDryTerrain } from './terrainSampling';
import type {
  ForestHutBlueprint,
  HutDecayState,
  LakeBlueprint,
  RoadSegmentBlueprint,
  StreamBlueprint,
  VillageBlueprint,
} from './types';

const FOREST_HUT_NAMES = [
  'Metsavahi hütt',
  'Lagunenud jahionn',
  'Unustatud saun',
  'Vana söepõletaja onn',
  'Samblane metsaonn',
  'Hüljatud palktalu',
];

/**
 * Generates 4-6 random abandoned decrepit huts hidden in dry forest with NO trails leading to them.
 */
export function generateAbandonedForestHuts(
  seed: number,
  rng: () => number,
  spawnX: number,
  spawnZ: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  streams: readonly StreamBlueprint[],
  villages: readonly VillageBlueprint[],
  roadSegments: readonly RoadSegmentBlueprint[]
): ForestHutBlueprint[] {
  const targetCount = 4 + Math.floor(rng() * 3); // 4..6 random forest huts
  const huts: ForestHutBlueprint[] = [];
  const decayPool: Array<Exclude<HutDecayState, 'intact'>> = ['sagging', 'roofless', 'ruins'];

  const allVillageHouses: Array<{ x: number; z: number }> = [];
  for (const v of villages) {
    for (const b of v.buildings) {
      allVillageHouses.push({ x: v.x + b.offsetX, z: v.z + b.offsetZ });
    }
  }

  for (let i = 0; i < targetCount; i++) {
    let found = false;
    let hx = 0;
    let hz = 0;

    for (let attempt = 0; attempt < 160; attempt++) {
      const cx = randRange(rng, -WORLD_HALF + 72, WORLD_HALF - 72);
      const cz = randRange(rng, -WORLD_HALF + 72, WORLD_HALF - 72);
      if (seed === 2026 && Math.hypot(cx + 100, cz + 100) < 30) continue;
      if (Math.hypot(cx - spawnX, cz - spawnZ) < 60) continue;

      // Strictly dry forest: no bog, no lakes, no streams, no road/trail access
      if (evaluateRawBogMask(cx, cz, bogLobes, bogBounds) > 0.02) continue;
      if (isInsideAnyLake(cx, cz, lakes, 26)) continue;
      if (minDistToStreams(cx, cz, streams) < 14) continue;
      if (minDistToSegments(cx, cz, roadSegments, false) < 28) continue;

      // Stay hidden away from villages and other forest huts
      if (allVillageHouses.some((vh) => Math.hypot(vh.x - cx, vh.z - cz) < 68)) continue;
      if (huts.some((other) => Math.hypot(other.x - cx, other.z - cz) < 75)) continue;

      const slope = estimateLocalSlope(cx, cz, hills, bogLobes, bogBounds);
      if (slope > 0.34) continue;

      hx = cx;
      hz = cz;
      found = true;
      break;
    }

    if (!found) continue;

    // Ensure rich visual diversity across sagging / roofless / ruins
    const decayState =
      i < 3 ? decayPool[i] : decayPool[Math.floor(rng() * decayPool.length)];
    const flattenHeight = sampleBaseDryTerrain(hx, hz, hills, bogLobes, bogBounds);

    huts.push({
      id: `forest_hut_${huts.length}`,
      name: FOREST_HUT_NAMES[huts.length % FOREST_HUT_NAMES.length],
      x: hx,
      z: hz,
      w: randRange(rng, 4.8, 6.4),
      d: randRange(rng, 4.2, 5.4),
      h: randRange(rng, 2.4, 2.85),
      rotY: randRange(rng, 0, Math.PI * 2),
      roofStyle: decayState === 'sagging' ? (rng() < 0.55 ? 'thatch' : 'shingle') : 'collapsed',
      decayState,
      clearingRadius: randRange(rng, 8.5, 11.5),
      flattenHeight,
    });
  }

  return huts;
}
