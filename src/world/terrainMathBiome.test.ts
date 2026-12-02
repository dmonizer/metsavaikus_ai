import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getActiveBlueprint,
  getBiomeInfo,
  getDistanceToNearestVillage,
  getNearestSwampIsland,
  getSwampFactor,
  getTerrainHeight,
  getThicketFactor,
  setActiveWorldSeed,
  SWAMP_WATER_Y,
} from './terrainMath';

test('Dynamic biomes reflect procedural villages, bog depths, swamp islands, and thickets', () => {
  const bp = setActiveWorldSeed(2026);
  const v0 = bp.villages[0];
  const abandonedVillage = bp.villages.find((v) => v.abandoned)!;

  assert.equal(getBiomeInfo(v0.x, v0.z).id, 'village');
  assert.equal(getBiomeInfo(abandonedVillage.x, abandonedVillage.z).id, 'abandoned');
  assert.equal(getDistanceToNearestVillage(v0.x, v0.z).village?.id, v0.id);

  // Check bog depression around center (away from islands)
  const isl0 = bp.swampIslands[0];
  assert.equal(getBiomeInfo(isl0.x, isl0.z).id, 'island');
  assert.equal(getNearestSwampIsland(isl0.x, isl0.z).island?.id, isl0.id);
  assert.ok(getTerrainHeight(isl0.x, isl0.z) > SWAMP_WATER_Y + 0.8);

  // Sample bog plain away from any island
  let bogSpotX = bp.bogCenterX;
  let bogSpotZ = bp.bogCenterZ;
  for (const lobe of bp.bogLobes) {
    if (getNearestSwampIsland(lobe.x, lobe.z, bp).dist > 30 && getSwampFactor(lobe.x, lobe.z, bp) > 0.5) {
      bogSpotX = lobe.x;
      bogSpotZ = lobe.z;
      break;
    }
  }
  assert.ok(getSwampFactor(bogSpotX, bogSpotZ) > 0.5);
  assert.equal(getBiomeInfo(bogSpotX, bogSpotZ).id, 'swamp');

  // Verify thicket factor stays bounded [0, 1] across outer forests
  const tf = getThicketFactor(380, -410);
  assert.ok(tf >= 0 && tf <= 1);
  assert.equal(getActiveBlueprint().seed, 2026);
});
