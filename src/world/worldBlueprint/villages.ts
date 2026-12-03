import {
  WORLD_HALF,
  evaluateRawBogMask,
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import {
  clampWorld,
  distToSegment2D,
  minDistToSegments,
  nearestPointOnSegments,
  randRange,
} from './seededGeometry';
import { estimateLocalSlope, isInsideAnyLake, minDistToStreams } from './terrainSampling';
import { computeRoadFacingYaw, connectHouseTrail, makeBuilding, pickDecayState, type VillageGenerationSite } from './villageHouses';
import type {
  BuildingBlueprint,
  LakeBlueprint,
  RoadSegmentBlueprint,
  StreamBlueprint,
  VillageBlueprint,
} from './types';

const VILLAGE_POOL: Array<{ id: string; name: string; estonianLabel: string }> = [
  { id: 'vana-kase', name: 'Vana-Kase Homestead', estonianLabel: 'Vana-Kase talu' },
  { id: 'metsakula', name: 'Metsaküla Hamlet', estonianLabel: 'Metsaküla' },
  { id: 'sookula', name: 'Sooküla Marsh Edge', estonianLabel: 'Sooküla' },
  { id: 'pohjamae', name: 'Põhjamäe Ridge', estonianLabel: 'Põhjamäe küla' },
  { id: 'kiviaru', name: 'Kiviaru Clearing', estonianLabel: 'Kiviaru' },
  { id: 'ojakula', name: 'Ojaküla Brookside', estonianLabel: 'Ojaküla' },
  { id: 'kuusiku', name: 'Kuusiku Farmsteads', estonianLabel: 'Kuusiku' },
  { id: 'allikmae', name: 'Allikmäe Heights', estonianLabel: 'Allikmäe' },
];

export const MIN_VILLAGE_HOUSE_SEPARATION = 100;

/**
 * Generates villages, each with 1-5 spread-out houses separated by >= 100m
 * in varied decay states, plus connecting rustic dirt trails.
 */
export function generateVillages(
  seed: number,
  rng: () => number,
  spawnX: number,
  spawnZ: number,
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D,
  lakes: readonly LakeBlueprint[],
  streams: readonly StreamBlueprint[],
  roadSegments: RoadSegmentBlueprint[]
): VillageBlueprint[] {
  const villageCount = 8 + Math.floor(rng() * 5);
  const villages: VillageBlueprint[] = [];
  const allHousePositions: Array<{ x: number; z: number; villageIdx: number }> = [];

  const mainRoadSegs = roadSegments.filter((s) => s.isMainRoad);
  const site: VillageGenerationSite = { hills, bogLobes, bogBounds, lakes, roadSegments };

  const isHouseSpotValid = (
    x: number,
    z: number,
    villageIdx: number,
    enforceStrictSameVillageSep: boolean
  ): boolean => {
    if (Math.abs(x) > WORLD_HALF - 65 || Math.abs(z) > WORLD_HALF - 65) return false;
    if (seed === 2026 && Math.hypot(x + 100, z + 100) < 28) return false;
    if (evaluateRawBogMask(x, z, bogLobes, bogBounds) > 0.03) return false;
    if (isInsideAnyLake(x, z, lakes, 24)) return false;
    if (minDistToStreams(x, z, streams) < 13) return false;
    if (minDistToSegments(x, z, mainRoadSegs, true) < 15.5) return false;
    for (let i = 0; i < roadSegments.length; i++) {
      const s = roadSegments[i];
      if (s.kind === 'gravel_road') continue;
      const minClear = s.kind === 'forest_track' ? 11.5 : 7.5;
      if (distToSegment2D(x, z, s.ax, s.az, s.bx, s.bz) < minClear) return false;
    }
    if (Math.hypot(x - spawnX, z - spawnZ) < 15) return false;

    const slope = estimateLocalSlope(x, z, hills, bogLobes, bogBounds);
    if (slope > 0.36) return false;

    for (let i = 0; i < allHousePositions.length; i++) {
      const other = allHousePositions[i];
      const d = Math.hypot(x - other.x, z - other.z);
      if (other.villageIdx === villageIdx) {
        if (enforceStrictSameVillageSep && d < MIN_VILLAGE_HOUSE_SEPARATION + 2) return false;
      } else if (d < 78) {
        return false;
      }
    }
    return true;
  };

  // Shuffle non-starter village names
  const nameOrder = [VILLAGE_POOL[0]];
  const restNames = VILLAGE_POOL.slice(1);
  for (let i = restNames.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = restNames[i];
    restNames[i] = restNames[j];
    restNames[j] = tmp;
  }
  nameOrder.push(...restNames);

  for (let vIdx = 0; vIdx < villageCount; vIdx++) {
    const nameIdx = vIdx === 0 ? 0 : 1 + (vIdx - 1) % restNames.length;
    const name = nameOrder[nameIdx];
    const meta = vIdx < nameOrder.length ? name : { ...name, id: `${name.id}_${vIdx}` };
    const isStarter = vIdx === 0;
    // Guarantee at least 1 abandoned village (vIdx === 2 or last) and rich mix
    const villageAbandoned = isStarter
      ? false
      : vIdx === villageCount - 1
        ? true
        : rng() < 0.45;

    // 1. Place primary house anchor for this village
    let anchorX = 0;
    let anchorZ = 0;
    let foundAnchor = false;

    if (isStarter) {
      // Place Vana-Kase primary homestead right near spawn road (clearly visible on start!)
      for (let attempt = 0; attempt < 60; attempt++) {
        const side = attempt % 2 === 0 ? -1 : 1;
        const ang = (attempt / 60) * Math.PI * 2;
        const cx =
          attempt < 10
            ? spawnX + side * (22 + attempt * 2.5)
            : spawnX + Math.cos(ang) * (24 + (attempt % 4) * 8);
        const cz =
          attempt < 10
            ? spawnZ - 26 + (attempt % 3) * 8
            : spawnZ + Math.sin(ang) * (24 + (attempt % 4) * 8);
        if (isHouseSpotValid(cx, cz, vIdx, true)) {
          anchorX = cx;
          anchorZ = cz;
          foundAnchor = true;
          break;
        }
      }
      if (!foundAnchor) {
        const nearestMain = nearestPointOnSegments(spawnX - 24, spawnZ - 24, mainRoadSegs, true);
        let fx = clampWorld(spawnX - 24, 70);
        let fz = clampWorld(spawnZ - 24, 70);
        if (nearestMain.dist < 18) {
          const dx = fx - nearestMain.x;
          const dz = fz - nearestMain.z;
          const len = Math.hypot(dx, dz) || 1;
          fx = clampWorld(nearestMain.x + (dx / len) * 20, 70);
          fz = clampWorld(nearestMain.z + (dz / len) * 20, 70);
        }
        anchorX = fx;
        anchorZ = fz;
        foundAnchor = true;
      }
    } else {
      for (let attempt = 0; attempt < 120; attempt++) {
        let cx: number;
        let cz: number;
        if (attempt < 75 && mainRoadSegs.length > 0 && vIdx % 3 !== 2) {
          // Bias villages within scenic country distance of the gravel road network
          const seg = mainRoadSegs[Math.floor(rng() * mainRoadSegs.length)];
          const t = rng();
          const rx = seg.ax + (seg.bx - seg.ax) * t;
          const rz = seg.az + (seg.bz - seg.az) * t;
          const ang = randRange(rng, 0, Math.PI * 2);
          const off = randRange(rng, 26, 155);
          cx = rx + Math.cos(ang) * off;
          cz = rz + Math.sin(ang) * off;
        } else {
          cx = randRange(rng, -WORLD_HALF + 85, WORLD_HALF - 85);
          cz = randRange(rng, -WORLD_HALF + 85, WORLD_HALF - 85);
        }

        // Keep village anchors well separated from each other
        if (villages.some((v) => Math.hypot(v.x - cx, v.z - cz) < 260)) continue;
        if (!isHouseSpotValid(cx, cz, vIdx, true)) continue;

        anchorX = cx;
        anchorZ = cz;
        foundAnchor = true;
        break;
      }
    }

    if (!foundAnchor) continue;

    const targetHouseCount = 1 + Math.floor(rng() * 5); // 1..5 houses per village
    const buildings: BuildingBlueprint[] = [];

    const h0State = pickDecayState(rng, villageAbandoned, isStarter);
    const randomH0RotY = isStarter ? 0 : randRange(rng, -Math.PI, Math.PI);
    const h0RotY =
      isStarter && seed === 2026
        ? 0
        : computeRoadFacingYaw(mainRoadSegs, roadSegments, anchorX, anchorZ, randomH0RotY);
    const h0Label = isStarter
      ? 'Peamaja (Farmhouse)'
      : h0State.decayState === 'intact'
        ? `${meta.estonianLabel} talu`
        : h0State.decayState === 'sagging'
          ? `${meta.estonianLabel} vana maja`
          : h0State.decayState === 'roofless'
            ? `${meta.estonianLabel} katuseta talu`
            : `${meta.estonianLabel} varemed`;

    const primaryBuilding = makeBuilding(
      rng,
      site,
      `${meta.id}_h0`,
      0,
      0,
      anchorX,
      anchorZ,
      h0RotY,
      h0State.decayState,
      h0State.abandoned,
      h0Label,
      true
    );
    buildings.push(primaryBuilding);
    allHousePositions.push({ x: anchorX, z: anchorZ, villageIdx: vIdx });
    connectHouseTrail(
      rng,
      site,
      anchorX,
      anchorZ,
      primaryBuilding.w,
      primaryBuilding.d,
      primaryBuilding.rotY,
      'forest_track'
    );

    // Additional houses (1..4 more), each strictly >= 100m from every other house in the same village
    const HOUSE_ROLE_LABELS = ['Kõrvaltalu', 'Saunamaja', 'Ait', 'Metsatalu'];
    for (let hIdx = 1; hIdx < targetHouseCount; hIdx++) {
      let hx = 0;
      let hz = 0;
      let placed = false;

      for (let attempt = 0; attempt < 110; attempt++) {
        // Search rings 105..235m around village anchor (Estonian sprawling hajaküla layout)
        const ang = randRange(rng, 0, Math.PI * 2);
        const dist = randRange(rng, MIN_VILLAGE_HOUSE_SEPARATION + 6, 235);
        const cx = anchorX + Math.cos(ang) * dist;
        const cz = anchorZ + Math.sin(ang) * dist;
        if (!isHouseSpotValid(cx, cz, vIdx, true)) continue;
        hx = cx;
        hz = cz;
        placed = true;
        break;
      }

      if (!placed) break;

      const hState = pickDecayState(rng, villageAbandoned, false);
      const role = HOUSE_ROLE_LABELS[(hIdx - 1) % HOUSE_ROLE_LABELS.length];
      const hLabel =
        hState.decayState === 'ruins'
          ? `${meta.estonianLabel} varemed`
          : `${meta.estonianLabel} · ${role}`;

      const randomRotY = randRange(rng, -Math.PI, Math.PI);
      const houseRotY = computeRoadFacingYaw(mainRoadSegs, roadSegments, hx, hz, randomRotY);
      const secondaryBuilding = makeBuilding(
        rng,
        site,
        `${meta.id}_h${hIdx}`,
        hx - anchorX,
        hz - anchorZ,
        hx,
        hz,
        houseRotY,
        hState.decayState,
        hState.abandoned,
        hLabel,
        false
      );
      buildings.push(secondaryBuilding);
      allHousePositions.push({ x: hx, z: hz, villageIdx: vIdx });
      connectHouseTrail(
        rng,
        site,
        hx,
        hz,
        secondaryBuilding.w,
        secondaryBuilding.d,
        secondaryBuilding.rotY,
        'single_track'
      );
    }

    const anchorFlattenH = buildings[0].flattenHeight;
    villages.push({
      id: meta.id,
      name: meta.name,
      estonianLabel: meta.estonianLabel,
      x: anchorX,
      z: anchorZ,
      clearingRadius: buildings[0].clearingRadius,
      abandoned: villageAbandoned,
      hasWell: isStarter || rng() < 0.72,
      wellOffsetX: 10.2,
      wellOffsetZ: 5.5,
      hasCampfire: isStarter || rng() < 0.78,
      campfireOffsetX: -9.5,
      campfireOffsetZ: 7.5,
      campfireLit: isStarter,
      flattenHeight: anchorFlattenH,
      buildings,
    });
  }

  return villages;
}
