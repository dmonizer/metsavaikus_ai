import * as THREE from 'three';
import { getStreamSampleAt, getTerrainHeight, SWAMP_WATER_Y } from './terrainMath';
import { smoothstep } from './terrainRelief';
import type { LakeBlueprint } from './worldBlueprint';

export const DEPTH_ENCODE_MIN = -0.65;
export const DEPTH_ENCODE_RANGE = 2.55;

export interface SmoothDepthTextureOptions {
  centerX: number;
  centerZ: number;
  radius: number;
  size: number;
  /** Distance inward from `radius` over which depth tapers down to DEPTH_ENCODE_MIN. */
  rimFadeMargin?: number;
  /** Margin from outer edge where rim fade reaches 0. */
  rimOuterMargin?: number;
  /** Extra convex-safe pull-in margin (meters) so water alpha feathers before terrain Z-clip. */
  convexErodeMargin?: number;
  /** Blend weight [0..1] of 3x3 min-erosion on shallow convex spits to prevent straight triangle cuts. */
  shallowSpitErode?: number;
  /** Signed water depth in meters (positive = submerged, negative = dry land). */
  sampleDepth: (wx: number, wz: number) => number;
}

/**
 * Builds an elliptical water disc mapping [-1, 1]^2 cleanly to a unit circle of `radius`.
 */
export function buildWaterDiscGeometry(
  radius: number,
  segments: number
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(2, 2, segments, segments);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i);
    const v = pos.getY(i);
    const dx = u * Math.sqrt(Math.max(0, 1 - 0.5 * v * v));
    const dz = v * Math.sqrt(Math.max(0, 1 - 0.5 * u * u));
    pos.setXYZ(i, dx * radius, 0, -dz * radius);
  }

  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Bakes a convex-safe, Gaussian-smoothed signed water depth map across any standing-water basin
 * (bog pools, freshwater lakes, or trail rainwater puddles) so shoreline contours are always
 * organically curved with zero pointy polygon facets or Z-clipping on convex spits.
 * - R channel: convex-safe smoothed depth (shoreline edge alpha & terrain wet-bank sync)
 * - G channel: smoothed basin depth (optical depth attenuation)
 */
export function buildSmoothWaterDepthTexture(
  options: SmoothDepthTextureOptions
): THREE.DataTexture {
  const {
    centerX,
    centerZ,
    radius,
    size,
    rimFadeMargin = 10,
    rimOuterMargin = 1.5,
    convexErodeMargin = 0.014,
    shallowSpitErode = 0,
    sampleDepth,
  } = options;

  const count = size * size;
  const raw = new Float32Array(count);
  const tmp = new Float32Array(count);
  const blurred = new Float32Array(count);
  const eroded = new Float32Array(count);
  const safeSmooth = new Float32Array(count);
  const span = radius * 2;
  const invDenom = 1 / Math.max(1, size - 1);

  const rimStart = Math.max(0, radius - rimFadeMargin);
  const rimSpan = Math.max(1, radius - rimOuterMargin - rimStart);

  for (let iz = 0; iz < size; iz++) {
    const wz = centerZ - radius + iz * invDenom * span;
    const dz = wz - centerZ;
    const row = iz * size;
    for (let ix = 0; ix < size; ix++) {
      const wx = centerX - radius + ix * invDenom * span;
      const dx = wx - centerX;
      let d = sampleDepth(wx, wz);
      const r = Math.hypot(dx, dz);
      if (r > rimStart) {
        const t = Math.min(1, (r - rimStart) / rimSpan);
        const rimFade = 1 - t * t * (3 - 2 * t);
        d = DEPTH_ENCODE_MIN + (d - DEPTH_ENCODE_MIN) * rimFade;
      }
      raw[row + ix] = d;
    }
  }

  const w0 = 0.32;
  const w1 = 0.22;
  const w2 = 0.12;
  const blurPass = (src: Float32Array, dst: Float32Array) => {
    for (let iz = 0; iz < size; iz++) {
      const row = iz * size;
      for (let ix = 0; ix < size; ix++) {
        const xm2 = Math.max(0, ix - 2);
        const xm1 = Math.max(0, ix - 1);
        const xp1 = Math.min(size - 1, ix + 1);
        const xp2 = Math.min(size - 1, ix + 2);
        tmp[row + ix] =
          src[row + xm2] * w2 +
          src[row + xm1] * w1 +
          src[row + ix] * w0 +
          src[row + xp1] * w1 +
          src[row + xp2] * w2;
      }
    }
    for (let iz = 0; iz < size; iz++) {
      const zm2 = Math.max(0, iz - 2) * size;
      const zm1 = Math.max(0, iz - 1) * size;
      const z0 = iz * size;
      const zp1 = Math.min(size - 1, iz + 1) * size;
      const zp2 = Math.min(size - 1, iz + 2) * size;
      for (let ix = 0; ix < size; ix++) {
        dst[z0 + ix] =
          tmp[zm2 + ix] * w2 +
          tmp[zm1 + ix] * w1 +
          tmp[z0 + ix] * w0 +
          tmp[zp1 + ix] * w1 +
          tmp[zp2 + ix] * w2;
      }
    }
  };

  blurPass(raw, blurred);

  for (let iz = 0; iz < size; iz++) {
    const row = iz * size;
    const zm1 = Math.max(0, iz - 1) * size;
    const zp1 = Math.min(size - 1, iz + 1) * size;
    for (let ix = 0; ix < size; ix++) {
      const i = row + ix;
      let safe = Math.min(blurred[i], raw[i] - convexErodeMargin);
      if (shallowSpitErode > 0 && raw[i] < 0.35) {
        const xm1 = Math.max(0, ix - 1);
        const xp1 = Math.min(size - 1, ix + 1);
        const minNb = Math.min(
          raw[zm1 + xm1],
          raw[zm1 + ix],
          raw[zm1 + xp1],
          raw[row + xm1],
          raw[i],
          raw[row + xp1],
          raw[zp1 + xm1],
          raw[zp1 + ix],
          raw[zp1 + xp1]
        );
        const spitPull = Math.min(safe, minNb - convexErodeMargin * 0.5);
        safe = safe * (1 - shallowSpitErode) + spitPull * shallowSpitErode;
      }
      eroded[i] = safe;
    }
  }
  blurPass(eroded, safeSmooth);

  const bytes = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const normSafe = Math.max(0, Math.min(1, (safeSmooth[i] - DEPTH_ENCODE_MIN) / DEPTH_ENCODE_RANGE));
    const normBody = Math.max(0, Math.min(1, (blurred[i] - DEPTH_ENCODE_MIN) / DEPTH_ENCODE_RANGE));
    const b = i * 4;
    bytes[b] = Math.round(normSafe * 255);
    bytes[b + 1] = Math.round(normBody * 255);
    bytes[b + 2] = bytes[b];
    bytes[b + 3] = 255;
  }

  const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function buildBogReflectionFootprint(texture: THREE.DataTexture, centerX: number, centerZ: number, radius: number) {
  const { data, width, height } = texture.image;
  if (!data) return undefined;
  const tileSize = 16;
  const texelSize = 2 * radius / width;
  const discs = [];
  for (let z = 0; z < height; z += tileSize) {
    for (let x = 0; x < width; x += tileSize) {
      const endX = Math.min(x + tileSize, width);
      const endZ = Math.min(z + tileSize, height);
      let minX = endX, maxX = x - 1;
      let minZ = endZ, maxZ = z - 1;
      for (let row = z; row < endZ; row++) {
        for (let col = x; col < endX; col++) {
          if (data[4 * (row * width + col)] > 0) {
            minX = Math.min(minX, col);
            maxX = Math.max(maxX, col);
            minZ = Math.min(minZ, row);
            maxZ = row;
          }
        }
      }
      if (maxX < minX) continue;
      discs.push({
        centerX: centerX - radius + (minX + maxX + 1) * 0.5 * texelSize,
        centerZ: centerZ - radius + (minZ + maxZ + 1) * 0.5 * texelSize,
        radius: Math.hypot(maxX - minX + 3, maxZ - minZ + 3) * 0.5 * texelSize,
      });
    }
  }
  return discs;
}

export function decodeSmoothDepthByte(byte: number): number {
  return (byte / 255) * DEPTH_ENCODE_RANGE + DEPTH_ENCODE_MIN;
}

export function buildSmoothBogDepthTexture(
  centerX: number,
  centerZ: number,
  radius: number,
  size: number
): THREE.DataTexture {
  return buildSmoothWaterDepthTexture({
    centerX,
    centerZ,
    radius,
    size,
    rimFadeMargin: 10,
    rimOuterMargin: 1.5,
    sampleDepth: (wx, wz) => SWAMP_WATER_Y - getTerrainHeight(wx, wz),
  });
}

export function computeFreshwaterLakeRadius(lake: LakeBlueprint): number {
  return Math.max(lake.rx, lake.rz) * (1.22 + lake.wobbleAmp * 1.65);
}

/**
 * Bakes a smooth signed-depth texture for a freshwater lake while preserving exact
 * stream-mouth depth continuity where incoming woodland brooks merge into the shoreline.
 */
export function buildSmoothLakeDepthTexture(
  lake: LakeBlueprint,
  isSoftwareGl = false
): { texture: THREE.DataTexture; radius: number; size: number } {
  const radius = computeFreshwaterLakeRadius(lake);
  // Higher shoreline resolution prevents coarse texels from letting raw terrain triangles Z-clip lake water
  const size = isSoftwareGl ? 128 : radius <= 45 ? 256 : 384;
  const rimFadeMargin = Math.min(8, Math.max(2.5, radius * 0.16));
  const rimOuterMargin = Math.min(1.5, radius * 0.04);

  const texture = buildSmoothWaterDepthTexture({
    centerX: lake.x,
    centerZ: lake.z,
    radius,
    size,
    rimFadeMargin,
    rimOuterMargin,
    convexErodeMargin: 0.055,
    shallowSpitErode: 0.65,
    sampleDepth: (wx, wz) => {
      const groundY = getTerrainHeight(wx, wz);
      let depth = lake.waterY - groundY;
      const st = getStreamSampleAt(wx, wz);
      if (st && st.dist < st.halfWidth + 2.2) {
        const aboveLake = st.waterY - lake.waterY;
        const channelWeight = 1 - smoothstep(st.halfWidth * 0.4, st.halfWidth + 2.0, st.dist);
        if (aboveLake > 0.012) {
          // Gently dissolve the flat lake plane before it intersects the uphill sloped V-streambed
          const uphillCut = smoothstep(0.012, 0.085, aboveLake) * channelWeight;
          depth = depth * (1 - uphillCut) + (-0.28) * uphillCut;
        } else if (st.progress > 0.92 && Math.abs(aboveLake) <= 0.012) {
          const mouthBlend = (1 - Math.min(1, st.dist / (st.halfWidth + 1.0))) * smoothstep(0.92, 0.99, st.progress);
          depth = Math.max(depth, st.depth * mouthBlend * 0.65);
        }
      }
      return depth;
    },
  });

  return { texture, radius, size };
}
