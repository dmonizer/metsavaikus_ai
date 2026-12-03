import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { freezeStaticLeaf, freezeStaticObject, unfreezeObject } from './staticTransforms';

test('freezeStaticObject computes world matrices and disables auto-updates across subtree', () => {
  const parent = new THREE.Group();
  parent.position.set(10, 2, -5);
  const child = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  child.position.set(1, 3, 2);
  parent.add(child);

  freezeStaticObject(parent);

  assert.equal(parent.matrixAutoUpdate, false);
  assert.equal(parent.matrixWorldAutoUpdate, false);
  assert.equal(child.matrixAutoUpdate, false);
  assert.equal(child.matrixWorldAutoUpdate, false);
  assert.equal(child.matrixWorld.elements[12], 11);
  assert.equal(child.matrixWorld.elements[13], 5);
  assert.equal(child.matrixWorld.elements[14], -3);

  unfreezeObject(parent);
  assert.equal(parent.matrixAutoUpdate, true);
  assert.equal(child.matrixAutoUpdate, true);
  child.geometry.dispose();
});

test('freezeStaticLeaf updates local matrix and disables auto-update', () => {
  const leaf = new THREE.Object3D();
  leaf.position.set(4, 5, 6);
  freezeStaticLeaf(leaf);
  assert.equal(leaf.matrixAutoUpdate, false);
  assert.equal(leaf.matrixWorldAutoUpdate, false);
  assert.equal(leaf.matrix.elements[12], 4);
  assert.equal(leaf.matrix.elements[13], 5);
  assert.equal(leaf.matrix.elements[14], 6);
});
