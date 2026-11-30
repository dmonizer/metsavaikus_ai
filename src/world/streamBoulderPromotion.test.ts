import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { InteractiveEntry } from './props/propTypes';
import {
  classifyStreamBoulderMobility,
  collectDynamicWaterObstacles,
  STREAM_BOULDER_CARRY_MAX_RADIUS,
  STREAM_BOULDER_KICK_MAX_RADIUS,
  StreamBoulderPromoter,
  type StreamBoulderInstanceSpec,
} from './streamBoulderPromotion';
import { getActiveBlueprint, setActiveWorldSeed } from './terrainMath';
import { StreamObstacleRegistry } from './waterFlow';
import type { WaterObstacle } from './waterSimulationMath';
import { WorldResources } from './worldResources';

test('classifyStreamBoulderMobility follows Decision 2-B radius thresholds', () => {
  assert.equal(classifyStreamBoulderMobility(0.12), 'carry_kick');
  assert.equal(classifyStreamBoulderMobility(STREAM_BOULDER_CARRY_MAX_RADIUS), 'carry_kick');
  assert.equal(classifyStreamBoulderMobility(0.25), 'heavy_kick');
  assert.equal(classifyStreamBoulderMobility(STREAM_BOULDER_KICK_MAX_RADIUS), 'heavy_kick');
  assert.equal(classifyStreamBoulderMobility(0.36), 'immovable');
  assert.equal(classifyStreamBoulderMobility(0.02), 'immovable');
});

test('StreamBoulderPromoter targets, lazily promotes, hides instance, and deactivates static obstacle', () => {
  const scene = new THREE.Scene();
  const resources = new WorldResources(scene);
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial();
  const batch = new THREE.InstancedMesh(geo, mat, 3);
  const obstacles = new StreamObstacleRegistry();

  const obs0 = obstacles.add({ x: 0, z: -2, radius: 0.16, protrusion: 0.06, streamIndex: 0, instanceIndex: 0 });
  const obs1 = obstacles.add({ x: 3, z: -2, radius: 0.27, protrusion: 0.10, streamIndex: 0, instanceIndex: 1 });
  const obs2 = obstacles.add({ x: 6, z: -2, radius: 0.42, protrusion: 0.14, streamIndex: 0, instanceIndex: 2 });

  const specs: StreamBoulderInstanceSpec[] = [
    {
      instanceIndex: 0,
      obstacleId: obs0.id,
      px: 0, py: 0, pz: -2,
      rx: 0, ry: 0, rz: 0,
      sx: 0.16, sy: 0.10, sz: 0.16,
      r: 1, g: 1, b: 1,
      radius: 0.16,
      mobility: 'carry_kick',
    },
    {
      instanceIndex: 1,
      obstacleId: obs1.id,
      px: 3, py: 0, pz: -2,
      rx: 0, ry: 0, rz: 0,
      sx: 0.27, sy: 0.18, sz: 0.27,
      r: 1, g: 1, b: 1,
      radius: 0.27,
      mobility: 'heavy_kick',
    },
    {
      instanceIndex: 2,
      obstacleId: obs2.id,
      px: 6, py: 0, pz: -2,
      rx: 0, ry: 0, rz: 0,
      sx: 0.42, sy: 0.28, sz: 0.42,
      r: 1, g: 1, b: 1,
      radius: 0.42,
      mobility: 'immovable',
    },
  ];

  const registered: InteractiveEntry[] = [];
  const promoter = new StreamBoulderPromoter({
    boulderBatch: batch,
    boulderGeometry: geo,
    boulderMaterial: mat,
    specs,
    obstacles,
    resources,
    shadows: false,
    registerInteractive: (mesh, opts) => {
      const entry: InteractiveEntry = {
        mesh,
        name: opts.name,
        desc: opts.desc,
        carryable: opts.carryable ?? false,
        gatherable: opts.gatherable ?? false,
        kickable: opts.kickable ?? false,
        mass: opts.mass ?? 1,
        radius: opts.radius ?? 0.2,
        onGroundYOffset: opts.onGroundYOffset ?? 0,
        isDynamic: opts.isDynamic ?? false,
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        resting: true,
        materialType: opts.materialType,
      };
      registered.push(entry);
      return entry;
    },
  });

  assert.equal(promoter.movableCount, 2);

  const hit0 = promoter.findTarget(new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(0, -0.1, -1).normalize(), 4.2);
  assert.ok(hit0);
  assert.equal(hit0.instanceIndex, 0);
  assert.equal(hit0.mobility, 'carry_kick');

  const hit2 = promoter.findTarget(new THREE.Vector3(6, 0.2, 0), new THREE.Vector3(0, -0.1, -1).normalize(), 4.2);
  assert.equal(hit2, null);

  const entry0 = promoter.promote(0);
  assert.ok(entry0);
  assert.equal(entry0.carryable, true);
  assert.equal(entry0.kickable, true);
  assert.equal(obstacles.getById(obs0.id)?.active, false);
  const m = new THREE.Matrix4();
  batch.getMatrixAt(0, m);
  assert.equal(m.elements[0], 0);

  assert.equal(promoter.promote(0), entry0);

  const entry1 = promoter.promote(1);
  assert.ok(entry1);
  assert.equal(entry1.carryable, false);
  assert.equal(entry1.kickable, true);
  assert.ok(entry1.mass > entry0.mass * 2);

  assert.equal(promoter.promote(2), null);

  const nearby: StreamBoulderInstanceSpec[] = [];
  promoter.queryNearbyUnpromoted(6, -2, 0.5, nearby);
  assert.equal(nearby.length, 1);
  assert.equal(nearby[0].instanceIndex, 2);

  promoter.queryNearbyUnpromoted(0, -2, 0.5, nearby);
  assert.equal(nearby.length, 0);

  resources.dispose();
  geo.dispose();
  mat.dispose();
});

test('collectDynamicWaterObstacles stamps submerged dynamic props and excludes carried/dry props', () => {
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  const mid = bp.streams[0].points[Math.floor(bp.streams[0].points.length * 0.5)];

  const makeEntry = (x: number, y: number, z: number, radius: number): InteractiveEntry => {
    const mesh = new THREE.Mesh();
    mesh.position.set(x, y, z);
    return {
      mesh,
      name: 'rock',
      desc: 'rock',
      carryable: true,
      gatherable: false,
      kickable: true,
      mass: 2,
      radius,
      onGroundYOffset: 0.1,
      isDynamic: true,
      vel: new THREE.Vector3(0.5, 0, -0.2),
      angVel: new THREE.Vector3(),
      resting: false,
    };
  };

  const inStream = makeEntry(mid.x, mid.waterY - 0.02, mid.z, 0.18);
  const deepOnLakebed = makeEntry(mid.x, mid.waterY - 1.4, mid.z, 0.18);
  const carried = makeEntry(mid.x, mid.waterY - 0.02, mid.z, 0.18);
  const flyingHigh = makeEntry(mid.x, mid.waterY + 2.5, mid.z, 0.18);

  const out: WaterObstacle[] = [];
  const added = collectDynamicWaterObstacles(
    [inStream, deepOnLakebed, carried, flyingHigh],
    carried,
    mid.x - 8,
    mid.z - 8,
    16,
    out
  );
  assert.equal(added, 1);
  assert.equal(out.length, 1);
  assert.equal(out[0].x, mid.x);
  assert.equal(out[0].vx, 0.5);
});
