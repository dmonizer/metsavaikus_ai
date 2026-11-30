import * as THREE from 'three';
import { createWaterSimulation } from '../src/world/waterSimulation';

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

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

async function verify(): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.debug.onShaderError = (_gl, _prog, vs, fs) => {
    throw new Error(`Water sim shader compile error: ${vs?.toString() ?? ''} ${fs?.toString() ?? ''}`);
  };
  renderer.setSize(128, 128);

  const sim = createWaterSimulation({
    renderer,
    initialTier: 1, // 128x128 over 16m
    isSoftwareGl: true,
    allowSoftwareGl: true,
  });

  const status0 = sim.getStatus();
  assert(status0.gpuSupported, 'WebGL2 float/half-float render targets must be supported');
  assert(status0.enabled, 'Water sim should be enabled in fixture');
  const size = status0.resolution;
  assert(size === 128, `Expected 128x128 tier-1 grid, got ${size}`);

  const readTarget = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.FloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });
  const pixels = new Float32Array(size * size * 4);

  const lines: string[] = [];

  // 1. Radial wave propagation & zero NaN/Inf check
  sim.step(0, 0, 1 / 60);
  sim.pushImpulse({ x: 0, z: 0, radius: 0.45, strength: -0.6, foam: 0.9 });

  const sampleWaveMetrics = (): {
    meanR: number;
    frontR: number;
    peakH: number;
    totalEnergy: number;
  } => {
    readSimTexture(renderer, sim.uniforms.uWaterSimHeight.value, size, readTarget, pixels);
    const ox = sim.uniforms.uWaterSimOrigin.value.x;
    const oz = sim.uniforms.uWaterSimOrigin.value.y;
    const span = sim.uniforms.uWaterSimSpan.value;
    let peakH = 0;
    let totalEnergy = 0;
    let weightedR = 0;
    for (let y = 0; y < size; y++) {
      const wz = oz + ((y + 0.5) / size) * span;
      for (let x = 0; x < size; x++) {
        const wx = ox + ((x + 0.5) / size) * span;
        const off = (y * size + x) * 4;
        const h = pixels[off];
        const v = pixels[off + 1];
        const gx = pixels[off + 2];
        const gz = pixels[off + 3];
        assert(
          Number.isFinite(h) && Number.isFinite(v) && Number.isFinite(gx) && Number.isFinite(gz),
          `Non-finite texel at (${x}, ${y})`
        );
        const absH = Math.abs(h);
        const r = Math.hypot(wx, wz);
        totalEnergy += absH;
        weightedR += absH * r;
        if (absH > peakH) peakH = absH;
      }
    }
    let frontR = 0;
    const thresh = peakH * 0.1;
    if (thresh > 1e-6) {
      for (let y = 0; y < size; y++) {
        const wz = oz + ((y + 0.5) / size) * span;
        for (let x = 0; x < size; x++) {
          const wx = ox + ((x + 0.5) / size) * span;
          const absH = Math.abs(pixels[(y * size + x) * 4]);
          if (absH >= thresh) {
            const r = Math.hypot(wx, wz);
            if (r > frontR) frontR = r;
          }
        }
      }
    }
    return {
      meanR: totalEnergy > 1e-6 ? weightedR / totalEnergy : 0,
      frontR,
      peakH,
      totalEnergy,
    };
  };

  for (let i = 0; i < 16; i++) sim.step(0, 0, 1 / 60);
  const t16 = sampleWaveMetrics();
  for (let i = 0; i < 40; i++) sim.step(0, 0, 1 / 60);
  const t56 = sampleWaveMetrics();

  assert(t16.peakH > 0.002, `Expected wave height at t=16, got ${t16.peakH}`);
  assert(
    t56.frontR > t16.frontR + 0.35 && t56.meanR > t16.meanR + 0.2,
    `Expected wave ring to expand radially: meanR ${t16.meanR.toFixed(2)}m -> ${t56.meanR.toFixed(2)}m, frontR ${t16.frontR.toFixed(2)}m -> ${t56.frontR.toFixed(2)}m`
  );
  lines.push(
    `radial-wave: meanR ${t16.meanR.toFixed(2)}m -> ${t56.meanR.toFixed(2)}m, frontR ${t16.frontR.toFixed(2)}m -> ${t56.frontR.toFixed(2)}m`
  );

  // 2. Solid obstacle shadowing & zero interior wave
  sim.reset();
  sim.setTestObstacle({ x: 2.0, z: 0.0, radius: 0.9, submerged: 1.0 });
  sim.step(0, 0, 1 / 60);
  sim.pushImpulse({ x: 0, z: 0, radius: 0.45, strength: -0.7 });
  for (let i = 0; i < 45; i++) sim.step(0, 0, 1 / 60);

  readSimTexture(renderer, sim.uniforms.uWaterSimHeight.value, size, readTarget, pixels);
  const oxObs = sim.uniforms.uWaterSimOrigin.value.x;
  const ozObs = sim.uniforms.uWaterSimOrigin.value.y;
  const spanObs = sim.uniforms.uWaterSimSpan.value;
  const cellAt = (wx: number, wz: number): number => {
    const ix = Math.max(0, Math.min(size - 1, Math.floor(((wx - oxObs) / spanObs) * size)));
    const iz = Math.max(0, Math.min(size - 1, Math.floor(((wz - ozObs) / spanObs) * size)));
    return Math.abs(pixels[(iz * size + ix) * 4]);
  };
  const insideObs = cellAt(2.0, 0.0);
  assert(insideObs < 1e-4, `Expected zero height inside solid obstacle, got ${insideObs}`);
  lines.push(`obstacle-mask: inside=${insideObs.toFixed(6)}`);

  // 3. Perimeter sponge absorption (no runaway edge oscillation)
  sim.setTestObstacle(null);
  sim.reset();
  sim.step(0, 0, 1 / 60);
  sim.pushImpulse({ x: 6.5, z: 0, radius: 0.5, strength: -0.7 });
  for (let i = 0; i < 16; i++) sim.step(0, 0, 1 / 60);
  const peakEdge = sampleWaveMetrics();
  for (let i = 0; i < 280; i++) sim.step(0, 0, 1 / 60);
  const lateEdge = sampleWaveMetrics();
  assert(
    peakEdge.peakH > 0.01 && lateEdge.peakH < peakEdge.peakH * 0.25,
    `Expected border sponge to damp wave: peak=${peakEdge.peakH.toFixed(4)} late=${lateEdge.peakH.toFixed(4)}`
  );
  lines.push(
    `border-sponge: peak=${peakEdge.peakH.toFixed(4)} -> late=${lateEdge.peakH.toFixed(4)}`
  );

  // 4. Texel-snapped scrolling keeps wave world-locked with zero blow-up
  sim.reset();
  sim.step(0, 0, 1 / 60);
  sim.pushImpulse({ x: 0, z: 0, radius: 0.5, strength: -0.65 });
  for (let i = 0; i < 12; i++) sim.step(0, 0, 1 / 60);
  const beforeScroll = sampleWaveMetrics();
  for (let i = 0; i < 8; i++) sim.step((i + 1) * 0.18, -(i + 1) * 0.12, 1 / 60);
  const afterScroll = sampleWaveMetrics();
  assert(
    afterScroll.peakH > 0.001 && afterScroll.peakH <= beforeScroll.peakH * 1.4 + 0.01,
    `Unexpected peak after scrolling: before=${beforeScroll.peakH.toFixed(4)} after=${afterScroll.peakH.toFixed(4)}`
  );
  lines.push(
    `scroll-stability: before=${beforeScroll.peakH.toFixed(4)} -> after=${afterScroll.peakH.toFixed(4)}`
  );

  // 5. Realistic thrown stone / swimmer wake radiates waves well beyond 2m
  sim.reset();
  sim.step(0, 0, 1 / 60);
  sim.pushImpulse({ x: 0, z: 0, radius: 0.42, strength: -1.65, foam: 0.9 });
  for (let i = 0; i < 16; i++) sim.step(0, 0, 1 / 60);
  const stoneEarly = sampleWaveMetrics();
  for (let i = 0; i < 128; i++) sim.step(0, 0, 1 / 60);
  const stoneLate = sampleWaveMetrics();
  assert(
    stoneLate.frontR > stoneEarly.frontR + 1.4 && stoneLate.peakH > 0.008,
    `Expected thrown-stone wave ring to travel outward with clear amplitude: early=(front ${stoneEarly.frontR.toFixed(2)}m, h ${stoneEarly.peakH.toFixed(4)}) late=(front ${stoneLate.frontR.toFixed(2)}m, h ${stoneLate.peakH.toFixed(4)})`
  );
  lines.push(
    `stone-ring: frontR ${stoneEarly.frontR.toFixed(2)}m -> ${stoneLate.frontR.toFixed(2)}m, peakH ${stoneEarly.peakH.toFixed(4)} -> ${stoneLate.peakH.toFixed(4)}`
  );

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
