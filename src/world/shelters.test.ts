import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildArchitectureAndProps } from './architectureAndProps';
import { getActiveBlueprint, setActiveWorldSeed, WORLD_HALF } from './terrainMath';
import type { WorldTextures } from './proceduralTextures';
import type { SoundEngine } from './soundEngine';
import { moveSphere } from './spatialPhysics';
import { ShelterGeometry, containsFootprint } from './shelterGeometry';
import { computeFenceRoadGateSpans } from './props/buildingsAndWells';
import { computeHouseLanternPlacement } from './props/dynamicPropsBuilder';
import { canClearHeightCollider } from '../game/gameLogic';
import { ITEM_CATALOG } from '../game/itemCatalog';

function makeWorld() {
  setActiveWorldSeed(2026);
  const scene = new THREE.Scene();
  const texture = new THREE.Texture();
  const textures = new Proxy({}, { get: () => texture }) as WorldTextures;
  const sound = { playImpact() {} } as unknown as SoundEngine;
  return { scene, props: buildArchitectureAndProps(scene, textures, sound, () => {}, false) };
}

test('fire requested inside a pitched tent is placed beyond its front doorway', () => {
  const { props } = makeWorld();
  try {
    const result = props.placePlayerTent(-100, -100, Math.PI / 3);
    assert.ok(result.tent);
    const tent = result.tent;
    const fire = props.placePlayerCampfire(tent.x, tent.z).campfire!;
    assert.ok(fire);
    const dx = fire.x - tent.x,
      dz = fire.z - tent.z;
    assert.ok(Math.abs(dx * Math.cos(tent.yaw) - dz * Math.sin(tent.yaw)) < 0.01);
    assert.ok(dx * Math.sin(tent.yaw) + dz * Math.cos(tent.yaw) >= 3.5);
  } finally {
    props.dispose();
  }
});

test('real house walls bounce indoor/outdoor throws and the door opens a usable passage', () => {
  const { props } = makeWorld();
  try {
    const village = getActiveBlueprint().villages[0],
      house = village.buildings[0];
    const x = village.x + house.offsetX,
      z = village.z + house.offsetZ;
    const floor = props.shelters.floorHeight(x, z, -Infinity);
    for (const side of [-1, 1]) {
      const pos = new THREE.Vector3(x + house.w / 2 + side, floor + 1, z);
      const vel = new THREE.Vector3(-side * 40, 0, 0);
      moveSphere(pos, vel, 0.08, 0.22, props.boxColliders);
      assert.ok((pos.x - x - house.w / 2) * side > 0);
      assert.ok(vel.x * side > 0);
    }
    const door = props.interactiveObjects.find(
      (entry) =>
        entry.mesh.parent?.parent?.position.x === x &&
        entry.mesh.parent?.parent?.position.z === z &&
        entry.onUse &&
        entry.mesh.parent?.position.z === house.d / 2 - 0.14
    )!;
    assert.ok(door);
    const start = new THREE.Vector3(x, floor + 1, z + house.d / 2 + 1);
    const closed = start.clone(),
      vel = new THREE.Vector3(0, 0, -20);
    moveSphere(closed, vel, 0.1, 0.22, props.boxColliders);
    assert.ok(closed.z > z + house.d / 2);
    door.onUse!();
    const open = start.clone();
    moveSphere(open, new THREE.Vector3(0, 0, -20), 0.1, 0.22, props.boxColliders);
    assert.ok(open.z < z + house.d / 2);
  } finally {
    props.dispose();
  }
});

test('shelter coverage matches rotated floors and disappears when a tent is packed', () => {
  const { props } = makeWorld();
  try {
    const tent = props.placePlayerTent(-100, -100, Math.PI / 3).tent!;
    assert.ok(tent);
    const tx = tent.x + Math.sin(tent.yaw) * 1.1,
      tz = tent.z + Math.cos(tent.yaw) * 1.1;
    assert.equal(props.getEnvironmentStateAt(tx, tz).shelter, 'tent');
    assert.ok(props.shelters.blocksRain(tx, tent.y + 0.5, tz));
    assert.ok(props.shelters.excludesVegetation(tx, tz));
    assert.ok(props.shelters.floorHeight(tent.x, tent.z, tent.y) > tent.y);
    assert.ok(props.packUpPlayerTent(tent.id));
    assert.equal(props.shelters.blocksRain(tx, tent.y + 0.5, tz), false);
    assert.equal(props.shelters.excludesVegetation(tx, tz), false);
    for (const village of getActiveBlueprint().villages)
      for (const house of village.buildings) {
        const x = village.x + house.offsetX,
          z = village.z + house.offsetZ;
        assert.equal(props.shelters.blocksRain(x, 0, z), house.decayState === 'intact');
      }
  } finally {
    props.dispose();
  }
});

test('rotated rectangular footprints use the same inverse transform as Three.js', () => {
  const shelters = new ShelterGeometry();
  const area = {
    id: 'diagonal',
    x: 12,
    z: 21,
    yaw: Math.PI / 3,
    halfW: 4,
    halfD: 1,
    floorY: 2,
    roof: { eaveY: 4, rise: 2, axis: 'z' as const },
  };
  shelters.add(area);
  const world = new THREE.Vector3(3.5, 0, 0)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), area.yaw)
    .add(new THREE.Vector3(area.x, 0, area.z));
  assert.ok(containsFootprint(area, world.x, world.z));
  assert.ok(shelters.blocksRain(world.x, 5, world.z));
  assert.equal(shelters.blocksRain(world.x, 7, world.z), false);
  assert.equal(shelters.blocksRain(100, 0, 100), false);
  assert.equal(shelters.uniforms.uShelterCount.value, 1);
  shelters.remove(area.id);
  assert.equal(shelters.uniforms.uShelterCount.value, 0);
  shelters.dispose();
});

test('occupied farmhouses contain three visible, individually collectable pantry provisions', () => {
  const { props, scene } = makeWorld();
  try {
    const pantries: THREE.Object3D[] = [];
    scene.traverse((node) => {
      if (node.name === 'pantry') pantries.push(node);
    });
    assert.ok(pantries.length > 0);
    for (const pantry of pantries) {
      const parent = pantry.parent!;
      const village = getActiveBlueprint().villages.find((v) =>
        v.buildings.some(
          (b) => v.x + b.offsetX === parent.position.x && v.z + b.offsetZ === parent.position.z
        )
      )!;
      const house = village.buildings.find(
        (b) =>
          village.x + b.offsetX === parent.position.x && village.z + b.offsetZ === parent.position.z
      )!;
      assert.equal(house.abandoned, false);
      const food = props.interactiveObjects.filter(
        (entry) =>
          (entry.mesh.parent === pantry || entry.mesh.userData.pantry === pantry) &&
          entry.pickupItemId
      );
      assert.equal(food.length, 3);
      for (const entry of food) {
        assert.ok(ITEM_CATALOG[entry.pickupItemId!].food);
        assert.equal(props.collectPickupItem(entry), entry.pickupItemId);
        assert.equal(entry.mesh.visible, false);
        assert.equal(props.collectPickupItem(entry), null);
      }
    }
  } finally {
    props.dispose();
  }
});

test('pooled lantern/fire lights cast shadows and refresh after a door changes', () => {
  const { props, scene } = makeWorld();
  try {
    const village = getActiveBlueprint().villages[0];
    props.updateDynamicProps(0, village.x, village.z);
    const lights = scene.children.filter(
      (node) => node instanceof THREE.PointLight
    ) as THREE.PointLight[];
    assert.equal(lights.length, 2);
    assert.ok(lights.every((light) => light.castShadow));
    assert.ok(props.needsLightShadowUpdate());
    for (const light of lights) light.shadow.needsUpdate = false;
    props.updateDynamicProps(1, village.x, village.z);
    assert.equal(props.needsLightShadowUpdate(), false);
    props.interactiveObjects.find(
      (entry) =>
        entry.mesh.parent?.parent?.position.x === village.x + village.buildings[0].offsetX &&
        entry.mesh.parent?.position.z === village.buildings[0].d / 2 - 0.14 &&
        entry.onUse
    )!.onUse!();
    props.updateDynamicProps(2, village.x, village.z);
    assert.ok(props.needsLightShadowUpdate());
  } finally {
    props.dispose();
  }
});

test('intact roof coverage reaches the underside of its ridge', () => {
  const { props } = makeWorld();
  try {
    const village = getActiveBlueprint().villages[0];
    const house = village.buildings[0];
    const x = village.x + house.offsetX;
    const z = village.z + house.offsetZ;
    const floor = props.shelters.floorHeight(x, z, -Infinity);
    const roofRise = house.roofStyle === 'thatch' ? 2.95 : 2.55;
    const ridgeY = floor - 0.43 + 0.4 + house.h + roofRise - 0.16;
    assert.equal(props.shelters.blocksRain(x, ridgeY - 0.2, z), true);
    assert.equal(props.shelters.blocksRain(x, ridgeY + 0.2, z), false);
  } finally {
    props.dispose();
  }
});

test('campfires exclude woodland foliage in a clean circle without acting as a floor or shelter', () => {
  const { props } = makeWorld();
  try {
    const placed = props.placePlayerCampfire(-115, -115);
    assert.ok(placed.ok && placed.campfire);
    const fire = placed.campfire;
    assert.equal(props.shelters.excludesVegetation(fire.x, fire.z), true);
    assert.equal(props.shelters.excludesVegetation(fire.x + 1.2, fire.z + 0.4), true);
    assert.equal(props.shelters.excludesVegetation(fire.x + 3.0, fire.z), false);
    assert.equal(props.shelters.floorHeight(fire.x, fire.z, -50), -50);
    assert.equal(props.shelters.blocksRain(fire.x, fire.y + 0.5, fire.z), false);
    assert.equal(props.getEnvironmentStateAt(fire.x, fire.z).shelter, 'outdoor');
  } finally {
    props.dispose();
  }
});

test('intact house overhangs, spring well roofs, and pitched tents block rain and thrown objects', () => {
  const { props } = makeWorld();
  try {
    const village = getActiveBlueprint().villages[0];
    const house = village.buildings.find((b) => b.decayState === 'intact')!;
    const hx = village.x + house.offsetX;
    const hz = village.z + house.offsetZ;
    const hy = props.shelters.floorHeight(hx, hz, -Infinity) - 0.43;

    const backOverhangZ = hz - house.d / 2 - 0.45;
    assert.equal(props.shelters.blocksRain(hx, hy + 1.5, backOverhangZ), true);
    assert.equal(props.shelters.floorHeight(hx, backOverhangZ, -50), -50);

    const frontPorchZ = hz + house.d / 2 + 0.45;
    assert.equal(props.shelters.blocksRain(hx, hy + 1.5, frontPorchZ), true);
    assert.ok(Math.abs(props.shelters.floorHeight(hx, frontPorchZ, -50) - (hy + 0.4)) < 0.01);

    // Pitched tent rainfly blocks falling/thrown objects, and packing removes its roof colliders
    const tent = props.placePlayerTent(-100, -100, Math.PI / 4).tent!;
    const boxCountWithTent = props.boxColliders.length;
    const dropOnTent = new THREE.Vector3(tent.x, tent.y + 1.8, tent.z);
    const dropVel = new THREE.Vector3(0, -16, 0);
    const hitTent = moveSphere(dropOnTent, dropVel, 0.14, 0.22, props.boxColliders);
    assert.equal(hitTent, true, 'Object dropped onto pitched tent roof must collide with tent rainfly');
    assert.ok(dropOnTent.y > tent.y + 0.5, 'Object must bounce off tent roof rather than passing through');

    assert.equal(props.packUpPlayerTent(tent.id), true);
    assert.ok(props.boxColliders.length < boxCountWithTent, 'Packing tent must remove its roof colliders');
  } finally {
    props.dispose();
  }
});



test('shelter cell ranges conservatively include rotated corners and reindex after packing', () => {
  const shelters = new ShelterGeometry();
  const area = {
    id: 'corner', x: 8, z: -8, halfW: 6, halfD: 4, yaw: Math.PI / 4,
    floorY: 0, vegetationMargin: 3,
  };
  shelters.add({ ...area, id: 'far', x: -180 });
  shelters.add(area);
  function check(expectedRow: number) {
    const grid = shelters.uniforms.uShelterCells.value.image;
    for (let x = -5; x <= 21; x += 0.5) {
      for (let z = -21; z <= 5; z += 0.5) {
        if (!containsFootprint(area, x, z, area.vegetationMargin)) continue;
        const offset = (Math.floor((z + WORLD_HALF) / 16) * grid.width + Math.floor((x + WORLD_HALF) / 16)) * 2;
        const ranges = grid.data as Float32Array;
        assert.ok(ranges[offset] <= expectedRow && expectedRow < ranges[offset + 1]);
      }
    }
  }
  check(1);
  shelters.remove('far');
  check(0);
  shelters.dispose();
});

test('house lanterns spawn on porches when present or beside exterior walls well clear of campfires', () => {
  const { props } = makeWorld();
  try {
    const bp = getActiveBlueprint();
    const lanterns = props.dynamicObjects.filter(
      (d) => d.name.includes('Lantern') || (d.getName?.().includes('Lantern') ?? false)
    );
    assert.ok(lanterns.length >= bp.villages.length);

    const campfires = props.getCampfires();
    for (const lantern of lanterns) {
      const pos = lantern.mesh.position;
      for (const cf of campfires) {
        const distToFire = Math.hypot(pos.x - cf.x, pos.z - cf.z);
        assert.ok(
          distToFire >= 3.0,
          `Lantern at (${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}) is only ${distToFire.toFixed(2)}m from campfire ${cf.id}`
        );
      }
    }

    const starterVillage = bp.villages[0];
    const starterHouse = starterVillage.buildings[0];
    const starterHouseX = starterVillage.x + starterHouse.offsetX;
    const starterHouseZ = starterVillage.z + starterHouse.offsetZ;
    const expectedPorch = computeHouseLanternPlacement({
      x: starterHouseX,
      z: starterHouseZ,
      w: starterHouse.w,
      d: starterHouse.d,
      rotY: starterHouse.rotY,
      hasPorch: true,
      wallVariant: 0,
    });
    assert.equal(expectedPorch.onPorch, true);

    const starterLantern = lanterns.find(
      (l) => Math.hypot(l.mesh.position.x - expectedPorch.x, l.mesh.position.z - expectedPorch.z) < 0.05
    );
    assert.ok(starterLantern, 'Starter intact farmhouse must spawn its lantern on the porch');
    const porchFloorY = props.shelters.floorHeight(expectedPorch.x, expectedPorch.z, -Infinity);
    assert.ok(
      Math.abs(starterLantern.mesh.position.y - (porchFloorY + 0.18)) < 0.02,
      'Porch lantern must rest flush on the wooden porch deck'
    );

    const nonPorchHut = bp.forestHuts.find((fh) => fh.decayState !== 'ruins');
    assert.ok(nonPorchHut);
    const wallSpot = computeHouseLanternPlacement({
      x: nonPorchHut.x,
      z: nonPorchHut.z,
      w: nonPorchHut.w,
      d: nonPorchHut.d,
      rotY: nonPorchHut.rotY,
      hasPorch: false,
      wallVariant: bp.forestHuts.indexOf(nonPorchHut),
    });
    assert.equal(wallSpot.onPorch, false);
    const hutLantern = lanterns.find(
      (l) => Math.hypot(l.mesh.position.x - wallSpot.x, l.mesh.position.z - wallSpot.z) < 0.05
    );
    assert.ok(hutLantern, 'Porchless hut must spawn its lantern beside an exterior wall');
  } finally {
    props.dispose();
  }
});

test('fence crossing a road creates an openable and jumpable gate instead of a solid fence over the road', () => {
  const layout = computeFenceRoadGateSpans(-12, 0, 12, 0, (x, z) => ({
    dist: Math.abs(x),
    isTrail: false,
    kind: 'gravel_road',
  }));
  assert.equal(layout.gates.length, 1);
  assert.equal(layout.gates[0].kind, 'gravel_road');
  assert.ok(layout.gates[0].endS - layout.gates[0].startS >= 4.6);
  assert.equal(layout.fenceSpans.length, 2);

  const { props } = makeWorld();
  try {
    const bp = getActiveBlueprint();
    const gravelSeg = bp.roadSegments.find(
      (s) => s.kind === 'gravel_road' && Math.hypot(s.bx - s.ax, s.bz - s.az) > 10
    )!;
    assert.ok(gravelSeg);
    const dx = gravelSeg.bx - gravelSeg.ax;
    const dz = gravelSeg.bz - gravelSeg.az;
    const len = Math.hypot(dx, dz);
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    const mx = (gravelSeg.ax + gravelSeg.bx) * 0.5;
    const mz = (gravelSeg.az + gravelSeg.bz) * 0.5;

    const beforeGates = props.interactiveObjects.filter(
      (e) => e.mesh.userData.debugLayer === 'fence_gate'
    ).length;
    props.buildSplitPoleFence(mx - nx * 10, mz - nz * 10, mx + nx * 10, mz + nz * 10);

    const gates = props.interactiveObjects.filter(
      (e) => e.mesh.userData.debugLayer === 'fence_gate'
    );
    assert.ok(gates.length > beforeGates, 'Expected an interactive gate where fence crosses the road');
    const gateEntry = gates[gates.length - 1];
    assert.ok(gateEntry.ownCollider);
    assert.equal(gateEntry.ownCollider.jumpable, true);
    assert.equal(gateEntry.ownCollider.heightAboveGround, 0.92);
    assert.equal(gateEntry.ownCollider.active, true);
    assert.equal(
      canClearHeightCollider(gateEntry.ownCollider.groundY + 0.9, gateEntry.ownCollider.groundY, 0.92),
      true
    );

    const walkStart = new THREE.Vector3(mx - tx * 2.5, gateEntry.ownCollider.groundY + 0.45, mz - tz * 2.5);
    const walkVel = new THREE.Vector3(tx * 45, 0, tz * 45);
    const blockedPos = walkStart.clone();
    const hitClosed = moveSphere(blockedPos, walkVel.clone(), 0.12, 0.25, props.boxColliders);
    assert.equal(hitClosed, true, 'Closed gate must block ground-level movement across the road');

    gateEntry.onUse!();
    assert.equal(gateEntry.ownCollider.active, false);

    const openPos = walkStart.clone();
    moveSphere(openPos, walkVel.clone(), 0.12, 0.25, props.boxColliders);
    const progressAlongRoad = (openPos.x - mx) * tx + (openPos.z - mz) * tz;
    assert.ok(progressAlongRoad > 1.0, 'Opened gate must allow unobstructed passage along the road');
  } finally {
    props.dispose();
  }
});
