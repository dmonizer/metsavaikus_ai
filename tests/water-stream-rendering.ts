import * as THREE from 'three';
import { createFreshwaterSystem } from '../src/world/freshwaterMeshes';
import { createHorizonFadeUniforms } from '../src/world/horizonClip';
import { ShelterGeometry } from '../src/world/shelterGeometry';
import { getActiveBlueprint, setActiveWorldSeed } from '../src/world/terrainMath';
import { encodeFlowComponent, StreamBaseFlowField } from '../src/world/waterFlow';
import { createWaterSimulation } from '../src/world/waterSimulation';
import type { SkyFrameState } from '../src/world/weatherAndSky';

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

function readSimTexture(
  renderer: THREE.WebGLRenderer,
  tex: THREE.Texture,
  size: number,
  target: THREE.WebGLRenderTarget,
  out: Float32Array
): void {
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uTex;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(uTex, vUv);
      }
    `,
    uniforms: { uTex: { value: tex } },
    depthTest: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  scene.add(mesh);

  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, cam);
  renderer.readRenderTargetPixels(target, 0, 0, size, size, out);
  renderer.setRenderTarget(prev);

  geo.dispose();
  mat.dispose();
}

function createUniformStreamBaseTex(size: number, vx: number, vz: number, slopeEnergy = 0.6): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const gByte = encodeFlowComponent(vx);
  const bByte = encodeFlowComponent(vz);
  const aByte = Math.round(slopeEnergy * 255);
  for (let i = 0; i < size * size; i++) {
    const off = i * 4;
    data[off] = 0; // open channel
    data[off + 1] = gByte;
    data[off + 2] = bByte;
    data[off + 3] = aByte;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

async function verify(): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.debug.onShaderError = (_gl, _prog, vs, fs) => {
    throw new Error(`Stream shader compile error: ${vs?.toString() ?? ''} ${fs?.toString() ?? ''}`);
  };
  renderer.setSize(128, 128);

  const sim = createWaterSimulation({
    renderer,
    initialTier: 2, // 256x256 over 16m (6.25 cm/cell)
    isSoftwareGl: true,
    allowSoftwareGl: true,
  });
  const size = sim.getStatus().resolution;
  assert(size === 256, `Expected 256x256 grid, got ${size}`);

  const readTarget = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.FloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  const fieldPx = new Float32Array(size * size * 4);
  const heightPx = new Float32Array(size * size * 4);

  const lines: string[] = [];

  // 1. Live 2D obstacle deflection & bow-wave foam in a uniform +X stream
  const synthBaseTex = createUniformStreamBaseTex(size, 1.4, 0.0, 0.65);
  sim.setBaseFlowTexture(synthBaseTex, true);
  sim.setTestObstacle({ x: 0, z: 0, radius: 0.45, submerged: 1.0 });
  for (let i = 0; i < 36; i++) sim.step(0, 0, 1 / 60);

  readSimTexture(renderer, sim.uniforms.uWaterSimField.value, size, readTarget, fieldPx);
  readSimTexture(renderer, sim.uniforms.uWaterSimHeight.value, size, readTarget, heightPx);

  const ox = sim.uniforms.uWaterSimOrigin.value.x;
  const oz = sim.uniforms.uWaterSimOrigin.value.y;
  const span = sim.uniforms.uWaterSimSpan.value;

  const sampleAt = (buf: Float32Array, wx: number, wz: number): [number, number, number, number] => {
    const ix = Math.max(0, Math.min(size - 1, Math.floor(((wx - ox) / span) * size)));
    const iz = Math.max(0, Math.min(size - 1, Math.floor(((wz - oz) / span) * size)));
    const off = (iz * size + ix) * 4;
    return [buf[off], buf[off + 1], buf[off + 2], buf[off + 3]];
  };

  // Upstream-left and upstream-right flanks must deflect symmetrically (+Z and -Z)
  const flankPosZ = sampleAt(fieldPx, -0.34, +0.44);
  const flankNegZ = sampleAt(fieldPx, -0.34, -0.44);
  assert(
    flankPosZ[2] > 0.12 && flankNegZ[2] < -0.12,
    `Expected symmetric lateral deflection around rock: +Z flank vz=${flankPosZ[2].toFixed(3)}, -Z flank vz=${flankNegZ[2].toFixed(3)}`
  );

  // Upstream collar foam and bow wave must build up on rock face
  const upstreamCollar = sampleAt(fieldPx, -0.50, 0.0);
  const upstreamHeight = sampleAt(heightPx, -0.54, 0.0);
  assert(
    upstreamCollar[3] > 0.05,
    `Expected upstream collar foam > 0.05, got ${upstreamCollar[3].toFixed(4)}`
  );
  assert(
    Math.abs(upstreamHeight[0]) > 0.0005,
    `Expected bow wave height perturbation > 0.0005, got ${upstreamHeight[0].toFixed(6)}`
  );
  lines.push(
    `boulder-deflection: +Z_vz=${flankPosZ[2].toFixed(3)} -Z_vz=${flankNegZ[2].toFixed(3)} collarFoam=${upstreamCollar[3].toFixed(3)} bowH=${upstreamHeight[0].toFixed(4)}`
  );

  // 2. Removing the obstacle restores laminar +X flow and clears collar foam
  sim.setTestObstacle(null);
  for (let i = 0; i < 90; i++) sim.step(0, 0, 1 / 60);
  readSimTexture(renderer, sim.uniforms.uWaterSimField.value, size, readTarget, fieldPx);
  const healedFlank = sampleAt(fieldPx, -0.34, +0.44);
  const healedCollar = sampleAt(fieldPx, -0.50, 0.0);
  assert(
    Math.abs(healedFlank[2]) < 0.05 && healedCollar[3] < 0.08,
    `Expected stream to heal after obstacle removal: vz=${healedFlank[2].toFixed(3)}, foam=${healedCollar[3].toFixed(3)}`
  );
  lines.push(
    `obstacle-heal: vz=${healedFlank[2].toFixed(3)} foam=${healedCollar[3].toFixed(3)}`
  );

  synthBaseTex.dispose();

  // 3. Real seed-2026 stream + streambed rendering with live StreamBaseFlowField, caustics, and shelter rain occlusion
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  assert(bp.streams.length > 0, 'Expected streams on seed 2026');

  const shelters = new ShelterGeometry();
  const horizonUniforms = createHorizonFadeUniforms(225);
  const baseFlowField = new StreamBaseFlowField();
  const freshwater = createFreshwaterSystem(bp.lakes, bp.streams, {
    shelters,
    waterSimUniforms: sim.uniforms,
    horizonUniforms,
  });

  const stream0 = bp.streams[0];
  const midPt = stream0.points[Math.floor(stream0.points.length * 0.45)];
  const win = sim.previewWindow(midPt.x, midPt.z);
  const flowRes = baseFlowField.update(win.originX, win.originZ, win.span, win.resolution, bp);
  assert(flowRes.hasStream, 'Expected StreamBaseFlowField to detect stream at midpoint');

  const nearbyObs: Array<{ x: number; z: number; radius: number; submerged?: number }> = [];
  freshwater.streamObstacles.queryInWindow(win.originX, win.originZ, win.span, nearbyObs);
  sim.setBaseFlowTexture(baseFlowField.getTexture(), true);
  sim.setDynamicObstacles(nearbyObs);
  for (let i = 0; i < 12; i++) sim.step(midPt.x, midPt.z, 1 / 60);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101815);
  const sunLight = new THREE.DirectionalLight(0xfff4d6, 2.2);
  sunLight.position.set(10, 20, 8);
  scene.add(sunLight);
  scene.add(new THREE.AmbientLight(0x708896, 0.7));
  scene.add(freshwater.group);

  const cam = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
  cam.position.set(midPt.x, midPt.waterY + 2.2, midPt.z + 1.4);
  cam.lookAt(midPt.x, midPt.waterY, midPt.z);

  const viewRT = new THREE.WebGLRenderTarget(128, 128);
  const rgba = new Uint8Array(128 * 128 * 4);

  const renderSky = (sunY: number, weather: 'clear' | 'storm'): Uint8Array => {
    const sky: SkyFrameState = {
      timeLabel: '12:00',
      weatherLabel: weather,
      lightningStrength: 0,
      windStrength: 0.4,
      sunDir: new THREE.Vector3(0.3, sunY, 0.4).normalize(),
      sunColor: new THREE.Color(sunY > 0 ? 0xfff4d6 : 0x223344),
      skyTopColor: new THREE.Color(sunY > 0 ? 0x4c79a6 : 0x0c1420),
      skyHorizonColor: new THREE.Color(sunY > 0 ? 0x99b8c8 : 0x162230),
      dayFactor: sunY > 0 ? 1 : 0,
      goldenFactor: 0,
      fogDensity: 0.004,
    };
    sunLight.intensity = sunY > 0 ? 2.2 : 0.15;
    // Ramp rain intensity to steady state when storm is requested
    for (let k = 0; k < 25; k++) {
      freshwater.updateUniforms(3.5 + k * 0.02, sky, weather);
    }
    renderer.setRenderTarget(viewRT);
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(viewRT, 0, 0, 128, 128, rgba);
    renderer.setRenderTarget(null);
    return rgba.slice();
  };

  const sumRgb = (buf: Uint8Array): number => {
    let s = 0;
    for (let i = 0; i < buf.length; i += 4) s += buf[i] + buf[i + 1] + buf[i + 2];
    return s;
  };
  const diffRgb = (a: Uint8Array, b: Uint8Array): number => {
    let d = 0;
    for (let i = 0; i < a.length; i += 4) {
      d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
    }
    return d;
  };

  const dayClear = renderSky(0.75, 'clear');
  const nightClear = renderSky(-0.3, 'clear');
  assert(
    sumRgb(dayClear) > sumRgb(nightClear) * 1.4,
    `Expected sunlit stream+caustics brighter than night: day=${sumRgb(dayClear)} night=${sumRgb(nightClear)}`
  );

  // Temporal flow advancement check: rendering 0.35s later must visibly move the stream surface
  const skyMidday: SkyFrameState = {
    timeLabel: '12:00',
    weatherLabel: 'clear',
    lightningStrength: 0,
    windStrength: 0.4,
    sunDir: new THREE.Vector3(0.3, 0.75, 0.4).normalize(),
    sunColor: new THREE.Color(0xfff4d6),
    skyTopColor: new THREE.Color(0x4c79a6),
    skyHorizonColor: new THREE.Color(0x99b8c8),
    dayFactor: 1,
    goldenFactor: 0,
    fogDensity: 0.004,
  };
  sunLight.intensity = 2.2;
  freshwater.updateUniforms(10.0, skyMidday, 'clear');
  renderer.setRenderTarget(viewRT);
  renderer.render(scene, cam);
  renderer.readRenderTargetPixels(viewRT, 0, 0, 128, 128, rgba);
  const frameT0 = rgba.slice();
  freshwater.updateUniforms(10.35, skyMidday, 'clear');
  renderer.render(scene, cam);
  renderer.readRenderTargetPixels(viewRT, 0, 0, 128, 128, rgba);
  renderer.setRenderTarget(null);
  const frameT1 = rgba.slice();
  const flowMotionDiff = diffRgb(frameT0, frameT1);
  assert(
    flowMotionDiff > 4000,
    `Expected clear visible downstream motion over 0.35s, diff=${flowMotionDiff}`
  );

  // Smoothness check (guards against large-coordinate Damascus-steel moire aliasing):
  // Average neighbor pixel delta across the water view must remain smooth, not high-freq grit.
  let neighborDeltaSum = 0;
  let neighborPairs = 0;
  for (let y = 24; y < 104; y++) {
    for (let x = 24; x < 103; x++) {
      const a = (y * 128 + x) * 4;
      const b = a + 4;
      neighborDeltaSum +=
        Math.abs(frameT0[a] - frameT0[b]) +
        Math.abs(frameT0[a + 1] - frameT0[b + 1]) +
        Math.abs(frameT0[a + 2] - frameT0[b + 2]);
      neighborPairs++;
    }
  }
  const avgNeighborDelta = neighborDeltaSum / (neighborPairs * 3);
  assert(
    avgNeighborDelta < 18,
    `Expected smooth liquid surface without moire aliasing, avgNeighborDelta=${avgNeighborDelta.toFixed(2)}`
  );

  // Storm rain exposed vs covered by shelter roof
  const stormExposed = renderSky(0.5, 'storm');
  shelters.add({
    id: 'test-stream-roof',
    x: midPt.x,
    z: midPt.z,
    yaw: 0,
    halfW: 5,
    halfD: 5,
    floorY: midPt.waterY - 2,
    roofOnly: true,
    roof: { eaveY: midPt.waterY + 4.0, rise: 1.0, axis: 'x' },
  });
  const stormCovered = renderSky(0.5, 'storm');
  shelters.remove('test-stream-roof');

  const rainShelterDiff = diffRgb(stormExposed, stormCovered);
  assert(
    rainShelterDiff > 500,
    `Expected shelter roof to visibly occlude rain ripples & caustics on stream, diff=${rainShelterDiff}`
  );

  // Horizon clip check: stream & streambed beyond uHorizonFadeEnd must discard completely to background
  horizonUniforms.uHorizonFadeStart.value = 0.05;
  horizonUniforms.uHorizonFadeEnd.value = 0.1;
  scene.background = new THREE.Color(0x000000);
  const clippedFrame = renderSky(0.75, 'clear');
  const clippedSum = sumRgb(clippedFrame);
  assert(
    clippedSum === 0,
    `Expected stream, bed, and boulders beyond uHorizonFadeEnd to discard cleanly, got rgbSum=${clippedSum}`
  );
  horizonUniforms.uHorizonFadeStart.value = 180;
  horizonUniforms.uHorizonFadeEnd.value = 220;

  // Promoted stream boulder held-in-hand render check (non-instanced Mesh sharing boulderGeo/boulderMat)
  const carrySpec = freshwater.streamBoulderAssets.specs.find((s) => s.mobility === 'carry_kick');
  assert(Boolean(carrySpec), 'Expected at least one carry_kick stream cobble on seed 2026');
  const heldScene = new THREE.Scene();
  heldScene.background = new THREE.Color(0x000000);
  heldScene.add(new THREE.AmbientLight(0xffffff, 1.4));
  const heldSun = new THREE.DirectionalLight(0xffffff, 2.0);
  heldSun.position.set(1, 3, 2);
  heldScene.add(heldSun);
  const heldCam = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
  heldCam.position.set(0, 1.7, 0);
  heldCam.lookAt(0, 1.7, -1);
  heldCam.updateMatrixWorld();
  const heldMesh = new THREE.Mesh(
    freshwater.streamBoulderAssets.geometry!,
    freshwater.streamBoulderAssets.material!
  );
  heldMesh.position.set(0, 1.7 - 0.22, -1.15);
  heldMesh.scale.set(carrySpec!.sx, carrySpec!.sy, carrySpec!.sz);
  heldScene.add(heldMesh);
  renderer.setRenderTarget(viewRT);
  renderer.render(heldScene, heldCam);
  renderer.readRenderTargetPixels(viewRT, 0, 0, 128, 128, rgba);
  renderer.setRenderTarget(null);
  const heldSum = sumRgb(rgba);
  assert(
    heldSum > 500,
    `Expected promoted stream cobble Mesh to render visibly while held, got rgbSum=${heldSum}`
  );

  const flatStream = bp.streams.find((s) => s.regime === 'flat');
  assert(Boolean(flatStream), 'Expected a flat-regime brook on seed 2026');
  const flatPt = flatStream!.points[Math.floor(flatStream!.points.length * 0.45)];
  const flatWaterMesh = freshwater.meshes.find((m) => m.name === flatStream!.name)!;
  const flatCam = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
  flatCam.position.set(flatPt.x, flatPt.waterY + 1.8, flatPt.z + 1.5);
  flatCam.lookAt(flatPt.x, flatPt.waterY, flatPt.z);
  flatCam.updateMatrixWorld();
  freshwater.updateUniforms(10.0, skyMidday, 'clear');
  renderer.setRenderTarget(viewRT);
  renderer.render(scene, flatCam);
  renderer.readRenderTargetPixels(viewRT, 0, 0, 128, 128, rgba);
  const flatWithWater = rgba.slice();
  flatWaterMesh.visible = false;
  renderer.render(scene, flatCam);
  renderer.readRenderTargetPixels(viewRT, 0, 0, 128, 128, rgba);
  flatWaterMesh.visible = true;
  renderer.setRenderTarget(null);
  const flatWithoutWater = rgba.slice();
  const flatWaterDiff = diffRgb(flatWithWater, flatWithoutWater);
  assert(
    flatWaterDiff > 12000,
    `Expected flat brook water surface to be clearly visible over streambed, diff=${flatWaterDiff}`
  );

  lines.push(
    `stream-render: daySum=${sumRgb(dayClear)} nightSum=${sumRgb(nightClear)} flowMotionDiff=${flowMotionDiff} avgNeighborDelta=${avgNeighborDelta.toFixed(2)} shelterRainDiff=${rainShelterDiff} flatWaterDiff=${flatWaterDiff} clippedSum=${clippedSum} heldSum=${heldSum} nearbyBoulders=${nearbyObs.length}`
  );

  viewRT.dispose();
  freshwater.dispose();
  baseFlowField.dispose();
  shelters.dispose();
  readTarget.dispose();
  sim.dispose();
  renderer.dispose();

  const el = document.getElementById('results')!;
  el.textContent = lines.join('\n');
  el.dataset.status = 'passed';
}

verify().catch((err) => {
  const el = document.getElementById('results')!;
  el.textContent = String(err instanceof Error ? err.stack ?? err.message : err);
  el.dataset.status = 'failed';
});
