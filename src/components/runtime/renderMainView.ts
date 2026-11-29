import type { Camera, Scene, WebGLRenderer } from 'three';

/** The mirror has already updated this scene. No object transforms change between the two draws. */
export function renderMainView(renderer: WebGLRenderer, scene: Scene, camera: Camera, mirrorRendered: boolean) {
  if (!mirrorRendered || !scene.matrixWorldAutoUpdate) {
    renderer.render(scene, camera);
    return;
  }

  scene.matrixWorldAutoUpdate = false;
  try {
    renderer.render(scene, camera);
  } finally {
    scene.matrixWorldAutoUpdate = true;
  }
}
