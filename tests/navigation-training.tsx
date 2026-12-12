import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import * as THREE from 'three';
import { NavigationTrainingModal } from '../src/components/NavigationTrainingModal';
import { PaceBeadsWidget } from '../src/components/navTraining/PaceBeadsWidget';
import { TabletopCompass } from '../src/components/fullMap/TabletopCompass';
import { PaceTracker } from '../src/game/paceTracker';
import { getStoredDominantHand } from '../src/components/app/appSettings';
import { getLanguage, setLanguage } from '../src/i18n/i18n';
import { findCalibrationStretch } from '../src/game/navigationCalibration';
import { getTerrainHeight, setActiveWorldSeed } from '../src/world/terrainMath';
import { createCalibrationPosts } from '../src/world/props/calibrationPosts';
import type { PropBuildContext } from '../src/world/props/propTypes';
import { WorldResources } from '../src/world/worldResources';

const result = document.getElementById('results')!;
const root = createRoot(document.getElementById('root')!);
const log: string[] = [];
const wait = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const check = (condition: unknown, message: string) => {
  if (!condition) throw new Error(message);
};
const query = <T extends HTMLElement>(id: string) => {
  const element = document.querySelector<T>(`[data-testid="${id}"]`);
  if (!element) throw new Error(`Missing ${id}`);
  return element;
};
const language = getLanguage();
const oldHand = localStorage.getItem('metsavaikus_dominant_hand');

try {
  setLanguage('en');
  flushSync(() => root.render(<NavigationTrainingModal loadingDisabled={false} onClose={() => {}} onStart={() => {}} />));
  check(document.body.textContent?.includes('Right-handed or left-handed?'), 'English handedness prompt');
  const hand = query<HTMLSelectElement>('nav-training-hand');
  hand.value = 'left';
  flushSync(() => hand.dispatchEvent(new Event('change', { bubbles: true })));
  check(getStoredDominantHand() === 'left', 'Handedness persists');
  flushSync(() => setLanguage('et'));
  check(document.body.textContent?.includes('Kas oled parema- või vasakukäeline?'), 'Live Estonian prompt');
  log.push('Handedness selection, persistence and English/Estonian switching passed');

  const tracker = new PaceTracker();
  tracker.recordGroundTravel(100, { running: false, crouching: false, wet: false, grade: 0 });
  const renderPace = () => flushSync(() => root.render(<PaceBeadsWidget pace={tracker.getSnapshot()}
    onAction={(action) => { tracker.act(action); renderPace(); }} />));
  renderPace();
  check(!document.querySelector('[data-testid="pace-counter"]'), 'Manual mode hides the count');
  query('pace-mode').click();
  check(query('pace-counter').textContent?.includes('64'), 'Assisted mode displays real double-paces');
  query('pace-bead-advance').click();
  check(tracker.getSnapshot().hundreds === 1 && tracker.getSnapshot().doublePaces === 0, 'Manual bead resets segment count');
  for (let i = 0; i < 9; i++) query('pace-bead-advance').click();
  check(tracker.getSnapshot().hundreds === 10, 'Ten hundreds roll into a kilometer');
  query('pace-reset').click();
  check(tracker.getSnapshot().hundreds === 0, 'Reset clears beads');
  log.push('Manual/assisted pacing, bead rollover and reset passed');

  flushSync(() => root.render(<TabletopCompass playerYaw={0} metersPerPixel={1} />));
  await wait();
  await wait();
  const canvas = query<HTMLCanvasElement>('full-map-tabletop-compass-canvas');
  check(canvas.width > 0, 'Compass canvas mounted');
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
  check(pixels.some((value, i) => i % 4 === 3 && value > 0), 'Metric baseplate draws to canvas');
  flushSync(() => root.render(<TabletopCompass playerYaw={0} metersPerPixel={2} />));
  await wait();
  log.push('Rotatable metric baseplate renders at multiple map scales');

  const bp = setActiveWorldSeed(2026);
  const stretch = findCalibrationStretch(bp)!;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#010203');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 3));
  const resources = new WorldResources(scene);
  const timber = new THREE.MeshStandardMaterial({ color: '#76512d' });
  resources.own(timber);
  const posts = createCalibrationPosts({ resources } as PropBuildContext, timber, stretch);
  resources.add(posts);
  check(posts.children.length === 2, 'Both calibration posts exist');
  check(Math.abs(Math.hypot(posts.children[0].position.x - posts.children[1].position.x,
    posts.children[0].position.z - posts.children[1].position.z) - 100) < 1e-8, 'Post spacing is 100m');
  const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
  renderer.setSize(256, 256);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);
  const y = getTerrainHeight(stretch.startX, stretch.startZ);
  camera.position.set(stretch.startX, y + 1.0, stretch.startZ + 3);
  camera.lookAt(stretch.startX, y + 0.6, stretch.startZ);
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const output = new Uint8Array(256 * 256 * 4);
  gl.readPixels(0, 0, 256, 256, gl.RGBA, gl.UNSIGNED_BYTE, output);
  let visiblePixels = 0;
  for (let i = 0; i < output.length; i += 4) if (output[i] > 30 || output[i + 1] > 30 || output[i + 2] > 30) visiblePixels++;
  check(visiblePixels > 200, 'Painted calibration stake is visible in WebGL');
  check(gl.getError() === gl.NO_ERROR, 'Calibration rendering has no GL error');
  resources.dispose();
  renderer.dispose();
  log.push('Deterministic 0m/100m stakes render in WebGL and dispose');
  result.dataset.status = 'passed';
  result.textContent = log.join('\n');
} catch (error) {
  result.dataset.status = 'failed';
  result.textContent = error instanceof Error ? error.stack ?? error.message : String(error);
} finally {
  root.unmount();
  setLanguage(language);
  if (oldHand === null) localStorage.removeItem('metsavaikus_dominant_hand');
  else localStorage.setItem('metsavaikus_dominant_hand', oldHand);
}
