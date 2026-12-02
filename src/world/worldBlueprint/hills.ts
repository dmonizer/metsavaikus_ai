import {
  WORLD_HALF,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { randRange } from './seededGeometry';

/**
 * Generates Estonian moraine hills & ridges (kuppelmaastik) reaching 20-40m above SWAMP_WATER_Y
 * on the dry land outside the peat bog.
 */
export function generateEstonianHills(
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): HillMassifBlueprint[] {
  const hills: HillMassifBlueprint[] = [];
  const primaryCount = 4 + Math.floor(rng() * 3); // 4..6 tall hills (20..36m above water)
  const secondaryCount = 8 + Math.floor(rng() * 4); // 8..11 rolling hills (8..19m)

  const tryAddHill = (
    minH: number,
    maxH: number,
    minR: number,
    maxR: number,
    minSep: number
  ): void => {
    for (let attempt = 0; attempt < 90; attempt++) {
      const hx = randRange(rng, -WORLD_HALF + 105, WORLD_HALF - 105);
      const hz = randRange(rng, -WORLD_HALF + 105, WORLD_HALF - 105);
      // Must be well outside the bog so hills frame the bog rather than colliding with it
      if (evaluateRawBogMask(hx, hz, bogLobes, bogBounds) > 0.04) continue;
      // Keep tall summits gently away from immediate origin spawn area
      if (minH > 18 && Math.hypot(hx, hz) < 110) continue;

      if (hills.some((other) => Math.hypot(other.x - hx, other.z - hz) < minSep)) continue;

      const rx = randRange(rng, minR, maxR);
      const rz = randRange(rng, minR * 0.72, maxR * 0.96);
      const rot = randRange(rng, 0, Math.PI);
      const maxRDim = Math.max(rx, rz);
      hills.push({
        x: hx,
        z: hz,
        rx,
        rz,
        rot,
        cosRot: Math.cos(rot),
        sinRot: Math.sin(rot),
        height: randRange(rng, minH, maxH),
        exponent: randRange(rng, 1.22, 1.58),
        maxRSq: maxRDim * maxRDim,
      });
      return;
    }
  };

  for (let i = 0; i < primaryCount; i++) {
    tryAddHill(21.5, 32.5, 110, 175, 155);
  }
  for (let i = 0; i < secondaryCount; i++) {
    tryAddHill(7.5, 17.5, 65, 125, 95);
  }

  return hills;
}
