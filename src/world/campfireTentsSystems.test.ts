import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildArchitectureAndProps } from './architectureAndProps';
import { setActiveWorldSeed } from './terrainMath';
import type { WorldTextures } from './proceduralTextures';
import type { SoundEngine } from './soundEngine';
import {
  createCampfiresSystem,
  createTentsSystem,
} from './props/campfiresAndTents';

function makeWorld(seed = 2026) {
  setActiveWorldSeed(seed);
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const sound = { playImpact() {} } as unknown as SoundEngine;
  return { scene, props: buildArchitectureAndProps(scene, textures, sound, () => {}, false) };
}

test('campfire and tent factories keep their public arity on the facade path', () => {
  assert.equal(createCampfiresSystem.length, 2);
  assert.equal(createTentsSystem.length, 3);
});

test('seeded campfire generation is repeatable across identical builds', () => {
  const first = makeWorld(2026).props.getCampfires();
  const second = makeWorld(2026).props.getCampfires();
  assert.ok(first.length > 0, 'expected at least one seeded campfire');
  assert.deepEqual(second, first);
});

test('a differently seeded world produces a different campfire layout', () => {
  const a = makeWorld(2026).props.getCampfires();
  const b = makeWorld(4242).props.getCampfires();
  assert.notDeepEqual(b, a);
});

test('environment queries resolve a nearby lit campfire and reject one beyond ten metres', () => {
  const { props } = makeWorld();
  const campfires = props.getCampfires();
  const lit = campfires.find((campfire) => campfire.lit);
  assert.ok(lit, 'expected a seeded lit campfire');

  const near = props.getEnvironmentStateAt(lit.x, lit.z);
  assert.ok(near.nearestCampfire, 'expected the campfire to be reported as nearest');
  assert.equal(near.nearestCampfire.id, lit.id);
  assert.ok(near.nearLitCampfireFactor > 0, 'a lit campfire at zero distance must warm');

  const far = props.getEnvironmentStateAt(lit.x + 11, lit.z);
  assert.equal(far.nearestCampfire, null, 'ten-metre nearest search radius must stay bounded');
  assert.equal(far.nearLitCampfireFactor, 0);
});

test('unlit campfires are found but do not warm the player', () => {
  const { props } = makeWorld();
  const unlit = props.getCampfires().find((campfire) => !campfire.lit);
  if (!unlit) return;
  const state = props.getEnvironmentStateAt(unlit.x, unlit.z);
  assert.equal(state.nearestCampfire?.id, unlit.id);
  assert.equal(state.nearLitCampfireFactor, 0);
});

test('structure acoustics report open ground outdoors', () => {
  const { props } = makeWorld();
  const acoustics = props.getStructureAcousticsAt(-10000, -10000);
  assert.equal(acoustics.profileId, 'outdoor');
  assert.equal(acoustics.hasRoof, false);
  assert.equal(acoustics.quality, 'outdoor');
});

test('a pitched tent reports full roof cover at its own position', () => {
  const { props } = makeWorld();
  const result = props.placePlayerTent(-100, -100, 0);
  assert.ok(result.tent, 'expected a pitched tent');
  const tent = result.tent;

  const acoustics = props.getStructureAcousticsAt(tent.x, tent.z);
  assert.equal(acoustics.profileId, 'tent');
  assert.equal(acoustics.roofCoverage, 1);
  assert.equal(acoustics.nearestShelterDistanceM, 0);

  const environment = props.getEnvironmentStateAt(tent.x, tent.z);
  assert.equal(environment.shelter, 'tent');
});
