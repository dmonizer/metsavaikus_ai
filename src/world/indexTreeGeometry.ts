import { BufferAttribute, type BufferGeometry } from 'three';

interface TreeAttribute {
  name: string;
  attribute: BufferAttribute;
  words: Uint32Array;
}

function equalVertices(attributes: TreeAttribute[], a: number, b: number): boolean {
  for (const { attribute: { itemSize }, words } of attributes) {
    for (let k = 0; k < itemSize; k++) {
      if (words[a * itemSize + k] !== words[b * itemSize + k]) return false;
    }
  }
  return true;
}

/** Index the finished static tree before upload, preserving triangle order and all attribute bits. */
export function indexTreeGeometry(geometry: BufferGeometry): void {
  if (geometry.index || Object.keys(geometry.morphAttributes).length) return;
  const attributes: TreeAttribute[] = [];
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    if (!(attribute instanceof BufferAttribute) || !(attribute.array instanceof Float32Array)) return;
    const { array } = attribute;
    attributes.push({ name, attribute, words: new Uint32Array(array.buffer, array.byteOffset, array.length) });
  }

  const count = geometry.getAttribute('position').count;
  const sources: number[] = [];
  const byHash = new Map<number, number>();
  const indices = new Array<number>(count);
  for (let vertex = 0; vertex < count; vertex++) {
    let hash = 2166136261;
    for (const { attribute: { itemSize }, words } of attributes) {
      for (let k = 0; k < itemSize; k++) {
        hash = Math.imul(hash ^ words[vertex * itemSize + k], 16777619);
      }
    }
    // Hashes locate candidates. Compare raw float bits even on a hash hit so seams survive collisions.
    let index = byHash.get(hash);
    while (index !== undefined && !equalVertices(attributes, vertex, sources[index])) {
      hash = (hash + 1) | 0;
      index = byHash.get(hash);
    }
    if (index === undefined) {
      index = sources.length;
      sources.push(vertex);
      byHash.set(hash, index);
    }
    indices[vertex] = index;
  }

  if (sources.length === count) return;
  for (const { name, attribute, words } of attributes) {
    const { itemSize, normalized } = attribute;
    const compact = new Float32Array(sources.length * itemSize);
    const output = new Uint32Array(compact.buffer);
    for (let dest = 0; dest < sources.length; dest++) {
      const start = sources[dest] * itemSize;
      for (let k = 0; k < itemSize; k++) output[dest * itemSize + k] = words[start + k];
    }
    geometry.setAttribute(name, new BufferAttribute(compact, itemSize, normalized));
  }
  geometry.setIndex(indices);
}
