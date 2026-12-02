import * as THREE from 'three';
import {
  applyHorizonDistanceClip,
  createHorizonFadeUniforms,
  type HorizonFadeUniforms,
} from './horizonClip';
import { createSeededRandom } from './seededRandom';
import { ShelterGeometry, shelterShader } from './shelterGeometry';
import { getTerrainHeight } from './terrainMath';
import { smoothstep } from './terrainRelief';
import {
  classifyStreamBoulderMobility,
  type StreamBoulderInstanceSpec,
} from './streamBoulderPromotion';
import {
  createFallenMossyLogGeometry,
  createGraniteStoneTexture,
  createMossyBarkTexture,
  createMossyStreamBoulderGeometry,
  createStreamTwigGeometry,
  createSubmergedPebbleGeometry,
} from './streamBuilder/decorationAssets';
import { STREAM_FRAGMENT, STREAM_VERTEX } from './streamBuilder/shaderSources';
import { hash2, tileNoise } from './streamBuilder/streamNoise';
import {
  buildStreambedGeometry,
  createStreambedTexture,
  patchStreambedCaustics,
} from './streamBuilder/streambedMesh';
import {
  lateralOffset,
  resampleStreamCenterline,
  type DenseStreamSample,
} from './streamBuilder/streamSampling';
import type {
  InstanceTransform,
  RockWakeSource,
  StreamBoulderBatchAssets,
  StreamShaderUniforms,
  StreamVisualBuildResult,
} from './streamBuilder/streamTypes';
import { StreamObstacleRegistry } from './waterFlow';
import {
  createNeutralWaterSimUniforms,
  type WaterSimSharedUniforms,
} from './waterSimulation';
import { StreamBlueprint } from './worldBlueprint';

export type {
  StreamBoulderBatchAssets,
  StreamShaderUniforms,
  StreamVisualBuildResult,
} from './streamBuilder/streamTypes';

/**
 * Deterministically populates protruding mossy boulders, submerged pebbles, submerged twigs,
 * and fallen mossy logs along a single stream, returning rock wake sources for the water shader.
 */
function populateStreamProps(
  streamIndex: number,
  _stream: StreamBlueprint,
  samples: readonly DenseStreamSample[],
  boulders: InstanceTransform[],
  pebbles: InstanceTransform[],
  twigs: InstanceTransform[],
  logs: InstanceTransform[],
  obstacles: StreamObstacleRegistry,
  boulderSpecs: StreamBoulderInstanceSpec[]
): RockWakeSource[] {
  const rng = createSeededRandom(440921 + streamIndex * 7919);
  const wakes: RockWakeSource[] = [];
  const totalDist = samples[samples.length - 1].accumDist;

  let cursor = 0;
  const sampleAtDist = (dist: number): DenseStreamSample => {
    if (dist < samples[cursor].accumDist) cursor = 0;
    while (cursor < samples.length - 2 && samples[cursor + 1].accumDist < dist) {
      cursor++;
    }
    return samples[cursor];
  };

  // 1. Protruding Moss-Capped Boulders (well-proportioned so bubbling water flows visibly around & over them!)
  let d = 1.4 + rng() * 1.0;
  while (d < totalDist - 5.2) {
    const s = sampleAtDist(d);
    if (s.culvertMask > 0.2) {
      d += 1.4;
      continue;
    }
    const slope = s.slope;
    const isSteep = slope >= 0.050;
    const isModerate = slope >= 0.020 && slope < 0.050;

    const stepM = isSteep
      ? 0.60 + rng() * 0.52
      : isModerate
        ? 1.10 + rng() * 1.15
        : 1.85 + rng() * 1.75;

    const clusterCount = isSteep
      ? 2 + Math.floor(rng() * 2.2)
      : isModerate
        ? 1 + (rng() < 0.48 ? 1 : 0)
        : rng() < 0.86
          ? 1
          : 0;

    for (let k = 0; k < clusterCount; k++) {
      const inChannelProb = isSteep ? 0.40 : isModerate ? 0.50 : 0.42;
      const inChannel = rng() < inChannelProb;

      let crossFrac: number;
      if (inChannel) {
        crossFrac = (rng() * 2 - 1) * 0.72;
      } else {
        const side = rng() < 0.5 ? -1 : 1;
        crossFrac = side * (0.90 + rng() * 0.62);
      }

      const jitterAlong = (rng() - 0.5) * 0.55;
      const lat = lateralOffset(s, crossFrac);
      const wx = s.x + s.perpX * lat + s.flowX * jitterAlong;
      const wz = s.z + s.perpZ * lat + s.flowZ * jitterAlong;

      // In-channel rocks stay compact (11-23cm radius) so the narrow <=1m stream stays clearly visible around them;
      // outer bank boulders can be larger (20-38cm) like Photo 1's mossy framing rocks!
      const baseR = inChannel
        ? isSteep
          ? 0.12 + rng() * 0.12
          : isModerate
            ? 0.11 + rng() * 0.11
            : 0.08 + rng() * 0.09
        : isSteep
          ? 0.18 + rng() * 0.22
          : isModerate
            ? 0.14 + rng() * 0.16
            : 0.10 + rng() * 0.12;

      const sx = baseR * (0.88 + rng() * 0.34);
      const sz = baseR * (0.82 + rng() * 0.32);
      const sy = baseR * (isSteep ? 0.58 + rng() * 0.28 : 0.46 + rng() * 0.24);

      const bedY = s.waterY - s.depth * Math.max(0.18, 1 - crossFrac * crossFrac * 0.75);
      let py: number;
      let protrusion: number;
      if (inChannel) {
        protrusion = isSteep
          ? 0.05 + rng() * 0.14
          : isModerate
            ? 0.035 + rng() * 0.10
            : 0.02 + rng() * 0.05;
        py = Math.max(bedY + sy * 0.28, s.waterY + protrusion - sy * 0.88);
      } else {
        const gY = getTerrainHeight(wx, wz);
        const bankBase = Math.max(s.waterY - 0.02, Math.min(gY, s.waterY + 0.20));
        py = bankBase + sy * 0.16;
        protrusion = Math.max(0.05, py + sy * 0.85 - s.waterY);
      }

      const tone = 0.84 + rng() * 0.28;
      const boulderIdx = boulders.length;
      const rx = (rng() - 0.5) * 0.22;
      const ry = rng() * Math.PI * 2;
      const rz = (rng() - 0.5) * 0.22;
      const rCol = tone;
      const gCol = tone * (0.97 + rng() * 0.06);
      const bCol = tone * (0.93 + rng() * 0.06);
      boulders.push({
        px: wx,
        py,
        pz: wz,
        rx,
        ry,
        rz,
        sx,
        sy,
        sz,
        r: rCol,
        g: gCol,
        b: bCol,
      });

      const obsRadius = Math.max(sx, sz);
      let obstacleId: number | null = null;
      if (Math.abs(crossFrac) < 1.05 && py + sy * 0.9 > s.waterY - 0.03) {
        wakes.push({
          accumDist: d + jitterAlong,
          crossFrac,
          radius: obsRadius,
          slope,
          protrusion,
        });
        if (obsRadius >= 0.08 && protrusion > 0.015) {
          const addedObs = obstacles.add({
            x: wx,
            z: wz,
            radius: obsRadius,
            protrusion,
            streamIndex,
            instanceIndex: boulderIdx,
          });
          obstacleId = addedObs.id;
        }
      }

      boulderSpecs.push({
        instanceIndex: boulderIdx,
        obstacleId,
        px: wx,
        py,
        pz: wz,
        rx,
        ry,
        rz,
        sx,
        sy,
        sz,
        r: rCol,
        g: gCol,
        b: bCol,
        radius: obsRadius,
        mobility: classifyStreamBoulderMobility(obsRadius),
      });
    }

    d += stepM;
  }

  // 2. Submerged Small Rocks & River Pebbles (clearly visible right through the shallow water!)
  cursor = 0;
  let dp = 0.6 + rng() * 0.5;
  while (dp < totalDist - 3.6) {
    const s = sampleAtDist(dp);
    if (s.culvertMask > 0.25) {
      dp += 1.2;
      continue;
    }
    const isFlat = s.slope < 0.028;
    const count = isFlat ? 2 + Math.floor(rng() * 2.5) : 1 + Math.floor(rng() * 2.0);
    for (let k = 0; k < count; k++) {
      const crossFrac = (rng() * 2 - 1) * 0.92;
      const alongJit = (rng() - 0.5) * 0.65;
      const lat = lateralOffset(s, crossFrac);
      const wx = s.x + s.perpX * lat + s.flowX * alongJit;
      const wz = s.z + s.perpZ * lat + s.flowZ * alongJit;

      const rad = 0.045 + rng() * 0.095;
      const sy = rad * (0.52 + rng() * 0.42);
      const bedY = s.waterY - s.depth * Math.max(0.28, 1 - crossFrac * crossFrac * 0.62);
      const py = Math.min(s.waterY - 0.015, bedY + sy * 0.28);

      const pick = rng();
      let cr: number;
      let cg: number;
      let cb: number;
      if (pick < 0.36) {
        cr = 0.48 + rng() * 0.16;
        cg = 0.39 + rng() * 0.14;
        cb = 0.22 + rng() * 0.09;
      } else if (pick < 0.66) {
        const v = 0.45 + rng() * 0.18;
        cr = v * 1.02;
        cg = v * 0.98;
        cb = v * 0.88;
      } else {
        cr = 0.21 + rng() * 0.12;
        cg = 0.23 + rng() * 0.13;
        cb = 0.16 + rng() * 0.09;
      }

      pebbles.push({
        px: wx,
        py,
        pz: wz,
        rx: (rng() - 0.5) * 0.32,
        ry: rng() * Math.PI * 2,
        rz: (rng() - 0.5) * 0.32,
        sx: rad * (0.85 + rng() * 0.35),
        sy,
        sz: rad * (0.80 + rng() * 0.35),
        r: cr,
        g: cg,
        b: cb,
      });
    }
    dp += isFlat ? 0.54 + rng() * 0.40 : 0.78 + rng() * 0.60;
  }

  // 3. Submerged Twigs, Sticks & Forest Detritus visible through the water
  cursor = 0;
  let dt = 1.0 + rng() * 1.0;
  while (dt < totalDist - 4.2) {
    const s = sampleAtDist(dt);
    if (s.culvertMask > 0.25) {
      dt += 1.4;
      continue;
    }
    const crossFrac = (rng() * 2 - 1) * 0.88;
    const lat = lateralOffset(s, crossFrac);
    const wx = s.x + s.perpX * lat;
    const wz = s.z + s.perpZ * lat;
    const bedY = s.waterY - s.depth * Math.max(0.25, 1 - crossFrac * crossFrac * 0.65);
    const py = Math.min(s.waterY - 0.012, bedY + 0.016);

    const flowYaw = Math.atan2(s.flowZ, s.flowX);
    const len = 0.28 + rng() * 0.52;
    const thick = 0.65 + rng() * 0.75;
    const shade = 0.72 + rng() * 0.38;

    twigs.push({
      px: wx,
      py,
      pz: wz,
      rx: (rng() - 0.5) * 0.12,
      ry: -flowYaw + (rng() - 0.5) * 1.25,
      rz: (rng() - 0.5) * 0.12,
      sx: len,
      sy: thick,
      sz: thick,
      r: 0.22 * shade,
      g: 0.15 * shade,
      b: 0.085 * shade,
    });

    dt += 0.90 + rng() * 1.35;
  }

  // 4. Occasional Fallen Mossy Logs
  cursor = 0;
  let dl = 8.5 + rng() * 10.5;
  while (dl < totalDist - 14.0) {
    const s = sampleAtDist(dl);
    if (s.culvertMask > 0.05) {
      dl += 12.0;
      continue;
    }
    const flowYaw = Math.atan2(s.flowZ, s.flowX);
    const bridgeAcross = s.slope >= 0.032 ? rng() < 0.62 : rng() < 0.28;

    if (bridgeAcross) {
      const len = s.halfWidth * 2.6 + 0.9 + rng() * 1.2;
      const radScale = 0.68 + rng() * 0.58;
      const py = s.waterY + 0.14 + rng() * 0.24;
      const crossAngle = -flowYaw + Math.PI * 0.5 + (rng() - 0.5) * 0.55;
      const tone = 0.86 + rng() * 0.24;
      logs.push({
        px: s.x + (rng() - 0.5) * 0.25,
        py,
        pz: s.z + (rng() - 0.5) * 0.25,
        rx: (rng() - 0.5) * 0.10,
        ry: crossAngle,
        rz: (rng() - 0.5) * 0.14,
        sx: len,
        sy: radScale,
        sz: radScale,
        r: tone,
        g: tone,
        b: tone,
      });
    } else {
      const side = rng() < 0.5 ? -1 : 1;
      const lat = lateralOffset(s, side * 0.98);
      const wx = s.x + s.perpX * lat;
      const wz = s.z + s.perpZ * lat;
      const len = 1.4 + rng() * 1.4;
      const radScale = 0.62 + rng() * 0.42;
      const py = s.waterY + 0.02 + rng() * 0.05;
      const bankAngle = -flowYaw + (rng() - 0.5) * 0.36;
      const tone = 0.86 + rng() * 0.24;
      logs.push({
        px: wx,
        py,
        pz: wz,
        rx: (rng() - 0.5) * 0.08,
        ry: bankAngle,
        rz: (rng() - 0.5) * 0.08,
        sx: len,
        sy: radScale,
        sz: radScale,
        r: tone,
        g: tone,
        b: tone,
      });
    }

    dl += 15.0 + rng() * 18.0;
  }

  return wakes;
}

/**
 * Builds a 7-column high-resolution translucent stream water ribbon extending slightly into the
 * mossy banks for soft organic edge intersection, with upward-facing (+Y) normals and baked
 * per-vertex slope, bend curvature, rock-wake foam field, local water depth, and mouth/culvert fade.
 */
function buildStreamWaterGeometry(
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

/**
 * Builds realistic weathered concrete culvert drainage pipes (*truup*) wherever a stream
 * passes beneath a gravel road or forest trail, plus mossy headwall riprap boulders at both mouths.
 */
function buildCulvertMeshes(
  streams: readonly StreamBlueprint[],
  boulders: InstanceTransform[],
  stoneTex: THREE.Texture,
  meshes: THREE.Mesh[],
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  horizonUniforms: HorizonFadeUniforms
): void {
  const allCulverts: Array<{ streamName: string; cv: StreamBlueprint['culverts'][number] }> = [];
  for (const st of streams) {
    if (!st.culverts || st.culverts.length === 0) continue;
    for (const cv of st.culverts) {
      allCulverts.push({ streamName: st.name, cv });
    }
  }
  if (allCulverts.length === 0) return;

  const pipeMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x8d8c84,
    roughness: 0.90,
    metalness: 0.04,
  });
  const boreMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e0d,
    roughness: 0.98,
    metalness: 0.0,
  });
  applyHorizonDistanceClip(pipeMat, horizonUniforms);
  applyHorizonDistanceClip(boreMat, horizonUniforms);
  materials.push(pipeMat, boreMat);

  const unitOuter = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 16, 1, false);
  unitOuter.rotateX(Math.PI * 0.5); // align pipe along local +Z
  const unitCollar = new THREE.TorusGeometry(0.96, 0.11, 8, 16);
  const unitBore = new THREE.CylinderGeometry(0.84, 0.84, 1.02, 14, 1, false);
  unitBore.rotateX(Math.PI * 0.5);
  geometries.push(unitOuter, unitCollar, unitBore);

  const rng = createSeededRandom(77319);

  for (let i = 0; i < allCulverts.length; i++) {
    const { streamName, cv } = allCulverts[i];
    const yaw = Math.atan2(cv.flowX, cv.flowZ);
    const centerY = cv.waterY + cv.pipeRadius * 0.42;

    const outerMesh = new THREE.Mesh(unitOuter, pipeMat);
    outerMesh.position.set(cv.x, centerY, cv.z);
    outerMesh.rotation.y = yaw;
    outerMesh.scale.set(cv.pipeRadius, cv.pipeRadius, cv.pipeLength);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    outerMesh.name = `${streamName}_culvert_${i}`;
    outerMesh.userData = {
      debugLayer: 'props',
      debugName: `${streamName} Drainage Culvert`,
    };
    meshes.push(outerMesh);

    const boreMesh = new THREE.Mesh(unitBore, boreMat);
    boreMesh.position.set(cv.x, centerY, cv.z);
    boreMesh.rotation.y = yaw;
    boreMesh.scale.set(cv.pipeRadius, cv.pipeRadius, cv.pipeLength);
    boreMesh.name = `${streamName}_culvert_bore_${i}`;
    boreMesh.userData = { debugLayer: 'props', debugName: `${streamName} Culvert Bore` };
    meshes.push(boreMesh);

    // Protruding concrete rim collars & natural mossy riprap framing both pipe ends
    const perpX = -cv.flowZ;
    const perpZ = cv.flowX;
    for (const endSign of [-1, 1]) {
      const endX = cv.x + cv.flowX * (endSign * cv.pipeLength * 0.5);
      const endZ = cv.z + cv.flowZ * (endSign * cv.pipeLength * 0.5);

      const collar = new THREE.Mesh(unitCollar, pipeMat);
      collar.position.set(endX, centerY, endZ);
      collar.rotation.y = yaw;
      collar.scale.set(cv.pipeRadius, cv.pipeRadius, cv.pipeRadius);
      collar.castShadow = true;
      collar.receiveShadow = true;
      collar.name = `${streamName}_culvert_rim_${i}_${endSign > 0 ? 'out' : 'in'}`;
      collar.userData = { debugLayer: 'props', debugName: `${streamName} Culvert Rim` };
      meshes.push(collar);

      // 4 mossy riprap headwall stones tucked around the embankment mouth
      for (const sideSign of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const latDist = cv.pipeRadius * (1.15 + k * 0.65);
          const alongOff = endSign * (cv.pipeLength * 0.5 - 0.15 + k * 0.28);
          const rx = cv.x + cv.flowX * alongOff + perpX * (sideSign * latDist);
          const rz = cv.z + cv.flowZ * alongOff + perpZ * (sideSign * latDist);
          const rad = 0.16 + rng() * 0.12;
          const tone = 0.86 + rng() * 0.22;
          boulders.push({
            px: rx,
            py: cv.waterY + rad * (0.35 + k * 0.35),
            pz: rz,
            rx: (rng() - 0.5) * 0.2,
            ry: rng() * Math.PI * 2,
            rz: (rng() - 0.5) * 0.2,
            sx: rad * 1.1,
            sy: rad * 0.72,
            sz: rad * 0.95,
            r: tone,
            g: tone * 0.98,
            b: tone * 0.94,
          });
        }
      }
    }
  }
}

function buildInstancedBatch(
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly InstanceTransform[],
  castShadow = false,
  receiveShadow = true
): THREE.InstancedMesh | null {
  if (items.length === 0) return null;
  const inst = new THREE.InstancedMesh(geometry, material, items.length);
  inst.name = name;
  inst.castShadow = castShadow;
  inst.receiveShadow = receiveShadow;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    dummy.position.set(it.px, it.py, it.pz);
    dummy.rotation.set(it.rx, it.ry, it.rz);
    dummy.scale.set(it.sx, it.sy, it.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    color.setRGB(it.r, it.g, it.b);
    inst.setColorAt(i, color);
  }
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  return inst;
}

export interface BuildStreamVisualsOptions {
  shelters?: ShelterGeometry;
  waterSimUniforms?: WaterSimSharedUniforms;
  horizonUniforms?: HorizonFadeUniforms;
}

/**
 * Builds all narrow woodland stream visuals:
 * - High-resolution textured 3D streambed ribbons (crisp <=1m channels, +Y normals, sunlit caustics)
 * - Translucent bubbling water ribbons with 2D flow advection, live obstacle wakes & rain ripples
 * - 4 batched InstancedMeshes shared across all streams (smooth mossy granite boulders,
 *   submerged pebbles, submerged twigs, fallen mossy bark logs)
 */
export function buildAllStreamVisuals(
  streams: readonly StreamBlueprint[],
  sharedUniforms: StreamShaderUniforms,
  options?: BuildStreamVisualsOptions
): StreamVisualBuildResult {
  const meshes: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const obstacles = new StreamObstacleRegistry();
  const boulderSpecs: StreamBoulderInstanceSpec[] = [];

  if (streams.length === 0) {
    return {
      meshes,
      geometries,
      materials,
      textures,
      obstacles,
      boulderAssets: { batch: null, geometry: null, material: null, specs: boulderSpecs },
    };
  }

  let shelterUniforms: ShelterGeometry['uniforms'];
  if (options?.shelters) {
    shelterUniforms = options.shelters.uniforms;
  } else {
    const emptyData = new THREE.DataTexture(new Float32Array(12), 3, 1, THREE.RGBAFormat, THREE.FloatType);
    const emptyCells = new THREE.DataTexture(new Float32Array(2), 1, 1, THREE.RGFormat, THREE.FloatType);
    textures.push(emptyData, emptyCells);
    shelterUniforms = {
      uShelterData: { value: emptyData },
      uShelterCount: { value: 0 },
      uShelterCells: { value: emptyCells },
    };
  }

  let simUniforms = options?.waterSimUniforms;
  if (!simUniforms) {
    const neutral = createNeutralWaterSimUniforms();
    textures.push(neutral.uniforms.uWaterSimHeight.value);
    simUniforms = neutral.uniforms;
  }
  const horizonUniforms = options?.horizonUniforms ?? createHorizonFadeUniforms(240);

  const bedTex = createStreambedTexture();
  const stoneTex = createGraniteStoneTexture();
  const barkTex = createMossyBarkTexture();
  textures.push(bedTex, stoneTex, barkTex);

  const bedMat = new THREE.MeshStandardMaterial({
    map: bedTex,
    vertexColors: true,
    roughness: 0.74,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  patchStreambedCaustics(bedMat, sharedUniforms, shelterUniforms);
  applyHorizonDistanceClip(bedMat, horizonUniforms);
  materials.push(bedMat);

  const streamWaterMat = new THREE.ShaderMaterial({
    vertexShader: STREAM_VERTEX,
    fragmentShader: STREAM_FRAGMENT,
    uniforms: {
      ...sharedUniforms,
      ...shelterUniforms,
      ...simUniforms,
      ...horizonUniforms,
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(streamWaterMat);

  const boulders: InstanceTransform[] = [];
  const pebbles: InstanceTransform[] = [];
  const twigs: InstanceTransform[] = [];
  const logs: InstanceTransform[] = [];

  for (let sIdx = 0; sIdx < streams.length; sIdx++) {
    const stream = streams[sIdx];
    if (stream.points.length < 2) continue;

    const samples = resampleStreamCenterline(stream, sIdx);
    const wakes = populateStreamProps(
      sIdx,
      stream,
      samples,
      boulders,
      pebbles,
      twigs,
      logs,
      obstacles,
      boulderSpecs
    );

    const bedGeo = buildStreambedGeometry(samples, stream);
    geometries.push(bedGeo);
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.name = `${stream.name}_bed`;
    bedMesh.receiveShadow = true;
    bedMesh.castShadow = false;
    bedMesh.userData = {
      debugLayer: 'terrain',
      debugName: `${stream.name} (Streambed)`,
    };
    meshes.push(bedMesh);

    const waterGeo = buildStreamWaterGeometry(samples, wakes);
    geometries.push(waterGeo);
    const waterMesh = new THREE.Mesh(waterGeo, streamWaterMat);
    waterMesh.renderOrder = 3;
    waterMesh.name = stream.name;
    waterMesh.userData = {
      debugLayer: 'water',
      debugName: `${stream.name} (Stream, ${stream.regime})`,
      debugMeta: { kind: 'stream', regime: stream.regime, targetKind: stream.targetKind },
    };
    meshes.push(waterMesh);
  }

  // Drainage pipe culverts underneath any rare road/trail crossing (adds headwall riprap to boulders)
  buildCulvertMeshes(streams, boulders, stoneTex, meshes, geometries, materials, horizonUniforms);

  // 4 batched InstancedMeshes across all streams (only 4 draw calls total!)
  const boulderGeo = createMossyStreamBoulderGeometry();
  const boulderMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.04,
  });
  applyHorizonDistanceClip(boulderMat, horizonUniforms);
  const promotedBoulderMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.04,
  });
  const boulderBatch = buildInstancedBatch('stream_boulders', boulderGeo, boulderMat, boulders, true, true);
  if (boulderBatch) {
    boulderBatch.userData = { debugLayer: 'props', debugName: 'Stream Mossy Boulders' };
    geometries.push(boulderGeo);
    materials.push(boulderMat, promotedBoulderMat);
    meshes.push(boulderBatch);
  } else {
    boulderGeo.dispose();
    boulderMat.dispose();
    promotedBoulderMat.dispose();
  }

  const pebbleGeo = createSubmergedPebbleGeometry();
  const pebbleMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.36,
    metalness: 0.05,
  });
  applyHorizonDistanceClip(pebbleMat, horizonUniforms);
  const pebbleBatch = buildInstancedBatch('stream_pebbles', pebbleGeo, pebbleMat, pebbles, false, true);
  if (pebbleBatch) {
    pebbleBatch.userData = { debugLayer: 'props', debugName: 'Submerged Stream Pebbles' };
    geometries.push(pebbleGeo);
    materials.push(pebbleMat);
    meshes.push(pebbleBatch);
  } else {
    pebbleGeo.dispose();
    pebbleMat.dispose();
  }

  const twigGeo = createStreamTwigGeometry();
  const twigMat = new THREE.MeshStandardMaterial({
    roughness: 0.76,
    metalness: 0.02,
  });
  applyHorizonDistanceClip(twigMat, horizonUniforms);
  const twigBatch = buildInstancedBatch('stream_twigs', twigGeo, twigMat, twigs, false, true);
  if (twigBatch) {
    twigBatch.userData = { debugLayer: 'props', debugName: 'Submerged Stream Twigs' };
    geometries.push(twigGeo);
    materials.push(twigMat);
    meshes.push(twigBatch);
  } else {
    twigGeo.dispose();
    twigMat.dispose();
  }

  const logGeo = createFallenMossyLogGeometry();
  const logMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.02,
  });
  applyHorizonDistanceClip(logMat, horizonUniforms);
  const logBatch = buildInstancedBatch('stream_logs', logGeo, logMat, logs, true, true);
  if (logBatch) {
    logBatch.userData = { debugLayer: 'props', debugName: 'Fallen Mossy Stream Logs' };
    geometries.push(logGeo);
    materials.push(logMat);
    meshes.push(logBatch);
  } else {
    logGeo.dispose();
    logMat.dispose();
  }

  return {
    meshes,
    geometries,
    materials,
    textures,
    obstacles,
    boulderAssets: {
      batch: boulderBatch,
      geometry: boulderBatch ? boulderGeo : null,
      material: boulderBatch ? promotedBoulderMat : null,
      specs: boulderSpecs,
    },
  };
}
