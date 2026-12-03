import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import * as THREE from 'three';
import { STREAM_FRAGMENT, STREAM_VERTEX } from './streamBuilder/shaderSources';
import { buildAllStreamVisuals, type StreamShaderUniforms } from './streamBuilder';
import { getActiveBlueprint, setActiveWorldSeed } from './terrainMath';

const WATER_COLUMNS = 7;

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function createUniforms(): StreamShaderUniforms {
  return {
    uTime: { value: 0 },
    uWindStrength: { value: 0.3 },
    uRainIntensity: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4d6) },
    uSkyTop: { value: new THREE.Color(0x4c79a6) },
    uSkyHorizon: { value: new THREE.Color(0x88a2b2) },
    uFogColor: { value: new THREE.Color(0x88a2b2) },
    uFogDensity: { value: 0.0055 },
  };
}

function patchedBedShaders(): { vertex: string; fragment: string } {
  setActiveWorldSeed(2020);
  const bp = getActiveBlueprint();
  const sys = buildAllStreamVisuals(bp.streams, createUniforms());
  const bedMesh = sys.meshes.find((m) => m.name.endsWith('_bed'))!;
  const shader = {
    uniforms: {},
    vertexShader: 'VERTEX_BASE',
    fragmentShader: 'FRAGMENT_BASE',
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  const material = bedMesh.material as THREE.MeshStandardMaterial;
  material.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer);
  return { vertex: shader.vertexShader, fragment: shader.fragmentShader };
}

interface StreamSystemDigest {
  sampleRows: number;
  instanceCounts: number[];
  obstacleCount: number;
  boulderSpecCount: number;
  digest: string;
}

function digestStreamSystem(seed: number): StreamSystemDigest {
  setActiveWorldSeed(seed);
  const bp = getActiveBlueprint();
  const uniforms = createUniforms();
  const sys = buildAllStreamVisuals(bp.streams, uniforms);

  const samples: number[] = [];
  for (const stream of bp.streams) {
    const water = sys.meshes.find((m) => m.name === stream.name)!;
    const center = water.geometry.getAttribute('position');
    const slopes = water.geometry.getAttribute('aSlope');
    const curvatures = water.geometry.getAttribute('aCurvature');
    const depths = water.geometry.getAttribute('aWaterDepth');
    const mouthFades = water.geometry.getAttribute('aMouthFade');
    const rows = center.count / WATER_COLUMNS;
    for (let row = 0; row < rows; row++) {
      const vertex = row * WATER_COLUMNS + 3;
      samples.push(
        center.getX(vertex),
        center.getY(vertex),
        center.getZ(vertex),
        slopes.getX(vertex),
        curvatures.getX(vertex),
        depths.getX(vertex),
        mouthFades.getX(vertex)
      );
    }
  }

  const instances: Array<{ name: string; matrix: number[]; color: number[] | null }> = [];
  for (const mesh of sys.meshes) {
    if (!(mesh instanceof THREE.InstancedMesh)) continue;
    const matrices: number[] = [];
    for (let i = 0; i < mesh.instanceMatrix.count * 16; i++) matrices.push(mesh.instanceMatrix.array[i]);
    let colors: number[] | null = null;
    if (mesh.instanceColor) {
      colors = [];
      for (let i = 0; i < mesh.instanceColor.count * 3; i++) colors.push(mesh.instanceColor.array[i]);
    }
    instances.push({ name: mesh.name, matrix: matrices, color: colors });
  }

  const obstacles = sys.obstacles.getAll().map((e) => [e.id, e.x, e.z, e.radius, e.protrusion, e.streamIndex, e.instanceIndex]);
  const specs = sys.boulderAssets.specs.map((s) => [s.instanceIndex, s.obstacleId, s.px, s.py, s.pz, s.sx, s.sy, s.sz, s.radius, s.mobility]);

  return {
    sampleRows: samples.length / 7,
    instanceCounts: instances.map((i) => i.matrix.length / 16),
    obstacleCount: obstacles.length,
    boulderSpecCount: specs.length,
    digest: sha256(JSON.stringify({ samples, instances, obstacles, specs })),
  };
}

test('stream water and caustic GLSL stay locked to the current shader sources', () => {
  assert.equal(sha256(STREAM_VERTEX), '7e898d38d579f663274cb5ce8b458332fe7fae70197a6bd9d961f12e680794be');
  assert.equal(sha256(STREAM_FRAGMENT), '79926482a54d8ac3614c1fedf9c604f12392cca93b019cae45bbb17d4f3642cd');

  const bed = patchedBedShaders();
  assert.equal(sha256(bed.vertex), '0b73b1bb647e85ce893a586a8d995ce19e39472a78e855f0377d823000e11d8f');
  assert.equal(sha256(bed.fragment), 'bc4604f08ec6000cd9a2df25eed4f38becc4ee2c43a401f39b0fa09560055545');

  setActiveWorldSeed(2020);
  const bp = getActiveBlueprint();
  const sys = buildAllStreamVisuals(bp.streams, createUniforms());
  const waterMaterial = sys.meshes.find((m) => m.material instanceof THREE.ShaderMaterial)!
    .material as THREE.ShaderMaterial;
  assert.equal(waterMaterial.vertexShader === STREAM_VERTEX, true);
  assert.equal(waterMaterial.fragmentShader === STREAM_FRAGMENT, true);
  setActiveWorldSeed(2026);
});

test('stream sampling, instance order and boulder placement stay byte-identical per seed', () => {
  const golden: StreamSystemDigest[] = [
    {
      sampleRows: 3598,
      instanceCounts: [2418, 4264, 1022, 63],
      obstacleCount: 1308,
      boulderSpecCount: 2418,
      digest: 'd478a8cfe9d3116dbd000c9911d0982fcc206bafdaa8c616be20c4f04d2007a0',
    },
    {
      sampleRows: 3658,
      instanceCounts: [1524, 4833, 994, 62],
      obstacleCount: 821,
      boulderSpecCount: 1524,
      digest: '6a79f3b3ac9769299597925d63334b0da21ca331288aba0041c2552066382ff6',
    },
    {
      sampleRows: 2838,
      instanceCounts: [1753, 3963, 880, 55],
      obstacleCount: 974,
      boulderSpecCount: 1737,
      digest: 'a4d3ed3183597fc3e08074c636010fff5988051d5cf811125f0a69f53270feb6',
    },
  ];
  const seeds = [2020, 2026, 2031];
  const actual = seeds.map(digestStreamSystem);
  for (let i = 0; i < seeds.length; i++) {
    assert.equal(actual[i].sampleRows, golden[i].sampleRows, `seed ${seeds[i]} sample row count`);
    assert.deepEqual(actual[i].instanceCounts, golden[i].instanceCounts, `seed ${seeds[i]} instance counts`);
    assert.equal(actual[i].obstacleCount, golden[i].obstacleCount, `seed ${seeds[i]} obstacle count`);
    assert.equal(actual[i].boulderSpecCount, golden[i].boulderSpecCount, `seed ${seeds[i]} boulder spec count`);
    assert.equal(actual[i].digest, golden[i].digest, `seed ${seeds[i]} stream system digest`);
  }
  setActiveWorldSeed(2026);
});
