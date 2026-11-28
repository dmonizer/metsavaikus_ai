import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferAttribute, BufferGeometry } from 'three';
import { buildBirchGeometries, buildBogPineGeometries, buildLoneSpruceGeometries,
  buildPineGeometries, buildSpruceGeometries, buildSpruceSaplingGeometries } from './botanicalGeometry';
import { indexTreeGeometry } from './indexTreeGeometry';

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
