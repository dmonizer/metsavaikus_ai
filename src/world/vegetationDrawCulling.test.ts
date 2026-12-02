import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { extractFrustumPlanes } from './forestFrustumCuller';
import { GrassDrawSource, GrassDrawWindow } from './foliageFactory/grassDrawWindow';

test('grass compaction retains main and mirrored clumps across cached view changes in selection order', () => {
  const view = new THREE.PerspectiveCamera(67, 1.8, 0.1, 200);
  const mirror = view.clone();
  const window = new GrassDrawWindow();
  const planes = new Float32Array(24);
  const source = new GrassDrawSource(2000);
  for (let x = -64; x <= 64; x += 3) {
    for (let z = -64; z <= 64; z += 3) {
      new THREE.Matrix4().makeTranslation(x, Math.sin(x) * 3, z).toArray(source.matrices, source.count * 16);
      source.colors[source.count * 3] = source.count++;
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), source.count);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(source.count * 3), 3);
  const direction = new THREE.Vector3();
  let selected = new Set<number>();
  for (const pitch of [0, 0.02, 0.1, 0.5, 1.4, -1.2]) {
    view.position.set(1 + pitch, 3, pitch);
    view.rotation.set(pitch, 0.16 + pitch, 0.1, 'YXZ');
    view.updateMatrixWorld();
    if (window.update(view.position.x, view.position.z, extractFrustumPlanes(view, planes))) {
      window.draw(mesh, source, 60);
      const indices = Array.from({ length: mesh.count }, (_, i) => mesh.instanceColor!.getX(i));
      assert.deepEqual(indices, [...indices].sort((a, b) => a - b));
      selected = new Set(indices);
    }
    view.getWorldDirection(direction);
    mirror.position.set(view.position.x, -view.position.y, view.position.z);
    mirror.lookAt(mirror.position.clone().add(new THREE.Vector3(direction.x, -direction.y, direction.z)));
    mirror.updateMatrixWorld();
    for (const camera of [view, mirror]) {
      const frustum = new THREE.Frustum().setFromProjectionMatrix(
        new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (let i = 0; i < source.count; i++) {
        const pos = new THREE.Vector3().fromArray(source.matrices, i * 16 + 12);
        if (Math.hypot(pos.x - camera.position.x, pos.z - camera.position.z) < 60 &&
            frustum.intersectsSphere(new THREE.Sphere(pos, 5))) assert.ok(selected.has(i));
      }
    }
    assert.ok(selected.size < source.count);
  }
});
