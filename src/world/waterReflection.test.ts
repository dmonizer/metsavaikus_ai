import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildBogReflectionFootprint } from './waterDepthTexture';
import {
  isHorizontalDiscInFrustum,
  selectActiveReflectionTarget,
  type ReflectionCandidate,
} from './waterReflection';

function buildFrustumForCamera(
  pos: [number, number, number],
  lookAt: [number, number, number]
): THREE.Frustum {
  const cam = new THREE.PerspectiveCamera(60, 1.5, 0.1, 300);
  cam.position.set(pos[0], pos[1], pos[2]);
  cam.lookAt(lookAt[0], lookAt[1], lookAt[2]);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  return new THREE.Frustum().setFromProjectionMatrix(vp);
}

test('selectActiveReflectionTarget picks nearest visible water plane and preserves hysteresis', () => {
  const scratch = new THREE.Vector3();
  const candidates: ReflectionCandidate[] = [
    { id: 'bog', waterY: -0.5, centerX: 0, centerZ: -60, radius: 40, visible: true },
    { id: 'lake_0', waterY: 4.2, centerX: 0, centerZ: 40, radius: 22, visible: true },
  ];

  // Standing near the lake looking at the lake -> selects lake_0
  const frustumLake = buildFrustumForCamera([0, 8, 10], [0, 4.2, 40]);
  const pick1 = selectActiveReflectionTarget(candidates, frustumLake, 0, 8, 10, null, scratch);
  assert.equal(pick1?.id, 'lake_0');

  // Standing in the bog looking down at the bog -> selects bog
  const frustumBog = buildFrustumForCamera([0, 3, -55], [0, -0.5, -70]);
  const pick2 = selectActiveReflectionTarget(candidates, frustumBog, 0, 3, -55, 'lake_0', scratch);
  assert.equal(pick2?.id, 'bog');

  // Both visible on a high ridge midway between bog edge (z=-20) and lake edge (z=+18):
  // Cam at z=-2 (18m from bog edge, 20m from lake edge) with prevActiveId='lake_0' keeps 'lake_0' via hysteresis
  const frustumWide = buildFrustumForCamera([0, 48, -2], [0, 0, -2.01]);
  const sticky = selectActiveReflectionTarget(candidates, frustumWide, 0, 48, -2, 'lake_0', scratch);
  assert.equal(sticky?.id, 'lake_0');

  // Looking straight up at sky -> neither disc is visible -> returns null
  const frustumSky = buildFrustumForCamera([0, 3, -55], [0, 50, -55]);
  const pickSky = selectActiveReflectionTarget(candidates, frustumSky, 0, 3, -55, 'bog', scratch);
  assert.equal(pickSky, null);
});

test('isHorizontalDiscInFrustum preserves partial-disc visibility when camera is inside radius', () => {
  const scratch = new THREE.Vector3();
  // Camera inside radius 50m at (40, 2, 0), looking outward across the remaining 10m water lip
  const frustumEdge = buildFrustumForCamera([40, 2, 0], [52, 0, 0]);
  assert.equal(isHorizontalDiscInFrustum(frustumEdge, 0, 0, 0, 50, scratch), true);

  // Camera below water plane cannot reflect
  const candidates: ReflectionCandidate[] = [
    { id: 'bog', waterY: 0, centerX: 0, centerZ: 0, radius: 50, visible: true },
  ];
  const below = selectActiveReflectionTarget(candidates, frustumEdge, 40, -0.5, 0, null, scratch);
  assert.equal(below, null);
});

test('a dry gap between pools skips the mirror while a partially visible wet shoreline retains it', () => {
  const size = 128;
  const bytes = new Uint8Array(size * size * 4);
  bytes[(28 * size + 22) * 4] = 128;
  bytes[(28 * size + 106) * 4] = 1;
  const texture = new THREE.DataTexture(bytes, size, size);
  const footprint = buildBogReflectionFootprint(texture, 0, 0, 64);
  assert.equal(footprint?.length, 2);
  const bog = { id: 'bog', visible: true, centerX: 0, centerZ: 0, radius: 64, waterY: 0, footprint };
  const pick = (x: number, horizon: number) => selectActiveReflectionTarget(
    [{ ...bog, horizon }], buildFrustumForCamera([x, 5, -26], [x, 0, -37]),
    x, 5, -26, 'bog', new THREE.Vector3()
  );
  assert.equal(pick(0, 234), null);
  assert.equal(pick(42, 234)?.id, 'bog');
  assert.equal(pick(42, 5), null);
  texture.dispose();
});
