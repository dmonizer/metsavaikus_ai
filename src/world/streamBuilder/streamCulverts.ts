import * as THREE from 'three';
import { applyHorizonDistanceClip, type HorizonFadeUniforms } from '../horizonClip';
import { createSeededRandom } from '../seededRandom';
import type { StreamBlueprint } from '../worldBlueprint';
import type { InstanceTransform } from './streamTypes';

/**
 * Builds realistic weathered concrete culvert drainage pipes (*truup*) wherever a stream
 * passes beneath a gravel road or forest trail, plus mossy headwall riprap boulders at both mouths.
 */
export function buildCulvertMeshes(
  streams: readonly StreamBlueprint[],
  boulders: InstanceTransform[],
  stoneTex: THREE.Texture,
  meshes: THREE.Mesh[],
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  horizonUniforms: HorizonFadeUniforms
): void {
  const allCulverts: Array<{ streamName: string; cv: StreamBlueprint['culverts'][number] }> = [];
  for (const st of streams) {
    if (!st.culverts || st.culverts.length === 0) continue;
    for (const cv of st.culverts) {
      allCulverts.push({ streamName: st.name, cv });
    }
  }
  if (allCulverts.length === 0) return;

  const pipeMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x8d8c84,
    roughness: 0.90,
    metalness: 0.04,
  });
  const boreMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e0d,
    roughness: 0.98,
    metalness: 0.0,
  });
  applyHorizonDistanceClip(pipeMat, horizonUniforms);
  applyHorizonDistanceClip(boreMat, horizonUniforms);
  materials.push(pipeMat, boreMat);

  const unitOuter = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 16, 1, false);
  unitOuter.rotateX(Math.PI * 0.5); // align pipe along local +Z
  const unitCollar = new THREE.TorusGeometry(0.96, 0.11, 8, 16);
  const unitBore = new THREE.CylinderGeometry(0.84, 0.84, 1.02, 14, 1, false);
  unitBore.rotateX(Math.PI * 0.5);
  geometries.push(unitOuter, unitCollar, unitBore);

  const rng = createSeededRandom(77319);

  for (let i = 0; i < allCulverts.length; i++) {
    const { streamName, cv } = allCulverts[i];
    const yaw = Math.atan2(cv.flowX, cv.flowZ);
    const centerY = cv.waterY + cv.pipeRadius * 0.42;

    const outerMesh = new THREE.Mesh(unitOuter, pipeMat);
    outerMesh.position.set(cv.x, centerY, cv.z);
    outerMesh.rotation.y = yaw;
    outerMesh.scale.set(cv.pipeRadius, cv.pipeRadius, cv.pipeLength);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    outerMesh.name = `${streamName}_culvert_${i}`;
    outerMesh.userData = {
      debugLayer: 'props',
      debugName: `${streamName} Drainage Culvert`,
    };
    meshes.push(outerMesh);

    const boreMesh = new THREE.Mesh(unitBore, boreMat);
    boreMesh.position.set(cv.x, centerY, cv.z);
    boreMesh.rotation.y = yaw;
    boreMesh.scale.set(cv.pipeRadius, cv.pipeRadius, cv.pipeLength);
    boreMesh.name = `${streamName}_culvert_bore_${i}`;
    boreMesh.userData = { debugLayer: 'props', debugName: `${streamName} Culvert Bore` };
    meshes.push(boreMesh);

    // Protruding concrete rim collars & natural mossy riprap framing both pipe ends
    const perpX = -cv.flowZ;
    const perpZ = cv.flowX;
    for (const endSign of [-1, 1]) {
      const endX = cv.x + cv.flowX * (endSign * cv.pipeLength * 0.5);
      const endZ = cv.z + cv.flowZ * (endSign * cv.pipeLength * 0.5);

      const collar = new THREE.Mesh(unitCollar, pipeMat);
      collar.position.set(endX, centerY, endZ);
      collar.rotation.y = yaw;
      collar.scale.set(cv.pipeRadius, cv.pipeRadius, cv.pipeRadius);
      collar.castShadow = true;
      collar.receiveShadow = true;
      collar.name = `${streamName}_culvert_rim_${i}_${endSign > 0 ? 'out' : 'in'}`;
      collar.userData = { debugLayer: 'props', debugName: `${streamName} Culvert Rim` };
      meshes.push(collar);

      // 4 mossy riprap headwall stones tucked around the embankment mouth
      for (const sideSign of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const latDist = cv.pipeRadius * (1.15 + k * 0.65);
          const alongOff = endSign * (cv.pipeLength * 0.5 - 0.15 + k * 0.28);
          const rx = cv.x + cv.flowX * alongOff + perpX * (sideSign * latDist);
          const rz = cv.z + cv.flowZ * alongOff + perpZ * (sideSign * latDist);
          const rad = 0.16 + rng() * 0.12;
          const tone = 0.86 + rng() * 0.22;
          boulders.push({
            px: rx,
            py: cv.waterY + rad * (0.35 + k * 0.35),
            pz: rz,
            rx: (rng() - 0.5) * 0.2,
            ry: rng() * Math.PI * 2,
            rz: (rng() - 0.5) * 0.2,
            sx: rad * 1.1,
            sy: rad * 0.72,
            sz: rad * 0.95,
            r: tone,
            g: tone * 0.98,
            b: tone * 0.94,
          });
        }
      }
    }
  }
}
