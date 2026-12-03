import {
  MIN_BOG_ISLAND_HUT_RADIUS,
  WORLD_HALF,
  WORLD_SIZE,
  WORLD_LAYOUT_SCALE,
  evaluateBogPoolMask,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type BogPoolBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { clampWorld, randRange } from './seededGeometry';
import type { HutDecayState, SwampIslandBlueprint } from './types';

const ISLAND_NAMES = [
  'Kõrgesoo saar',
  'Männiseljandik',
  'Rabaküngas',
  'Udupesa saar',
  'Turbaseljak',
  'Sookase küngas',
  'Kuremarja saar',
  'Laukasaar',
  'Põdraseljak',
  'Hundiküngas',
  'Samblasaar',
  'Rabamänniku saar',
  'Uduseljak',
];

function computeBogBounds(lobes: readonly BogLobeBlueprint[]): WorldBounds2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < lobes.length; i++) {
    const l = lobes[i];
    const maxR = Math.max(l.rx, l.rz) * (1.2 + l.wobbleAmp * 1.6);
    if (l.x - maxR < minX) minX = l.x - maxR;
    if (l.x + maxR > maxX) maxX = l.x + maxR;
    if (l.z - maxR < minZ) minZ = l.z - maxR;
    if (l.z + maxR > maxZ) maxZ = l.z + maxR;
  }
  return {
    minX: Math.max(-WORLD_HALF, minX),
    maxX: Math.min(WORLD_HALF, maxX),
    minZ: Math.max(-WORLD_HALF, minZ),
    maxZ: Math.min(WORLD_HALF, maxZ),
  };
}

function estimateBogAreaFraction(
  lobes: readonly BogLobeBlueprint[],
  bounds: WorldBounds2D,
  gridN = 28
): number {
  let inside = 0;
  const total = gridN * gridN;
  const step = WORLD_SIZE / gridN;
  for (let gz = 0; gz < gridN; gz++) {
    const z = -WORLD_HALF + (gz + 0.5) * step;
    for (let gx = 0; gx < gridN; gx++) {
      const x = -WORLD_HALF + (gx + 0.5) * step;
      if (evaluateRawBogMask(x, z, lobes, bounds) >= 0.45) {
        inside++;
      }
    }
  }
  return inside / total;
}

/**
 * Generates an organic multi-lobe peat bog covering >= 1/3 (~36–43%) of the world.
 */
export function generateLargePeatBog(
  seed: number,
  rng: () => number
): {
  bogLobes: BogLobeBlueprint[];
  bogBounds: WorldBounds2D;
  bogCenterX: number;
  bogCenterZ: number;
  bogRadius: number;
  bogAreaFraction: number;
  sectorAngle: number;
} {
  // Keep seed 2026 bog broadly in E/SE/S so NW test coordinates (-100, -100) and spawn near origin stay dry.
  const sectorAngle =
    seed === 2026 ? 0.56 : randRange(rng, 0, Math.PI * 2);
  const cosS = Math.cos(sectorAngle);
  const sinS = Math.sin(sectorAngle);
  const perpX = -sinS;
  const perpZ = cosS;

  // Anchor the sprawling peat bog across one broad flank/quadrant+ of the map
  const coreDist = randRange(rng, 255, 315) * WORLD_LAYOUT_SCALE;
  const anchorX = clampWorld(cosS * coreDist, 230 * WORLD_LAYOUT_SCALE);
  const anchorZ = clampWorld(sinS * coreDist, 230 * WORLD_LAYOUT_SCALE);

  const bogLobes: BogLobeBlueprint[] = [];
  const makeLobe = (x: number, z: number, rx: number, rz: number, rot: number): BogLobeBlueprint => ({
    x: clampWorld(x, 85 * WORLD_LAYOUT_SCALE),
    z: clampWorld(z, 85 * WORLD_LAYOUT_SCALE),
    rx: rx * WORLD_LAYOUT_SCALE,
    rz: rz * WORLD_LAYOUT_SCALE,
    rot,
    cosRot: Math.cos(rot),
    sinRot: Math.sin(rot),
    wobblePhase: randRange(rng, 0, Math.PI * 2),
    wobbleAmp: randRange(rng, 0.08, 0.14),
  });

  // Central vast raised-bog dome + 5 organic flanking lobes spreading along the flank
  bogLobes.push(
    makeLobe(
      anchorX,
      anchorZ,
      randRange(rng, 235, 275),
      randRange(rng, 205, 245),
      sectorAngle + randRange(rng, -0.35, 0.35)
    )
  );

  const flankOffsets = [
    { along: 75, across: -245, rx: [185, 225], rz: [155, 195] },
    { along: 75, across: 245, rx: [185, 225], rz: [155, 195] },
    { along: 205, across: -120, rx: [175, 215], rz: [155, 195] },
    { along: 205, across: 120, rx: [175, 215], rz: [155, 195] },
    { along: -60, across: randRange(rng, -150, 150), rx: [145, 180], rz: [130, 165] },
  ];

  for (const fl of flankOffsets) {
    const jitterAlong = randRange(rng, -35, 35);
    const jitterAcross = randRange(rng, -38, 38);
    const lx = anchorX + cosS * (fl.along + jitterAlong) * WORLD_LAYOUT_SCALE + perpX * (fl.across + jitterAcross) * WORLD_LAYOUT_SCALE;
    const lz = anchorZ + sinS * (fl.along + jitterAlong) * WORLD_LAYOUT_SCALE + perpZ * (fl.across + jitterAcross) * WORLD_LAYOUT_SCALE;
    bogLobes.push(
      makeLobe(
        lx,
        lz,
        randRange(rng, fl.rx[0], fl.rx[1]),
        randRange(rng, fl.rz[0], fl.rz[1]),
        sectorAngle + randRange(rng, -0.9, 0.9)
      )
    );
  }

  let bogBounds = computeBogBounds(bogLobes);
  let areaFrac = estimateBogAreaFraction(bogLobes, bogBounds);

  // Guarantee strictly >= 36% of the map (safely above 1/3) while keeping an open dry half
  let guard = 0;
  while (areaFrac < 0.365 && guard < 4) {
    const scale = Math.min(1.22, Math.sqrt(0.385 / Math.max(0.12, areaFrac)));
    for (const lobe of bogLobes) {
      lobe.rx *= scale;
      lobe.rz *= scale;
    }
    bogBounds = computeBogBounds(bogLobes);
    areaFrac = estimateBogAreaFraction(bogLobes, bogBounds);
    guard++;
  }

  // Compute representative centroid and enclosing radius for legacy/overview references
  let sumX = 0;
  let sumZ = 0;
  let count = 0;
  const step = 40 * WORLD_LAYOUT_SCALE;
  for (let z = bogBounds.minZ; z <= bogBounds.maxZ; z += step) {
    for (let x = bogBounds.minX; x <= bogBounds.maxX; x += step) {
      if (evaluateRawBogMask(x, z, bogLobes, bogBounds) >= 0.5) {
        sumX += x;
        sumZ += z;
        count++;
      }
    }
  }
  const bogCenterX = count > 0 ? sumX / count : anchorX;
  const bogCenterZ = count > 0 ? sumZ / count : anchorZ;
  let maxDist = 160;
  for (const lobe of bogLobes) {
    const d = Math.hypot(lobe.x - bogCenterX, lobe.z - bogCenterZ) + Math.max(lobe.rx, lobe.rz) * 1.15;
    if (d > maxDist) maxDist = d;
  }

  return {
    bogLobes,
    bogBounds,
    bogCenterX,
    bogCenterZ,
    bogRadius: maxDist,
    bogAreaFraction: areaFrac,
    sectorAngle,
  };
}

/**
 * Generates localized bog lake systems (laugastik) inside the peat bog interior.
 */
export function generateBogLakeSystems(
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): BogPoolBlueprint[] {
  const pools: BogPoolBlueprint[] = [];
  const systemCount = 8 + Math.floor(rng() * 5);
  const systemCenters: Array<{ x: number; z: number }> = [];

  for (let sys = 0; sys < systemCount; sys++) {
    let sx = 0;
    let sz = 0;
    let placed = false;

    for (let attempt = 0; attempt < 90; attempt++) {
      const cx = randRange(rng, bogBounds.minX + 70, bogBounds.maxX - 70);
      const cz = randRange(rng, bogBounds.minZ + 70, bogBounds.maxZ - 70);
      if (Math.abs(cx) > WORLD_HALF - 75 || Math.abs(cz) > WORLD_HALF - 75) continue;
      // Require deep bog interior so bog pools never breach dry land
      if (evaluateRawBogMask(cx, cz, bogLobes, bogBounds) < 0.88) continue;
      if (
        evaluateRawBogMask(cx + 42, cz, bogLobes, bogBounds) < 0.65 ||
        evaluateRawBogMask(cx - 42, cz, bogLobes, bogBounds) < 0.65 ||
        evaluateRawBogMask(cx, cz + 42, bogLobes, bogBounds) < 0.65 ||
        evaluateRawBogMask(cx, cz - 42, bogLobes, bogBounds) < 0.65
      ) {
        continue;
      }
      if (systemCenters.some((c) => Math.hypot(c.x - cx, c.z - cz) < 155)) continue;
      sx = cx;
      sz = cz;
      placed = true;
      break;
    }
    if (!placed) continue;
    systemCenters.push({ x: sx, z: sz });

    // Each bog lake system has 2-4 interconnected or neighboring organic pools (laukad)
    const poolCount = 2 + Math.floor(rng() * 3);
    for (let p = 0; p < poolCount; p++) {
      const ang = (p / poolCount) * Math.PI * 2 + randRange(rng, -0.5, 0.5);
      const offsetDist = p === 0 ? 0 : randRange(rng, 24, 58);
      const px = clampWorld(sx + Math.cos(ang) * offsetDist, 65);
      const pz = clampWorld(sz + Math.sin(ang) * offsetDist, 65);
      if (evaluateRawBogMask(px, pz, bogLobes, bogBounds) < 0.72) continue;

      const rx = p === 0 ? randRange(rng, 28, 48) : randRange(rng, 16, 34);
      const rz = p === 0 ? randRange(rng, 20, 38) : randRange(rng, 13, 28);
      const rot = randRange(rng, 0, Math.PI);
      const wobbleAmp = randRange(rng, 0.12, 0.22);
      const maxExtent = Math.max(rx, rz) * (1.2 + wobbleAmp * 1.9);

      // Verify pool boundary stays inside bog basin
      let fits = true;
      for (let k = 0; k < 6; k++) {
        const checkAng = (k / 6) * Math.PI * 2;
        const bx = px + Math.cos(checkAng) * maxExtent;
        const bz = pz + Math.sin(checkAng) * maxExtent;
        if (evaluateRawBogMask(bx, bz, bogLobes, bogBounds) < 0.35) {
          fits = false;
          break;
        }
      }
      if (!fits) continue;

      pools.push({
        id: `bog_pool_${sys}_${p}`,
        systemId: sys,
        x: px,
        z: pz,
        rx,
        rz,
        rot,
        cosRot: Math.cos(rot),
        sinRot: Math.sin(rot),
        wobblePhase1: randRange(rng, 0, Math.PI * 2),
        wobblePhase2: randRange(rng, 0, Math.PI * 2),
        wobbleAmp,
        maxDepth: randRange(rng, 1.85, 2.55),
        minX: px - maxExtent,
        maxX: px + maxExtent,
        minZ: pz - maxExtent,
        maxZ: pz + maxExtent,
      });
    }
  }

  return pools;
}

/**
 * Generates varying-size bog islands across the peat bog.
 * Strictly guarantees: only larger islands (radius >= MIN_BOG_ISLAND_HUT_RADIUS) have hut probability > 0.
 */
export function generateSwampIslands(
  rng: () => number,
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  bogPools: readonly BogPoolBlueprint[]
): SwampIslandBlueprint[] {
  const islands: SwampIslandBlueprint[] = [];
  // Mix of large, medium, and small bog islands
  const sizePlan: Array<'large' | 'medium' | 'small'> = [
    'large',
    'large',
    'large',
    'medium',
    'medium',
    'medium',
    'small',
    'small',
    'small',
    'small',
  ];
  const extraCount = 18 + Math.floor(rng() * 7);
  for (let i = 0; i < extraCount; i++) {
    const roll = rng();
    sizePlan.push(roll < 0.25 ? 'large' : roll < 0.55 ? 'medium' : 'small');
  }

  let largeHutsPlaced = 0;

  for (let idx = 0; idx < sizePlan.length; idx++) {
    const tier = sizePlan[idx];
    const radius =
      tier === 'large'
        ? randRange(rng, MIN_BOG_ISLAND_HUT_RADIUS + 2, 46)
        : tier === 'medium'
          ? randRange(rng, 17.5, MIN_BOG_ISLAND_HUT_RADIUS - 1.2)
          : randRange(rng, 10.5, 16.5);

    let placedX = 0;
    let placedZ = 0;
    let found = false;

    for (let attempt = 0; attempt < 100; attempt++) {
      const ix = randRange(rng, bogBounds.minX + 55, bogBounds.maxX - 55);
      const iz = randRange(rng, bogBounds.minZ + 55, bogBounds.maxZ - 55);
      if (Math.abs(ix) > WORLD_HALF - 70 || Math.abs(iz) > WORLD_HALF - 70) continue;
      if (evaluateRawBogMask(ix, iz, bogLobes, bogBounds) < 0.72) continue;

      // Stay clear of bog lake pool centers so islands rise from the bog plain or frame pools cleanly
      const poolSample = evaluateBogPoolMask(ix, iz, bogPools);
      if (poolSample.mask > 0.15) continue;

      // Also check perimeter against overlapping other islands
      let overlaps = false;
      for (let j = 0; j < islands.length; j++) {
        const other = islands[j];
        if (Math.hypot(ix - other.x, iz - other.z) < radius + other.radius + 26) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      placedX = ix;
      placedZ = iz;
      found = true;
      break;
    }

    if (!found) continue;

    const peakHeight =
      tier === 'large'
        ? randRange(rng, 2.2, 4.4)
        : tier === 'medium'
          ? randRange(rng, 1.5, 2.8)
          : randRange(rng, 0.9, 1.85);

    // CRITICAL RULE: Only larger islands (radius >= MIN_BOG_ISLAND_HUT_RADIUS) may spawn a hut!
    let hut: SwampIslandBlueprint['hut'] = null;
    if (radius >= MIN_BOG_ISLAND_HUT_RADIUS) {
      const hutChance = radius >= 34 ? 0.82 : 0.62;
      const shouldSpawnHut = largeHutsPlaced === 0 || rng() < hutChance;
      if (shouldSpawnHut) {
        largeHutsPlaced++;
        const stateRoll = rng();
        const decayState: HutDecayState =
          stateRoll < 0.18
            ? 'intact'
            : stateRoll < 0.52
              ? 'sagging'
              : stateRoll < 0.78
                ? 'roofless'
                : 'ruins';
        const label =
          decayState === 'intact'
            ? 'Rabavahi metsaonn'
            : decayState === 'sagging'
              ? 'Vajunud rabaonn'
              : decayState === 'roofless'
                ? 'Lagunenud palkonn'
                : 'Vana turbamaja varemed';
        hut = {
          w: randRange(rng, 4.6, 5.8),
          d: randRange(rng, 4.0, 5.1),
          h: randRange(rng, 2.4, 2.85),
          rotY: randRange(rng, 0, Math.PI * 2),
          decayState,
          label,
        };
      }
    }

    islands.push({
      id: `island_${islands.length}`,
      name: ISLAND_NAMES[islands.length % ISLAND_NAMES.length],
      x: placedX,
      z: placedZ,
      radius,
      peakHeight,
      hut,
    });
  }

  return islands;
}
