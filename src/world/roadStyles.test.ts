import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROAD_FIELD_MAX_DIST_GRAVEL,
  ROAD_FIELD_MAX_DIST_SINGLE,
  ROAD_FIELD_MAX_DIST_TRACK,
  ROAD_STYLES,
  bakeRoadFieldBuffer,
  evaluateForestTrackMedianPatch,
} from './roadStyles';
import { createWorldBlueprint, type RoadSegmentBlueprint } from './worldBlueprint';
import { distToRoadDetail, getBiomeInfo, setActiveWorldSeed } from './terrainMath';

function countConnectedRoadComponents(segments: readonly RoadSegmentBlueprint[]): number {
  if (segments.length === 0) return 0;
  const visited = new Uint8Array(segments.length);
  const epsSq = 1.5 * 1.5;
  let components = 0;

  const touches = (a: RoadSegmentBlueprint, b: RoadSegmentBlueprint): boolean => {
    const pairs: Array<[number, number, number, number]> = [
      [a.ax, a.az, b.ax, b.az],
      [a.ax, a.az, b.bx, b.bz],
      [a.bx, a.bz, b.ax, b.az],
      [a.bx, a.bz, b.bx, b.bz],
    ];
    for (const [x1, z1, x2, z2] of pairs) {
      const dx = x1 - x2;
      const dz = z1 - z2;
      if (dx * dx + dz * dz <= epsSq) return true;
    }
    return false;
  };

  for (let i = 0; i < segments.length; i++) {
    if (visited[i]) continue;
    components++;
    const stack = [i];
    visited[i] = 1;
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (let j = 0; j < segments.length; j++) {
        if (visited[j]) continue;
        if (touches(segments[cur], segments[j])) {
          visited[j] = 1;
          stack.push(j);
        }
      }
    }
  }
  return components;
}

test('Every seeded map has at most one continuous large gravel road alongside forest tracks and single tracks', () => {
  const seeds = [2026, 7013, 4042, 7777, 9999, 12345, 31415, 55555, 88888, 10001, 20002, 30003];
  for (const seed of seeds) {
    const bp = createWorldBlueprint(seed);
    const gravel = bp.roadSegments.filter((s) => s.kind === 'gravel_road');
    const tracks = bp.roadSegments.filter((s) => s.kind === 'forest_track');
    const singles = bp.roadSegments.filter((s) => s.kind === 'single_track');

    const gravelComponents = countConnectedRoadComponents(gravel);
    assert.ok(
      gravelComponents <= 1,
      `Seed ${seed} (${bp.roadShape}): expected max 1 gravel road, got ${gravelComponents}`
    );
    assert.ok(tracks.length > 0, `Seed ${seed}: expected forest_track segments`);
    assert.ok(singles.length > 0, `Seed ${seed}: expected single_track segments`);

    for (const seg of bp.roadSegments) {
      assert.equal(seg.isTrail, seg.kind !== 'gravel_road');
      assert.equal(Boolean(seg.isMainRoad), seg.kind === 'gravel_road');
    }
  }
});

test('Road styles enforce strict hierarchy across clearances, widths, and biome labels', () => {
  assert.ok(ROAD_STYLES.gravel_road.halfWidth > ROAD_STYLES.forest_track.halfWidth);
  assert.ok(ROAD_STYLES.forest_track.halfWidth > ROAD_STYLES.single_track.halfWidth);
  assert.ok(ROAD_STYLES.gravel_road.treeClearance > ROAD_STYLES.forest_track.treeClearance);
  assert.ok(ROAD_STYLES.forest_track.treeClearance > ROAD_STYLES.single_track.treeClearance);

  const bp = setActiveWorldSeed(2026);
  for (const kind of ['gravel_road', 'forest_track', 'single_track'] as const) {
    const seg = bp.roadSegments.find((s) => {
      if (s.kind !== kind) return false;
      const mx = (s.ax + s.bx) * 0.5;
      const mz = (s.az + s.bz) * 0.5;
      return distToRoadDetail(mx, mz, bp).kind === kind && getBiomeInfo(mx, mz, bp).id === 'road';
    });
    assert.ok(seg, `Expected isolated road segment for ${kind}`);
    const mx = (seg.ax + seg.bx) * 0.5;
    const mz = (seg.az + seg.bz) * 0.5;
    assert.equal(getBiomeInfo(mx, mz, bp).label, ROAD_STYLES[kind].biomeLabel);
  }
});

test('bakeRoadFieldBuffer rasterizes gravel, forest track, and single track into independent distance channels', () => {
  const res = 64;
  const span = 16;
  const bytes = new Uint8Array(res * res * 4);
  bakeRoadFieldBuffer(
    [
      { ax: -8, az: 0, bx: 8, bz: 0, kind: 'gravel_road' },
      { ax: 0, az: -8, bx: 0, bz: 8, kind: 'forest_track' },
      { ax: -8, az: 4, bx: 8, bz: 4, kind: 'single_track' },
    ],
    -8,
    -8,
    bytes,
    res,
    span
  );

  const readAt = (wx: number, wz: number) => {
    const tx = Math.floor(((wx + 8) / span) * res);
    const tz = Math.floor(((wz + 8) / span) * res);
    const off = (tz * res + tx) * 4;
    return {
      dGravel: (bytes[off] / 255) * ROAD_FIELD_MAX_DIST_GRAVEL,
      dTrack: (bytes[off + 1] / 255) * ROAD_FIELD_MAX_DIST_TRACK,
      dSingle: (bytes[off + 2] / 255) * ROAD_FIELD_MAX_DIST_SINGLE,
    };
  };

  const junction = readAt(0.1, 0.1);
  assert.ok(junction.dGravel < 0.25);
  assert.ok(junction.dTrack < 0.25);
  assert.ok(Math.abs(junction.dSingle - 3.875) < 0.35);

  const singleCenter = readAt(-4.0, 4.1);
  assert.ok(singleCenter.dSingle < 0.25);
  assert.ok(Math.abs(singleCenter.dGravel - 4.125) < 0.3);
  assert.ok(Math.abs(singleCenter.dTrack - 3.875) < 0.3);

  const farCorner = readAt(-7.5, -7.5);
  assert.ok(farCorner.dGravel > 7.0);
  assert.equal(farCorner.dTrack, ROAD_FIELD_MAX_DIST_TRACK);
  assert.equal(farCorner.dSingle, ROAD_FIELD_MAX_DIST_SINGLE);
});

test('evaluateForestTrackMedianPatch varies organically between lush foliage patches and worn dirt breaks', () => {
  let greenCount = 0;
  let dirtCount = 0;
  for (let i = 0; i < 200; i++) {
    const v = evaluateForestTrackMedianPatch(i * 0.65, i * 0.35);
    assert.ok(v >= 0 && v <= 1);
    if (v > 0.55) greenCount++;
    if (v < 0.35) dirtCount++;
  }
  assert.ok(greenCount > 35, `Expected frequent green median patches, got ${greenCount}/200`);
  assert.ok(dirtCount > 20, `Expected organic bare soil breaks, got ${dirtCount}/200`);
});
