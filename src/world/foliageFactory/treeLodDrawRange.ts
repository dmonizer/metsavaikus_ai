import type { InstancedMesh, TypedArray, Vector3 } from 'three';
import type { TreeLodFadeBands } from '../../game/qualityGovernor';
import type { TreeLodLayers, VegetationLayers } from './instancedLayers';

export const TREE_REBUILD_MOVE_SQ = 0.5;
export const TREE_REBUILD_FOG_DELTA = 4;
const VIEW_REUSE_MARGIN = Math.ceil(Math.sqrt(TREE_REBUILD_MOVE_SQ) + TREE_REBUILD_FOG_DELTA + 1);

function moveInstance(
  values: TypedArray, stride: number, from: number, to: number, retainTail: boolean
): void {
  for (let k = 0; k < stride; k++) {
    const src = from * stride + k;
    const dest = to * stride + k;
    const previous = values[dest];
    values[dest] = values[src];
    if (retainTail) values[src] = previous;
  }
}

export function compactTreeLod(
  trunk: InstancedMesh, crown: InstancedMesh, camera: Vector3, nearSq: number, farSq: number
): number {
  const matrices = trunk.instanceMatrix.array;
  const colors = trunk.instanceColor!.array;
  const original = trunk.count;
  if (crown.castShadow) return 0;
  const retainTail = trunk.castShadow;
  let kept = 0;
  for (let i = 0; i < original; i++) {
    const dx = matrices[i * 16 + 12] - camera.x;
    const dz = matrices[i * 16 + 14] - camera.z;
    const distanceSq = dx * dx + dz * dz;
    if (distanceSq < nearSq || distanceSq > farSq) continue;
    if (i !== kept) {
      moveInstance(matrices, 16, i, kept, retainTail);
      moveInstance(colors, 3, i, kept, retainTail);
    }
    kept++;
  }
  trunk.count = trunk.castShadow ? original : kept;
  crown.count = kept;
  crown.visible = crown.count > 0;
  return original - trunk.count;
}

export function compactTreeDrawRanges(layers: VegetationLayers, bands: TreeLodFadeBands, camera: Vector3): number {
  const lod0EndSq = (bands.lod0OutEnd + VIEW_REUSE_MARGIN) ** 2;
  const lod1StartSq = Math.max(0, bands.lod0InStart - VIEW_REUSE_MARGIN) ** 2;
  const lod1EndSq = (bands.lod1OutEnd + VIEW_REUSE_MARGIN) ** 2;
  const lod2StartSq = Math.max(0, bands.lod1InStart - VIEW_REUSE_MARGIN) ** 2;
  const treeEndSq = (bands.treeFadeEnd + VIEW_REUSE_MARGIN) ** 2;
  function compact(tree: TreeLodLayers): number {
    return compactTreeLod(tree.trunk0, tree.crown0, camera, 0, lod0EndSq) +
      compactTreeLod(tree.trunk1, tree.crown1, camera, lod1StartSq, lod1EndSq) +
      compactTreeLod(tree.trunk2, tree.crown2, camera, lod2StartSq, treeEndSq);
  }
  return compact(layers.birch) + compact(layers.pine) + compact(layers.spruce) + compact(layers.loneSpruce);
}
