import * as THREE from 'three';
import { freezeStaticLeaf } from '../staticTransforms';

export interface PairedFollower {
  readonly primary: THREE.InstancedMesh;
  readonly follower: THREE.InstancedMesh;
}

interface Disposable {
  dispose: () => void;
}

export class LayerResources {
  readonly primaryChunkMeshes: THREE.InstancedMesh[] = [];
  readonly pairedFollowers: PairedFollower[] = [];
  private readonly owned = new Set<Disposable>();

  constructor(private readonly parent: THREE.Group) {}

  createInstanced(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCapacity: number,
    castShadow: boolean,
    receiveShadow = false,
    registerInChunkMeshes = true
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, maxCapacity);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const colors = new Float32Array(maxCapacity * 3);
    colors.fill(1);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.parent.add(mesh);
    freezeStaticLeaf(mesh);
    if (registerInChunkMeshes) this.primaryChunkMeshes.push(mesh);
    this.own(geo);
    this.own(mat);
    return mesh;
  }

  createPairedFollower(
    primary: THREE.InstancedMesh,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    maxCapacity: number,
    castShadow = false,
    receiveShadow = false
  ): THREE.InstancedMesh {
    const follower = new THREE.InstancedMesh(geo, mat, maxCapacity);
    follower.count = 0;
    follower.visible = false;
    follower.frustumCulled = false;
    follower.castShadow = castShadow;
    follower.receiveShadow = receiveShadow;
    follower.instanceMatrix = primary.instanceMatrix;
    follower.instanceColor = primary.instanceColor;
    this.parent.add(follower);
    freezeStaticLeaf(follower);
    this.pairedFollowers.push({ primary, follower });
    this.own(geo);
    this.own(mat);
    return follower;
  }

  private own(resource: Disposable): void {
    this.owned.add(resource);
  }

  dispose(): void {
    for (const resource of this.owned) resource.dispose();
    this.owned.clear();
  }
}
