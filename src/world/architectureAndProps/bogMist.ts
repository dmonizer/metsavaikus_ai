import * as THREE from 'three';
import { SWAMP_WATER_Y } from '../terrainMath';
import type { WorldBlueprint } from '../worldBlueprint';
import type { WorldResources } from '../worldResources';

export interface BogMistDeps {
  bp: WorldBlueprint;
  rand: () => number;
  resources: WorldResources;
  bogMistTex: THREE.Texture;
}

export function createBogMist(deps: BogMistDeps): THREE.InstancedMesh {
  const { bp, rand, resources, bogMistTex } = deps;
  const mistGeo = new THREE.PlaneGeometry(12, 12);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new THREE.MeshBasicMaterial({
    map: bogMistTex,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const mistCount = bp.bogPools.length * 2;
  const mistInst = new THREE.InstancedMesh(mistGeo, mistMat, mistCount);
  const mistDummy = new THREE.Object3D();
  for (let i = 0; i < mistCount; i++) {
    const pool = bp.bogPools[i % bp.bogPools.length];
    const a = rand() * Math.PI * 2;
    const rFrac = rand() * 0.62;
    mistDummy.position.set(
      pool.x + Math.cos(a) * pool.rx * rFrac,
      SWAMP_WATER_Y + 0.36 + rand() * 0.42,
      pool.z + Math.sin(a) * pool.rz * rFrac
    );
    mistDummy.rotation.set(0, rand() * Math.PI, 0);
    mistDummy.scale.set(0.85 + rand() * 0.4, 1, 0.85 + rand() * 0.4);
    mistDummy.updateMatrix();
    mistInst.setMatrixAt(i, mistDummy.matrix);
  }
  mistInst.instanceMatrix.needsUpdate = true;
  resources.add(mistInst);
  resources.own(mistGeo, mistMat);
  return mistInst;
}
