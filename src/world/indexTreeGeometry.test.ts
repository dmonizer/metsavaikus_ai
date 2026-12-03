import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferAttribute, BufferGeometry, Color, Group, Texture, Vector2, Vector3 } from 'three';
import { buildBirchGeometries, buildBogPineGeometries, buildLoneSpruceGeometries,
  buildPineGeometries, buildSpruceGeometries, buildSpruceSaplingGeometries } from './botanicalGeometry';
import { FoliageFadeUniforms } from './foliageFactory/fadeUniforms';
import { buildVegetationLayers } from './foliageFactory/instancedLayers';
import { LayerResources } from './foliageFactory/layerResources';
import type { WorldTextures } from './proceduralTextures';
import { indexTreeGeometry } from './indexTreeGeometry';
import {
  buildBilberrySubShrubGeo,
  buildFallenLogGeo,
  buildGrassTuftGeo,
  buildHazelBushGeometries,
  buildJuniperBushGeo,
  buildMossCarpetGeo,
  buildMossHummockGeo,
  buildOpaqueReedClumpGeo,
  buildPhotoFernRosetteGeo,
  buildShortGrassGeo,
  buildTallUndergrowthGeo,
} from './vegetation/understoryGeometry';

test('every tree LOD expands to exactly the original triangle attributes and groups', () => {
  for (const build of [buildBirchGeometries, buildPineGeometries, buildSpruceGeometries,
    buildLoneSpruceGeometries, buildBogPineGeometries, buildSpruceSaplingGeometries]) {
    for (const [part, geometry] of Object.entries(build())) {
      const original = geometry.clone();
      indexTreeGeometry(geometry);
      assert.ok(geometry.index, build.name + ' ' + part);
      assert.ok(geometry.attributes.position.count < original.attributes.position.count);
      assert.equal(geometry.index.count, original.attributes.position.count);
      assert.deepEqual(geometry.groups, original.groups);
      const expanded = geometry.toNonIndexed();
      assert.deepEqual(Object.keys(expanded.attributes), Object.keys(original.attributes));
      for (const [name, attribute] of Object.entries(original.attributes)) {
        const actual = expanded.getAttribute(name);
        assert.equal(actual.itemSize, attribute.itemSize);
        assert.equal(actual.normalized, attribute.normalized);
        assert.deepEqual(Buffer.from(actual.array.buffer, actual.array.byteOffset, actual.array.byteLength),
          Buffer.from(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength),
          build.name + ' ' + part + ' ' + name);
      }
      geometry.dispose();
      original.dispose();
      expanded.dispose();
    }
  }
});

test('distinct float bit patterns survive a hash collision', () => {
  const prime = 16777619;
  const first = 0x3f800000;
  const second = 0x40000000;
  const collidingWord = Math.imul(2166136261 ^ first, prime) ^ Math.imul(2166136261 ^ second, prime);
  const a = [first, 0, 0];
  const b = [second, collidingWord, 0];
  const negativeZero = [first, 0, 0x80000000];
  const words = new Uint32Array([...a, ...b, ...negativeZero, ...b, ...negativeZero, ...a]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(words.buffer), 3));
  indexTreeGeometry(geometry);
  assert.deepEqual(Array.from(geometry.index!.array), [0, 1, 2, 1, 2, 0]);
  assert.deepEqual(new Uint32Array(geometry.attributes.position.array.buffer), words.slice(0, 9));
});

test('the production vegetation layers upload indexed geometry for every tree LOD', () => {
  const texture = new Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const resources = new LayerResources(new Group());
  try {
    const wind = {
      time: { value: 0 }, strength: { value: 1 }, dir: { value: new Vector2() },
      sunDir: { value: new Vector3() }, sunColor: { value: new Color() },
    };
    const layers = buildVegetationLayers(resources, textures, wind, new FoliageFadeUniforms(),
      { blade: 1, short: 1, moss: 1, tall: 1 }, false);
    for (const species of ['birch', 'pine', 'spruce', 'loneSpruce', 'bogPine', 'sapling'] as const) {
      for (const [part, mesh] of Object.entries(layers[species])) {
        const { index, attributes } = mesh.geometry;
        assert.ok(index && attributes.position.count < index.count, species + ' ' + part);
      }
    }
    const understoryMeshes = [
      ['hazel.stems', layers.hazel.stems],
      ['hazel.leaves', layers.hazel.leaves],
      ['juniper', layers.juniper],
      ['deadfall', layers.deadfall],
      ['grass.blade', layers.grass.blade],
      ['grass.short', layers.grass.short],
      ['grass.moss', layers.grass.moss],
      ['grass.tall', layers.grass.tall],
      ['fern', layers.fern],
      ['shrub', layers.shrub],
      ['mossHummock', layers.mossHummock],
      ['reed', layers.reed],
    ] as const;
    for (const [label, mesh] of understoryMeshes) {
      const { index, attributes } = mesh.geometry;
      assert.ok(index && attributes.position.count < index.count, label);
    }
  } finally {
    resources.dispose();
    texture.dispose();
  }
});

test('every understory and boulder geometry expands to exact original attributes after indexing', () => {
  const hazel = buildHazelBushGeometries();
  const entries: Array<[string, BufferGeometry]> = [
    ['hazel.stems', hazel.stems],
    ['hazel.leaves', hazel.leaves],
    ['juniper', buildJuniperBushGeo()],
    ['deadfall', buildFallenLogGeo()],
    ['grass.blade', buildGrassTuftGeo()],
    ['grass.short', buildShortGrassGeo()],
    ['grass.moss', buildMossCarpetGeo()],
    ['grass.tall', buildTallUndergrowthGeo()],
    ['fern', buildPhotoFernRosetteGeo()],
    ['shrub', buildBilberrySubShrubGeo()],
    ['mossHummock', buildMossHummockGeo()],
    ['reed', buildOpaqueReedClumpGeo()],
  ];
  for (const [label, geometry] of entries) {
    const original = geometry.clone();
    indexTreeGeometry(geometry);
    assert.ok(geometry.index, label);
    assert.ok(geometry.attributes.position.count < original.attributes.position.count, label);
    assert.equal(geometry.index.count, original.attributes.position.count, label);
    const expanded = geometry.toNonIndexed();
    for (const [name, attribute] of Object.entries(original.attributes)) {
      const actual = expanded.getAttribute(name);
      assert.deepEqual(
        Buffer.from(actual.array.buffer, actual.array.byteOffset, actual.array.byteLength),
        Buffer.from(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength),
        label + ' ' + name
      );
    }
    geometry.dispose();
    original.dispose();
    expanded.dispose();
  }
});
