import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { t } from '../../../i18n/i18n';
import { ROAD_STYLES } from '../../roadStyles';
import { extractGeometryVertices } from '../../rigidBodyWorld/shapeFactory';
import { freezeStaticObject } from '../../staticTransforms';
import { prepNonIndexed } from '../propMaterials';
import {
  SWAMP_WATER_Y,
  distToRoadDetail,
  getSwampFactor,
  getTerrainHeight,
  getWaterSurfaceAt,
} from '../../terrainMath';
import type { WorldBlueprint } from '../../worldBlueprint/types';
import type { InteractiveEntry, PropBuildContext, SpawnPickupOptions } from '../propTypes';
import type { PlacedPropRecord } from './spawnRecords';

export interface WoodProps {
  spawnFirewoodLog: (
    x: number,
    z: number,
    yOverride?: number,
    opts?: SpawnPickupOptions
  ) => InteractiveEntry;
  shatterWoodAt: (x: number, y: number, z: number, yaw: number, pieceCount?: number) => number;
  spawnLyingStump: (x: number, z: number) => void;
  spawnScatteredStumps: (bp: WorldBlueprint) => void;
  readonly breakableStumps: readonly PlacedPropRecord[];
  getBreakableStumps: () => PlacedPropRecord[];
  woodHitProxyGeo: THREE.SphereGeometry;
  woodHitProxyMat: THREE.MeshBasicMaterial;
}

export function createWoodProps(
  ctx: PropBuildContext,
  pickupItems: PlacedPropRecord[]
): WoodProps {
  const logGeo = new THREE.CylinderGeometry(0.11, 0.12, 0.65, 8);
  const logMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.birchBark,
    normalMap: ctx.textures.birchNormal,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.88,
    metalness: 0.0,
  });
  const splitWoodMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.birchBark,
    color: 0xd9c29c,
    roughness: 0.78,
  });
  const deadwoodBarkMat = new THREE.MeshStandardMaterial({
    map: ctx.textures.spruceBark,
    color: 0x76624e,
    roughness: 0.93,
  });
  const stumpMossMat = new THREE.MeshStandardMaterial({
    color: 0x4d6b38,
    roughness: 0.92,
  });
  const splitPieceGeo = new THREE.CylinderGeometry(0.068, 0.082, 0.56, 6);
  const barkCapGeo = new THREE.BoxGeometry(0.52, 0.04, 0.12);
  const chipGeo = new THREE.BoxGeometry(0.11, 0.035, 0.22);
  const woodHitProxyGeo = new THREE.SphereGeometry(0.42, 6, 6);
  const woodHitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  ctx.resources.own(
    logGeo,
    logMat,
    splitWoodMat,
    deadwoodBarkMat,
    stumpMossMat,
    splitPieceGeo,
    barkCapGeo,
    chipGeo,
    woodHitProxyGeo,
    woodHitProxyMat
  );

  const breakableStumps: PlacedPropRecord[] = [];

  function spawnSplitWoodPiece(
    x: number,
    y: number,
    z: number,
    vx = 0,
    vy = 0,
    vz = 0
  ): InteractiveEntry {
    const piece = new THREE.Group();
    const core = new THREE.Mesh(splitPieceGeo, splitWoodMat);
    core.rotation.z = Math.PI / 2;
    core.castShadow = ctx.shadows;
    core.receiveShadow = true;
    const barkCap = new THREE.Mesh(barkCapGeo, deadwoodBarkMat);
    barkCap.position.y = 0.065;
    const hitProxy = new THREE.Mesh(woodHitProxyGeo, woodHitProxyMat);
    hitProxy.position.y = 0.05;
    piece.add(core, barkCap, hitProxy);
    piece.position.set(x, y, z);
    piece.rotation.y = ctx.rand() * Math.PI * 2;
    ctx.resources.add(piece);

    const entry = ctx.registerInteractive(piece, {
      name: t('prop.splitFirewoodName'),
      desc: t('prop.splitFirewoodDesc'),
      getName: () => t('prop.splitFirewoodName'),
      getDesc: () => t('prop.splitFirewoodDesc'),
      pickupItemId: 'firewood',
      pickupLabel: t('prompt.takeWood'),
      getPickupLabel: () => t('prompt.takeWood'),
      carryable: false,
      kickable: true,
      isDynamic: true,
      radius: 0.16,
      mass: 0.75,
      onGroundYOffset: 0.09,
      materialType: 'wood',
      rigidBodySpec: {
        shape: {
          kind: 'convexHull',
          vertices: extractGeometryVertices(splitPieceGeo, 1, 1, 1, 'x'),
          fallbackRadius: 0.12,
        },
        restitution: 0.1,
        friction: 0.88,
        linearDamping: 0.12,
        angularDamping: 0.5,
        groundLinearDamping: 2.6,
        groundAngularDamping: 5.5,
        ccdEnabled: true,
      },
    });
    entry.vel.set(vx, vy, vz);
    entry.angVel.set((ctx.rand() - 0.5) * 6, (ctx.rand() - 0.5) * 6, (ctx.rand() - 0.5) * 6);
    entry.resting = vx === 0 && vy === 0 && vz === 0;
    pickupItems.push({ x, z, entry });
    return entry;
  }

  function shatterWoodAt(
    x: number,
    _y: number,
    z: number,
    yaw: number,
    pieceCount?: number
  ): number {
    const count = pieceCount ?? 3 + (ctx.rand() > 0.45 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const ang = yaw + (i / count) * Math.PI * 2 + (ctx.rand() - 0.5) * 0.5;
      const dist = 0.28 + ctx.rand() * 0.55;
      const px = x + Math.cos(ang) * dist;
      const pz = z + Math.sin(ang) * dist;
      const py = getTerrainHeight(px, pz) + 0.24;
      spawnSplitWoodPiece(
        px,
        py,
        pz,
        Math.cos(ang) * (1.7 + ctx.rand() * 1.3),
        1.7 + ctx.rand() * 1.0,
        Math.sin(ang) * (1.7 + ctx.rand() * 1.3)
      );
    }

    for (let c = 0; c < 4; c++) {
      const chip = new THREE.Mesh(chipGeo, c % 2 === 0 ? splitWoodMat : deadwoodBarkMat);
      const ca = ctx.rand() * Math.PI * 2;
      const cd = 0.15 + ctx.rand() * 0.72;
      const cx = x + Math.cos(ca) * cd;
      const cz = z + Math.sin(ca) * cd;
      chip.position.set(cx, getTerrainHeight(cx, cz) + 0.025, cz);
      chip.rotation.y = ctx.rand() * Math.PI;
      ctx.resources.add(chip);
    }
    return count;
  }

  function spawnLyingStump(x: number, z: number): void {
    const y = getTerrainHeight(x, z);
    if (y <= SWAMP_WATER_Y + 0.14) return;
    const yaw = ctx.rand() * Math.PI * 2;
    const scale = 0.88 + ctx.rand() * 0.34;

    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;

    const trunkLen = 1.65 * scale;
    const trunkR = 0.23 * scale;
    const euler = new THREE.Euler();
    const rotMat = new THREE.Matrix4();
    const applyPart = (
      geo: THREE.BufferGeometry,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0
    ): THREE.BufferGeometry => {
      if (rx || ry || rz) {
        euler.set(rx, ry, rz);
        rotMat.makeRotationFromEuler(euler);
        geo.applyMatrix4(rotMat);
      }
      geo.translate(px, py, pz);
      return prepNonIndexed(geo);
    };

    const barkParts = [
      applyPart(
        new THREE.CylinderGeometry(trunkR * 0.82, trunkR * 1.12, trunkLen, 8),
        0,
        trunkR * 0.82,
        0,
        0,
        0,
        Math.PI / 2
      ),
      applyPart(
        new THREE.ConeGeometry(trunkR * 0.52, 0.62 * scale, 5),
        -trunkLen * 0.52,
        trunkR * 1.1,
        0.22 * scale,
        0.55,
        0,
        1.05
      ),
      applyPart(
        new THREE.ConeGeometry(trunkR * 0.52, 0.62 * scale, 5),
        -trunkLen * 0.52,
        trunkR * 0.75,
        -0.24 * scale,
        -0.6,
        0,
        1.25
      ),
      applyPart(
        new THREE.CylinderGeometry(0.055 * scale, 0.085 * scale, 0.48 * scale, 6),
        0.2 * scale,
        trunkR * 1.45,
        0.12 * scale,
        0.35,
        0,
        -0.55
      ),
    ];
    const barkGeo = mergeGeometries(barkParts)!;
    for (let i = 0; i < barkParts.length; i++) barkParts[i].dispose();
    const trunk = new THREE.Mesh(barkGeo, deadwoodBarkMat);
    trunk.castShadow = ctx.shadows;
    trunk.receiveShadow = true;

    const heartGeo = new THREE.CylinderGeometry(trunkR * 0.74, trunkR * 0.74, 0.04, 8);
    const heartEnd = new THREE.Mesh(heartGeo, splitWoodMat);
    heartEnd.rotation.z = Math.PI / 2;
    heartEnd.position.set(trunkLen * 0.5 + 0.01, trunkR * 0.82, 0);

    const mossGeo = new THREE.BoxGeometry(0.68 * scale, 0.05, 0.24 * scale);
    const moss = new THREE.Mesh(mossGeo, stumpMossMat);
    moss.position.set(-0.12 * scale, trunkR * 1.62, 0);

    g.add(trunk, heartEnd, moss);
    ctx.resources.add(g);
    freezeStaticObject(g);
    ctx.resources.own(barkGeo, heartGeo, mossGeo);

    let kicksRemaining = 2;
    const stumpEntry = ctx.registerInteractive(g, {
      name: t('prop.lyingStumpName'),
      desc: t('prop.lyingStumpDesc'),
      getName: () => t('prop.lyingStumpName'),
      getDesc: () => t('prop.lyingStumpDesc'),
      kickable: true,
      breakable: true,
      radius: 0.65 * scale,
      mass: 4.5,
      onTouch: () => ctx.showToast(t('prop.lyingStumpTouch')),
    });

    stumpEntry.onKick = () => {
      if (stumpEntry.gathered) return;
      kicksRemaining--;
      if (kicksRemaining > 0) {
        g.rotation.z += 0.12;
        g.rotation.y += 0.09;
        g.updateMatrix();
        g.updateMatrixWorld(true);
        if (ctx.handlers?.onStumpKick) {
          ctx.handlers.onStumpKick({ broken: false, material: 'wood', x, y: y + 0.25, z });
        } else {
          ctx.sound.playImpact(1.1);
        }
        ctx.showToast(t('prop.stumpCracked'));
        return;
      }

      stumpEntry.gathered = true;
      ctx.interactiveIndex.delete(stumpEntry);
      g.visible = false;
      if (ctx.handlers?.onStumpKick) {
        ctx.handlers.onStumpKick({ broken: true, material: 'wood', x, y: y + 0.25, z });
      } else {
        ctx.sound.playImpact(1.45);
      }
      const pieceCount = shatterWoodAt(x, y, z, yaw);
      ctx.showToast(t('prop.stumpShattered', { count: pieceCount }));
    };

    breakableStumps.push({ x, z, entry: stumpEntry });
  }

  function spawnFirewoodLog(
    x: number,
    z: number,
    yOverride?: number,
    opts?: SpawnPickupOptions
  ): InteractiveEntry {
    const explicitY = opts?.yOverride ?? yOverride;
    let y: number;
    let spawnInWater = false;
    if (explicitY !== undefined) {
      y = explicitY;
    } else {
      const terrainY = getTerrainHeight(x, z);
      const water = getWaterSurfaceAt(x, z, undefined, terrainY);
      if (water.hasWater && water.depth > 0.04) {
        y = water.waterY + 0.02;
        spawnInWater = true;
      } else {
        y = terrainY + 0.12;
      }
    }
    const logGroup = new THREE.Group();
    logGroup.position.set(x, y, z);
    logGroup.rotation.y = ctx.rand() * Math.PI;
    const mesh = new THREE.Mesh(logGeo, logMat);
    mesh.rotation.z = Math.PI / 2;
    mesh.castShadow = ctx.shadows;
    mesh.receiveShadow = true;
    const hitProxy = new THREE.Mesh(woodHitProxyGeo, woodHitProxyMat);
    hitProxy.position.y = 0.04;
    logGroup.add(mesh, hitProxy);
    ctx.resources.add(logGroup);
    const entry = ctx.registerInteractive(logGroup, {
      name: t('prop.birchFirewoodName'),
      desc: t('prop.birchFirewoodDesc'),
      getName: () => t('prop.birchFirewoodName'),
      getDesc: () => t('prop.birchFirewoodDesc'),
      pickupItemId: 'firewood',
      pickupLabel: t('prompt.takeWood'),
      getPickupLabel: () => t('prompt.takeWood'),
      carryable: false,
      kickable: true,
      isDynamic: true,
      resting: opts?.resting ?? (explicitY === undefined && !spawnInWater),
      radius: 0.2,
      mass: 0.9,
      onGroundYOffset: 0.12,
      materialType: 'wood',
      rigidBodySpec: {
        shape: {
          kind: 'convexHull',
          vertices: extractGeometryVertices(logGeo, 1, 1, 1, 'x'),
          fallbackRadius: 0.16,
        },
        restitution: 0.12,
        friction: 0.85,
        linearDamping: 0.12,
        angularDamping: 0.45,
        groundLinearDamping: 2.2,
        groundAngularDamping: 5.0,
        ccdEnabled: true,
      },
    });
    if (opts && (opts.vx !== undefined || opts.vy !== undefined || opts.vz !== undefined)) {
      entry.vel.set(opts.vx ?? 0, opts.vy ?? 0, opts.vz ?? 0);
      entry.resting = false;
    }
    pickupItems.push({ x, z, entry });
    return entry;
  }

  function spawnScatteredStumps(bp: WorldBlueprint): void {
    for (let i = 0; i < 55; i++) {
      const lx = (ctx.rand() - 0.5) * 920;
      const lz = (ctx.rand() - 0.5) * 920;
      const stumpRoad = distToRoadDetail(lx, lz, bp);
      if (getSwampFactor(lx, lz) < 0.32 && stumpRoad.dist > ROAD_STYLES[stumpRoad.kind].propClearance) {
        spawnLyingStump(lx, lz);
      }
    }
  }

  return {
    spawnFirewoodLog,
    shatterWoodAt,
    spawnLyingStump,
    spawnScatteredStumps,
    breakableStumps,
    getBreakableStumps: () => breakableStumps.filter((s) => !s.entry.gathered),
    woodHitProxyGeo,
    woodHitProxyMat,
  };
}
