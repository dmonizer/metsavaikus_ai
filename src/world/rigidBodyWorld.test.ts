import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildArchitectureAndProps } from './architectureAndProps';
import {
  computeContainerTotalMassKg,
  createPropContainerState,
  lootAllFromContainer,
} from '../game/containerState';
import { createDefaultPackingSelection, createInventoryFromPacking } from '../game/itemCatalog';
import { computeThrowLaunchSpeed } from '../game/throwPhysics';
import { createArchitectureColliderRegistrar } from './architectureAndProps/obbColliderHelpers';
import type { WorldTextures } from './proceduralTextures';
import type { BoardwalkZone, CircleCollider, InteractiveEntry } from './props/propTypes';
import {
  extractGeometryVertices,
  initRigidBodyPhysics,
  RigidBodyWorld,
} from './rigidBodyWorld';
import { ShelterGeometry } from './shelterGeometry';
import { freezeStaticObject } from './staticTransforms';
import type { SoundEngine } from './soundEngine';
import type { BoxCollider } from './spatialPhysics';
import {
  distToRoadDetail,
  getActiveBlueprint,
  getTerrainHeight,
  getWaterSurfaceAt,
  setActiveWorldSeed,
} from './terrainMath';

function makeEntry(
  name: string,
  pos: THREE.Vector3,
  opts: Partial<InteractiveEntry> = {}
): InteractiveEntry {
  const mesh = new THREE.Object3D();
  mesh.position.copy(pos);
  return {
    mesh,
    name,
    desc: name,
    gatherable: false,
    gathered: false,
    carryable: true,
    kickable: true,
    radius: opts.radius ?? 0.35,
    mass: opts.mass ?? 1.5,
    vel: opts.vel ?? new THREE.Vector3(),
    angVel: opts.angVel ?? new THREE.Vector3(),
    isDynamic: true,
    resting: opts.resting ?? false,
    onGroundYOffset: opts.onGroundYOffset ?? 0.35,
    materialType: opts.materialType ?? 'wood',
    rigidBodySpec: opts.rigidBodySpec,
  };
}

function createHarness(entries: InteractiveEntry[], boxColliders: BoxCollider[] = [], circleColliders: CircleCollider[] = []) {
  const shelters = new ShelterGeometry();
  const boardwalkZones: BoardwalkZone[] = [];
  let shadowInvalidations = 0;
  let positionUpdates = 0;

  const rbWorld = new RigidBodyWorld({
    boxColliders,
    circleColliders,
    boardwalkZones,
    shelters,
    dynamicObjects: entries,
    updateInteractivePosition: () => {
      positionUpdates++;
    },
    invalidateLightShadows: () => {
      shadowInvalidations++;
    },
    queryNearbyStreamBoulders: () => 0,
    promoteStreamBoulder: () => null,
  });

  return {
    rbWorld,
    shelters,
    boardwalkZones,
    getShadowInvalidations: () => shadowInvalidations,
    getPositionUpdates: () => positionUpdates,
    resetCounters: () => {
      shadowInvalidations = 0;
      positionUpdates = 0;
    },
  };
}

test('RigidBodyWorld drops a crate onto terrain, settles flush, sleeps cleanly, and disposes idempotently', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  const sx = bp.spawnX;
  const sz = bp.spawnZ;
  const groundY = getTerrainHeight(sx, sz);
  const crate = makeEntry('crate', new THREE.Vector3(sx, groundY + 1.4, sz), {
    mass: 1.8,
    radius: 0.38,
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: 0.35, hy: 0.35, hz: 0.35 },
      restitution: 0.15,
      friction: 0.8,
    },
  });
  const harness = createHarness([crate]);

  for (let i = 0; i < 240; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null });
  }

  assert.equal(crate.resting, true, 'crate should sleep after settling');
  assert.ok(
    Math.abs(crate.mesh.position.y - (groundY + 0.35)) < 0.25,
    `crate expected near terrain (${groundY + 0.35}), got ${crate.mesh.position.y}`
  );

  harness.resetCounters();
  harness.rbWorld.step({ dt: 1 / 60, elapsed: 4, carriedEntry: null });
  assert.equal(harness.getShadowInvalidations(), 0, 'sleeping crate must not invalidate shadows');
  assert.equal(harness.getPositionUpdates(), 0, 'sleeping crate must not update spatial index');

  harness.rbWorld.dispose();
  harness.rbWorld.dispose();
});

test('RigidBodyWorld respects dynamic door toggling and sloped OBB roofs', async () => {
  await initRigidBodyPhysics();
  const boxColliders: BoxCollider[] = [];
  const { addBoxCollider, addLocalOrientedBoxCollider } =
    createArchitectureColliderRegistrar(boxColliders);

  const groundY = getTerrainHeight(20, 20);
  const doorBox = addBoxCollider(20, 22, 1.4, 0.2, groundY, 2.2, false);
  addLocalOrientedBoxCollider(20, groundY, 10, 0, 0, 2.0, 0, 4, 0.2, 4, 0.45, 0, 0, true);

  const stoneGeo = new THREE.DodecahedronGeometry(0.2, 0);
  const stone = makeEntry('stone', new THREE.Vector3(20, groundY + 1.1, 20.5), {
    mass: 1.2,
    radius: 0.2,
    materialType: 'stone',
    vel: new THREE.Vector3(0, 0, 8),
    rigidBodySpec: {
      shape: {
        kind: 'convexHull',
        vertices: extractGeometryVertices(stoneGeo),
        fallbackRadius: 0.2,
      },
      ccdEnabled: true,
      restitution: 0.3,
    },
  });
  stoneGeo.dispose();

  const logOnRoof = makeEntry('log', new THREE.Vector3(20, groundY + 2.6, 10), {
    mass: 0.9,
    radius: 0.12,
    rigidBodySpec: {
      shape: { kind: 'cylinder', halfHeight: 0.32, radius: 0.11, axis: 'x' },
      friction: 0.6,
      restitution: 0.15,
    },
  });

  const entries: InteractiveEntry[] = [stone, logOnRoof];
  const harness = createHarness(entries, boxColliders);
  for (let i = 0; i < 40; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null });
  }
  assert.ok(stone.mesh.position.z < 22.0, `closed door must block stone (z=${stone.mesh.position.z})`);
  assert.ok(logOnRoof.mesh.position.z > 10.3, `log must roll down sloped OBB roof (z=${logOnRoof.mesh.position.z})`);

  doorBox.active = false;
  const stoneGeo2 = new THREE.DodecahedronGeometry(0.2, 0);
  const stone2 = makeEntry('stone2', new THREE.Vector3(20, groundY + 1.1, 20.5), {
    mass: 1.2,
    radius: 0.2,
    materialType: 'stone',
    vel: new THREE.Vector3(0, 0, 8),
    rigidBodySpec: {
      shape: {
        kind: 'convexHull',
        vertices: extractGeometryVertices(stoneGeo2),
        fallbackRadius: 0.2,
      },
      ccdEnabled: true,
      restitution: 0.3,
    },
  });
  stoneGeo2.dispose();
  entries.push(stone2);

  for (let i = 0; i < 40; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: (40 + i) / 60, carriedEntry: null });
  }
  assert.ok(stone2.mesh.position.z > 22.3, `open door must allow stone through (z=${stone2.mesh.position.z})`);
  harness.rbWorld.dispose();
});

test('RigidBodyWorld resolves dynamic prop collisions, vegetation trunks, and wakes sleeping targets', async () => {
  await initRigidBodyPhysics();
  const baseY = getTerrainHeight(40, 40);
  const crateA = makeEntry('crateA', new THREE.Vector3(40, baseY + 0.35, 40), {
    mass: 2.0,
    vel: new THREE.Vector3(9, 0, 0),
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: 0.35, hy: 0.35, hz: 0.35 },
      restitution: 0.25,
    },
  });
  const crateB = makeEntry('crateB', new THREE.Vector3(42.2, baseY + 0.35, 40), {
    mass: 1.5,
    resting: true,
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: 0.35, hy: 0.35, hz: 0.35 },
      restitution: 0.25,
    },
  });

  const impacts: string[] = [];
  const harness = createHarness([crateA, crateB]);
  const treeStub = {
    queryNearbyColliders: (_x: number, _z: number, out: Array<{ x: number; z: number; r: number }>) => {
      out.length = 0;
      out.push({ x: 43.8, z: 40, r: 0.4 });
    },
  };

  for (let i = 0; i < 60; i++) {
    harness.rbWorld.step({
      dt: 1 / 60,
      elapsed: i / 60,
      carriedEntry: null,
      vegetation: treeStub,
      onContactImpact: (ev) => impacts.push(`${ev.entry.name}:${ev.material}`),
    });
  }

  assert.ok(crateB.mesh.position.x > 42.4, `crateB should be pushed by crateA (x=${crateB.mesh.position.x})`);
  assert.ok(crateB.mesh.position.x < 43.75, `tree trunk should stop crateB from passing through (x=${crateB.mesh.position.x})`);
  assert.ok(impacts.length > 0, 'expected contact impact events from collision');
  harness.rbWorld.dispose();
});

test('RigidBodyWorld stabilizes weighted-base lanterns and handles carry disable/release', async () => {
  await initRigidBodyPhysics();
  const floorY = getTerrainHeight(-15, -15) + 0.4;
  const lantern = makeEntry('lantern', new THREE.Vector3(-15, floorY + 0.22, -15), {
    mass: 0.7,
    radius: 0.22,
    materialType: 'metal',
    onGroundYOffset: 0.18,
    rigidBodySpec: {
      shape: {
        kind: 'compound',
        parts: [
          { offset: [0, -0.125, 0], shape: { kind: 'cylinder', halfHeight: 0.055, radius: 0.125, axis: 'y' }, densityScale: 4.0 },
          { offset: [0, 0.055, 0], shape: { kind: 'cylinder', halfHeight: 0.125, radius: 0.09, axis: 'y' }, densityScale: 0.5 },
        ],
      },
      angularDamping: 0.25,
    },
  });
  lantern.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.35);

  const harness = createHarness([lantern]);
  harness.shelters.add({
    id: 'test_porch',
    x: -15,
    z: -15,
    yaw: 0,
    halfW: 2,
    halfD: 2,
    floorY,
  });

  for (let i = 0; i < 120; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null });
  }

  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(lantern.mesh.quaternion);
  assert.ok(up.y > 0.92, `weighted lantern should right itself on porch floor (up.y=${up.y})`);

  lantern.mesh.position.set(-15, floorY + 2.5, -15);
  harness.rbWorld.step({ dt: 1 / 60, elapsed: 2.1, carriedEntry: lantern });
  assert.ok(Math.abs(lantern.mesh.position.y - (floorY + 2.5)) < 1e-4, 'carried lantern must not fall under gravity');

  lantern.vel.set(2, 1, 0);
  harness.rbWorld.step({ dt: 1 / 60, elapsed: 2.2, carriedEntry: null });
  assert.ok(lantern.mesh.position.x > -15, 'released lantern must resume rigid-body simulation with throw velocity');
  harness.rbWorld.dispose();
});

test('buildArchitectureAndProps attaches RigidBodyWorld, simulates real props and tent colliders, and disposes cleanly', async () => {
  await initRigidBodyPhysics();
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const sound = {
    playImpact() {},
    playGatherMushroom() {},
    playFireSparkBurst() {},
    playPhysicalImpactFallback() {},
    getSoundscapeEngine() { return null; },
  } as unknown as SoundEngine;

  const props = buildArchitectureAndProps(scene, textures, sound, () => {}, false);
  try {
    assert.ok(props.rigidBodyWorld, 'expected RigidBodyWorld to be initialized');
    const rbWorld = props.rigidBodyWorld;
    const playerPos = new THREE.Vector3(bp.spawnX, getTerrainHeight(bp.spawnX, bp.spawnZ), bp.spawnZ);

    const tentRes = props.placePlayerTent(bp.spawnX + 10, bp.spawnZ + 10, 0);
    assert.equal(tentRes.ok, true);

    for (let i = 0; i < 120; i++) {
      rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null, playerPos });
    }

    assert.equal(props.packUpPlayerTent(tentRes.tent!.id), true);
    rbWorld.step({ dt: 1 / 60, elapsed: 2.1, carriedEntry: null, playerPos });

    const waterEntries: string[] = [];
    const bogCrate = props.spawnPickupItemAt(0, 0, 'bottle_1l');
    const bogItem = props.dynamicObjects.find(
      (o) => Math.hypot(o.mesh.position.x - bogCrate.x, o.mesh.position.z - bogCrate.z) < 0.2
    );
    assert.ok(bogItem);
    bogItem.mesh.position.y = -0.2;
    bogItem.vel.set(0, -4, 0);
    bogItem.resting = false;

    for (let i = 0; i < 40; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: 2.2 + i / 60,
        carriedEntry: null,
        playerPos,
        onWaterEntry: (ev) => waterEntries.push(ev.entry.name),
      });
    }
    assert.ok(waterEntries.length > 0, 'expected water entry event when bottle falls into bog');
  } finally {
    props.dispose();
  }
});

test('RigidBodyWorld stops kicked faceted firewood cleanly and keeps gentle-slope logs settled', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  const sx = bp.spawnX;
  const sz = bp.spawnZ;
  const groundY = getTerrainHeight(sx, sz);

  const logGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.65, 8);
  const logVerts = extractGeometryVertices(logGeo, 1, 1, 1, 'x');
  logGeo.dispose();

  const log = makeEntry('firewood_log', new THREE.Vector3(sx, groundY + 0.12, sz), {
    mass: 0.9,
    radius: 0.2,
    onGroundYOffset: 0.12,
    vel: new THREE.Vector3(5.5, 1.5, 0),
    angVel: new THREE.Vector3(0, 0, -5),
    rigidBodySpec: {
      shape: { kind: 'convexHull', vertices: logVerts, fallbackRadius: 0.16 },
      restitution: 0.12,
      friction: 0.85,
      linearDamping: 0.12,
      angularDamping: 0.45,
      groundLinearDamping: 2.2,
      groundAngularDamping: 5.0,
      ccdEnabled: true,
    },
  });

  const harness = createHarness([log]);
  for (let i = 0; i < 150; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null });
  }

  const travel = Math.hypot(log.mesh.position.x - sx, log.mesh.position.z - sz);
  assert.equal(log.resting, true, 'kicked firewood should settle and sleep within 2.5s');
  assert.ok(travel > 0.3 && travel < 4.0, `kicked firewood travel should be bounded (got ${travel.toFixed(2)}m)`);
  harness.rbWorld.dispose();
});

test('RigidBodyWorld unfreezes moving props for raycasting and applies second kicks mid-motion', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  const sx = bp.spawnX;
  const sz = bp.spawnZ;
  const groundY = getTerrainHeight(sx, sz);

  const drumGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.95, 12);
  const drumMesh = new THREE.Mesh(drumGeo, new THREE.MeshBasicMaterial());
  drumMesh.position.set(sx, groundY + 0.475, sz);
  freezeStaticObject(drumMesh);

  const drum = makeEntry('oil_drum', drumMesh.position, {
    mass: 2.5,
    radius: 0.42,
    onGroundYOffset: 0.475,
    materialType: 'metal',
    resting: true,
    rigidBodySpec: {
      shape: { kind: 'cylinder', halfHeight: 0.475, radius: 0.34, axis: 'y' },
      restitution: 0.18,
      friction: 0.68,
      linearDamping: 0.14,
      angularDamping: 0.35,
      groundLinearDamping: 1.2,
      groundAngularDamping: 2.6,
    },
  });
  drum.mesh = drumMesh;

  const harness = createHarness([drum]);
  harness.rbWorld.step({ dt: 1 / 60, elapsed: 0, carriedEntry: null });

  drum.vel.set(4, 1.5, 0);
  drum.angVel.set(0, 0, -2);
  drum.resting = false;

  for (let i = 1; i <= 15; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null });
  }

  assert.equal(drum.resting, false, 'drum should still be moving after 0.25s');
  assert.ok(drum.mesh.position.x > sx + 0.4, 'drum should have moved forward');

  const raycaster = new THREE.Raycaster(
    new THREE.Vector3(drum.mesh.position.x, drum.mesh.position.y, drum.mesh.position.z + 2.0),
    new THREE.Vector3(0, 0, -1),
    0,
    4.2
  );
  const hits = raycaster.intersectObject(drum.mesh, true);
  assert.ok(hits.length > 0, 'raycaster must hit moving drum using updated matrixWorld');

  const prevVelX = drum.vel.x;
  drum.vel.x += 5.0;
  drum.vel.y += 1.5;
  harness.rbWorld.step({ dt: 1 / 60, elapsed: 16 / 60, carriedEntry: null });
  assert.ok(
    drum.vel.x > prevVelX + 3.0,
    `second kick while already moving must accelerate body (before=${prevVelX.toFixed(2)}, after=${drum.vel.x.toFixed(2)})`
  );

  drumGeo.dispose();
  (drumMesh.material as THREE.Material).dispose();
  harness.rbWorld.dispose();
});

test('RigidBodyWorld keeps initial village firewood still and stops grass rolling faster than road rolling', async () => {
  await initRigidBodyPhysics();
  setActiveWorldSeed(2026);
  const bp = getActiveBlueprint();
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const sound = {
    playImpact() {},
    playGatherMushroom() {},
    playFireSparkBurst() {},
    playPhysicalImpactFallback() {},
    getSoundscapeEngine() { return null; },
  } as unknown as SoundEngine;

  const props = buildArchitectureAndProps(scene, textures, sound, () => {}, false);
  try {
    const v0 = bp.villages[0];
    const v0Logs = props.dynamicObjects.filter(
      (o) => o.pickupItemId === 'firewood' && Math.hypot(o.mesh.position.x - v0.x, o.mesh.position.z - v0.z) < 20
    );
    assert.ok(v0Logs.length >= 3);
    const startPositions = v0Logs.map((l) => l.mesh.position.clone());
    const playerPos = new THREE.Vector3(v0.x, getTerrainHeight(v0.x, v0.z), v0.z);

    for (let i = 0; i < 90; i++) {
      props.rigidBodyWorld!.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null, playerPos });
    }
    for (let i = 0; i < v0Logs.length; i++) {
      assert.equal(v0Logs[i].resting, true, 'initial campfire firewood should stay at rest on arrival');
      assert.ok(
        v0Logs[i].mesh.position.distanceTo(startPositions[i]) < 0.05,
        'initial campfire firewood should not roll around spontaneously'
      );
    }

    const roadZ = v0.z;
    let roadX = bp.spawnX;
    for (let x = -1200; x < 1200; x += 2) {
      const rd = distToRoadDetail(x, roadZ);
      if (rd.dist < 1.0 && !rd.isTrail) {
        roadX = x;
        break;
      }
    }
    const grassX = roadX + 12;

    const roadLog = v0Logs[0];
    const grassLog = v0Logs[1];
    roadLog.mesh.position.set(roadX, getTerrainHeight(roadX, roadZ) + 0.14, roadZ);
    roadLog.vel.set(0, 0, 7);
    roadLog.angVel.set(7, 0, 0);
    roadLog.resting = false;

    grassLog.mesh.position.set(grassX, getTerrainHeight(grassX, roadZ) + 0.14, roadZ);
    grassLog.vel.set(0, 0, 7);
    grassLog.angVel.set(7, 0, 0);
    grassLog.resting = false;

    for (let i = 0; i < 180; i++) {
      props.rigidBodyWorld!.step({ dt: 1 / 60, elapsed: 2 + i / 60, carriedEntry: null });
    }

    const roadDist = Math.hypot(roadLog.mesh.position.x - roadX, roadLog.mesh.position.z - roadZ);
    const grassDist = Math.hypot(grassLog.mesh.position.x - grassX, grassLog.mesh.position.z - roadZ);
    assert.equal(roadLog.resting, true);
    assert.equal(grassLog.resting, true);
    assert.ok(
      grassDist < roadDist * 0.8,
      `grass should slow rolling noticeably faster than gravel road (grass=${grassDist.toFixed(2)}m, road=${roadDist.toFixed(2)}m)`
    );

    const indoorCrate = props.dynamicObjects.find((o) => o.container && o.container.id.startsWith('crate_'));
    assert.ok(indoorCrate, 'indoor supply/pantry crate must be detached into dynamicObjects');
    assert.equal(indoorCrate.mesh.parent, scene, 'indoor crate must live in world space');
    assert.equal(indoorCrate.carryable, true);
    assert.ok(indoorCrate.mass > indoorCrate.container!.emptyMassKg, 'filled indoor crate must include loot mass');
  } finally {
    props.dispose();
  }
});

test('RigidBodyWorld updates mass dynamically on loot and differentiates empty vs full crate throw arcs', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  const sx = bp.spawnX;
  const sz = bp.spawnZ;
  const groundY = getTerrainHeight(sx, sz);

  const inv = createInventoryFromPacking(createDefaultPackingSelection());
  const fullContainer = createPropContainerState('c_full', 'Supply Crate', 2.0, 24, [
    { itemId: 'firewood', qty: 10 },
    { itemId: 'bottle_2l', qty: 2 },
  ]);
  const fullMass = computeContainerTotalMassKg(fullContainer);

  const emptyCrate = makeEntry('empty_crate', new THREE.Vector3(sx, groundY + 1.6, sz), {
    mass: 2.0,
    radius: 0.42,
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: 0.36, hy: 0.28, hz: 0.28 },
      dragAreaM2: 0.42,
      dragCoeff: 1.05,
      restitution: 0.14,
    },
  });
  const fullCrate = makeEntry('full_crate', new THREE.Vector3(sx, groundY + 1.6, sz + 4), {
    mass: fullMass,
    radius: 0.42,
    container: fullContainer,
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: 0.36, hy: 0.28, hz: 0.28 },
      dragAreaM2: 0.42,
      dragCoeff: 1.05,
      restitution: 0.14,
    },
  });

  const emptySpeed = computeThrowLaunchSpeed({
    massKg: emptyCrate.mass,
    physicalTiredness: 0,
    energy: 100,
    isGentleDrop: false,
  });
  const fullSpeed = computeThrowLaunchSpeed({
    massKg: fullCrate.mass,
    physicalTiredness: 0,
    energy: 100,
    isGentleDrop: false,
  });
  emptyCrate.vel.set(emptySpeed, emptySpeed * 0.25, 0);
  fullCrate.vel.set(fullSpeed, fullSpeed * 0.25, 0);

  const harness = createHarness([emptyCrate, fullCrate]);
  for (let i = 0; i < 90; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null });
  }

  const emptyTravel = emptyCrate.mesh.position.x - sx;
  const fullTravel = fullCrate.mesh.position.x - sx;
  assert.ok(
    emptyTravel > fullTravel * 1.8,
    `empty crate should throw noticeably farther than full crate (empty=${emptyTravel.toFixed(2)}m, full=${fullTravel.toFixed(2)}m)`
  );

  lootAllFromContainer(fullContainer, inv);
  fullCrate.mass = computeContainerTotalMassKg(fullContainer);
  fullCrate.resting = false;
  harness.rbWorld.step({ dt: 1 / 60, elapsed: 2.0, carriedEntry: null });
  const bodyAfterLoot = harness.rbWorld.getBodyForEntry(fullCrate);
  assert.ok(bodyAfterLoot);
  assert.ok(Math.abs(bodyAfterLoot.mass() - 2.0) < 0.05, `expected Rapier mass 2.0 after loot, got ${bodyAfterLoot.mass()}`);

  harness.rbWorld.dispose();
});

test('RigidBodyWorld applyImpulseAtPoint tips a standing crate when kicked near the top edge', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  const sx = bp.spawnX;
  const sz = bp.spawnZ;
  const groundY = getTerrainHeight(sx, sz);

  const tallBox = makeEntry('tall_box', new THREE.Vector3(sx, groundY + 0.5, sz), {
    mass: 2.5,
    radius: 0.45,
    rigidBodySpec: {
      shape: { kind: 'cuboid', hx: 0.32, hy: 0.48, hz: 0.32 },
      friction: 0.85,
      restitution: 0.1,
    },
  });
  const harness = createHarness([tallBox]);
  for (let i = 0; i < 30; i++) {
    harness.rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null });
  }

  const topHit = new THREE.Vector3(
    tallBox.mesh.position.x - 0.3,
    tallBox.mesh.position.y + 0.42,
    tallBox.mesh.position.z
  );
  const applied = harness.rbWorld.applyImpulseAtPoint(
    tallBox,
    new THREE.Vector3(10, 1, 0),
    topHit
  );
  assert.equal(applied, true);
  assert.ok(Math.abs(tallBox.angVel.z) > 3.0, `high off-center kick should impart strong pitch/tip angular velocity (angVel.z=${tallBox.angVel.z})`);

  harness.rbWorld.dispose();
});

test('RigidBodyWorld simulates campfire stone ring collisions and heat-driven ignition handoff', async () => {
  await initRigidBodyPhysics();
  const textures = {} as WorldTextures;
  const scene = new THREE.Scene();
  let sparkBursts = 0;
  const sound = {
    playImpact() {},
    playGatherMushroom() {},
    playFireSparkBurst() { sparkBursts++; },
    playPhysicalImpactFallback() {},
    getSoundscapeEngine() { return null; },
  } as unknown as SoundEngine;

  const props = buildArchitectureAndProps(scene, textures, sound, () => {}, false);
  try {
    const rbWorld = props.rigidBodyWorld!;
    const primary = props.getCampfires().find((c) => c.lit)!;
    assert.ok(primary);

    props.spawnPickupItemAt(primary.x + 1.4, primary.z, 'firewood');
    const rimHitLog = props.dynamicObjects.at(-1)!;
    rimHitLog.mesh.position.set(primary.x + 0.72, primary.y + 0.12, primary.z);
    rimHitLog.vel.set(-3.2, -0.5, 0);
    rimHitLog.resting = false;

    const ringMaterials: string[] = [];
    for (let i = 0; i < 30; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: i / 60,
        carriedEntry: null,
        onContactImpact: (ev) => {
          if (ev.entry === rimHitLog) ringMaterials.push(ev.material);
        },
      });
    }
    assert.ok(ringMaterials.includes('stone'), `expected campfire stone-ring contact, got [${ringMaterials.join(', ')}]`);

    const tossed = props.throwFirewoodAtCampfire(
      primary.id,
      primary.x + 1.8,
      primary.y + 1.2,
      primary.z + 0.1
    );
    assert.equal(tossed.ok, true);
    const fuelLog = props.dynamicObjects.at(-1)!;
    assert.equal(fuelLog.gathered, false);

    let absorbed = false;
    for (let i = 0; i < 180; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: 1 + i / 60,
        carriedEntry: null,
        onContactImpact: (ev) => {
          if (ev.entry.pickupItemId === 'firewood') {
            props.notifyCampfireImpact(ev.x, ev.y, ev.z, ev.intensity);
          }
        },
      });
      const hits = props.feedDynamicFirewoodIntoCampfires(1 / 60, null);
      if (hits.some((h) => h.campfire.id === primary.id)) {
        absorbed = true;
        break;
      }
    }
    assert.equal(absorbed, true, 'expected thrown firewood to land in campfire, heat up, and ignite');
    assert.ok(sparkBursts >= 1, 'expected ember spark bursts on landing/ignition');
  } finally {
    props.dispose();
  }
});

test('RigidBodyWorld floats empty crates/driftwood in streams, sinks loaded crates, extinguishes lanterns in water, and smashes breakables on high-speed impact', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  let streamPt: { x: number; waterY: number; z: number } | undefined;
  for (let s = 0; s < bp.streams.length && !streamPt; s++) {
    streamPt = bp.streams[s].points.find((p) => p.depth >= 0.22);
  }
  assert.ok(streamPt, 'expected stream point with >= 0.22m depth for buoyancy drift test');
  const pt = streamPt;

  const textures = {} as WorldTextures;
  const scene = new THREE.Scene();
  const sound = {
    playImpact() {},
    playGatherMushroom() {},
    playFireSparkBurst() {},
    playPhysicalImpactFallback() {},
    getSoundscapeEngine() { return null; },
  } as unknown as SoundEngine;
  const props = buildArchitectureAndProps(scene, textures, sound, () => {}, false);
  try {
    const rbWorld = props.rigidBodyWorld!;
    const floatingLog = props.spawnPickupItemAt(pt.x, pt.z, 'firewood', {
      yOverride: pt.waterY + 0.02,
      resting: false,
    }).entry!;
    floatingLog.resting = false;
    floatingLog.vel.set(0, -0.3, 0);

    const emptyCrate = props.spawnCrateAt(0, 0, { size: 0.68, yOverride: 0.2 });
    emptyCrate.resting = false;
    emptyCrate.vel.set(0, -0.5, 0);
    const fullCrate = props.spawnCrateAt(1.8, 0, {
      size: 0.68,
      yOverride: 0.2,
      items: [{ itemId: 'bottle_1l', qty: 6 }],
    });
    fullCrate.resting = false;
    fullCrate.vel.set(0, -0.5, 0);

    const playerPos = new THREE.Vector3(pt.x, pt.waterY + 1, pt.z);
    for (let i = 0; i < 75; i++) {
      rbWorld.step({ dt: 1 / 60, elapsed: i / 60, carriedEntry: null, playerPos });
      rbWorld.step({
        dt: 0,
        elapsed: i / 60,
        carriedEntry: null,
        playerPos: new THREE.Vector3(0, 1, 0),
      });
    }
    const downstreamDist = Math.hypot(
      floatingLog.mesh.position.x - pt.x,
      floatingLog.mesh.position.z - pt.z
    );
    assert.ok(downstreamDist > 0.2, `floating firewood log should drift downstream (dist=${downstreamDist.toFixed(3)}m)`);
    assert.ok(
      fullCrate.mesh.position.y < emptyCrate.mesh.position.y - 0.1,
      `heavy full crate should ride/sink deeper than empty crate (fullY=${fullCrate.mesh.position.y.toFixed(2)}, emptyY=${emptyCrate.mesh.position.y.toFixed(2)})`
    );

    const lantern = props.dynamicObjects.find((d) => d.onWaterSubmerge && d.breakSpeedThreshold);
    assert.ok(lantern, 'expected shatterable extinguishable lantern');
    let submerged = false;
    const origSubmerge = lantern.onWaterSubmerge!;
    lantern.onWaterSubmerge = () => {
      submerged = true;
      origSubmerge();
    };
    lantern.mesh.position.set(pt.x, pt.waterY + 0.02, pt.z);
    lantern.vel.set(0, -3.5, 0);
    lantern.resting = false;
    for (let i = 0; i < 15; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: 2 + i / 60,
        carriedEntry: null,
        playerPos: new THREE.Vector3(pt.x, pt.waterY + 1, pt.z),
      });
    }
    assert.equal(submerged, true, 'expected lantern entering stream water to trigger water extinguish');

    let breakSpeed = 0;
    const smashCrate = props.spawnCrateAt(bp.spawnX, bp.spawnZ, {
      size: 0.64,
      items: [{ itemId: 'rye_bread', qty: 2 }],
    });
    smashCrate.mesh.position.y = getTerrainHeight(bp.spawnX, bp.spawnZ) + 0.5;
    smashCrate.vel.set(0, -14, 0);
    smashCrate.resting = false;
    for (let i = 0; i < 30; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: 3 + i / 60,
        carriedEntry: null,
        playerPos: new THREE.Vector3(bp.spawnX, getTerrainHeight(bp.spawnX, bp.spawnZ), bp.spawnZ),
        onContactImpact: (ev) => {
          if (ev.entry === smashCrate && ev.impactSpeed > breakSpeed) {
            breakSpeed = ev.impactSpeed;
          }
        },
      });
    }
    assert.ok(breakSpeed >= (smashCrate.breakSpeedThreshold ?? 6.8), `high-speed crate drop should cross break threshold (got ${breakSpeed.toFixed(2)} m/s)`);
  } finally {
    props.dispose();
  }
});

test('RigidBodyWorld wakes spawned lake logs and keeps floating props moving with waves', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  let lakeSpot: { x: number; z: number; waterY: number } | undefined;
  for (let i = 0; i < bp.lakes.length && !lakeSpot; i++) {
    const lk = bp.lakes[i];
    const sample = getWaterSurfaceAt(lk.x, lk.z, bp);
    if (sample.hasWater && sample.kind === 'lake' && sample.depth >= 0.45) {
      lakeSpot = { x: lk.x, z: lk.z, waterY: sample.waterY };
    }
  }
  assert.ok(lakeSpot, 'expected deep lake sample for wave motion test');
  const spot = lakeSpot;

  const textures = {} as WorldTextures;
  const scene = new THREE.Scene();
  const sound = {
    playImpact() {},
    playGatherMushroom() {},
    playFireSparkBurst() {},
    playPhysicalImpactFallback() {},
    getSoundscapeEngine() { return null; },
  } as unknown as SoundEngine;
  const props = buildArchitectureAndProps(scene, textures, sound, () => {}, false);
  try {
    const rbWorld = props.rigidBodyWorld!;
    const logRes = props.spawnPickupItemAt(spot.x, spot.z, 'firewood');
    const floatingLog = logRes.entry!;
    const playerPos = new THREE.Vector3(spot.x, spot.waterY + 1, spot.z);

    for (let i = 0; i < 120; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: i / 60,
        carriedEntry: null,
        playerPos,
        windStrength: 1.45,
        waterSwellStrength: 0.78,
      });
    }

    const startTrackX = floatingLog.mesh.position.x;
    const startTrackZ = floatingLog.mesh.position.z;
    const baseQuat = floatingLog.mesh.quaternion.clone();
    let minY = Infinity;
    let maxY = -Infinity;
    let maxTiltDelta = 0;

    for (let i = 120; i < 300; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: i / 60,
        carriedEntry: null,
        playerPos,
        windStrength: 1.45,
        waterSwellStrength: 0.78,
      });
      minY = Math.min(minY, floatingLog.mesh.position.y);
      maxY = Math.max(maxY, floatingLog.mesh.position.y);
      maxTiltDelta = Math.max(maxTiltDelta, baseQuat.angleTo(floatingLog.mesh.quaternion));
    }

    const heaveSpan = maxY - minY;
    const driftDist = Math.hypot(
      floatingLog.mesh.position.x - startTrackX,
      floatingLog.mesh.position.z - startTrackZ
    );
    assert.ok(
      floatingLog.mesh.position.y > spot.waterY - 0.12,
      `spawned firewood log should stay afloat at lake surface (y=${floatingLog.mesh.position.y.toFixed(3)}, waterY=${spot.waterY.toFixed(3)})`
    );
    assert.ok(heaveSpan > 0.015, `expected ongoing wave heave > 0.015m, got ${heaveSpan.toFixed(4)}`);
    assert.ok(maxTiltDelta > 0.02, `expected ongoing wave pitch/roll tilt > 0.02 rad, got ${maxTiltDelta.toFixed(4)}`);
    assert.ok(driftDist > 0.03, `expected ongoing wave drift > 0.03m, got ${driftDist.toFixed(4)}`);
    assert.equal(floatingLog.resting, false, 'floating log in waves must remain active, not frozen');
  } finally {
    props.dispose();
  }
});

test('RigidBodyWorld propagates thrown stone splash waves to move nearby buoyant logs', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  let lakeSpot: { x: number; z: number; waterY: number } | undefined;
  for (let i = 0; i < bp.lakes.length && !lakeSpot; i++) {
    const lk = bp.lakes[i];
    const center = getWaterSurfaceAt(lk.x, lk.z, bp);
    const nearby = getWaterSurfaceAt(lk.x + 2.2, lk.z, bp);
    if (
      center.hasWater &&
      center.kind === 'lake' &&
      center.depth >= 0.45 &&
      nearby.hasWater &&
      nearby.depth >= 0.35
    ) {
      lakeSpot = { x: lk.x, z: lk.z, waterY: center.waterY };
    }
  }
  assert.ok(lakeSpot, 'expected wide lake area for stone splash wave propagation test');
  const spot = lakeSpot;

  const floatingLog = makeEntry(
    'Lake Log',
    new THREE.Vector3(spot.x + 2.2, spot.waterY + 0.04, spot.z),
    {
      radius: 0.2,
      mass: 0.9,
      onGroundYOffset: 0.12,
      materialType: 'wood',
      resting: false,
    }
  );
  const stone = makeEntry(
    'Thrown Stone',
    new THREE.Vector3(spot.x, spot.waterY + 1.2, spot.z),
    {
      radius: 0.22,
      mass: 1.2,
      onGroundYOffset: 0.22,
      materialType: 'stone',
      resting: true,
    }
  );

  const rbWorld = new RigidBodyWorld({
    boxColliders: [],
    circleColliders: [],
    boardwalkZones: [],
    shelters: new ShelterGeometry(),
    dynamicObjects: [floatingLog, stone],
    updateInteractivePosition: () => {},
    invalidateLightShadows: () => {},
    promoteStreamBoulder: () => null,
    queryNearbyStreamBoulders: () => 0,
  });

  try {
    const playerPos = new THREE.Vector3(spot.x, spot.waterY + 2, spot.z);
    for (let i = 0; i < 60; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: i / 60,
        carriedEntry: null,
        playerPos,
        windStrength: 0.05,
        waterSwellStrength: 0,
      });
    }

    const baseX = floatingLog.mesh.position.x;
    const baseQuat = floatingLog.mesh.quaternion.clone();
    let splashImpulses = 0;
    let minY = Infinity;
    let maxY = -Infinity;
    let maxX = baseX;
    let maxTilt = 0;

    stone.resting = false;
    stone.vel.set(0.4, -7.5, 0);

    for (let i = 60; i < 210; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: i / 60,
        carriedEntry: null,
        playerPos,
        windStrength: 0.05,
        waterSwellStrength: 0,
        onWaterImpulse: () => {
          splashImpulses++;
        },
      });
      minY = Math.min(minY, floatingLog.mesh.position.y);
      maxY = Math.max(maxY, floatingLog.mesh.position.y);
      maxX = Math.max(maxX, floatingLog.mesh.position.x);
      maxTilt = Math.max(maxTilt, baseQuat.angleTo(floatingLog.mesh.quaternion));
    }

    const heaveSpan = maxY - minY;
    const radialPush = maxX - baseX;
    assert.ok(splashImpulses >= 1, 'expected thrown stone to emit water splash impulse');
    assert.ok(
      stone.mesh.position.y < spot.waterY - 0.15,
      `stone should sink into lake water (stoneY=${stone.mesh.position.y.toFixed(3)}, waterY=${spot.waterY.toFixed(3)})`
    );
    assert.ok(heaveSpan > 0.03, `expected stone wave heave on nearby log > 0.03m, got ${heaveSpan.toFixed(4)}`);
    assert.ok(radialPush > 0.04, `expected outward wave push on nearby log > 0.04m, got ${radialPush.toFixed(4)}`);
    assert.ok(maxTilt > 0.05, `expected wave tilt on nearby log > 0.05 rad, got ${maxTilt.toFixed(4)}`);
  } finally {
    rbWorld.dispose();
  }
});

test('RigidBodyWorld levels vertically dropped floating logs horizontally in water quickly', async () => {
  await initRigidBodyPhysics();
  const bp = getActiveBlueprint();
  let lakeSpot: { x: number; z: number; waterY: number } | undefined;
  for (let i = 0; i < bp.lakes.length && !lakeSpot; i++) {
    const lk = bp.lakes[i];
    const center = getWaterSurfaceAt(lk.x, lk.z, bp);
    if (center.hasWater && center.kind === 'lake' && center.depth >= 0.45) {
      lakeSpot = { x: lk.x, z: lk.z, waterY: center.waterY };
    }
  }
  assert.ok(lakeSpot, 'expected deep lake spot for horizontal leveling test');
  const spot = lakeSpot;

  const logEntry = makeEntry(
    'Vertical Log',
    new THREE.Vector3(spot.x, spot.waterY, spot.z),
    {
      radius: 0.2,
      mass: 0.9,
      onGroundYOffset: 0.12,
      materialType: 'wood',
      resting: false,
    }
  );
  logEntry.mesh.rotation.z = Math.PI * 0.48;

  const rbWorld = new RigidBodyWorld({
    boxColliders: [],
    circleColliders: [],
    boardwalkZones: [],
    shelters: new ShelterGeometry(),
    dynamicObjects: [logEntry],
    updateInteractivePosition: () => {},
    invalidateLightShadows: () => {},
    promoteStreamBoulder: () => null,
    queryNearbyStreamBoulders: () => 0,
  });

  try {
    const playerPos = new THREE.Vector3(spot.x, spot.waterY + 2, spot.z);
    for (let i = 0; i < 24; i++) {
      rbWorld.step({
        dt: 1 / 60,
        elapsed: i / 60,
        carriedEntry: null,
        playerPos,
        windStrength: 0.2,
        waterSwellStrength: 0,
      });
    }
    const localAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(logEntry.mesh.quaternion);
    assert.ok(
      Math.abs(localAxis.y) < 0.16,
      `expected log to level horizontally within 0.4s (axis.y=${localAxis.y.toFixed(3)})`
    );
  } finally {
    rbWorld.dispose();
  }
});
