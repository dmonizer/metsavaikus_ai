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
  { seed: 0, canonicalBytes: 466969, canonicalHash: '50ce091dfba8c3b1468608b13af3000057ee0db0d7586c4ba41433973798ac1e', rawHash: '95e75fd6cda716c6aacefd33fa6c72fa96b8a77df24511e046c662f3c8db3a05' },
  { seed: -1, canonicalBytes: 494484, canonicalHash: '015d0fb4d02ce52345920287ebfa1ad76c4f2d8bdf97472342d03108ed215c74', rawHash: '1b77b09c273cef1609c0c9151cea36e0dc836787805b0504507cd956ab59c9b0' },
  { seed: 1, canonicalBytes: 451618, canonicalHash: '28ae232e5da79f64e75554efb6db0946746fa5ebb7b65db7e5c1b69b189ac436', rawHash: 'b424aec17a8adbb2dac4411b75fb0f117d5cb290532cb75a580d6deb0fba297a' },
  { seed: 2, canonicalBytes: 471054, canonicalHash: 'a6223d3c60d5ef3999d65bfa3d60fd65c0594406d573bb14aac104cb2231f86f', rawHash: '752c991ee7d26adfb1e146dccb9c21ef357570a1117848e43f4760c696c4ce97' },
  { seed: 42, canonicalBytes: 456892, canonicalHash: '8798c04cb52faee4f6dfbe9c68d3c0c9f490eead236ef220a1c76b6070738a98', rawHash: '7ef245bd026369711a29a323b3b9f24a4c8deeef8d5b8bca072e803de3da0cec' },
  { seed: 99, canonicalBytes: 445006, canonicalHash: 'e9af97708dd3d61df930635720e6143739ab8b64f3a6843ef169b525cfa05828', rawHash: '9b2e33ac531f8ed873b51257dea1a43448e507856187e5af23cb4a2a58d2f358' },
  { seed: 777, canonicalBytes: 471492, canonicalHash: 'd49888ae9306eb9dbbe60010fff5a39766961478e4796c949c9465565b239119', rawHash: 'c2593db34c943764ab32c2ca258bff333949d5d0beb47615e4e0405340dd1b1f' },
  { seed: 2026, canonicalBytes: 375861, canonicalHash: '8e3f5fe06960d8f678aa91a05c112682b39f6a070b88af7c5cb6718f5c1ffd2a', rawHash: 'd9b3e262b9a1c96c6aed79ed35388619ae14752db6956c9d482ada20b0d301cb' },
  { seed: 12345, canonicalBytes: 396796, canonicalHash: 'b35e1a4a179d20232ac967549e6b72a465219e2da14d91e71567e6012f086724', rawHash: '75ebb20838224dc03267090c4cc474edb007956ae7fad16e4d3111704bb4803e' },
  { seed: 2147483647, canonicalBytes: 422770, canonicalHash: 'b77820649bbe6990c44e6ac1fe2463a9997ce153dd2f8a6c5b82318850fbecef', rawHash: '0f0a1126a04bf0049cf3f713378bdda4790aca2cd7e4da41167f8ae9bd5749ce' },
  { seed: 9007199254740991, canonicalBytes: 494498, canonicalHash: 'c204287285d49e990475f9d8ce9c6c7707a8aef8e9354dcace77b410aa17b2eb', rawHash: '184de82c44f110beb232e16ff441b9f82674d6a7ba738336d8106aa6aeb98212' },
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

  assert.ok(shapes.size === 5, `road shapes covered: ${[...shapes].join(', ')}`);
  assert.deepEqual([...regimes].sort(), ['cascade', 'flat', 'woodland']);
  assert.ok(culverts > 0, 'no locked seed exercises a stream culvert');
  assert.ok(islandHuts > 0, 'no locked seed places a bog island hut');
  assert.equal(largestVillageCount, 12);
  assert.ok(mostHouses >= 20, `largest settlement has ${mostHouses} houses`);
});
