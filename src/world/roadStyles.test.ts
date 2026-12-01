import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROAD_FIELD_MAX_DIST_GRAVEL,
  ROAD_FIELD_MAX_DIST_SINGLE,
  ROAD_FIELD_MAX_DIST_TRACK,
  ROAD_STYLES,
  bakeRoadFieldBuffer,
  evaluateForestTrackMedianPatch,
  evaluateRoadHillsideCut,
} from './roadStyles';
import {
  createWorldBlueprint,
  detourTracksAroundHouses,
  relocateHouseOffRoad,
  type RoadSegmentBlueprint,
} from './worldBlueprint';
import {
  distToRoadDetail,
  getBiomeInfo,
  getTerrainHeight,
  setActiveWorldSeed,
} from './terrainMath';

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

test('evaluateRoadHillsideCut levels gravel roads and 2-rut forest tracks >1% cant with gentle banks and skips single tracks', () => {
  const flatGravel = evaluateRoadHillsideCut(10.02, 10.0, 2.5, 0.008, 'gravel_road');
  assert.equal(flatGravel.weight, 0);
  assert.equal(flatGravel.height, 10.02);

  for (const kind of ['gravel_road', 'forest_track'] as const) {
    const span = kind === 'gravel_road' ? 3.0 : 1.5;
    const rawCant = 0.24;
    const hLeft = evaluateRoadHillsideCut(10 - rawCant * span, 10, span, rawCant, kind).height;
    const hRight = evaluateRoadHillsideCut(10 + rawCant * span, 10, span, rawCant, kind).height;
    const leveledCant = Math.abs(hRight - hLeft) / (2 * span);
    assert.ok(
      leveledCant < 0.01,
      `Expected carved ${kind} cant < 1% on 24% slope, got ${(leveledCant * 100).toFixed(2)}%`
    );

    let maxLocalSlope = 0;
    let prevH = evaluateRoadHillsideCut(10, 10, 0, rawCant, kind).height;
    for (let d = 0.5; d <= 16; d += 0.5) {
      const curH = evaluateRoadHillsideCut(10 + rawCant * d, 10, d, rawCant, kind).height;
      const localSlope = Math.abs(curH - prevH) / 0.5;
      if (localSlope > maxLocalSlope) maxLocalSlope = localSlope;
      prevH = curH;
    }
    assert.ok(
      maxLocalSlope < 0.65,
      `Expected smooth natural cut-bank rise (<65% slope) on ${kind}, got ${(maxLocalSlope * 100).toFixed(1)}%`
    );
  }

  const singleTrack = evaluateRoadHillsideCut(10.12, 10.0, 0.4, 0.28, 'single_track');
  assert.equal(singleTrack.weight, 0);
  assert.equal(singleTrack.height, 10.12);
});

test('Live hillside gravel roads and 2-rut forest tracks carve level benches while single tracks follow slope', () => {
  const bp = setActiveWorldSeed(2026);
  let carvedGravelChecked = 0;
  let carvedTrackChecked = 0;
  let steepSingleChecked = 0;

  for (const seg of bp.roadSegments) {
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const len = Math.hypot(dx, dz);
    if (len < 2) continue;
    const nx = -dz / len;
    const nz = dx / len;
    const mx = (seg.ax + seg.bx) * 0.5;
    const mz = (seg.az + seg.bz) * 0.5;
    const rawCant = ((seg.aCant ?? 0) + (seg.bCant ?? 0)) * 0.5;

    if (seg.kind === 'gravel_road' && rawCant > 0.03) {
      const hL = getTerrainHeight(mx - nx * 3.0, mz - nz * 3.0, bp);
      const hR = getTerrainHeight(mx + nx * 3.0, mz + nz * 3.0, bp);
      const afterCant = Math.abs(hR - hL) / 6.0;
      if (afterCant < 0.01) carvedGravelChecked++;
    } else if (seg.kind === 'forest_track' && rawCant > 0.03) {
      const hL = getTerrainHeight(mx - nx * 1.5, mz - nz * 1.5, bp);
      const hR = getTerrainHeight(mx + nx * 1.5, mz + nz * 1.5, bp);
      const afterCant = Math.abs(hR - hL) / 3.0;
      if (afterCant < 0.01) carvedTrackChecked++;
    } else if (seg.kind === 'single_track') {
      const hL = getTerrainHeight(mx - nx * 0.45, mz - nz * 0.45, bp);
      const hR = getTerrainHeight(mx + nx * 0.45, mz + nz * 0.45, bp);
      if (Math.abs(hR - hL) / 0.9 > 0.05) steepSingleChecked++;
    }
  }

  assert.ok(carvedGravelChecked >= 8, `Expected leveled hillside gravel segments, got ${carvedGravelChecked}`);
  assert.ok(carvedTrackChecked >= 10, `Expected leveled hillside forest-track segments, got ${carvedTrackChecked}`);
  assert.ok(steepSingleChecked >= 15, `Expected single tracks to retain hillside slope, got ${steepSingleChecked}`);
});

test('Houses stay off roads with doors facing roads, and tracks detour cleanly around the front of houses', () => {
  const gravelRoad: RoadSegmentBlueprint[] = [
    {
      ax: -40,
      az: 0,
      bx: 40,
      bz: 0,
      kind: 'gravel_road',
      isTrail: false,
      isMainRoad: true,
      minX: -51,
      maxX: 51,
      minZ: -11,
      maxZ: 11,
    },
  ];
  const moved = relocateHouseOffRoad({ x: 0, z: 1.5, w: 8.4, d: 6.2, rotY: 2.4 }, gravelRoad);
  assert.equal(moved.moved, true);
  assert.ok(Math.abs(moved.z) >= 10, `Expected house moved off road, got z=${moved.z}`);
  const toRoadX = 0 - moved.x;
  const toRoadZ = 0 - moved.z;
  const toRoadLen = Math.hypot(toRoadX, toRoadZ);
  const doorDot = (Math.sin(moved.rotY) * toRoadX + Math.cos(moved.rotY) * toRoadZ) / toRoadLen;
  assert.ok(doorDot > 0.95, `Expected relocated house door to face the road, got dot=${doorDot}`);

  const house = { x: 0, z: 0, w: 8.0, d: 6.0, rotY: 0 };
  const trackThroughHouse: RoadSegmentBlueprint[] = [
    {
      ax: -24,
      az: 0,
      bx: 24,
      bz: 0,
      kind: 'forest_track',
      isTrail: true,
      isMainRoad: false,
      minX: -31,
      maxX: 31,
      minZ: -7,
      maxZ: 7,
    },
  ];
  const detoured = detourTracksAroundHouses(trackThroughHouse, [house]);
  assert.ok(detoured.length >= 2);
  let passesInFront = false;
  for (const s of detoured) {
    const midX = (s.ax + s.bx) * 0.5;
    const midZ = (s.az + s.bz) * 0.5;
    assert.ok(
      Math.hypot(midX - house.x, midZ - house.z) > 4.5,
      `Detoured segment midpoint (${midX.toFixed(1)}, ${midZ.toFixed(1)}) still clips house`
    );
    if (midZ > house.d * 0.5 + 2.0 && Math.abs(midX) < 6) {
      passesInFront = true;
    }
  }
  assert.equal(passesInFront, true, 'Detoured track must pass in front of the house door');

  const seeds = [2026, 7013, 4042, 7777, 9999, 88888];
  for (const seed of seeds) {
    const bp = createWorldBlueprint(seed);
    for (const v of bp.villages) {
      for (const b of v.buildings) {
        const hx = v.x + b.offsetX;
        const hz = v.z + b.offsetZ;
        const road = distToRoadDetail(hx, hz, bp);
        const houseHalfDiag = Math.hypot(b.w * 0.5, b.d * 0.5);
        assert.ok(
          road.dist > houseHalfDiag + 1.0,
          `Seed ${seed}: house ${b.id} overlaps ${road.kind} at dist=${road.dist.toFixed(2)}m`
        );
      }
    }
  }
});
