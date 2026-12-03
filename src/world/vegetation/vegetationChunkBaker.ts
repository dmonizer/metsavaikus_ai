import type { CircleCollider } from '../architectureAndProps';
import { classifySpruceGrowthForm } from '../botanicalGeometry';
import { computeOpennessFactor } from '../grassScatter';
import { ROAD_STYLES } from '../roadStyles';
import {
  CHUNK_SIZE,
  SWAMP_WATER_Y,
  WORLD_HALF,
  canPlaceStoneAt,
  distToRoadDetail,
  getActiveBlueprint,
  getDistanceToNearestVillage,
  getNearestBuildingPad,
  getNearestSwampIsland,
  getSwampFactor,
  getTerrainHeight,
  getThicketFactor,
  getWaterSurfaceAt,
  isDryLandForPlanting,
  smoothNoise,
} from '../terrainMath';
import {
  bakeVegetationCells,
  type VegetationRecordBuckets,
} from './vegetationCellBaking';
import { ChunkBucketBaked, InstanceRecord, hashChunkSeed, seededRand } from './vegetationTypes';

export { bakeRecords, partitionByQuadrant } from './vegetationCellBaking';

export function bakeVegetationChunk(
  vcx: number,
  vcz: number,
  isInsideBuilding: (x: number, z: number) => boolean,
  brokenDeadfallIds: ReadonlySet<string>,
  deadfallKicksRemaining: ReadonlyMap<string, number>
): ChunkBucketBaked {
  const minX = vcx * CHUNK_SIZE;
  const minZ = vcz * CHUNK_SIZE;
  const bp = getActiveBlueprint();
  const rand = seededRand(hashChunkSeed(bp.seed, vcx, vcz));

  const birch: InstanceRecord[] = [];
  const pine: InstanceRecord[] = [];
  const bogPine: InstanceRecord[] = [];
  const spruce: InstanceRecord[] = [];
  const loneSpruce: InstanceRecord[] = [];
  const spruceCandidates: Array<{
    rec: InstanceRecord;
    openness: number;
    thicket: number;
  }> = [];
  const sapling: InstanceRecord[] = [];
  const hazelBush: InstanceRecord[] = [];
  const juniperBush: InstanceRecord[] = [];
  const fern: InstanceRecord[] = [];
  const shrub: InstanceRecord[] = [];
  const mossHummock: InstanceRecord[] = [];
  const reed: InstanceRecord[] = [];
  const boulder: InstanceRecord[] = [];
  const boulderOutcrop: InstanceRecord[] = [];
  const deadfall: InstanceRecord[] = [];
  const colliders: CircleCollider[] = [];

  const centerX = minX + CHUNK_SIZE * 0.5;
  const centerZ = minZ + CHUNK_SIZE * 0.5;
  if (
    Math.abs(centerX) > WORLD_HALF + CHUNK_SIZE * 0.5 ||
    Math.abs(centerZ) > WORLD_HALF + CHUNK_SIZE * 0.5
  ) {
    return {
      cells: [],
      colliders: [],
      deadfallLogs: [],
    };
  }

  // 1. Dense Estonian Forest Trees
  const treeSamples = 46;
  for (let i = 0; i < treeSamples; i++) {
    const tx = minX + rand() * CHUNK_SIZE;
    const tz = minZ + rand() * CHUNK_SIZE;
    if (Math.abs(tx) > WORLD_HALF - 4 || Math.abs(tz) > WORLD_HALF - 4) continue;
    const roadInfo = distToRoadDetail(tx, tz, bp);
    if (roadInfo.dist < ROAD_STYLES[roadInfo.kind].treeClearance) continue;

    const nearPad = getNearestBuildingPad(tx, tz, bp);
    if (nearPad.pad && nearPad.dist < nearPad.pad.clearingRadius * 0.72) continue;
    const nearV = getDistanceToNearestVillage(tx, tz, bp);
    if (isInsideBuilding(tx, tz)) continue;

    const thicket = getThicketFactor(tx, tz, bp);
    const isl = getNearestSwampIsland(tx, tz, bp);
    const onIsland = isl.island !== null && isl.islandMask > 0.42;
    const swamp = onIsland ? 0 : getSwampFactor(tx, tz, bp);
    const y = getTerrainHeight(tx, tz, bp);

    if (swamp > 0.35) {
      // Flatter peat bog plain dotted with small stunted Estonian bog pines (rabamänd)
      if (isDryLandForPlanting(tx, tz, 0.14, 0.9, bp) && rand() < 0.62) {
        const s = 0.5 + rand() * 0.56;
        bogPine.push({
          x: tx,
          y: y - 0.06,
          z: tz,
          scale: s,
          rotY: rand() * Math.PI * 2,
          r: 0.85 + rand() * 0.16,
          g: 0.9 + rand() * 0.14,
          b: 0.82 + rand() * 0.12,
        });
        colliders.push({ x: tx, z: tz, r: 0.24 * s });
      }
      continue;
    }

    if (!isDryLandForPlanting(tx, tz, 0.34, 1.5, bp)) continue;
    if (onIsland && isl.island!.hut && isl.dist < 6.8) continue;

    const groveNoise = smoothNoise(tx * 0.032, tz * 0.032);
    const s = 0.82 + rand() * 0.56;
    const tint = 0.84 + rand() * 0.24;
    const rec: InstanceRecord = {
      x: tx,
      y: y - 0.12,
      z: tz,
      scale: s,
      rotY: rand() * Math.PI * 2,
      r: tint * (0.94 + rand() * 0.12),
      g: tint * (0.96 + rand() * 0.1),
      b: tint * (0.88 + rand() * 0.1),
    };

    if (groveNoise > 0.56) {
      birch.push(rec);
      colliders.push({ x: tx, z: tz, r: 0.24 * s });
    } else if (groveNoise > 0.3 && thicket < 0.65) {
      pine.push(rec);
      colliders.push({ x: tx, z: tz, r: 0.26 * s });
    } else {
      const gladeNoise = smoothNoise(tx * 0.048 + 3.1, tz * 0.048 - 2.7);
      const openness = computeOpennessFactor(
        nearV.dist,
        nearV.clearingRadius,
        roadInfo.dist,
        roadInfo.kind,
        swamp,
        onIsland ? isl.islandMask : 0,
        gladeNoise
      );
      spruceCandidates.push({ rec, openness, thicket });
      colliders.push({ x: tx, z: tz, r: 0.28 * s });
    }
  }

  // 2. Thicket Density Boost & Solid Woodland Bushes (Põõsad)
  const bushAttempts = 28;
  for (let i = 0; i < bushAttempts; i++) {
    const bx = minX + rand() * CHUNK_SIZE;
    const bz = minZ + rand() * CHUNK_SIZE;
    if (Math.abs(bx) > WORLD_HALF - 4 || Math.abs(bz) > WORLD_HALF - 4) continue;
    const bushRoad = distToRoadDetail(bx, bz, bp);
    if (bushRoad.dist < ROAD_STYLES[bushRoad.kind].bushClearance) continue;
    const nearV = getDistanceToNearestVillage(bx, bz);
    if (nearV.village && nearV.dist < nearV.village.clearingRadius * 0.66) continue;
    if (isInsideBuilding(bx, bz)) continue;

    const isl = getNearestSwampIsland(bx, bz);
    const onIsland = isl.island !== null && isl.islandMask > 0.36;
    if (onIsland && isl.island!.hut && isl.dist < 5.5) continue;
    const swamp = onIsland ? 0 : getSwampFactor(bx, bz);
    if (swamp > 0.38) continue;

    const thicket = getThicketFactor(bx, bz);
    if (thicket < 0.45 && rand() > 0.55) continue;

    const by = getTerrainHeight(bx, bz);
    if (!isDryLandForPlanting(bx, bz, 0.24, 0.95)) continue;
    const s = 0.78 + rand() * 0.65;

    const roll = rand();
    if (roll < 0.48) {
      hazelBush.push({
        x: bx,
        y: by - 0.04,
        z: bz,
        scale: s,
        rotY: rand() * Math.PI * 2,
        r: 0.85 + rand() * 0.2,
        g: 0.92 + rand() * 0.14,
        b: 0.78 + rand() * 0.12,
      });
      colliders.push({ x: bx, z: bz, r: 0.68 * s });
    } else if (roll < 0.76) {
      juniperBush.push({
        x: bx,
        y: by - 0.03,
        z: bz,
        scale: s,
        rotY: rand() * Math.PI * 2,
        r: 0.82 + rand() * 0.18,
        g: 0.92 + rand() * 0.14,
        b: 0.76 + rand() * 0.12,
      });
      colliders.push({ x: bx, z: bz, r: 0.58 * s });
    } else {
      sapling.push({
        x: bx,
        y: by - 0.05,
        z: bz,
        scale: 0.75 + rand() * 0.85,
        rotY: rand() * Math.PI * 2,
        r: 0.84 + rand() * 0.18,
        g: 0.94 + rand() * 0.14,
        b: 0.78 + rand() * 0.12,
      });
      if (thicket > 0.62) {
        colliders.push({ x: bx, z: bz, r: 0.45 * s });
      }
    }
  }

  if (getThicketFactor(centerX, centerZ) > 0.58) {
    for (let i = 0; i < 24; i++) {
      const tx = minX + rand() * CHUNK_SIZE;
      const tz = minZ + rand() * CHUNK_SIZE;
      const thicketRoad = distToRoadDetail(tx, tz, bp);
      if (thicketRoad.dist < ROAD_STYLES[thicketRoad.kind].treeClearance * 0.92) continue;
      const nearPad = getNearestBuildingPad(tx, tz, bp);
      if (nearPad.pad && nearPad.dist < nearPad.pad.clearingRadius * 0.7) continue;
      if (isInsideBuilding(tx, tz)) continue;
      if (getSwampFactor(tx, tz, bp) > 0.36) continue;
      if (!isDryLandForPlanting(tx, tz, 0.32, 1.35, bp)) continue;
      const ty = getTerrainHeight(tx, tz, bp);
      const s = 0.85 + rand() * 0.55;
      if (i % 2 === 0) {
        spruce.push({
          x: tx,
          y: ty - 0.1,
          z: tz,
          scale: s * 0.82,
          rotY: rand() * Math.PI * 2,
          r: 0.82 + rand() * 0.18,
          g: 0.9 + rand() * 0.16,
          b: 0.76 + rand() * 0.14,
        });
        colliders.push({ x: tx, z: tz, r: 0.38 * s });
      } else {
        hazelBush.push({
          x: tx,
          y: ty - 0.04,
          z: tz,
          scale: s,
          rotY: rand() * Math.PI * 2,
          r: 0.84 + rand() * 0.2,
          g: 0.9 + rand() * 0.16,
          b: 0.76 + rand() * 0.12,
        });
        colliders.push({ x: tx, z: tz, r: 0.74 * s });
      }
    }
  }

  const neighborRadiusSq = 9.0 * 9.0;
  for (let i = 0; i < spruceCandidates.length; i++) {
    const cand = spruceCandidates[i];
    const cx = cand.rec.x;
    const cz = cand.rec.z;
    let nearbyTall = 0;
    for (let j = 0; j < birch.length; j++) {
      const dx = birch[j].x - cx;
      const dz = birch[j].z - cz;
      if (dx * dx + dz * dz < neighborRadiusSq) nearbyTall++;
    }
    for (let j = 0; j < pine.length; j++) {
      const dx = pine[j].x - cx;
      const dz = pine[j].z - cz;
      if (dx * dx + dz * dz < neighborRadiusSq) nearbyTall++;
    }
    for (let j = 0; j < spruce.length; j++) {
      const dx = spruce[j].x - cx;
      const dz = spruce[j].z - cz;
      if (dx * dx + dz * dz < neighborRadiusSq) nearbyTall++;
    }
    for (let j = 0; j < spruceCandidates.length; j++) {
      if (i === j) continue;
      const dx = spruceCandidates[j].rec.x - cx;
      const dz = spruceCandidates[j].rec.z - cz;
      if (dx * dx + dz * dz < neighborRadiusSq) nearbyTall++;
    }
    if (classifySpruceGrowthForm(cand.openness, nearbyTall, cand.thicket) === 'lone') {
      loneSpruce.push(cand.rec);
    } else {
      spruce.push(cand.rec);
    }
  }

  // 3. Multi-Layered Forest Understory
  for (let i = 0; i < 200; i++) {
    const gx = minX + rand() * CHUNK_SIZE;
    const gz = minZ + rand() * CHUNK_SIZE;
    if (Math.abs(gx) > WORLD_HALF - 3 || Math.abs(gz) > WORLD_HALF - 3) continue;
    const underRoad = distToRoadDetail(gx, gz, bp);
    if (underRoad.dist < ROAD_STYLES[underRoad.kind].understoryClearance) continue;
    if (isInsideBuilding(gx, gz)) continue;

    const gy = getTerrainHeight(gx, gz, bp);
    if (gy < SWAMP_WATER_Y - 0.12) continue;
    const waterAt = getWaterSurfaceAt(gx, gz, bp, gy);
    if (waterAt.hasWater && waterAt.kind !== 'bog') continue;

    const isl = getNearestSwampIsland(gx, gz, bp);
    const onIsland = isl.island !== null && isl.islandMask > 0.35;
    const swamp = onIsland ? 0 : getSwampFactor(gx, gz, bp);
    const patch = smoothNoise(gx * 0.09, gz * 0.09);

    if (swamp > 0.36) {
      if (gy <= SWAMP_WATER_Y + 0.35 && rand() < 0.68) {
        reed.push({
          x: gx,
          y: gy - 0.04,
          z: gz,
          scale: 0.72 + rand() * 0.92,
          rotY: rand() * Math.PI * 2,
          r: 0.74 + rand() * 0.22,
          g: 0.72 + rand() * 0.18,
          b: 0.42 + rand() * 0.12,
        });
      } else if (gy > SWAMP_WATER_Y + 0.14 && rand() < 0.26) {
        mossHummock.push({
          x: gx,
          y: gy - 0.05,
          z: gz,
          scale: 0.8 + rand() * 0.78,
          rotY: rand() * Math.PI * 2,
          r: 0.85,
          g: 0.88,
          b: 0.7,
        });
      }
      continue;
    }

    if (gy < SWAMP_WATER_Y + 0.16) continue;

    if (patch > 0.5 && rand() < 0.58) {
      fern.push({
        x: gx,
        y: gy - 0.03,
        z: gz,
        scale: 0.72 + rand() * 0.92,
        rotY: rand() * Math.PI * 2,
        r: 0.8 + rand() * 0.22,
        g: 0.9 + rand() * 0.16,
        b: 0.72 + rand() * 0.14,
      });
    } else if (rand() < 0.62) {
      shrub.push({
        x: gx,
        y: gy - 0.03,
        z: gz,
        scale: 0.78 + rand() * 0.94,
        rotY: rand() * Math.PI * 2,
        r: 0.84 + rand() * 0.22,
        g: 0.92 + rand() * 0.18,
        b: 0.76 + rand() * 0.14,
      });
    } else if (rand() < 0.42 && getDistanceToNearestVillage(gx, gz).dist > 14) {
      mossHummock.push({
        x: gx,
        y: gy - 0.04,
        z: gz,
        scale: 0.78 + rand() * 0.78,
        rotY: rand() * Math.PI * 2,
        r: 0.8 + rand() * 0.18,
        g: 0.9 + rand() * 0.14,
        b: 0.68 + rand() * 0.12,
      });
    }
  }

  // 4. Deadfall logs & Glacial Granite Boulders
  const deadfallIds: string[] = [];
  for (let i = 0; i < 4; i++) {
    const dx = minX + rand() * CHUNK_SIZE;
    const dz = minZ + rand() * CHUNK_SIZE;
    const logRoad = distToRoadDetail(dx, dz, bp);
    if (logRoad.dist < ROAD_STYLES[logRoad.kind].propClearance) continue;
    if (isInsideBuilding(dx, dz)) continue;
    const nearPad = getNearestBuildingPad(dx, dz, bp);
    if (nearPad.pad && nearPad.dist < nearPad.pad.clearingRadius * 0.7) continue;
    if (getSwampFactor(dx, dz, bp) > 0.32) continue;
    if (!isDryLandForPlanting(dx, dz, 0.24, 1.15, bp)) continue;
    const dy = getTerrainHeight(dx, dz, bp);
    const scale = 0.75 + rand() * 0.55;
    const rotY = rand() * Math.PI * 2;
    const rCol = 0.72 + rand() * 0.2;
    const gCol = 0.78 + rand() * 0.22;
    const bCol = 0.64 + rand() * 0.14;
    const logId = `${vcx}_${vcz}_${i}`;
    if (brokenDeadfallIds.has(logId)) continue;
    deadfallIds.push(logId);
    deadfall.push({
      x: dx,
      y: dy - 0.04,
      z: dz,
      scale,
      rotY,
      r: rCol,
      g: gCol,
      b: bCol,
    });
  }

  for (let i = 0; i < 5; i++) {
    const bx = minX + rand() * CHUNK_SIZE;
    const bz = minZ + rand() * CHUNK_SIZE;
    const boulderRoad = distToRoadDetail(bx, bz, bp);
    if (boulderRoad.dist < ROAD_STYLES[boulderRoad.kind].propClearance) continue;
    if (isInsideBuilding(bx, bz)) continue;
    const nearPad = getNearestBuildingPad(bx, bz, bp);
    if (nearPad.pad && nearPad.dist < nearPad.pad.clearingRadius * 0.68) continue;
    // STRICT INVARIANT: peat bog has NO stones/boulders — stones only exist in forest/dry land
    if (!canPlaceStoneAt(bx, bz, bp)) continue;
    const by = getTerrainHeight(bx, bz, bp);
    if (by < SWAMP_WATER_Y + 0.18) continue;
    if (getWaterSurfaceAt(bx, bz, bp, by).hasWater) continue;
    const s = 0.56 + rand() * 0.96;
    const isOutcrop = rand() < 0.45;
    const rec: InstanceRecord = {
      x: bx,
      y: by - 0.05,
      z: bz,
      scale: s,
      rotY: rand() * Math.PI * 2,
      r: 0.86 + rand() * 0.16,
      g: 0.88 + rand() * 0.14,
      b: 0.84 + rand() * 0.14,
    };
    if (isOutcrop) {
      boulderOutcrop.push(rec);
    } else {
      boulder.push(rec);
    }
    if (s > 0.68) colliders.push({ x: bx, z: bz, r: s * (isOutcrop ? 0.86 : 0.78) });
  }

  const recordBuckets: VegetationRecordBuckets = {
    birch,
    pine,
    bogPine,
    spruce,
    loneSpruce,
    sapling,
    hazelBush,
    juniperBush,
    fern,
    shrub,
    mossHummock,
    reed,
    boulder,
    boulderOutcrop,
    deadfall,
  };
  const layout = bakeVegetationCells(recordBuckets, deadfallIds, {
    vcx,
    vcz,
    minX,
    minZ,
    centerX,
    centerZ,
    deadfallKicksRemaining,
  });

  return {
    cells: layout.cells,
    colliders,
    deadfallLogs: layout.deadfallLogs,
  };
}
