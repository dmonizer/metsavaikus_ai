import * as THREE from 'three';
import { smoothstep } from '../terrainRelief';
import { hash2, tileNoise } from './streamNoise';

/**
 * Generates a realistic speckled wet glacial-granite & lichen detail DataTexture
 * that multiplies with per-vertex moss/wetness colors on stream boulders & cobbles.
 */
export function createGraniteStoneTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = tileNoise(u, v, 5);
      const n2 = tileNoise(u, v, 14);
      const n3 = tileNoise(u, v, 36);
      const grain = hash2(x * 2.3 + 5, y * 2.3 - 3);
      // Subtle granite mineral flecking + crevice darkening (centered near ~215 so vertexColors govern hue)
      const val = 172 + n1 * 38 + (n2 - 0.5) * 42 + (n3 - 0.5) * 28 + (grain - 0.5) * 30;
      const crack = n2 < 0.22 ? 0.72 : 1.0;
      const r = Math.max(60, Math.min(255, Math.round(val * crack * (0.98 + n1 * 0.04))));
      const g = Math.max(60, Math.min(255, Math.round(val * crack * (0.97 + n2 * 0.05))));
      const b = Math.max(55, Math.min(255, Math.round(val * crack * (0.93 + n3 * 0.05))));
      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates weathered wet bark furrow detail DataTexture for fallen mossy stream logs.
 */
export function createMossyBarkTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Longitudinal bark ridges along U (log length)
      const furrow = tileNoise(u * 0.5, v * 3.0, 12);
      const fine = tileNoise(u, v, 28);
      const grit = hash2(x * 1.9, y * 3.1);
      const vShade = 148 + furrow * 64 + (fine - 0.5) * 36 + (grit - 0.5) * 22;
      const idx = (y * size + x) * 4;
      data[idx] = Math.max(45, Math.min(255, Math.round(vShade * 1.02)));
      data[idx + 1] = Math.max(45, Math.min(255, Math.round(vShade * 0.99)));
      data[idx + 2] = Math.max(40, Math.min(255, Math.round(vShade * 0.90)));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds a smooth, organic indexed glacial-granite stream boulder geometry (unit radius)
 * with realistic wet dark lower granite, textured sides, and rich natural velvet moss on top.
 */
export function createMossyStreamBoulderGeometry(): THREE.BufferGeometry {
  // Indexed SphereGeometry ensures buttery-smooth vertex normals (zero PS1 flat-shaded facets!)
  const geo = new THREE.SphereGeometry(1.0, 16, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Smooth organic water-worn river boulder displacement
    const n1 = Math.sin(v.x * 2.5 + v.z * 2.1) * Math.cos(v.y * 2.3 - v.x * 1.7);
    const n2 = Math.sin(v.x * 4.8 - v.y * 4.1 + v.z * 3.9);
    const n3 = Math.cos(v.x * 7.2 + v.y * 5.8 - v.z * 6.4);
    const r = 1.0 + n1 * 0.14 + n2 * 0.055 + n3 * 0.025;
    let y = v.y * r;
    // Gently flatten underside so boulders sit naturally embedded in the streambed
    if (y < -0.18) y = -0.18 + (y + 0.18) * 0.52;
    pos.setXYZ(i, v.x * r, y, v.z * r);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const ny = norm.getY(i);

    const speckle = 0.86 + 0.28 * hash2(px * 17.3 + pz * 9.1, py * 13.7);
    // Wet darkened waterline base -> natural cool Estonian granite grey-brown above
    const wetT = smoothstep(-0.34, 0.26, py);
    let r = (0.095 + 0.195 * wetT) * speckle;
    let g = (0.095 + 0.188 * wetT) * speckle;
    let b = (0.088 + 0.165 * wetT) * speckle;

    // Deep rich natural forest cushion moss cap on upper surfaces (organic irregular edge)
    const mossEdge = Math.sin(px * 4.2 + pz * 3.8) * 0.16 + Math.cos(px * 7.5 - pz * 6.2) * 0.08;
    const mossT = smoothstep(0.40, 0.74, ny + mossEdge) * smoothstep(0.08, 0.44, py);
    const mossTone = 0.85 + 0.30 * hash2(px * 23.1, pz * 19.7);
    const mossR = 0.068 * mossTone;
    const mossG = 0.185 * mossTone;
    const mossB = 0.028 * mossTone;

    r = r * (1 - mossT) + mossR * mossT;
    g = g * (1 - mossT) + mossG * mossT;
    b = b * (1 - mossT) + mossB * mossT;

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Smooth flattened river cobble/pebble geometry for submerged streambed stones.
 */
export function createSubmergedPebbleGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.0, 10, 7);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const jitter = 0.92 + 0.14 * Math.sin(x * 3.8 + z * 3.2);
    pos.setXYZ(i, x * jitter, y * 0.42 * jitter, z * 0.84 * jitter);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Slender waterlogged twig/branch geometry for streambed detritus.
 */
export function createStreamTwigGeometry(): THREE.BufferGeometry {
  const rings = 5;
  const sides = 5;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const t = r / rings;
    const cx = (t - 0.5) * 1.0;
    const cy = Math.sin(t * Math.PI) * 0.032;
    const cz = Math.sin(t * Math.PI * 1.6) * 0.068;
    const rad = 0.020 * (1.0 - t * 0.45);
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2;
      positions.push(cx, cy + Math.cos(ang) * rad, cz + Math.sin(ang) * rad);
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sides; s++) {
      const nextS = (s + 1) % sides;
      const a = r * sides + s;
      const b = r * sides + nextS;
      const c = (r + 1) * sides + s;
      const d = (r + 1) * sides + nextS;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Fallen mossy woodland log geometry (aligned along X axis, length 1, radius 0.13)
 * with weathered wet bark below and natural velvet moss on top.
 */
export function createFallenMossyLogGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.105, 0.138, 1.0, 12, 6, false);
  geo.rotateZ(Math.PI * 0.5);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const bendY = Math.sin((x + 0.5) * Math.PI) * 0.022;
    const bendZ = Math.sin((x + 0.5) * Math.PI * 1.4) * 0.028;
    const ridge = 1 + 0.055 * Math.sin(Math.atan2(z, y) * 7 + x * 9);
    pos.setXYZ(i, x, y * ridge + bendY, z * ridge + bendZ);
  }
  geo.computeVertexNormals();

  const norm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const ny = norm.getY(i);
    const barkVar = 0.85 + 0.3 * hash2(x * 17.1, ny * 9.3);
    let r = 0.135 * barkVar;
    let g = 0.095 * barkVar;
    let b = 0.062 * barkVar;
    const moss = smoothstep(0.32, 0.74, ny + Math.sin(x * 8.5) * 0.14);
    r = r * (1 - moss) + 0.072 * barkVar * moss;
    g = g * (1 - moss) + 0.195 * barkVar * moss;
    b = b * (1 - moss) + 0.032 * barkVar * moss;

    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}
