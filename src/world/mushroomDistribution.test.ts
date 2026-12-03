import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { buildArchitectureAndProps } from './architectureAndProps';
import { setActiveWorldSeed } from './terrainMath';
import { MUSHROOM_SPECIES_INFO } from '../game/gameLogic';
import type { WorldTextures } from './proceduralTextures';
import type { SoundEngine } from './soundEngine';

function makeWorld(seed: number) {
  setActiveWorldSeed(seed);
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const sound = { playImpact() {} } as unknown as SoundEngine;
  return buildArchitectureAndProps(scene, textures, sound, () => {}, false);
}

function mushrooms(seed: number) {
  const props = makeWorld(seed) as unknown as {
    interactiveObjects: Array<{ gatherable?: boolean; species?: string; name: string }>;
  };
  return props.interactiveObjects.filter((entry) => entry.gatherable && entry.species);
}

const SEEDED_SPECIES_HASH: Record<number, { count: number; hash: string }> = {
  2026: { count: 278, hash: '3fc4ba0c2b6c22ae1a23d37148adcb680d96357d546e357c496661c8f3345446' },
  7: { count: 281, hash: 'fdc334250d8f26c7945e5213dc4520a4615277d29f21bc349f24a528f0f5e515' },
};

for (const [seedText, expected] of Object.entries(SEEDED_SPECIES_HASH)) {
  const seed = Number(seedText);
  test(`seeded mushroom distribution stays locked for seed ${seed}`, () => {
    const entries = mushrooms(seed);
    assert.equal(entries.length, expected.count, 'mushroom count');
    const hash = createHash('sha256')
      .update(entries.map((entry) => entry.species).join(','))
      .digest('hex');
    assert.equal(hash, expected.hash, 'species draw order');
  });
}

test('every spawned species is a known mushroom species', () => {
  const known = new Set(Object.keys(MUSHROOM_SPECIES_INFO));
  const spawned = new Set(mushrooms(2026).map((entry) => entry.species));
  assert.deepEqual([...spawned].sort(), [...known].sort(), 'every catalogue species must appear');
});

test('species edibility matches the catalogue and drives the poison rules', () => {
  const entries = mushrooms(2026);
  for (const entry of entries) {
    const info = MUSHROOM_SPECIES_INFO[entry.species as keyof typeof MUSHROOM_SPECIES_INFO];
    assert.ok(info, `unknown species ${entry.species}`);
    assert.ok(
      ['edible', 'inedible', 'poisonous'].includes(info.edibility),
      `unexpected edibility ${info.edibility}`
    );
  }
  assert.equal(MUSHROOM_SPECIES_INFO.punakarbseseen.edibility, 'poisonous');
  assert.equal(MUSHROOM_SPECIES_INFO.valgekarbseseen.edibility, 'poisonous');
  assert.equal(MUSHROOM_SPECIES_INFO.sapipuravik.edibility, 'inedible');
});

test('a different seed changes the mushroom layout', () => {
  const a = mushrooms(2026);
  const b = mushrooms(7);
  assert.notDeepEqual(
    b.map((entry) => entry.species),
    a.map((entry) => entry.species)
  );
});
