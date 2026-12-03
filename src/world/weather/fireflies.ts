import * as THREE from 'three';
import { getTerrainHeight } from '../terrainMath';
import { createSeededRandom as seededRand } from '../seededRandom';

export interface Fireflies {
  readonly points: THREE.Points;
  readonly material: THREE.PointsMaterial;
  readonly geometry: THREE.BufferGeometry;
  dispose(): void;
}

const FIREFLY_COUNT = 160;
const FIREFLY_SEED = 7721;
const FIREFLY_SPREAD = 210;
const FIREFLY_HOVER_MIN = 0.8;
const FIREFLY_HOVER_RANGE = 1.8;

export function createNightFireflies(): Fireflies {
  const rand = seededRand(FIREFLY_SEED);
  const positions = new Float32Array(FIREFLY_COUNT * 3);

  for (let i = 0; i < FIREFLY_COUNT; i++) {
    const x = (rand() - 0.5) * FIREFLY_SPREAD;
    const z = (rand() - 0.5) * FIREFLY_SPREAD;
    positions[i * 3] = x;
    positions[i * 3 + 1] =
      getTerrainHeight(x, z) + FIREFLY_HOVER_MIN + rand() * FIREFLY_HOVER_RANGE;
    positions[i * 3 + 2] = z;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xd9ff73,
    size: 0.2,
    transparent: true,
    opacity: 0,
  });
  const points = new THREE.Points(geometry, material);

  const dispose = (): void => {
    geometry.dispose();
    material.dispose();
  };

  return { points, material, geometry, dispose };
}
