import { createSeededRandom } from './seededRandom';
import { ROAD_STYLES } from './roadStyles';
import {
  generateBogLakeSystems,
  generateLargePeatBog,
  generateSwampIslands,
} from './worldBlueprint/bog';
import { generateAbandonedForestHuts } from './worldBlueprint/forestHuts';
import { generateEstonianHills } from './worldBlueprint/hills';
import {
  detourTracksAroundHouses,
  relocateHouseOffRoad,
  type HouseObstacle,
} from './worldBlueprint/houseDetours';
import { generateFreshwaterLakes } from './worldBlueprint/lakes';
import { generateRoadNetwork, populateRoadSegmentCants } from './worldBlueprint/roadNetwork';
import { buildUniformGrid, randRange } from './worldBlueprint/seededGeometry';
import { populateStreamCulverts } from './worldBlueprint/streamCulverts';
import { generateDownhillStreams } from './worldBlueprint/streams';
import { sampleBaseDryTerrain } from './worldBlueprint/terrainSampling';
import { generateBoardwalkLinks, generateWoodlandTracksAndFootpaths } from './worldBlueprint/trails';
import { generateVillages } from './worldBlueprint/villages';
import type { BuildingPadBlueprint, MajorStructureSiteBlueprint, WorldBlueprint } from './worldBlueprint/types';

export { STREAM_SAMPLE_MARGIN } from './worldBlueprint/types';
export { MIN_VILLAGE_HOUSE_SEPARATION } from './worldBlueprint/villages';
export { detourTracksAroundHouses, relocateHouseOffRoad } from './worldBlueprint/houseDetours';
export type { HouseObstacle } from './worldBlueprint/houseDetours';
export type {
  BuildingBlueprint,
  BuildingPadBlueprint,
  ForestHutBlueprint,
  HutDecayState,
  LakeBlueprint,
  MajorStructureArchetype,
  MajorStructureSiteBlueprint,
  RoadKind,
  RoadSegmentBlueprint,
  RoadShapeKind,
  StreamBlueprint,
  StreamCulvertBlueprint,
  StreamPointBlueprint,
  StreamRegime,
  SwampIslandBlueprint,
  UniformSpatialGrid,
  VillageBlueprint,
  WorldBlueprint,
} from './worldBlueprint/types';

/**
 * Evaluates the approximate primary road X for a given Z from main-road segments.
 * Kept for compatibility with helpers that query a horizontal road offset.
 */
export function evalMainRoadX(z: number, bp: WorldBlueprint): number {
  let bestX = bp.spawnX;
  let bestErr = Infinity;
  for (let i = 0; i < bp.roadSegments.length; i++) {
    const seg = bp.roadSegments[i];
    if (!seg.isMainRoad) continue;
    const minZ = Math.min(seg.az, seg.bz);
    const maxZ = Math.max(seg.az, seg.bz);
    if (z >= minZ && z <= maxZ) {
      const dz = seg.bz - seg.az;
      const t = Math.abs(dz) > 1e-4 ? (z - seg.az) / dz : 0.5;
      const x = seg.ax + (seg.bx - seg.ax) * t;
      const err = Math.abs(x - bp.spawnX) * 0.001;
      if (err < bestErr) {
        bestErr = err;
        bestX = x;
      }
    } else {
      const dEdge = Math.min(Math.abs(z - minZ), Math.abs(z - maxZ)) + 1;
      if (dEdge < bestErr) {
        bestErr = dEdge;
        bestX = Math.abs(z - seg.az) < Math.abs(z - seg.bz) ? seg.ax : seg.bx;
      }
    }
  }
  return bestX;
}

export function createWorldBlueprint(seed: number): WorldBlueprint {
  const rng = createSeededRandom(seed, 0x9e3779b9);

  const {
    bogLobes,
    bogBounds,
    bogCenterX,
    bogCenterZ,
    bogRadius,
    bogAreaFraction,
    sectorAngle,
  } = generateLargePeatBog(seed, rng);

  const bogPools = generateBogLakeSystems(rng, bogLobes, bogBounds);
  const swampIslands = generateSwampIslands(rng, bogLobes, bogBounds, bogPools);
  const hillMassifs = generateEstonianHills(rng, bogLobes, bogBounds);
  const lakes = generateFreshwaterLakes(seed, rng, hillMassifs, bogLobes, bogBounds);

  const {
    roadShape,
    roadSegments,
    spawnX,
    spawnZ,
    spawnYaw,
    roadAmp1,
    roadFreq1,
    roadPhase1,
    roadAmp2,
    roadFreq2,
    roadPhase2,
  } = generateRoadNetwork(seed, rng, sectorAngle, bogCenterX, bogCenterZ, bogLobes, bogBounds, lakes);

  const streamRng = createSeededRandom((Math.imul(seed | 0, 2654435761) + 1013904223) >>> 0);
  const streams = generateDownhillStreams(
    seed,
    streamRng,
    hillMassifs,
    bogLobes,
    bogBounds,
    lakes,
    roadSegments
  );

  const villages = generateVillages(
    seed,
    rng,
    spawnX,
    spawnZ,
    hillMassifs,
    bogLobes,
    bogBounds,
    lakes,
    streams,
    roadSegments
  );

  const boardwalkLinks = generateBoardwalkLinks(
    bogCenterX,
    bogCenterZ,
    bogLobes,
    bogBounds,
    swampIslands,
    roadSegments
  );

  const trackRng = createSeededRandom((Math.imul(seed | 0, 1597334677) + 374761393) >>> 0);
  generateWoodlandTracksAndFootpaths(
    seed,
    trackRng,
    bogLobes,
    bogBounds,
    lakes,
    streams,
    villages,
    roadSegments
  );

  const villageHouseObstacles: HouseObstacle[] = [];
  for (const v of villages) {
    for (let bIdx = 0; bIdx < v.buildings.length; bIdx++) {
      const b = v.buildings[bIdx];
      const worldX = v.x + b.offsetX;
      const worldZ = v.z + b.offsetZ;
      const relocated = relocateHouseOffRoad(
        { x: worldX, z: worldZ, w: b.w, d: b.d, rotY: b.rotY },
        roadSegments
      );
      if (relocated.moved) {
        if (bIdx === 0) {
          const shiftX = relocated.x - v.x;
          const shiftZ = relocated.z - v.z;
          v.x = relocated.x;
          v.z = relocated.z;
          for (let k = 1; k < v.buildings.length; k++) {
            v.buildings[k].offsetX -= shiftX;
            v.buildings[k].offsetZ -= shiftZ;
          }
        } else {
          b.offsetX = relocated.x - v.x;
          b.offsetZ = relocated.z - v.z;
        }
        b.rotY = relocated.rotY;
        b.flattenHeight = sampleBaseDryTerrain(relocated.x, relocated.z, hillMassifs, bogLobes, bogBounds);
        if (bIdx === 0) v.flattenHeight = b.flattenHeight;
      }
      villageHouseObstacles.push({
        x: v.x + b.offsetX,
        z: v.z + b.offsetZ,
        w: b.w,
        d: b.d,
        rotY: b.rotY,
      });
    }
  }

  const detouredSegments = detourTracksAroundHouses(roadSegments, villageHouseObstacles);
  roadSegments.length = 0;
  for (let i = 0; i < detouredSegments.length; i++) {
    roadSegments.push(detouredSegments[i]);
  }

  populateStreamCulverts(streams, roadSegments, hillMassifs, bogLobes, bogBounds);

  const forestHuts = generateAbandonedForestHuts(
    seed,
    rng,
    spawnX,
    spawnZ,
    hillMassifs,
    bogLobes,
    bogBounds,
    lakes,
    streams,
    villages,
    roadSegments
  );

  populateRoadSegmentCants(roadSegments, hillMassifs, bogLobes, bogBounds);

  const majorStructures: MajorStructureSiteBlueprint[] = [];

  const buildingPads: BuildingPadBlueprint[] = [];
  for (let vIdx = 0; vIdx < villages.length; vIdx++) {
    const v = villages[vIdx];
    for (let bIdx = 0; bIdx < v.buildings.length; bIdx++) {
      const b = v.buildings[bIdx];
      buildingPads.push({
        id: b.id,
        kind: 'village_house',
        x: v.x + b.offsetX,
        z: v.z + b.offsetZ,
        clearingRadius: b.clearingRadius,
        flattenHeight: b.flattenHeight,
        villageIndex: vIdx,
        buildingIndex: bIdx,
        abandoned: b.abandoned,
        label: v.estonianLabel,
      });
    }
  }
  for (const fh of forestHuts) {
    buildingPads.push({
      id: fh.id,
      kind: 'forest_hut',
      x: fh.x,
      z: fh.z,
      clearingRadius: fh.clearingRadius,
      flattenHeight: fh.flattenHeight,
      villageIndex: -1,
      buildingIndex: -1,
      abandoned: true,
      label: fh.name,
    });
  }
  for (const ms of majorStructures) {
    buildingPads.push({
      id: ms.id,
      kind: 'major_structure',
      x: ms.x,
      z: ms.z,
      clearingRadius: ms.clearingRadius,
      flattenHeight: ms.flattenHeight,
      villageIndex: -1,
      buildingIndex: -1,
      abandoned: ms.decayState !== 'intact',
      label: ms.name,
    });
  }

  const hillGrid = buildUniformGrid(hillMassifs.length, (idx) => {
    const hill = hillMassifs[idx];
    const radius = Math.max(hill.rx, hill.rz);
    return { minX: hill.x - radius, maxX: hill.x + radius, minZ: hill.z - radius, maxZ: hill.z + radius };
  }, 200);

  const roadGrid = buildUniformGrid(
    roadSegments.length,
    (idx) => {
      const s = roadSegments[idx];
      const margin = ROAD_STYLES[s.kind].gridMargin;
      return {
        minX: s.minX - margin,
        maxX: s.maxX + margin,
        minZ: s.minZ - margin,
        maxZ: s.maxZ + margin,
      };
    },
    50
  );

  const buildingPadGrid = buildUniformGrid(
    buildingPads.length,
    (idx) => {
      const p = buildingPads[idx];
      const reach = p.clearingRadius + 20;
      return {
        minX: p.x - reach,
        maxX: p.x + reach,
        minZ: p.z - reach,
        maxZ: p.z + reach,
      };
    },
    50
  );

  return {
    seed,
    roadShape,
    spawnX,
    spawnZ,
    spawnYaw,
    roadAmp1,
    roadFreq1,
    roadPhase1,
    roadAmp2,
    roadFreq2,
    roadPhase2,
    bogCenterX,
    bogCenterZ,
    bogRadius,
    bogWobblePhase: randRange(rng, 0, Math.PI * 2),
    bogLobes,
    bogPools,
    bogBounds,
    bogAreaFraction,
    hillMassifs,
    hillGrid,
    lakes,
    streams,
    villages,
    swampIslands,
    forestHuts,
    majorStructures,
    buildingPads,
    buildingPadGrid,
    roadSegments,
    roadGrid,
    boardwalkLinks,
    thicketPhaseX: randRange(rng, -50, 50),
    thicketPhaseZ: randRange(rng, -50, 50),
  };
}

export const generateWorldBlueprint = createWorldBlueprint;
