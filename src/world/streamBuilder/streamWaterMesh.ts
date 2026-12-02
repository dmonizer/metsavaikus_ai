import * as THREE from 'three';
import { smoothstep } from '../terrainRelief';
import { lateralOffset, type DenseStreamSample } from './streamSampling';
import type { RockWakeSource } from './streamTypes';

/**
 * Builds a 7-column high-resolution translucent stream water ribbon extending slightly into the
 * mossy banks for soft organic edge intersection, with upward-facing (+Y) normals and baked
 * per-vertex slope, bend curvature, rock-wake foam field, local water depth, and mouth/culvert fade.
 */
export function buildStreamWaterGeometry(
  samples: readonly DenseStreamSample[],
  wakes: readonly RockWakeSource[]
): THREE.BufferGeometry {
  const cols = 7;
  // Extend slightly past ±1.0 into the rising mossy bank so the shoreline is formed naturally
  // where water intersects undulating earth/moss instead of terminating along a straight ribbon edge
  const crossFracs = [-1.42, -1.02, -0.54, 0.0, 0.54, 1.02, 1.42];
  const uVals = [0.0, 0.14, 0.33, 0.5, 0.67, 0.86, 1.0];
  const rowCount = samples.length;
  const vertCount = rowCount * cols;

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const slopes = new Float32Array(vertCount);
  const curvatures = new Float32Array(vertCount);
  const rockWakes = new Float32Array(vertCount);
  const waterDepths = new Float32Array(vertCount);
  const mouthFades = new Float32Array(vertCount);
  const flowVecs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  let wakeStart = 0;

  for (let i = 0; i < rowCount; i++) {
    const s = samples[i];
    const lakeMouthFade = smoothstep(0.15, 2.6, s.distFromEnd);
    // Fade water cleanly away inside road culvert pipe embankments so it never pokes through the road
    const mouthFade = lakeMouthFade * (1 - s.culvertMask);

    while (wakeStart < wakes.length && wakes[wakeStart].accumDist < s.accumDist - 2.6) {
      wakeStart++;
    }

    for (let c = 0; c < cols; c++) {
      const frac = crossFracs[c];
      const lat = lateralOffset(s, frac);
      const wx = s.x + s.perpX * lat;
      const wz = s.z + s.perpZ * lat;

      let wakeSum = 0;
      let pillowY = 0;
      for (let wIdx = wakeStart; wIdx < wakes.length; wIdx++) {
        const wk = wakes[wIdx];
        const ds = s.accumDist - wk.accumDist;
        if (ds < -0.95) break;
        const tailLen = wk.radius * (4.2 + Math.min(0.14, wk.slope) * 32.0);
        if (ds > tailLen) continue;

        const latDist = Math.abs(lat - lateralOffset(s, wk.crossFrac));
        const spread = wk.radius * (1.35 + Math.max(0, ds) * 0.45);
        if (latDist > spread) continue;

        const latFalloff = 1 - smoothstep(0, spread, latDist);
        let longFalloff: number;
        if (ds < 0) {
          longFalloff = 1 - smoothstep(0, wk.radius * 1.45, -ds);
          pillowY += longFalloff * latFalloff * Math.min(0.022, wk.slope * 0.25);
        } else {
          longFalloff = 1 - smoothstep(0, tailLen, ds);
        }
        wakeSum += latFalloff * longFalloff * (0.80 + wk.protrusion * 2.5);
      }

      const clampedWake = Math.min(1.0, wakeSum);
      const normFrac = Math.min(1.0, Math.abs(frac));
      const localDepth = s.depth * Math.max(0.05, 1 - normFrac * normFrac * 0.88);
      // Slight gentle downward tuck at the extended outer edge so water stays tucked into mossy banks
      const edgeTuck = Math.max(0, Math.abs(frac) - 1.0) * 0.035;

      const vIdx = i * cols + c;
      positions[vIdx * 3] = wx;
      positions[vIdx * 3 + 1] = s.waterY + pillowY * mouthFade - edgeTuck - s.culvertMask * 0.22;
      positions[vIdx * 3 + 2] = wz;

      uvs[vIdx * 2] = uVals[c];
      uvs[vIdx * 2 + 1] = s.accumDist;

      slopes[vIdx] = s.slope;
      curvatures[vIdx] = s.curvature;
      rockWakes[vIdx] = clampedWake;
      waterDepths[vIdx] = localDepth;
      mouthFades[vIdx] = mouthFade;

      const baseSpd = 0.52 + Math.min(2.05, s.slope * 12.5);
      const curveMult = 0.78 + Math.min(1.35, s.curvature * 13.5) * 0.55;
      const bankDrag = 0.42 + 0.58 * (1 - normFrac * normFrac * 0.85);
      const vSpd = Math.min(3.0, baseSpd * curveMult * bankDrag * (0.35 + 0.65 * mouthFade));
      flowVecs[vIdx * 2] = s.flowX * vSpd;
      flowVecs[vIdx * 2 + 1] = s.flowZ * vSpd;
    }

    if (i < rowCount - 1) {
      const rowA = i * cols;
      const rowB = (i + 1) * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = rowA + c;
        const b = a + 1;
        const cIdx = rowB + c;
        const d = cIdx + 1;
        // Counter-clockwise from above (+Y normals)
        indices.push(a, b, cIdx, b, d, cIdx);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aSlope', new THREE.BufferAttribute(slopes, 1));
  geo.setAttribute('aCurvature', new THREE.BufferAttribute(curvatures, 1));
  geo.setAttribute('aRockWake', new THREE.BufferAttribute(rockWakes, 1));
  geo.setAttribute('aWaterDepth', new THREE.BufferAttribute(waterDepths, 1));
  geo.setAttribute('aMouthFade', new THREE.BufferAttribute(mouthFades, 1));
  geo.setAttribute('aFlowVec', new THREE.BufferAttribute(flowVecs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
