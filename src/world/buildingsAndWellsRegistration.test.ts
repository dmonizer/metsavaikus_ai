import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildBuildingsAndWells } from './props/buildingsAndWells';
import { buildArchitectureAndProps } from './architectureAndProps';
import { setActiveWorldSeed } from './terrainMath';
import type { WorldTextures } from './proceduralTextures';
import type { SoundEngine } from './soundEngine';

function makeWorld(seed: number) {
  setActiveWorldSeed(seed);
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const sound = { playImpact() {} } as unknown as SoundEngine;
  return { scene, props: buildArchitectureAndProps(scene, textures, sound, () => {}, false) };
}

const SEED_2026 = {
  shelters: 68,
  boxColliders: 455,
  circleColliders: 18,
  interactives: 593,
};

test('a fixed seed reproduces the same shelter, collider and interactive registration counts', () => {
  const { props } = makeWorld(2026);
  assert.equal(props.shelters.footprints.length, SEED_2026.shelters, 'shelter count');
  assert.equal(props.boxColliders.length, SEED_2026.boxColliders, 'box collider count');
  assert.equal(props.circleColliders.length, SEED_2026.circleColliders, 'circle collider count');
  assert.equal(props.interactiveObjects.length, SEED_2026.interactives, 'interactive count');
});

test('identical seeds produce identical registration, so splits cannot reorder seeded draws', () => {
  const first = makeWorld(2026).props;
  const second = makeWorld(2026).props;
  assert.deepEqual(
    second.shelters.footprints.map((footprint) => footprint.id),
    first.shelters.footprints.map((footprint) => footprint.id),
    'shelter registration order must be stable'
  );
  assert.deepEqual(
    second.interactiveObjects.map((entry) => entry.name),
    first.interactiveObjects.map((entry) => entry.name),
    'interactive registration order must be stable'
  );
});

test('each interactive ownCollider refers to a collider registered by the same build', () => {
  const { props } = makeWorld(2026);
  const known = new Set<unknown>([...props.boxColliders, ...props.circleColliders]);
  let carrying = 0;
  for (const entry of props.interactiveObjects) {
    const ownCollider = (entry as { ownCollider?: unknown }).ownCollider;
    if (!ownCollider) continue;
    carrying += 1;
    assert.ok(
      known.has(ownCollider),
      `interactive "${entry.name}" owns a collider this build never registered`
    );
  }
  assert.ok(carrying > 0, 'expected interactives that own a collider');
});

test('a different seed changes the generated layout', () => {
  const a = makeWorld(2026).props;
  const b = makeWorld(7).props;
  assert.notEqual(b.shelters.footprints.length, a.shelters.footprints.length);
  assert.notEqual(b.boxColliders.length, a.boxColliders.length);
});

test('the buildings module keeps its exported surface and factory arity', () => {
  assert.equal(typeof buildBuildingsAndWells, 'function');
  assert.equal(buildBuildingsAndWells.length, 2);
});
