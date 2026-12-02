import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createWorldBlueprint, type WorldBlueprint } from './worldBlueprint';

function formatNumber(value: number): string {
  assert.ok(Number.isFinite(value), `blueprint contains a non-finite number: ${value}`);
  return Object.is(value, -0) ? '-0' : String(value);
}

function canonicalize(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'number') return formatNumber(value);
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  throw new Error(`unsupported blueprint value: ${typeof value}`);
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

interface LockedBlueprint {
  seed: number;
  canonicalBytes: number;
  canonicalHash: string;
  rawHash: string;
}

const lockedBlueprints: readonly LockedBlueprint[] = [
  { seed: 0, canonicalBytes: 120444, canonicalHash: 'c554e66cfdf4da1e586962b8795993219ecbd838d1bc9170dfffc5089700beb3', rawHash: '66fe4cfaf90cfbfb33bde9b41b04dd5b2ee3761595d491648da3a0f0f436e3ff' },
  { seed: -1, canonicalBytes: 147715, canonicalHash: '43b332e545da92270611ce777c946299c346d569ba06639e1aa7a4525344ad48', rawHash: 'db09d6d4f7277fc0aec2c0c142c29eea37eb00091030234fef4e007cfc4583a6' },
  { seed: 42, canonicalBytes: 177439, canonicalHash: '38f475a563177b044e50f8b7e1f44baa3988cd01df1687e8296954fb401da02b', rawHash: '19bb3f4bc561794847ed01eeab8e664bb351d7194fd3c187efb9fe6c2384d2d0' },
  { seed: 99, canonicalBytes: 178345, canonicalHash: '01ae05e45bee9ee76b18caa32b0bb776c3cfc9c311044ba5fc4055fc07ddd944', rawHash: 'c4257dc95522c3bc0dcfcb6bb8f3f5c6a54541d1396d57a651049df45b11a1a9' },
  { seed: 777, canonicalBytes: 114912, canonicalHash: '34483199b14dd1c033c5eebc5bd6b6297655a4d1ea02f9dd9550988113bed46f', rawHash: 'c643499a44d7428273126cd61e9f50fb23a063f82124375fdcf4a506b413a6db' },
  { seed: 2026, canonicalBytes: 141756, canonicalHash: '2191d4671c4e304b3a1778240052ce0d0c562a6dccc35a25c72f07d42f69f0d2', rawHash: '57b060f06f85f641b1101522b721ab3558be7edf0c45e900a46e2d95feb4246d' },
  { seed: 12345, canonicalBytes: 177825, canonicalHash: '650120cba25381c9d75c07e75642aec2df44c049910abbfe605dd722e12da98a', rawHash: 'de15d7c8f1ec44a0604ee9229ee476ed2e8e577f64ff067c3f0f4aa4535a833e' },
  { seed: 2147483647, canonicalBytes: 140884, canonicalHash: '1b46d4459b8d09a9bf1487d04550c18c88262739a21dd204dcd2406604b2ca7a', rawHash: '8068d74acc05d6b0339e99e0a87d8abe0e05bf4ebcd737905017682044e1000d' },
  { seed: 9007199254740991, canonicalBytes: 147729, canonicalHash: '4531961048ebd1aea07e9faa66846d5d13537a09a08f817ceb3377b66bd049b4', rawHash: 'b48073054cf9513146a000d8042cf77bea17eef7cca0224848be6d8fe7feec1f' },
];

const lockedBySeed = new Map<number, WorldBlueprint>(
  lockedBlueprints.map(({ seed }) => [seed, createWorldBlueprint(seed)])
);

test('seeded blueprints keep their locked canonical and draw-order hashes', () => {
  for (const { seed, canonicalBytes, canonicalHash, rawHash } of lockedBlueprints) {
    const blueprint = lockedBySeed.get(seed)!;
    const canonical = canonicalize(blueprint);
    assert.equal(canonical.length, canonicalBytes, `seed ${seed} canonical byte length drifted`);
    assert.equal(sha256(canonical), canonicalHash, `seed ${seed} canonical output drifted`);
    assert.equal(sha256(JSON.stringify(blueprint)), rawHash, `seed ${seed} property order drifted`);
    assert.equal(sha256(canonicalize(createWorldBlueprint(seed))), canonicalHash, `seed ${seed} regenerated differently`);
  }
});

test('locked blueprint seeds cover bog, drainage, settlements and roads', () => {
  const shapes = new Set<string>();
  const regimes = new Set<string>();
  let culverts = 0;
  let islandHuts = 0;
  let largestVillageCount = 0;
  let mostHouses = 0;

  for (const [seed, blueprint] of lockedBySeed) {
    shapes.add(blueprint.roadShape);
    for (const stream of blueprint.streams) {
      regimes.add(stream.regime);
      culverts += stream.culverts.length;
    }
    islandHuts += blueprint.swampIslands.filter((island) => island.hut !== null).length;
    largestVillageCount = Math.max(largestVillageCount, blueprint.villages.length);
    mostHouses = Math.max(mostHouses, blueprint.villages.reduce((sum, v) => sum + v.buildings.length, 0));

    assert.ok(blueprint.bogAreaFraction >= 0.365, `seed ${seed} bog covers ${blueprint.bogAreaFraction}`);
    assert.ok(blueprint.bogPools.length > 0, `seed ${seed} has no bog pools`);
    assert.ok(blueprint.hillMassifs.length > 0, `seed ${seed} has no hills`);
    assert.ok(blueprint.lakes.length > 0, `seed ${seed} has no freshwater lakes`);
    assert.ok(blueprint.streams.length >= 2, `seed ${seed} has too few streams`);
    assert.ok(blueprint.villages.length >= 3, `seed ${seed} has too few villages`);
    assert.ok(blueprint.forestHuts.length >= 4, `seed ${seed} has too few forest huts`);
    assert.ok(blueprint.boardwalkLinks.length > 0, `seed ${seed} has no boardwalk links`);
    assert.deepEqual(
      [...new Set(blueprint.roadSegments.map((segment) => segment.kind))].sort(),
      ['forest_track', 'gravel_road', 'single_track'],
      `seed ${seed} lost a road tier`
    );
  }

  assert.ok(shapes.size >= 4, `road shapes covered: ${[...shapes].join(', ')}`);
  assert.deepEqual([...regimes].sort(), ['cascade', 'flat', 'woodland']);
  assert.ok(culverts > 0, 'no locked seed exercises a stream culvert');
  assert.ok(islandHuts > 0, 'no locked seed places a bog island hut');
  assert.equal(largestVillageCount, 6);
  assert.ok(mostHouses >= 20, `largest settlement has ${mostHouses} houses`);
});
