import * as THREE from 'three';
import type { CircleCollider } from '../architectureAndProps';
import { getTerrainHeight } from '../terrainMath';
import type { DynamicFloraKind } from '../vegetation/vegetationTypes';

export interface SpeciesMeshes {
  readonly trunk: THREE.InstancedMesh;
  readonly crown: THREE.InstancedMesh;
}

export type FloraSpeciesKind = Exclude<DynamicFloraKind, 'boulder'>;

export interface DynamicFloraSources {
  readonly boulder: THREE.InstancedMesh;
  readonly spruce: SpeciesMeshes;
  readonly lone_spruce: SpeciesMeshes;
  readonly spruce_sapling: SpeciesMeshes;
  readonly pine: SpeciesMeshes;
  readonly birch: SpeciesMeshes;
  readonly bog_pine: SpeciesMeshes;
}

export interface SpawnedFlora {
  readonly id: string;
  readonly kind: DynamicFloraKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

interface SpeciesSpawnSpec {
  readonly radiusFactor: number;
  readonly label: string;
}

const SPECIES_SPAWN: Record<FloraSpeciesKind, SpeciesSpawnSpec> = {
  spruce: { radiusFactor: 0.34, label: 'Norway Spruce (Spawned)' },
  lone_spruce: { radiusFactor: 0.38, label: 'Lone Norway Spruce (Spawned)' },
  spruce_sapling: { radiusFactor: 0.25, label: 'Spruce Sapling (Spawned)' },
  pine: { radiusFactor: 0.34, label: 'Scots Pine (Spawned)' },
  birch: { radiusFactor: 0.3, label: 'Silver Birch (Spawned)' },
  bog_pine: { radiusFactor: 0.24, label: 'Bog Pine (Spawned)' },
};

const BOULDER_SPAWN: SpeciesSpawnSpec = { radiusFactor: 0.78, label: 'Glacial Boulder (Spawned)' };
const BOULDER_DEFAULT_SCALE = 0.95;

export class DynamicFloraProps {
  readonly group = new THREE.Group();
  private readonly materials = new Map<string, THREE.Material>();
  private counter = 0;

  constructor(
    private readonly sources: DynamicFloraSources,
    private readonly isSoftwareGl: boolean,
    private readonly registerCollider: (collider: CircleCollider) => void
  ) {
    this.group.userData.debugLayer = 'foliage';
  }

  spawn(kind: DynamicFloraKind, x: number, z: number, scale?: number, rotY?: number): SpawnedFlora {
    const id = `dyn_${kind}_${++this.counter}`;
    const y = getTerrainHeight(x, z) - (kind === 'boulder' ? 0.05 : 0.08);
    const yaw = rotY ?? Math.random() * Math.PI * 2;
    const grp = new THREE.Group();
    grp.position.set(x, y, z);
    grp.rotation.y = yaw;
    const shadows = !this.isSoftwareGl;

    let radius: number;
    let label: string;
    let propScale: number;

    if (kind === 'boulder') {
      propScale = scale ?? BOULDER_DEFAULT_SCALE;
      radius = propScale * BOULDER_SPAWN.radiusFactor;
      label = BOULDER_SPAWN.label;
      const mat = this.materialFor('boulder', this.sources.boulder.material as THREE.Material);
      const mesh = new THREE.Mesh(this.sources.boulder.geometry, mat);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      grp.add(mesh);
    } else {
      const spec = SPECIES_SPAWN[kind];
      propScale = scale ?? 1.0;
      radius = spec.radiusFactor * propScale;
      label = spec.label;
      const source = this.sources[kind];
      const trunkMat = this.materialFor(`${kind}_trunk`, source.trunk.material as THREE.Material);
      const crownMat = this.materialFor(`${kind}_crown`, source.crown.material as THREE.Material);
      const trunkMesh = new THREE.Mesh(source.trunk.geometry, trunkMat);
      trunkMesh.castShadow = shadows;
      trunkMesh.receiveShadow = true;
      const crownMesh = new THREE.Mesh(source.crown.geometry, crownMat);
      crownMesh.castShadow = false;
      crownMesh.receiveShadow = true;
      grp.add(trunkMesh, crownMesh);
    }

    grp.scale.setScalar(propScale);
    const meta = { id, kind, scale: Math.round(propScale * 100) / 100, spawned: true };
    grp.userData.debugLayer = 'foliage';
    grp.userData.debugName = label;
    grp.userData.debugMeta = meta;
    grp.traverse((child) => {
      child.userData.debugLayer = 'foliage';
      child.userData.debugName = label;
      child.userData.debugMeta = meta;
    });
    this.group.add(grp);
    this.registerCollider({ x, z, r: radius });
    return { id, kind, x, y, z, radius };
  }

  dispose(): void {
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }

  private materialFor(key: string, src: THREE.Material): THREE.Material {
    const existing = this.materials.get(key);
    if (existing) return existing;
    let mat: THREE.Material;
    if (src instanceof THREE.MeshStandardMaterial) {
      mat = new THREE.MeshStandardMaterial({
        map: src.map,
        normalMap: src.normalMap,
        normalScale: src.normalScale.clone(),
        roughness: src.roughness,
        metalness: src.metalness,
        envMapIntensity: src.envMapIntensity,
        vertexColors: src.vertexColors,
        alphaTest: src.alphaTest,
        side: src.side,
      });
    } else if (src instanceof THREE.MeshLambertMaterial) {
      mat = new THREE.MeshLambertMaterial({
        map: src.map,
        normalMap: src.normalMap,
        normalScale: src.normalScale.clone(),
        alphaTest: src.alphaTest,
        vertexColors: src.vertexColors,
        side: src.side,
      });
    } else {
      mat = src.clone();
    }
    this.materials.set(key, mat);
    return mat;
  }
}
