import * as THREE from 'three';
import { createWaterSplashVfx } from '../src/world/waterSplashVfx';

const resultsEl = document.getElementById('results')!;

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message);
}

function measureFrame(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number
): { brightPixels: number; maxLuma: number } {
  renderer.render(scene, camera);
  const pixels = new Uint8Array(width * height * 4);
  const gl = renderer.getContext();
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let brightPixels = 0;
  let maxLuma = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const luma = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    if (luma > maxLuma) maxLuma = luma;
    if (luma > 28) brightPixels++;
  }
  return { brightPixels, maxLuma };
}

async function run(): Promise<void> {
  const width = 256;
  const height = 256;
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x05080b, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 40);
  camera.position.set(0, 0.65, 2.2);
  camera.lookAt(0, 0.45, 0);

  renderer.render(scene, camera);
  const baseMem = {
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  };

  const vfx = createWaterSplashVfx({
    initialTier: 3,
    isSoftwareGl: false,
    cascadePoints: [],
  });
  scene.add(vfx.group);

  const idle = measureFrame(renderer, scene, camera, width, height);
  assert(idle.brightPixels === 0, `idle frame should have no bright splash pixels, got ${idle.brightPixels}`);

  vfx.setLighting({
    skyColor: { r: 0.78, g: 0.86, b: 0.96 },
    sunColor: { r: 1.0, g: 0.97, b: 0.9 },
    dayFactor: 1.0,
  });
  vfx.emitSplash({
    kind: 'prop_impact',
    x: 0,
    y: 0.05,
    z: 0,
    radius: 0.28,
    energy: 0.92,
    waterKind: 'lake',
    vx: 0,
    vz: 0,
  });
  for (let i = 0; i < 4; i++) {
    vfx.update(0.032, camera.position.x, camera.position.z);
  }
  const activeCountDay = vfx.activeParticleCount;
  assert(activeCountDay > 0, `expected active particles after emit, got ${activeCountDay}`);

  const dayBurst = measureFrame(renderer, scene, camera, width, height);
  assert(
    dayBurst.brightPixels >= 20 && dayBurst.maxLuma >= 55,
    `day splash burst should render visible 3D droplets: ${JSON.stringify(dayBurst)}`
  );

  for (let i = 0; i < 50; i++) {
    vfx.update(0.05, camera.position.x, camera.position.z);
  }
  assert(vfx.activeParticleCount === 0, `particles should expire cleanly, got ${vfx.activeParticleCount}`);
  const faded = measureFrame(renderer, scene, camera, width, height);
  assert(faded.brightPixels === 0, `faded frame should return dark, got ${faded.brightPixels}`);

  vfx.setLighting({
    skyColor: { r: 0.06, g: 0.08, b: 0.14 },
    sunColor: { r: 0.1, g: 0.12, b: 0.18 },
    dayFactor: 0.0,
  });
  vfx.emitSplash({
    kind: 'prop_impact',
    x: 0,
    y: 0.05,
    z: 0,
    radius: 0.28,
    energy: 0.92,
    waterKind: 'lake',
    vx: 0,
    vz: 0,
  });
  for (let i = 0; i < 4; i++) {
    vfx.update(0.032, camera.position.x, camera.position.z);
  }
  const nightBurst = measureFrame(renderer, scene, camera, width, height);
  assert(
    nightBurst.maxLuma < dayBurst.maxLuma * 0.55,
    `night splashes should stay much darker than daylight: day=${dayBurst.maxLuma.toFixed(1)}, night=${nightBurst.maxLuma.toFixed(1)}`
  );

  vfx.dispose();
  renderer.render(scene, camera);
  const afterMem = {
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
  };
  assert(
    afterMem.geometries === baseMem.geometries && afterMem.textures === baseMem.textures,
    `splash VFX leaked GPU resources: base=${JSON.stringify(baseMem)}, after=${JSON.stringify(afterMem)}`
  );

  renderer.dispose();
  const report = {
    activeCountDay,
    dayBurst,
    nightBurst,
    baseMem,
    afterMem,
  };
  resultsEl.dataset.status = 'passed';
  resultsEl.textContent = `PASS Phase 06 3D water splashes GPU checks\n${JSON.stringify(report, null, 2)}`;
}

run().catch((err) => {
  resultsEl.dataset.status = 'failed';
  resultsEl.textContent = `FAIL: ${err instanceof Error ? err.stack ?? err.message : String(err)}`;
  console.error(err);
});
