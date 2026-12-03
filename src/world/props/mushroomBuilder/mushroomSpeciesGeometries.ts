import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createSeededRandom } from '../../seededRandom';
import { clamp } from '../../terrainMath';
import { prepNonIndexed } from '../propMaterials';
import type { PropBuildContext } from '../propTypes';

const seededRand = (seed: number) => createSeededRandom(seed, 0x517cc1b7);

export interface MushroomSpeciesGeometries {
  chanterelleBodyGeo: THREE.BufferGeometry;
  saffronBodyGeo: THREE.BufferGeometry;
  porciniStemGeo: THREE.BufferGeometry;
  porciniCapGeo: THREE.BufferGeometry;
  porciniPoreGeo: THREE.BufferGeometry;
  birchBoleteStemGeo: THREE.BufferGeometry;
  birchBoleteCapGeo: THREE.BufferGeometry;
  birchBoletePoreGeo: THREE.BufferGeometry;
  flyAgaricStemGeo: THREE.BufferGeometry;
  flyAgaricCapGeo: THREE.BufferGeometry;
  flyAgaricGillsGeo: THREE.BufferGeometry;
  flyAgaricWartsGeo: THREE.BufferGeometry;
  flyAgaricButtonCapGeo: THREE.BufferGeometry;
  flyAgaricButtonStemGeo: THREE.BufferGeometry;
  destroyingAngelStemGeo: THREE.BufferGeometry;
  destroyingAngelCapGeo: THREE.BufferGeometry;
  destroyingAngelGillsGeo: THREE.BufferGeometry;
}

export function createMushroomSpeciesGeometries(
  ctx: PropBuildContext
): MushroomSpeciesGeometries {
  const chanterelleBodyGeo = (() => {
    const funnelPts = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(0.017, 0.0),
      new THREE.Vector2(0.023, 0.058),
      new THREE.Vector2(0.056, 0.115),
      new THREE.Vector2(0.098, 0.142),
      new THREE.Vector2(0.082, 0.148),
      new THREE.Vector2(0.032, 0.12),
      new THREE.Vector2(0.0, 0.106),
    ];
    const g = prepNonIndexed(new THREE.LatheGeometry(funnelPts, 16));
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const stemCol = new THREE.Color(0xf4d478);
    const rimCol = new THREE.Color(0xee9c1a);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const r = Math.hypot(px, pz);
      if (r > 0.038 && py > 0.095) {
        const ang = Math.atan2(pz, px);
        const wave = Math.sin(ang * 5.0) * 0.018 + Math.cos(ang * 3.0) * 0.01;
        pos.setY(i, py + wave * (r / 0.098));
      }
      const tPos = clamp((py - 0.015) / 0.13, 0, 1);
      cols[i * 3] = stemCol.r + (rimCol.r - stemCol.r) * tPos;
      cols[i * 3 + 1] = stemCol.g + (rimCol.g - stemCol.g) * tPos;
      cols[i * 3 + 2] = stemCol.b + (rimCol.b - stemCol.b) * tPos;
    }
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  })();

  const saffronBodyGeo = (() => {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.024, 0.0),
      new THREE.Vector2(0.026, 0.092),
      new THREE.Vector2(0.114, 0.104),
      new THREE.Vector2(0.128, 0.126),
      new THREE.Vector2(0.064, 0.132),
      new THREE.Vector2(0.0, 0.114),
    ];
    const g = prepNonIndexed(new THREE.LatheGeometry(pts, 16));
    const pos = g.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = clamp(pos.getX(i) / 0.26 + 0.5, 0, 1);
      uvs[i * 2 + 1] = clamp(pos.getZ(i) / 0.26 + 0.5, 0, 1);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return g;
  })();

  const porciniStemGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.056, 0.0),
      new THREE.Vector2(0.078, 0.055),
      new THREE.Vector2(0.06, 0.118),
      new THREE.Vector2(0.046, 0.158),
      new THREE.Vector2(0.0, 0.158),
    ],
    16
  );
  const porciniCapGeo = (() => {
    const g = new THREE.SphereGeometry(0.138, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    g.scale(1.0, 0.78, 1.0);
    g.translate(0, 0.136, 0);
    return g;
  })();
  const porciniPoreGeo = (() => {
    const g = new THREE.SphereGeometry(0.132, 16, 6, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48);
    g.scale(1.0, 0.18, 1.0);
    g.translate(0, 0.136, 0);
    return g;
  })();

  const birchBoleteStemGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.038, 0.0),
      new THREE.Vector2(0.032, 0.09),
      new THREE.Vector2(0.024, 0.185),
      new THREE.Vector2(0.0, 0.185),
    ],
    14
  );
  const birchBoleteCapGeo = (() => {
    const g = new THREE.SphereGeometry(0.108, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58);
    g.scale(1.0, 0.82, 1.0);
    g.translate(0, 0.165, 0);
    return g;
  })();
  const birchBoletePoreGeo = (() => {
    const g = new THREE.CircleGeometry(0.104, 14);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0.164, 0);
    return g;
  })();

  const flyAgaricStemGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.052, 0.0),
      new THREE.Vector2(0.064, 0.028),
      new THREE.Vector2(0.056, 0.048),
      new THREE.Vector2(0.044, 0.056),
      new THREE.Vector2(0.032, 0.078),
      new THREE.Vector2(0.027, 0.148),
      new THREE.Vector2(0.054, 0.136),
      new THREE.Vector2(0.048, 0.158),
      new THREE.Vector2(0.025, 0.172),
      new THREE.Vector2(0.024, 0.232),
      new THREE.Vector2(0.0, 0.232),
    ],
    16
  );

  const flyAgaricCapGeo = (() => {
    const g = prepNonIndexed(
      new THREE.SphereGeometry(0.138, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.54)
    );
    const pos = g.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ang = Math.atan2(pz, px);
      const rFrac = Math.hypot(px, pz) / 0.138;
      const rimWave = Math.sin(ang * 4.0 + 0.5) * 0.0045 * rFrac * rFrac;
      pos.setY(i, py * 0.62 + 0.214 + rimWave);
      uvs[i * 2] = clamp(px / (0.138 * 2.02) + 0.5, 0.01, 0.99);
      uvs[i * 2 + 1] = clamp(pz / (0.138 * 2.02) + 0.5, 0.01, 0.99);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    return g;
  })();

  const flyAgaricGillsGeo = (() => {
    const g = new THREE.CircleGeometry(0.134, 20);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0.213, 0);
    return g;
  })();

  const flyAgaricWartsGeo = (() => {
    const parts: THREE.BufferGeometry[] = [];
    const wr = seededRand(777);
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const nVec = new THREE.Vector3();
    for (let i = 0; i < 24; i++) {
      const phi = Math.acos(1 - ((i + 0.45) / 24) * 0.78);
      const theta = i * 2.39996 + wr() * 0.28;
      const rad = 0.138;
      const wx = Math.sin(phi) * Math.cos(theta) * rad;
      const wy = Math.cos(phi) * rad * 0.62 + 0.214;
      const wz = Math.sin(phi) * Math.sin(theta) * rad;
      nVec.set(Math.sin(phi) * Math.cos(theta), Math.cos(phi) / 0.62, Math.sin(phi) * Math.sin(theta)).normalize();
      q.setFromUnitVectors(up, nVec);

      const sz = (0.008 + wr() * 0.007) * (1.15 - phi * 0.35);
      const pebble = new THREE.IcosahedronGeometry(sz, 0);
      pebble.scale(1.15 + wr() * 0.45, 0.44 + wr() * 0.18, 0.95 + wr() * 0.4);
      pebble.applyQuaternion(q);
      pebble.translate(wx, wy, wz);
      parts.push(prepNonIndexed(pebble));
    }
    return mergeGeometries(parts)!;
  })();

  const flyAgaricButtonCapGeo = (() => {
    const g = prepNonIndexed(new THREE.SphereGeometry(0.068, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.74));
    const pos = g.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      pos.setY(i, py * 0.95 + 0.088);
      uvs[i * 2] = clamp(px / 0.15 + 0.5, 0.02, 0.98);
      uvs[i * 2 + 1] = clamp(pz / 0.15 + 0.5, 0.02, 0.98);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    return g;
  })();
  const flyAgaricButtonStemGeo = new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.056, 0.0),
      new THREE.Vector2(0.062, 0.042),
      new THREE.Vector2(0.052, 0.072),
      new THREE.Vector2(0.036, 0.095),
      new THREE.Vector2(0.0, 0.095),
    ],
    14
  );

  const destroyingAngelStemGeo = (() => {
    const g = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.046, 0.0),
        new THREE.Vector2(0.056, 0.036),
        new THREE.Vector2(0.058, 0.076),
        new THREE.Vector2(0.042, 0.072),
        new THREE.Vector2(0.026, 0.056),
        new THREE.Vector2(0.022, 0.175),
        new THREE.Vector2(0.044, 0.168),
        new THREE.Vector2(0.038, 0.194),
        new THREE.Vector2(0.018, 0.205),
        new THREE.Vector2(0.017, 0.278),
        new THREE.Vector2(0.0, 0.278),
      ],
      22
    );
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py > 0.078 && py < 0.265) {
        const px = pos.getX(i);
        const pz = pos.getZ(i);
        const ang = Math.atan2(pz, px);
        const shag = 1.0 + Math.sin(py * 95.0 + ang * 3.0) * 0.05;
        pos.setX(i, px * shag);
        pos.setZ(i, pz * shag);
      }
    }
    g.computeVertexNormals();
    return g;
  })();

  const destroyingAngelCapGeo = (() => {
    const pts = [
      new THREE.Vector2(0.112, 0.236),
      new THREE.Vector2(0.106, 0.252),
      new THREE.Vector2(0.088, 0.285),
      new THREE.Vector2(0.062, 0.326),
      new THREE.Vector2(0.034, 0.354),
      new THREE.Vector2(0.012, 0.368),
      new THREE.Vector2(0.0, 0.371),
    ];
    const g = new THREE.LatheGeometry(pts, 28);
    const pos = g.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const ang = Math.atan2(pz, px);
      const rFrac = Math.hypot(px, pz) / 0.112;
      const tilt = Math.sin(ang + 0.8) * 0.01 * rFrac;
      const lobe = Math.cos(ang * 3.0) * 0.005 * rFrac * rFrac;
      pos.setY(i, py + tilt + lobe);
      uvs[i * 2] = clamp(px / 0.23 + 0.5, 0.01, 0.99);
      uvs[i * 2 + 1] = clamp(pz / 0.23 + 0.5, 0.01, 0.99);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.computeVertexNormals();
    return g;
  })();

  const destroyingAngelGillsGeo = (() => {
    const g = new THREE.CircleGeometry(0.109, 18);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0.242, 0);
    return g;
  })();

  ctx.resources.own(
    chanterelleBodyGeo,
    saffronBodyGeo,
    porciniStemGeo,
    porciniCapGeo,
    porciniPoreGeo,
    birchBoleteStemGeo,
    birchBoleteCapGeo,
    birchBoletePoreGeo,
    flyAgaricStemGeo,
    flyAgaricCapGeo,
    flyAgaricGillsGeo,
    flyAgaricWartsGeo,
    flyAgaricButtonCapGeo,
    flyAgaricButtonStemGeo,
    destroyingAngelStemGeo,
    destroyingAngelCapGeo,
    destroyingAngelGillsGeo
  );

  return {
    chanterelleBodyGeo,
    saffronBodyGeo,
    porciniStemGeo,
    porciniCapGeo,
    porciniPoreGeo,
    birchBoleteStemGeo,
    birchBoleteCapGeo,
    birchBoletePoreGeo,
    flyAgaricStemGeo,
    flyAgaricCapGeo,
    flyAgaricGillsGeo,
    flyAgaricWartsGeo,
    flyAgaricButtonCapGeo,
    flyAgaricButtonStemGeo,
    destroyingAngelStemGeo,
    destroyingAngelCapGeo,
    destroyingAngelGillsGeo,
  };
}
