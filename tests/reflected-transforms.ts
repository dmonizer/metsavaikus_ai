import * as THREE from 'three';
import { renderMainView } from '../src/components/runtime/renderMainView';
import { SWAMP_WATER_Y } from '../src/world/terrainMath';

function changedPixels(a: Uint8Array, b: Uint8Array) {
  let changed = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) changed++;
  }
  return changed;
}

export function verifyReflectedTransforms(renderer: THREE.WebGLRenderer, scene: THREE.Scene,
  camera: THREE.PerspectiveCamera, x: number, z: number, water: THREE.Mesh, renderMirror: (enabled: boolean) => boolean) {
  const main = renderer.getRenderTarget()!;
  const mirror = (water.material as THREE.ShaderMaterial).uniforms.uReflectionMap.value.renderTarget;
  const group = new THREE.Group();
  group.position.set(x, SWAMP_WATER_Y, z);
  const box = new THREE.BoxGeometry();
  const mat = new THREE.MeshLambertMaterial({ color: 0xe88746 });
  const block = new THREE.Mesh(box, mat), deck = new THREE.Mesh(box, mat);
  block.scale.set(1.4, 2, 1.4);
  block.position.y = 1.9;
  deck.scale.set(8, 0.3, 5);
  deck.position.y = 0.7;
  deck.receiveShadow = true;
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.castShadow = true;
  light.position.set(-3, 6, 4);
  const ambient = new THREE.AmbientLight(0xffffff, 0.4);
  group.add(block, deck, light, light.target, ambient);
  scene.add(group, camera);
  camera.position.set(x, SWAMP_WATER_Y + 4, z + 10);
  camera.lookAt(x, SWAMP_WATER_Y + 1, z);

  function pixels(target: THREE.WebGLRenderTarget) {
    const bytes = new Uint8Array(target.width * target.height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, bytes);
    return bytes;
  }
  function draw(offset: number, reuse: boolean, shadow = true) {
    block.castShadow = shadow;
    block.position.x = -3;
    renderMirror(false); // Also invalidates the software renderer's cached mirror.
    renderer.render(scene, camera);
    block.position.x = offset;
    renderer.shadowMap.needsUpdate = true;
    if (!renderMirror(true)) throw Error('Expected the production mirror to draw');
    if (reuse) renderMainView(renderer, scene, camera, true);
    else renderer.render(scene, camera);
    if (!scene.matrixWorldAutoUpdate) throw Error('Scene transform updates were left disabled');
    return { main: pixels(main), mirror: pixels(mirror) };
  }
  try {
    const poses = [-1.5, 1.5].map(offset => {
      const control = draw(offset, false), shared = draw(offset, true);
      if (changedPixels(control.main, shared.main) || changedPixels(control.mirror, shared.mirror)) {
        throw Error('Reflected transform reuse changed a rendered pixel');
      }
      return shared;
    });
    const movedMain = changedPixels(poses[0].main, poses[1].main);
    const movedMirror = changedPixels(poses[0].mirror, poses[1].mirror);
    const shadowPixels = changedPixels(poses[1].main, draw(1.5, true, false).main);
    if (!movedMain || !movedMirror || !shadowPixels) throw Error('Missing visible movement or cast shadow');
    return { movedMain, movedMirror, shadowPixels };
  } finally {
    scene.remove(group, camera);
    light.shadow.dispose();
    box.dispose();
    mat.dispose();
  }
}
