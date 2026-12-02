import * as THREE from 'three';
import { createSeededRandom } from '../seededRandom';
import { type ShelterGeometry, shelterShader } from '../shelterGeometry';
import { getTerrainHeight } from '../terrainMath';
import { smoothstep } from '../terrainRelief';
import type { StreamBlueprint } from '../worldBlueprint';
import { hash2, tileNoise } from './streamNoise';
import { lateralOffset, type DenseStreamSample } from './streamSampling';
import type { StreamShaderUniforms } from './streamTypes';

/**
 * Generates a deterministic seamless 256x256 DataTexture of a wet Estonian woodland streambed:
 * ochre sand/gravel, dark wet silt, rounded multi-tone river pebbles, and scattered leaf/twig detritus.
 */
export function createStreambedTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rng = createSeededRandom(918273);

  // 1. Base sandy gravel + dark wet silt mottled floor
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nLow = tileNoise(u, v, 6);
      const nMid = tileNoise(u, v, 16);
      const nHi = tileNoise(u, v, 42);
      const grit = hash2(x * 1.7, y * 1.7);

      const silt = nLow * 0.55 + nMid * 0.45;
      const r = 74 + silt * 72 + (nHi - 0.5) * 28 + (grit - 0.5) * 14;
      const g = 65 + silt * 60 + (nHi - 0.5) * 24 + (grit - 0.5) * 12;
      const b = 44 + silt * 38 + (nHi - 0.5) * 18 + (grit - 0.5) * 10;

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[idx + 3] = 255;
    }
  }

  // 2. Paint ~400 rounded multi-tone pebbles & small stones
  const pebblePalette: Array<[number, number, number]> = [
    [146, 132, 106], // warm ochre sandstone
    [164, 156, 140], // pale Estonian limestone pebble
    [108, 106, 100], // wet grey granite
    [78, 76, 70],    // dark basalt cobble
    [124, 104, 76],  // amber iron-stained pebble
    [94, 108, 74],   // algae/moss-tinted stone
  ];

  for (let p = 0; p < 400; p++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rx = 2.0 + rng() * 6.5;
    const ry = rx * (0.58 + rng() * 0.42);
    const ang = rng() * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const col = pebblePalette[Math.floor(rng() * pebblePalette.length)];
    const shade = 0.78 + rng() * 0.36;
    const pr = col[0] * shade;
    const pg = col[1] * shade;
    const pb = col[2] * shade;

    const bound = Math.ceil(Math.max(rx, ry)) + 2;
    for (let dy = -bound; dy <= bound; dy++) {
      for (let dx = -bound; dx <= bound; dx++) {
        const lx = dx * cosA + dy * sinA;
        const ly = -dx * sinA + dy * cosA;
        const nd = Math.hypot(lx / rx, ly / ry);
        if (nd > 1.15) continue;

        const px = ((Math.floor(cx + dx) % size) + size) % size;
        const py = ((Math.floor(cy + dy) % size) + size) % size;
        const idx = (py * size + px) * 4;

        if (nd > 0.94) {
          const ao = 1 - (1 - (nd - 0.94) / 0.21) * 0.34;
          data[idx] = Math.round(data[idx] * ao);
          data[idx + 1] = Math.round(data[idx + 1] * ao);
          data[idx + 2] = Math.round(data[idx + 2] * ao);
        } else {
          const dome = Math.sqrt(Math.max(0, 1 - nd * nd));
          const lit = 0.66 + dome * 0.44 + (lx / rx) * 0.08 - (ly / ry) * 0.1;
          const blend = smoothstep(0.95, 0.72, nd);
          data[idx] = Math.max(0, Math.min(255, Math.round(data[idx] * (1 - blend) + pr * lit * blend)));
          data[idx + 1] = Math.max(0, Math.min(255, Math.round(data[idx + 1] * (1 - blend) + pg * lit * blend)));
          data[idx + 2] = Math.max(0, Math.min(255, Math.round(data[idx + 2] * (1 - blend) + pb * lit * blend)));
        }
      }
    }
  }

  // 3. Paint ~150 dark submerged twigs, pine needles & fallen leaf flecks
  for (let d = 0; d < 150; d++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const isTwig = rng() < 0.48;
    const len = isTwig ? 6 + rng() * 14 : 2.5 + rng() * 4.5;
    const thick = isTwig ? 0.8 + rng() * 0.7 : 1.5 + rng() * 2.2;
    const ang = rng() * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const dr = isTwig ? 48 + rng() * 26 : 82 + rng() * 44;
    const dg = isTwig ? 34 + rng() * 18 : 54 + rng() * 28;
    const db = isTwig ? 20 + rng() * 12 : 22 + rng() * 14;

    const steps = Math.ceil(len * 1.5);
    for (let s = 0; s <= steps; s++) {
      const t = s / Math.max(1, steps) - 0.5;
      const sx = cx + cosA * t * len;
      const sy = cy + sinA * t * len;
      const rPx = Math.ceil(thick);
      for (let oy = -rPx; oy <= rPx; oy++) {
        for (let ox = -rPx; ox <= rPx; ox++) {
          if (ox * ox + oy * oy > thick * thick + 0.5) continue;
          const px = ((Math.floor(sx + ox) % size) + size) % size;
          const py = ((Math.floor(sy + oy) % size) + size) % size;
          const idx = (py * size + px) * 4;
          data[idx] = Math.round(data[idx] * 0.35 + dr * 0.65);
          data[idx + 1] = Math.round(data[idx + 1] * 0.35 + dg * 0.65);
          data[idx + 2] = Math.round(data[idx + 2] * 0.35 + db * 0.65);
        }
      }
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
 * Builds the high-resolution 7-column 3D streambed ribbon mesh with upward-facing (+Y)
 * normals, textured pebble/sand bed, and smooth ground-hugging outer banks.
 */
export function buildStreambedGeometry(
  samples: readonly DenseStreamSample[],
  stream: StreamBlueprint
): THREE.BufferGeometry {
  const cols = 7;
  const uFracs = [-2.55, -1.42, -0.82, 0.0, 0.82, 1.42, 2.55];
  const rowCount = samples.length;
  const vertCount = rowCount * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const bedFlows = new Float32Array(vertCount * 2);
  const bedDepths = new Float32Array(vertCount);
  const indices: number[] = [];

  for (let i = 0; i < rowCount; i++) {
    const s = samples[i];
    const mouthSink = 1 - smoothstep(0.0, 7.5, s.distFromEnd);
    const flatBright = 1 - smoothstep(0.018, 0.075, s.slope);
    const culvertSink = s.culvertMask * 0.38;

    for (let c = 0; c < cols; c++) {
      const frac = uFracs[c];
      const lat = lateralOffset(s, frac);
      const wx = s.x + s.perpX * lat;
      const wz = s.z + s.perpZ * lat;
      const absFrac = Math.abs(frac);

      // Organic micro-undulation so the water-bank intersection meanders raggedly instead of forming a straight curb
      const bankUndul =
        (Math.sin(s.accumDist * 1.7 + frac * 2.8) * 0.024 +
          Math.cos(s.accumDist * 3.9 - frac * 4.1) * 0.014) *
        (1 - mouthSink);

      let wy: number;
      if (absFrac < 0.05) {
        const undul = (hash2(wx * 1.9, wz * 1.9) - 0.5) * 0.022;
        wy = s.waterY - s.depth + undul - mouthSink * 0.22 - culvertSink;
      } else if (absFrac < 0.95) {
        wy = s.waterY - s.depth * 0.34 + bankUndul * 0.65 - mouthSink * 0.20 - culvertSink;
      } else if (absFrac < 1.8) {
        // Organic ragged mossy bank lip gently rising out of the shallow water edge
        const groundY = getTerrainHeight(wx, wz);
        const clampedLip = Math.min(Math.max(groundY + 0.025, s.waterY + 0.02), s.waterY + 0.13) + bankUndul;
        const mouthLipY = Math.min(groundY - 0.04, s.waterY - 0.18);
        wy = clampedLip * (1 - mouthSink) + mouthLipY * mouthSink - culvertSink;
      } else {
        // Wide outer mossy skirt tucked seamlessly beneath surrounding carved hillside terrain
        const groundY = getTerrainHeight(wx, wz);
        wy = groundY - 0.065 - mouthSink * 0.14 - culvertSink * 0.5;
      }

      const vIdx = i * cols + c;
      positions[vIdx * 3] = wx;
      positions[vIdx * 3 + 1] = wy;
      positions[vIdx * 3 + 2] = wz;

      // Tile UV cleanly at ~1.25m per repeat so pebbles read at natural 3-10cm scale
      uvs[vIdx * 2] = (frac + 2.55) * 0.36;
      uvs[vIdx * 2 + 1] = s.accumDist * 0.80;

      // Linear RGB vertex color with noise-mottled wet-silt-to-moss bank blend (no uniform hard stripe)
      const mottle = tileNoise(wx * 0.12, wz * 0.12, 8);
      const bedR = 0.52 + flatBright * 0.36;
      const bedG = 0.48 + flatBright * 0.32;
      const bedB = 0.35 + flatBright * 0.20;

      const wetR = 0.20 + mottle * 0.06;
      const wetG = 0.21 + mottle * 0.06;
      const wetB = 0.13 + mottle * 0.03;

      const mossR = 0.12 + mottle * 0.05;
      const mossG = 0.23 + mottle * 0.07;
      const mossB = 0.064 + mottle * 0.025;

      let cr: number;
      let cg: number;
      let cb: number;
      if (absFrac < 0.95) {
        const edgeDark = smoothstep(0.25, 0.95, absFrac) * (0.28 + mottle * 0.24);
        cr = bedR * (1 - edgeDark) + wetR * edgeDark;
        cg = bedG * (1 - edgeDark) + wetG * edgeDark;
        cb = bedB * (1 - edgeDark) + wetB * edgeDark;
      } else if (absFrac < 1.8) {
        const mossBlend = smoothstep(0.18, 0.82, mottle * 0.6 + 0.28) * (1 - mouthSink);
        const wetMixR = wetR * (1 - mouthSink) + bedR * 0.72 * mouthSink;
        const wetMixG = wetG * (1 - mouthSink) + bedG * 0.72 * mouthSink;
        const wetMixB = wetB * (1 - mouthSink) + bedB * 0.72 * mouthSink;
        cr = wetMixR * (1 - mossBlend) + mossR * mossBlend;
        cg = wetMixG * (1 - mossBlend) + mossG * mossBlend;
        cb = wetMixB * (1 - mossBlend) + mossB * mossBlend;
      } else {
        cr = mossR * 0.90;
        cg = mossG * 0.90;
        cb = mossB * 0.90;
      }

      if (stream.regime === 'cascade' && absFrac < 0.85) {
        cr *= 0.84;
        cg *= 0.88;
        cb *= 0.94;
      }

      colors[vIdx * 3] = cr;
      colors[vIdx * 3 + 1] = cg;
      colors[vIdx * 3 + 2] = cb;

      const bedSpeed = 0.52 + Math.min(2.05, s.slope * 12.5);
      bedFlows[vIdx * 2] = s.flowX * bedSpeed;
      bedFlows[vIdx * 2 + 1] = s.flowZ * bedSpeed;
      bedDepths[vIdx] = absFrac < 1.0 ? s.depth * Math.max(0, 1 - absFrac * absFrac) * (1 - s.culvertMask) : 0;
    }

    if (i < rowCount - 1) {
      const rowA = i * cols;
      const rowB = (i + 1) * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = rowA + c;
        const b = a + 1;
        const cIdx = rowB + c;
        const d = cIdx + 1;
        // Counter-clockwise when viewed from above so (b-a) x (cIdx-a) = (+perp) x (+flow) = +Y!
        indices.push(a, b, cIdx, b, d, cIdx);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aBedFlow', new THREE.BufferAttribute(bedFlows, 2));
  geo.setAttribute('aBedDepth', new THREE.BufferAttribute(bedDepths, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function patchStreambedCaustics(
  material: THREE.MeshStandardMaterial,
  sharedUniforms: StreamShaderUniforms,
  shelterUniforms: ShelterGeometry['uniforms']
): void {
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey();
  material.onBeforeCompile = function (shader, renderer) {
    prevCompile.call(this, shader, renderer);
    shader.uniforms.uTime = sharedUniforms.uTime;
    shader.uniforms.uSunDir = sharedUniforms.uSunDir;
    shader.uniforms.uSunColor = sharedUniforms.uSunColor;
    Object.assign(shader.uniforms, shelterUniforms);

    shader.vertexShader =
      `
      attribute vec2 aBedFlow;
      attribute float aBedDepth;
      varying vec3 vBedWorldPos;
      varying vec2 vBedFlow;
      varying float vBedDepth;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vec4 bedWp = modelMatrix * vec4(transformed, 1.0);
      vBedWorldPos = bedWp.xyz;
      vBedFlow = aBedFlow;
      vBedDepth = aBedDepth;
      `
    );

    shader.fragmentShader =
      `
      ${shelterShader}
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vBedWorldPos;
      varying vec2 vBedFlow;
      varying float vBedDepth;

      float streamCausticPattern(vec2 p, float t, vec2 flow) {
        vec2 p1 = p * 4.4 - flow * (t * 0.42);
        vec2 p2 = p * 7.1 - flow * (t * 0.66) + vec2(3.7, -2.1);
        float w1 = sin(p1.x + sin(p1.y * 1.15 + t * 0.85)) * cos(p1.y + cos(p1.x * 0.92 - t * 0.72));
        float w2 = sin(p2.x - cos(p2.y * 1.08 - t * 1.12)) * cos(p2.y + sin(p2.x * 1.18 + t * 0.95));
        float ridge1 = pow(clamp(1.0 - abs(w1), 0.0, 1.0), 3.4);
        float ridge2 = pow(clamp(1.0 - abs(w2), 0.0, 1.0), 3.4);
        return clamp(ridge1 * 0.62 + ridge2 * 0.48, 0.0, 1.0);
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float sunLift = smoothstep(0.08, 0.48, uSunDir.y);
      float bedWaterMask = smoothstep(0.015, 0.11, vBedDepth);
      if (sunLift > 0.01 && bedWaterMask > 0.01) {
        if (!shelterContains(vBedWorldPos, 0.0, true)) {
          float caust = streamCausticPattern(vBedWorldPos.xz, uTime, vBedFlow);
          diffuseColor.rgb *= (1.0 + uSunColor * (caust * sunLift * bedWaterMask * 0.48));
        }
      }
      `
    );
  };
  material.customProgramCacheKey = () => prevKey + '_stream_bed_caustics_v1';
  material.needsUpdate = true;
}
