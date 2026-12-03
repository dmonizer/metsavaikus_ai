import * as THREE from 'three';

export function freezeStaticLeaf(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
  obj.matrixWorldAutoUpdate = false;
}

export function freezeStaticObject(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.updateMatrixWorld(true);
  obj.traverse((node) => {
    node.matrixAutoUpdate = false;
    node.matrixWorldAutoUpdate = false;
  });
}

export function unfreezeObject(obj: THREE.Object3D): void {
  if (obj.matrixAutoUpdate && obj.matrixWorldAutoUpdate) return;
  obj.traverse((node) => {
    node.matrixAutoUpdate = true;
    node.matrixWorldAutoUpdate = true;
  });
}
