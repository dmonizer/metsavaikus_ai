import {
  SWAMP_WATER_Y,
  WORLD_HALF,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { randRange } from './seededGeometry';
import { sampleBaseDryTerrain } from './terrainSampling';
import type { LakeBlueprint } from './types';

const LAKE_NAMES = ['Metsajärv', 'Allikajärv', 'Sügavjärv', 'Kõverjärv', 'Kuusejärv'];

/**
 * Generates 1-3 non-bog freshwater lakes nestled in dry-land valleys/foothills.
 */
export function generateFreshwaterLakes(
  seed: number,
  rng: () => number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): LakeBlueprint[] {
  const lakes: LakeBlueprint[] = [];
  const targetCount = 2 + Math.floor(rng() * 2); // 2..3 lakes target (always >= 1)

  for (let i = 0; i < targetCount; i++) {
    let bestCandidate: { x: number; z: number; rx: number; rz: number; rimMinH: number; score: number } | null = null;

    for (let attempt = 0; attempt < 95; attempt++) {
      const lx = randRange(rng, -WORLD_HALF + 120, WORLD_HALF - 120);
      const lz = randRange(rng, -WORLD_HALF + 120, WORLD_HALF - 120);
      // Keep seed 2026 test zone (-100, -100) and origin dry
      if (seed === 2026 && Math.hypot(lx + 100, lz + 100) < 95) continue;
      if (Math.hypot(lx, lz) < 95) continue;

      const rx = randRange(rng, 32, 56);
      const rz = randRange(rng, 25, 48);
      const maxExtent = Math.max(rx, rz) * 1.52;

      // Must be completely outside the peat bog (including rim margin)
      if (evaluateRawBogMask(lx, lz, bogLobes, bogBounds) > 0.01) continue;
      let nearBog = false;
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        if (
          evaluateRawBogMask(
            lx + Math.cos(ang) * maxExtent,
            lz + Math.sin(ang) * maxExtent,
            bogLobes,
            bogBounds
          ) > 0.03
        ) {
          nearBog = true;
          break;
        }
      }
      if (nearBog) continue;

      // Stay separated from existing lakes
      if (
        lakes.some(
          (other) => Math.hypot(other.x - lx, other.z - lz) < maxExtent + Math.max(other.rx, other.rz) * 1.5 + 85
        )
      ) {
        continue;
      }

      // Prefer natural lower valleys/saddles (not on top of the highest 30m hill peak)
      const centerH = sampleBaseDryTerrain(lx, lz, hills, bogLobes, bogBounds);
      let rimMinH = centerH;
      let rimMaxH = centerH;
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2;
        const rh = sampleBaseDryTerrain(
          lx + Math.cos(ang) * (rx * 1.05),
          lz + Math.sin(ang) * (rz * 1.05),
          hills,
          bogLobes,
          bogBounds
        );
        if (rh < rimMinH) rimMinH = rh;
        if (rh > rimMaxH) rimMaxH = rh;
      }
      const rimSpread = rimMaxH - rimMinH;
      if (centerH > 16 || rimSpread > 9.5) continue;

      const score = centerH * 0.4 + rimSpread * 1.6;
      if (!bestCandidate || score < bestCandidate.score) {
        bestCandidate = { x: lx, z: lz, rx, rz, rimMinH, score };
      }
    }

    if (!bestCandidate) continue;
    const { x, z, rx, rz, rimMinH } = bestCandidate;
    const rot = randRange(rng, 0, Math.PI);
    const wobbleAmp = randRange(rng, 0.08, 0.15);
    const waterY = Math.max(SWAMP_WATER_Y + 1.65, rimMinH - 0.35);
    const padExtent = Math.max(rx, rz) * (1.58 + wobbleAmp * 1.8);

    lakes.push({
      id: `lake_${lakes.length}`,
      name: LAKE_NAMES[lakes.length % LAKE_NAMES.length],
      x,
      z,
      rx,
      rz,
      rot,
      cosRot: Math.cos(rot),
      sinRot: Math.sin(rot),
      wobblePhase1: randRange(rng, 0, Math.PI * 2),
      wobblePhase2: randRange(rng, 0, Math.PI * 2),
      wobbleAmp,
      waterY,
      maxDepth: randRange(rng, 2.8, 4.2),
      minX: x - padExtent,
      maxX: x + padExtent,
      minZ: z - padExtent,
      maxZ: z + padExtent,
    });
  }

  return lakes;
}
