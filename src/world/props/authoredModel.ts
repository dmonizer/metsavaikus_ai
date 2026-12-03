import * as THREE from 'three';
import type { WorldResources } from '../worldResources';

export interface AuthoredModel {
  place(resources: WorldResources, options: { castShadow: boolean; yOffset: number; scale?: number }): THREE.Group;
  dispose(): void;
}

export interface WorldPropModels {
  lamp?: AuthoredModel;
  barrel?: AuthoredModel;
}

export async function loadGlbModel(url: string): Promise<AuthoredModel> {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { scene } = await new GLTFLoader().loadAsync(url);
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) {
      if (value instanceof THREE.Texture) textures.add(value);
    }
  }

  const bounds = new THREE.Box3().setFromObject(scene, true);
  const center = bounds.getCenter(new THREE.Vector3());
  const template = new THREE.Group();
  scene.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
  template.add(scene);
  let disposed = false;

  const model: AuthoredModel = {
    place(resources, { castShadow, yOffset, scale = 1 }) {
      if (disposed) throw new Error(`Model ${url} has been disposed`);
      const instance = template.clone();
      instance.position.y = -yOffset;
      instance.scale.setScalar(scale);
      instance.traverse((object) => {
        if (object instanceof THREE.Mesh) object.castShadow = castShadow;
      });
      resources.ownComposite(instance, model);
      return instance;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      const images = new Set<ImageBitmap>();
      for (const texture of textures) {
        if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) images.add(texture.image);
        texture.dispose();
      }
      for (const image of images) image.close();
    },
  };
  if (bounds.isEmpty()) {
    model.dispose();
    throw new Error(`Model ${url} contains no mesh geometry`);
  }
  return model;
}
