import * as THREE from 'three';
import type { CalibrationStretch } from '../../game/navigationCalibration';
import { getTerrainHeight } from '../terrainMath';
import { freezeStaticObject } from '../staticTransforms';
import type { PropBuildContext } from './propTypes';

function createDistanceTexture(label: string): THREE.Texture {
  if (typeof document === 'undefined') {
    const texture = new THREE.DataTexture(new Uint8Array([245, 240, 218, 255]), 1, 1);
    texture.needsUpdate = true;
    return texture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f5f0da';
  context.fillRect(0, 0, 256, 96);
  context.fillStyle = '#17231a';
  context.font = 'bold 55px monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, 128, 48);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createCalibrationPosts(
  ctx: PropBuildContext,
  timber: THREE.Material,
  stretch: CalibrationStretch
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'navigation-calibration-posts';
  const postGeometry = new THREE.BoxGeometry(0.1, 1.15, 0.1);
  const bandGeometry = new THREE.BoxGeometry(0.112, 0.14, 0.112);
  const plateGeometry = new THREE.PlaneGeometry(0.34, 0.13);
  const paint = new THREE.MeshStandardMaterial({ color: '#f0d071', roughness: 0.9 });
  ctx.resources.own(postGeometry, bandGeometry, plateGeometry, paint);
  const ux = (stretch.endX - stretch.startX) / 100;
  const uz = (stretch.endZ - stretch.startZ) / 100;
  for (const [index, distance] of [0, 100].entries()) {
    const group = new THREE.Group();
    const x = stretch.startX + ux * distance;
    const z = stretch.startZ + uz * distance;
    group.position.set(x, getTerrainHeight(x, z), z);
    group.rotation.y = Math.atan2(-ux, -uz);
    const post = new THREE.Mesh(postGeometry, timber);
    post.position.y = 0.575;
    const band = new THREE.Mesh(bandGeometry, paint);
    band.position.y = 0.95;
    const texture = createDistanceTexture(`${distance} m`);
    const material = new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.9 });
    ctx.resources.own(texture, material);
    const plate = new THREE.Mesh(plateGeometry, material);
    plate.position.set(0, 1.06, 0.061);
    group.name = `calibration-${index === 0 ? 'start' : 'finish'}`;
    group.add(post, band, plate);
    root.add(group);
  }
  freezeStaticObject(root);
  return root;
}
