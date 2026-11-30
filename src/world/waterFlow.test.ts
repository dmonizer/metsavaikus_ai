import assert from 'node:assert/strict';
import test from 'node:test';
import { getActiveBlueprint, getTerrainHeight, getWaterSurfaceAt, setActiveWorldSeed } from './terrainMath';
import { createWorldBlueprint } from './worldBlueprint';
import {
  decodeFlowComponent,
  encodeFlowComponent,
  sampleWaterFlowAt,
  StreamBaseFlowField,
  StreamObstacleRegistry,
} from './waterFlow';
import type { WaterObstacle } from './waterSimulationMath';

test('sampleWaterFlowAt returns zero on dry land and downhill velocity inside streams', () => {
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  assert.ok(bp.streams.length > 0, 'Seed 2026 should have streams');

  // Dry point far away from any stream
  const far = sampleWaterFlowAt(590, 590, bp);
  assert.equal(far.inStream, false);
  assert.equal(far.speed, 0);
  assert.equal(far.bankSolid, 1);

  // Midpoint of first stream should have non-zero downhill velocity aligned with flowX/flowZ
  const st = bp.streams[0];
  const mid = st.points[Math.floor(st.points.length * 0.5)];
  const flow = sampleWaterFlowAt(mid.x, mid.z, bp);
  assert.equal(flow.inStream, true);
  assert.ok(flow.speed > 0.25, `Expected stream speed > 0.25, got ${flow.speed}`);
  assert.equal(flow.bankSolid, 0);
  const dot = (flow.vx * mid.flowX + flow.vz * mid.flowZ) / flow.speed;
  assert.ok(dot > 0.85, `Expected flow aligned with centerline, dot=${dot}`);

  // Near bank edge flows slower than mid-channel due to bank drag
  const perpX = -mid.flowZ;
  const perpZ = mid.flowX;
  const edge = sampleWaterFlowAt(
    mid.x + perpX * (mid.halfWidth * 0.95),
    mid.z + perpZ * (mid.halfWidth * 0.95),
    bp
  );
  assert.ok(edge.speed < flow.speed, `Expected bank edge (${edge.speed}) slower than center (${flow.speed})`);
});

test('sampleWaterFlowAt emits smooth lake-mouth outflow plume beyond stream end', () => {
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  const st = bp.streams[0];
  const endPt = st.points[st.points.length - 1];

  const plume = sampleWaterFlowAt(endPt.x + endPt.flowX * 1.2, endPt.z + endPt.flowZ * 1.2, bp);
  assert.ok(plume.mouthOutflow > 0.1, `Expected outflow plume weight > 0.1, got ${plume.mouthOutflow}`);
  assert.ok(plume.speed > 0.05, `Expected non-zero outflow speed, got ${plume.speed}`);
  assert.equal(plume.bankSolid, 0);
});

test('StreamObstacleRegistry indexes boulders spatially and respects active toggling', () => {
  const reg = new StreamObstacleRegistry();
  const a = reg.add({ x: 10, z: 20, radius: 0.22, protrusion: 0.08, streamIndex: 0, instanceIndex: 0 });
  reg.add({ x: 12, z: 21, radius: 0.18, protrusion: 0.05, streamIndex: 0, instanceIndex: 1 });
  reg.add({ x: 140, z: -90, radius: 0.25, protrusion: 0.10, streamIndex: 1, instanceIndex: 2 });

  const out: WaterObstacle[] = [];
  const count1 = reg.queryInWindow(4, 14, 16, out);
  assert.equal(count1, 2);
  assert.equal(out.length, 2);

  // Deactivating an obstacle immediately excludes it from subsequent queries (Phase 04 readiness)
  reg.setActive(a.id, false);
  out.length = 0;
  const count2 = reg.queryInWindow(4, 14, 16, out);
  assert.equal(count2, 1);
  assert.equal(out[0].x, 12);
});

test('StreamBaseFlowField skips empty windows and performs O(N) dirty-strip scroll updates', () => {
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  const field = new StreamBaseFlowField();

  // Far from streams -> skips completely (0 updated cells)
  const empty = field.update(560, 560, 16, 64, bp);
  assert.equal(empty.hasStream, false);
  assert.equal(empty.updatedCells, 0);

  // Centered on first stream midpoint -> full initial fill
  const mid = bp.streams[0].points[Math.floor(bp.streams[0].points.length * 0.5)];
  const span = 16;
  const res = 64;
  const cell = span / res;
  const ox = Math.floor((mid.x - span * 0.5) / cell) * cell;
  const oz = Math.floor((mid.z - span * 0.5) / cell) * cell;

  const first = field.update(ox, oz, span, res, bp);
  assert.equal(first.hasStream, true);
  assert.equal(first.updatedCells, res * res);

  // Zero shift -> zero updated cells
  const same = field.update(ox, oz, span, res, bp);
  assert.equal(same.hasStream, true);
  assert.equal(same.updatedCells, 0);

  // Small (+2, -1) texel shift -> strictly O(N) border cells only (2*64 + 1*64 - 2 = 190)
  const shifted = field.update(ox + 2 * cell, oz - 1 * cell, span, res, bp);
  assert.equal(shifted.hasStream, true);
  assert.equal(shifted.updatedCells, 64 + 2 * 63);
  assert.ok(shifted.updatedCells < res * res * 0.1);

  // Verify surviving shifted cell matches direct sampleWaterFlowAt within 8-bit quantization
  const checkIx = 28;
  const checkIz = 30;
  const off = (checkIz * res + checkIx) * 4;
  const raw = field.getData();
  const decodedVx = decodeFlowComponent(raw[off + 1]);
  const decodedVz = decodeFlowComponent(raw[off + 2]);
  const expected = sampleWaterFlowAt(
    ox + 2 * cell + (checkIx + 0.5) * cell,
    oz - 1 * cell + (checkIz + 0.5) * cell,
    bp
  );
  assert.ok(Math.abs(decodedVx - expected.vx) < 0.03);
  assert.ok(Math.abs(decodedVz - expected.vz) < 0.03);

  field.dispose();
});

test('encodeFlowComponent and decodeFlowComponent round-trip within 8-bit precision', () => {
  for (const v of [-2.8, -1.25, 0, 0.75, 2.9]) {
    const dec = decodeFlowComponent(encodeFlowComponent(v));
    assert.ok(Math.abs(dec - v) < 0.03, `Expected round-trip within 0.03 for ${v}, got ${dec}`);
  }
});

test('streams never float above surrounding bog or forest terrain like a raised aqueduct', () => {
  for (let seed = 2020; seed <= 2027; seed++) {
    const bp = createWorldBlueprint(seed);
    for (const st of bp.streams) {
      for (let i = 1; i < st.points.length - 1; i++) {
        const pt = st.points[i];
        const perpX = -pt.flowZ;
        const perpZ = pt.flowX;
        const leftBankY = getTerrainHeight(pt.x + perpX * 5.0, pt.z + perpZ * 5.0, bp);
        const rightBankY = getTerrainHeight(pt.x - perpX * 5.0, pt.z - perpZ * 5.0, bp);
        const surroundingY = Math.max(leftBankY, rightBankY);
        assert.ok(
          pt.waterY <= surroundingY + 0.55,
          `Seed ${seed} ${st.name} pt[${i}] (${st.targetKind}) waterY=${pt.waterY.toFixed(2)} floats above surrounding ground=${surroundingY.toFixed(2)}`
        );
      }
    }
  }
});

test('open lake water flanking a stream mouth has bankSolid === 0 for 360-degree wave propagation', () => {
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  const lakeStream = bp.streams.find((s) => s.targetKind === 'lake');
  assert.ok(lakeStream, 'Expected a lake-feeding stream on seed 2026');
  const endPt = lakeStream.points[lakeStream.points.length - 1];
  const perpX = -endPt.flowZ;
  const perpZ = endPt.flowX;

  let checkedLakeFlankPoints = 0;
  for (const side of [-1, 1]) {
    for (const fwd of [3.5, 6.0, 9.0]) {
      for (const lat of [4.5, 7.0]) {
        const px = endPt.x + endPt.flowX * fwd + perpX * (side * lat);
        const pz = endPt.z + endPt.flowZ * fwd + perpZ * (side * lat);
        const w = getWaterSurfaceAt(px, pz, bp);
        if (w.hasWater && w.kind === 'lake' && w.depth > 0.1) {
          const flow = sampleWaterFlowAt(px, pz, bp);
          assert.equal(
            flow.bankSolid,
            0,
            `Expected open lake flanking stream mouth to have bankSolid=0, got ${flow.bankSolid}`
          );
          checkedLakeFlankPoints++;
        }
      }
    }
  }
  assert.ok(checkedLakeFlankPoints > 0, 'Expected lake points flanking the stream mouth');
});
