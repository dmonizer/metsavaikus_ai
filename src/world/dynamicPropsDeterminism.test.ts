import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { buildArchitectureAndProps } from './architectureAndProps';
import { setActiveWorldSeed, canPlaceStoneAt, getActiveBlueprint } from './terrainMath';
import type { WorldTextures } from './proceduralTextures';
import type { SoundEngine } from './soundEngine';

type Stump = { x: number; z: number; name: string };
type Pickup = { x: number; z: number; pickupItemId?: string; name: string };
type Entry = { radius: number; mass: number; carryable?: boolean; materialType?: string; name: string };

function makeWorld(seed: number) {
  setActiveWorldSeed(seed);
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const sound = { playImpact() {} } as unknown as SoundEngine;
  return buildArchitectureAndProps(scene, textures, sound, () => {}, false) as unknown as {
    getBreakableStumps: () => Stump[];
    getPickupItems: () => Pickup[];
    interactiveObjects: Entry[];
  };
}

function placementDigest(seed: number, expected: { stumps: number; pickups: number; hash: string }) {
  test(`dynamic prop placement stays byte-stable for seed ${seed}`, () => {
    const props = makeWorld(seed);
    const stumps = props.getBreakableStumps();
    const pickups = props.getPickupItems();
    assert.equal(stumps.length, expected.stumps, 'stump count');
    assert.equal(pickups.length, expected.pickups, 'pickup count');
    const hash = createHash('sha256')
      .update(
        [
          ...stumps.map((s) => `${s.x.toFixed(3)},${s.z.toFixed(3)},${s.name}`),
          '|',
          ...pickups.map((p) => `${p.x.toFixed(3)},${p.z.toFixed(3)},${p.pickupItemId ?? p.name}`),
        ].join(';')
      )
      .digest('hex');
    assert.equal(hash, expected.hash, 'placement order');
  });
}

placementDigest(2026, {
  stumps: 56,
  pickups: 27,
  hash: 'b039aa116a485c3aef5bbdfe743b8b20e6efee8f5f0b61df268b1de909f2f536',
});

placementDigest(7, {
  stumps: 63,
  pickups: 36,
  hash: 'ab665b0233b2862d5ae661b1802e1ad4ed322554b9656456552366a58a3255e8',
});

test('house lanterns spawn once per eligible house for seed 2026', () => {
  const props = makeWorld(2026);
  const lanterns = props.interactiveObjects.filter(
    (entry) => entry.radius === 0.22 && entry.mass === 0.7 && entry.carryable
  );
  const blueprint = getActiveBlueprint();
  assert.equal(lanterns.length,
    blueprint.villages.length + blueprint.swampIslands.filter((island) => island.hut && island.hut.decayState !== 'ruins').length +
    blueprint.forestHuts.filter((hut) => hut.decayState !== 'ruins').length
  );
});

test('loose fieldstones stay inside the bog and road clearance gates', () => {
  const props = makeWorld(2026);
  const blueprint = getActiveBlueprint();
  const stones = props.interactiveObjects.filter((entry) => entry.materialType === 'stone');
  assert.ok(stones.length > 0, 'expected loose fieldstones');
  for (const stone of stones) {
    const position = (stone as unknown as { mesh: { position: { x: number; z: number } } }).mesh.position;
    assert.ok(
      canPlaceStoneAt(position.x, position.z, blueprint),
      `fieldstone at ${position.x},${position.z} violated the bog stone gate`
    );
  }
});

test('a different seed changes the dynamic prop layout', () => {
  const a = makeWorld(2026);
  const b = makeWorld(777);
  assert.notEqual(b.getBreakableStumps().length, a.getBreakableStumps().length);
});
