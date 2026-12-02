import {
  SWAMP_WATER_Y,
  WORLD_HALF,
  evaluateRawBogMask,
  smoothstep,
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { buildUniformGrid, clampWorld, randRange } from './seededGeometry';
import {
  distToRoadSegments,
  findLakeShoreRadiusAlongRay,
  isInsideAnyLake,
  minDistToStreams,
  sampleBaseDryTerrain,
  sampleStreamGroundTerrain,
} from './terrainSampling';
import {
  STREAM_SAMPLE_MARGIN,
  type LakeBlueprint,
  type RoadSegmentBlueprint,
  type StreamBlueprint,
  type StreamPointBlueprint,
  type StreamRegime,
} from './types';

const STREAM_NAMES = ['Allikaoja', 'Kivikraav', 'Metsaoja', 'Lätteoja'];

/**
 * Generates 2-3 narrow, shallow meandering Estonian woodland brooks (<= ~1m wide) draining from
 * higher slopes or gentle forest flats into freshwater lakes or the peat bog, strongly avoiding
 * main roads so road crossings are rare (and pass through culverts when they occur).
 */
export function generateDownhillStreams(
  seed: number,
  rng: () => number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  roadSegments: readonly RoadSegmentBlueprint[]
): StreamBlueprint[] {
  const streams: StreamBlueprint[] = [];
  const targetStreamCount = Math.min(3, Math.max(2, lakes.length + 1));

  // Build candidate destination targets: freshwater lakes first, then bog margins
  const targets: Array<{
    kind: 'lake' | 'bog';
    id: string | null;
    lake: LakeBlueprint | null;
    x: number;
    z: number;
    waterY: number;
  }> = [];

  for (const lk of lakes) {
    targets.push({
      kind: 'lake',
      id: lk.id,
      lake: lk,
      x: lk.x,
      z: lk.z,
      waterY: lk.waterY,
    });
  }

  // Add bog-margin outlet targets nearest to dry hills
  const sortedHills = [...hills].sort((a, b) => b.height - a.height);
  for (let hIdx = 0; hIdx < Math.min(4, sortedHills.length); hIdx++) {
    const hill = sortedHills[hIdx];
    const dx = (bogBounds.minX + bogBounds.maxX) * 0.5 - hill.x;
    const dz = (bogBounds.minZ + bogBounds.maxZ) * 0.5 - hill.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 10) continue;
    const ux = dx / dist;
    const uz = dz / dist;
    for (let step = 40; step < Math.min(dist, 340); step += 12) {
      const px = hill.x + ux * step;
      const pz = hill.z + uz * step;
      if (evaluateRawBogMask(px, pz, bogLobes, bogBounds) >= 0.52) {
        targets.push({
          kind: 'bog',
          id: null,
          lake: null,
          x: px + ux * 10,
          z: pz + uz * 10,
          waterY: SWAMP_WATER_Y + 0.02,
        });
        break;
      }
    }
  }

  for (let tIdx = 0; tIdx < targets.length && streams.length < targetStreamCount; tIdx++) {
    const target = targets[tIdx];
    // Vary desired stream character across the map:
    // Stream 0 prefers a steeper rocky cascade; Stream 1 prefers a gentle/moderate forest brook;
    // Stream 2 takes a varied woodland slope.
    const wantGentle = streams.length === 1;
    let bestStart: { x: number; z: number; h: number; drop: number; score: number } | null = null;

    // Search for a hillside or forest-flat spring 95..255m away from the target
    for (let attempt = 0; attempt < 130; attempt++) {
      const ang = randRange(rng, 0, Math.PI * 2);
      const dist = randRange(rng, 98, 250);
      const sx = target.x + Math.cos(ang) * dist;
      const sz = target.z + Math.sin(ang) * dist;
      if (Math.abs(sx) > WORLD_HALF - 85 || Math.abs(sz) > WORLD_HALF - 85) continue;
      if (seed === 2026 && Math.hypot(sx + 100, sz + 100) < 55) continue;
      if (evaluateRawBogMask(sx, sz, bogLobes, bogBounds) > 0.02) continue;
      if (isInsideAnyLake(sx, sz, lakes, 22)) continue;

      const sh = sampleBaseDryTerrain(sx, sz, hills, bogLobes, bogBounds);
      const drop = sh - target.waterY;
      if (drop < 1.6) continue;

      // Ensure midpoint and quarter points don't cross another lake, deep bog, or drop into a premature saddle
      const mx = (sx + target.x) * 0.5;
      const mz = (sz + target.z) * 0.5;
      if (target.kind === 'lake' && evaluateRawBogMask(mx, mz, bogLobes, bogBounds) > 0.12) continue;
      if (
        lakes.some(
          (lk) => lk.id !== target.id && isInsideAnyLake(mx, mz, [lk], 18)
        )
      ) {
        continue;
      }
      if (minDistToStreams(sx, sz, streams) < 55) continue;

      // Check intermediate heights along the ray so stream flows down a real hillside without hitting a deep valley below lake level
      const q1H = sampleBaseDryTerrain(sx * 0.72 + target.x * 0.28, sz * 0.72 + target.z * 0.28, hills, bogLobes, bogBounds);
      const midH = sampleBaseDryTerrain(mx, mz, hills, bogLobes, bogBounds);
      const q3H = sampleBaseDryTerrain(sx * 0.28 + target.x * 0.72, sz * 0.28 + target.z * 0.72, hills, bogLobes, bogBounds);
      if (q1H < target.waterY + 0.65 || midH < target.waterY + 0.45 || q3H < target.waterY + 0.22) continue;
      // Reject paths that must climb sharply over a tall ridge between spring and target
      if (q1H > sh + 3.5 || midH > sh + 2.5) continue;

      // Strongly penalize routes that cross or hug roads so road crossings are very rare
      let roadPenalty = 0;
      const checkSteps = 10;
      for (let cs = 0; cs <= checkSteps; cs++) {
        const f = cs / checkSteps;
        const rx = sx + (target.x - sx) * f;
        const rz = sz + (target.z - sz) * f;
        const rd = distToRoadSegments(rx, rz, roadSegments);
        if (!rd.isTrail) {
          if (rd.dist < 8.5) roadPenalty += 32;
          else if (rd.dist < 18) roadPenalty += 8;
        } else if (rd.dist < 5.5) {
          roadPenalty += 12;
        }
      }

      // Score according to desired character: steep cascade for first stream, gentler flat/woodland for second
      let score: number;
      if (wantGentle) {
        score = 14 - Math.abs(drop - 3.2) * 1.4 - Math.abs(dist - 150) * 0.025 - roadPenalty;
      } else {
        score = Math.min(drop, 26) - Math.abs(dist - 155) * 0.035 - roadPenalty;
      }
      if (!bestStart || score > bestStart.score) {
        bestStart = { x: sx, z: sz, h: sh, drop, score };
      }
    }

    if (!bestStart) continue;

    // Build naturally meandering downhill polyline from spring to exact lake/bog mouth
    const dirX = target.x - bestStart.x;
    const dirZ = target.z - bestStart.z;
    const totalLen = Math.hypot(dirX, dirZ);
    const ux = dirX / totalLen;
    const uz = dirZ / totalLen;
    const perpX = -uz;
    const perpZ = ux;

    // Exact directional shoreline crossing so stream enters lake ~5.5m inside shoreline cleanly
    let mouthDist = totalLen;
    if (target.lake) {
      const shoreR = findLakeShoreRadiusAlongRay(target.lake, -ux, -uz);
      mouthDist = Math.max(55, totalLen - Math.max(4, shoreR - 5.5));
    }

    // Estimate rough slope to tune meander character (gentle brooks meander strongly; steeper runs curve tighter around rocks)
    const approxGrade = bestStart.drop / Math.max(40, mouthDist);
    const isGentleMeander = approxGrade < 0.045;

    // Crisp control vertices (~5.2m apart) so organic S-bends and tight curves resolve smoothly
    const numPts = Math.max(22, Math.min(46, Math.round(mouthDist / 5.2)));
    const freq1 = isGentleMeander ? randRange(rng, 2.8, 4.4) : randRange(rng, 2.2, 3.6);
    const phase1 = randRange(rng, 0, Math.PI * 2);
    const amp1 = isGentleMeander ? randRange(rng, 10.5, 17.5) : randRange(rng, 6.0, 11.5);

    const freq2 = isGentleMeander ? randRange(rng, 6.2, 9.4) : randRange(rng, 5.4, 8.6);
    const phase2 = randRange(rng, 0, Math.PI * 2);
    const amp2 = isGentleMeander ? randRange(rng, 3.2, 5.6) : randRange(rng, 2.4, 4.4);

    const freq3 = randRange(rng, 11.0, 15.5);
    const phase3 = randRange(rng, 0, Math.PI * 2);
    const amp3 = randRange(rng, 1.1, 2.3);

    const rawPts: Array<{ x: number; z: number; sampledH: number }> = [];
    for (let i = 0; i < numPts; i++) {
      const t = i / (numPts - 1);
      // Taper meander smoothly to 0 before the lake shoreline so mouth enters cleanly
      const mouthStraight = t > 0.84 ? 1 - smoothstep(0.84, 0.98, t) : 1;
      const startEnv = smoothstep(0.0, 0.08, t);
      const env = startEnv * mouthStraight;
      const lateral =
        (Math.sin(t * Math.PI * freq1 + phase1) * amp1 +
          Math.sin(t * Math.PI * freq2 + phase2) * amp2 +
          Math.cos(t * Math.PI * freq3 + phase3) * amp3) *
        env;
      const px = clampWorld(bestStart.x + ux * (mouthDist * t) + perpX * lateral, 55);
      const pz = clampWorld(bestStart.z + uz * (mouthDist * t) + perpZ * lateral, 55);
      const sh = sampleStreamGroundTerrain(px, pz, hills, bogLobes, bogBounds);
      rawPts.push({ x: px, z: pz, sampledH: sh });
    }

    // Compute strictly non-increasing water surface profile that NEVER floats above natural ground
    const mouthY = target.waterY;
    const springY = Math.max(mouthY + 1.35, rawPts[0].sampledH - 0.16);
    const totalDrop = springY - mouthY;
    const meanGrade = totalDrop / Math.max(40, mouthDist);
    const regime: StreamRegime =
      meanGrade >= 0.052 ? 'cascade' : meanGrade >= 0.022 ? 'woodland' : 'flat';

    const waterYs = new Float64Array(numPts);
    const maxGroundY = new Float64Array(numPts);
    for (let i = 0; i < numPts; i++) {
      // Reserve at least 0.14m below natural terrain so stream always sits IN the earth, never like an aqueduct
      maxGroundY[i] = Math.max(mouthY, rawPts[i].sampledH - 0.14);
    }

    waterYs[0] = springY;
    waterYs[numPts - 1] = mouthY;

    // Reserve the final ~10% of the stream to level asymptotically into the lake surface
    const levelStartIdx = Math.max(2, numPts - 3);
    const minStepDrop = regime === 'flat' ? 0.010 : 0.020;

    // Forward pass: follow natural hillside ground downwards (never rising above terrain or previous vertex!)
    for (let i = 1; i < numPts - 1; i++) {
      const t = i / (numPts - 1);
      const linearY = springY + (mouthY - springY) * t;
      // Follow local terrain closely while staying strictly at or below ground
      let targetY = Math.min(maxGroundY[i], linearY * 0.45 + maxGroundY[i] * 0.55);
      if (i >= levelStartIdx) {
        const lt = (i - levelStartIdx + 1) / (numPts - levelStartIdx);
        targetY = Math.min(targetY, mouthY + Math.max(0.015, (targetY - mouthY) * (1 - lt * 0.85)));
      }
      const maxAllowed = waterYs[i - 1] - (i >= levelStartIdx ? 0.004 : minStepDrop);
      waterYs[i] = Math.max(mouthY + 0.006, Math.min(maxAllowed, targetY));
    }

    // Backward pass: ensure smooth descent all the way to mouthY (no flat trapped pools above sudden cliffs)
    for (let i = numPts - 2; i >= 1; i--) {
      const minAllowed = waterYs[i + 1] + (i >= levelStartIdx ? 0.003 : minStepDrop * 0.5);
      if (waterYs[i] < minAllowed) {
        waterYs[i] = Math.min(waterYs[i - 1] - 0.002, minAllowed);
      }
    }

    // One gentle smoothing pass that strictly preserves monotonicity AND stays <= maxGroundY
    for (let i = 1; i < numPts - 2; i++) {
      const sm = (waterYs[i - 1] + waterYs[i] * 2 + waterYs[i + 1]) * 0.25;
      const hi = Math.min(waterYs[i - 1] - 0.004, maxGroundY[i]);
      const lo = waterYs[i + 1] + 0.004;
      if (hi >= lo) {
        waterYs[i] = Math.max(lo, Math.min(hi, sm));
      }
    }

    // Pin the final vertex inside the lake exactly to mouthY and penultimate right at shoreline nearly flush
    waterYs[numPts - 1] = mouthY;
    if (waterYs[numPts - 2] > mouthY + 0.08) {
      waterYs[numPts - 2] = Math.min(waterYs[numPts - 3], mouthY + 0.035);
    }
    if (waterYs[numPts - 3] > waterYs[numPts - 2] + 0.35 && waterYs[numPts - 4] > waterYs[numPts - 2] + 0.1) {
      const targetPenult = Math.min(
        maxGroundY[numPts - 3],
        waterYs[numPts - 2] + Math.min(0.28, (waterYs[numPts - 4] - waterYs[numPts - 2]) * 0.45)
      );
      waterYs[numPts - 3] = Math.max(waterYs[numPts - 2], Math.min(waterYs[numPts - 4], targetPenult));
    }
    // Final strict monotonic downhill guard (never allow any vertex to flow uphill)
    for (let i = 1; i < numPts; i++) {
      if (waterYs[i] > waterYs[i - 1]) {
        waterYs[i] = waterYs[i - 1];
      }
      if (waterYs[i] < mouthY) {
        waterYs[i] = mouthY;
      }
    }
    waterYs[numPts - 1] = mouthY;

    const points: StreamPointBlueprint[] = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < numPts; i++) {
      const t = i / (numPts - 1);
      const prev = rawPts[Math.max(0, i - 1)];
      const next = rawPts[Math.min(numPts - 1, i + 1)];
      const fx = next.x - prev.x;
      const fz = next.z - prev.z;
      const fl = Math.hypot(fx, fz) || 1;

      const prevY = waterYs[Math.max(0, i - 1)];
      const nextY = waterYs[Math.min(numPts - 1, i + 1)];
      const segLen = Math.max(1.0, Math.hypot(next.x - prev.x, next.z - prev.z));
      const slope = Math.max(0, (prevY - nextY) / segLen);

      // Realistic narrow woodland brook: ~0.58m..1.00m wide (halfWidth 0.29..0.50m)
      // Gentle estuarine flare ONLY over final 10% where it enters the lake/bog
      const mouthFlare = t > 0.90 ? smoothstep(0.90, 1.0, t) * 0.38 : 0;
      const baseHalfW =
        regime === 'flat'
          ? 0.32 + t * 0.18
          : regime === 'cascade'
            ? 0.28 + t * 0.20
            : 0.30 + t * 0.19;
      const halfWidth = baseHalfW + mouthFlare;

      // Very shallow water: 9-20cm along brook so rocks/cobbles protrude; dips cleanly to ~30cm at lake mouth
      const baseDepth =
        regime === 'flat'
          ? 0.09 + t * 0.08
          : regime === 'cascade'
            ? 0.10 + t * 0.11
            : 0.11 + t * 0.10;
      const mouthDepthBoost = t > 0.88 ? smoothstep(0.88, 1.0, t) * 0.16 : 0;
      const depth = baseDepth + mouthDepthBoost;
      const bankPad = halfWidth + 4.2;

      const x = rawPts[i].x;
      const z = rawPts[i].z;
      if (x - bankPad < minX) minX = x - bankPad;
      if (x + bankPad > maxX) maxX = x + bankPad;
      if (z - bankPad < minZ) minZ = z - bankPad;
      if (z + bankPad > maxZ) maxZ = z + bankPad;

      points.push({
        x,
        z,
        waterY: waterYs[i],
        halfWidth,
        depth,
        slope,
        flowX: fx / fl,
        flowZ: fz / fl,
      });
    }

    streams.push({
      id: `stream_${streams.length}`,
      name: STREAM_NAMES[streams.length % STREAM_NAMES.length],
      regime,
      targetKind: target.kind,
      targetId: target.id,
      points,
      segmentGrid: buildUniformGrid(points.length - 1, i => {
        const a = points[i], b = points[i + 1];
        const pad = Math.max(a.halfWidth, b.halfWidth) + STREAM_SAMPLE_MARGIN;
        return {
          minX: Math.min(a.x, b.x) - pad, maxX: Math.max(a.x, b.x) + pad,
          minZ: Math.min(a.z, b.z) - pad, maxZ: Math.max(a.z, b.z) + pad,
        };
      }, 16, { minX, maxX, minZ, maxZ }),
      culverts: [],
      minX,
      maxX,
      minZ,
      maxZ,
    });
  }

  return streams;
}
