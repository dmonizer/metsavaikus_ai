import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { t } from '../../../i18n/i18n';
import { createCampfireFireVisual } from '../../campfireFire';
import { clamp, getActiveBlueprint, getTerrainHeight } from '../../terrainMath';
import { PropSharedAssets, prepNonIndexed } from '../propMaterials';
import {
  CampfireEntry,
  CampfireInfo,
  InteractiveEntry,
  PropBuildContext,
  StructureAcousticsInfo,
  WorldEnvironmentAtPoint,
} from '../propTypes';
import { selectStructureAcousticsAt, selectWorldEnvironmentAt } from './environmentQueries';
import {
  findCampfireEmberHit,
  stepFirewoodHeatState,
} from './campfireHeatIgnition';

export interface CampfiresSystem {
  campfires: CampfireEntry[];
  primaryCampfirePos: { x: number; y: number; z: number };
  buildCampfirePit: (
    id: string,
    label: string,
    fx: number,
    fz: number,
    initiallyLit: boolean
  ) => CampfireEntry;
  setCampfireLit: (id: string, lit: boolean) => boolean;
  getCampfireInfo: (id: string) => CampfireInfo | null;
  getCampfires: () => CampfireInfo[];
  throwFirewoodAtCampfire: (
    campfireId: string,
    startX: number,
    startY: number,
    startZ: number,
    spawnFirewoodLog: (x: number, z: number, yOverride?: number) => InteractiveEntry
  ) => { ok: boolean; campfire?: CampfireInfo };
  feedCampfireWithLog: (campfireId: string) => { ok: boolean; lit: boolean; campfire?: CampfireInfo };
  feedDynamicFirewoodIntoCampfires: (
    dt?: number,
    carriedEntry?: InteractiveEntry | null
  ) => Array<{
    campfire: CampfireInfo;
    lit: boolean;
    x: number;
    y: number;
    z: number;
  }>;
  notifyCampfireImpact: (x: number, y: number, z: number, intensity: number) => void;
  spawnCampfireAt: (x: number, z: number, lit?: boolean) => CampfireInfo;
  getEnvironmentStateAt: (x: number, z: number) => WorldEnvironmentAtPoint;
  getStructureAcousticsAt: (x: number, z: number) => StructureAcousticsInfo;
}

export function createCampfiresSystem(
  ctx: PropBuildContext,
  assets: PropSharedAssets
): CampfiresSystem {
  const bp = getActiveBlueprint();
  const campfires: CampfireEntry[] = [];
  const firewoodHeat = new WeakMap<InteractiveEntry, number>();
  const lastSparkBurstAt = new WeakMap<CampfireEntry, number>();
  let emberClockSec = 0;
  const campfireHitProxyGeo = new THREE.CylinderGeometry(0.86, 0.92, 0.95, 10);
  const campfireHitProxyMat = new THREE.MeshBasicMaterial({ visible: false });
  ctx.resources.own(campfireHitProxyGeo, campfireHitProxyMat);

  function buildCampfirePit(
    id: string,
    label: string,
    fx: number,
    fz: number,
    initiallyLit: boolean
  ): CampfireEntry {
    const fy = getTerrainHeight(fx, fz);
    const pit = new THREE.Group();
    pit.position.set(fx, fy, fz);
    pit.userData.debugLayer = 'campfire';
    pit.userData.debugName = `Campfire (${label})`;
    pit.userData.debugMeta = { id, initiallyLit };
    const stoneParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const sg = new THREE.DodecahedronGeometry(0.22, 0);
      sg.translate(Math.cos(a) * 0.72, 0.12, Math.sin(a) * 0.72);
      stoneParts.push(prepNonIndexed(sg));
    }
    const ringGeo = mergeGeometries(stoneParts)!;
    const ringMesh = new THREE.Mesh(ringGeo, assets.stonePlinthMat);
    ringMesh.castShadow = ctx.shadows;
    pit.add(ringMesh);
    ctx.resources.own(ringGeo);

    const ashBedGeo = new THREE.CircleGeometry(0.95, 16);
    ashBedGeo.rotateX(-Math.PI / 2);
    const ashBedMat = new THREE.MeshStandardMaterial({
      color: 0x26211c,
      roughness: 0.98,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const ashBed = new THREE.Mesh(ashBedGeo, ashBedMat);
    ashBed.position.y = 0.03;
    ashBed.receiveShadow = true;
    pit.add(ashBed);
    ctx.resources.own(ashBedGeo, ashBedMat);

    const hitProxy = new THREE.Mesh(campfireHitProxyGeo, campfireHitProxyMat);
    hitProxy.position.y = 0.48;
    pit.add(hitProxy);

    const fireSeed =
      (Math.round(fx * 37) * 73856093) ^ (Math.round(fz * 91) * 19349663) ^ campfires.length;
    const fire = createCampfireFireVisual(fireSeed, initiallyLit);
    pit.add(fire.group);
    ctx.resources.ownComposite(fire.group, fire);
    ctx.resources.add(pit);

    ctx.shelters.add({
      id: `clearing_${id}`,
      x: fx,
      z: fz,
      yaw: 0,
      halfW: 1.75,
      halfD: 1.75,
      floorY: fy,
      temporary: !id.startsWith('fire_v'),
      clearingOnly: true,
      shape: 'circle',
      vegetationMargin: 0.0,
    });

    const entry: CampfireEntry = {
      id,
      label,
      x: fx,
      y: fy,
      z: fz,
      lit: initiallyLit,
      fire,
      pitGroup: pit,
    };
    campfires.push(entry);

    ctx.virtualPointLights.push({
      anchor: pit,
      yOffset: 0.8,
      colorHex: 0xff7d2b,
      baseIntensity: 2.8,
      distance: 22,
      decay: 1.6,
      flicker: true,
      isLit: () => entry.lit,
    });

    const getCampfireLabel = () =>
      entry.label === 'Wilderness' ? t('prop.campfireWilderness') : entry.label;
    const toCampfireInfo = (): CampfireInfo => ({
      id: entry.id,
      label: entry.label,
      x: entry.x,
      y: entry.y,
      z: entry.z,
      lit: entry.lit,
    });
    ctx.registerInteractive(pit, {
      name: t('prop.campfireName', { label: getCampfireLabel() }),
      desc: t('prop.campfireDesc'),
      getName: () => t('prop.campfireName', { label: getCampfireLabel() }),
      getDesc: () => t('prop.campfireDesc'),
      getPickupLabel: () => t(entry.lit ? 'hearth.bankFire' : 'hearth.igniteFire'),
      getSecondaryActionLabel: () => {
        if (ctx.handlers?.onOpenCampfire) {
          return entry.lit ? t('hearth.cookAction') : undefined;
        }
        return ctx.handlers?.hasFirewoodInPack?.() ? t('prop.campfireThrowLogAction') : undefined;
      },
      onUse: () => {
        if (ctx.handlers?.onToggleCampfire) {
          ctx.handlers.onToggleCampfire(toCampfireInfo());
        } else {
          entry.lit = !entry.lit;
          entry.fire.setLit(entry.lit);
          ctx.sound.playImpact(0.5);
          ctx.showToast(entry.lit ? t('prop.campfireStoke') : t('prop.campfireBank'));
        }
      },
      onSecondaryAction: () => {
        if (ctx.handlers?.onOpenCampfire) {
          if (entry.lit) ctx.handlers.onOpenCampfire(toCampfireInfo());
        } else {
          ctx.handlers?.onThrowFirewoodAtCampfire?.(toCampfireInfo());
        }
      },
      onTouch: () =>
        ctx.showToast(entry.lit ? t('prop.campfireTouchLit') : t('prop.campfireTouchCold')),
    });

    return entry;
  }

  const primaryFire = buildCampfirePit(
    'fire_v0',
    bp.villages[0].name,
    bp.villages[0].x + 1.5,
    bp.villages[0].z + 10.5,
    true
  );
  for (let vi = 1; vi < bp.villages.length; vi++) {
    const v = bp.villages[vi];
    buildCampfirePit(`fire_v${vi}`, v.name, v.x + 2.0, v.z + 10.2, false);
  }

  return {
    campfires,
    primaryCampfirePos: { x: primaryFire.x, y: primaryFire.y, z: primaryFire.z },
    buildCampfirePit,
    setCampfireLit: (id, lit) => {
      const cf = campfires.find((c) => c.id === id);
      if (!cf) return false;
      cf.lit = lit;
      cf.fire.setLit(lit);
      return true;
    },
    getCampfireInfo: (id) => {
      const cf = campfires.find((c) => c.id === id);
      if (!cf) return null;
      return { id: cf.id, label: cf.label, x: cf.x, y: cf.y, z: cf.z, lit: cf.lit };
    },
    getCampfires: () =>
      campfires.map((c) => ({
        id: c.id,
        label: c.label,
        x: c.x,
        y: c.y,
        z: c.z,
        lit: c.lit,
      })),
    throwFirewoodAtCampfire: (campfireId, startX, startY, startZ, spawnFirewoodLog) => {
      const cf = campfires.find((c) => c.id === campfireId);
      if (!cf) return { ok: false };
      const info: CampfireInfo = {
        id: cf.id,
        label: cf.label,
        x: cf.x,
        y: cf.y,
        z: cf.z,
        lit: cf.lit,
      };

      const entry = spawnFirewoodLog(startX, startZ, startY);
      const tx = cf.x + (ctx.rand() - 0.5) * 0.28;
      const ty = cf.y + 0.34;
      const tz = cf.z + (ctx.rand() - 0.5) * 0.28;
      const dx = (tx - startX) * 1.05;
      const dz = (tz - startZ) * 1.05;
      const horizDist = Math.hypot(dx, dz);
      const flightTime = clamp(horizDist / 8.6, 0.3, 0.62);
      const gravity = 15.0;

      entry.resting = false;
      entry.vel.set(
        dx / flightTime,
        (ty - startY + 0.5 * gravity * flightTime * flightTime) / flightTime,
        dz / flightTime
      );
      entry.angVel.set((ctx.rand() - 0.5) * 9, (ctx.rand() - 0.5) * 7, (ctx.rand() - 0.5) * 9);
      return { ok: true, campfire: info };
    },
    feedCampfireWithLog: (campfireId) => {
      const cf = campfires.find((c) => c.id === campfireId);
      if (!cf) return { ok: false, lit: false };
      const info: CampfireInfo = {
        id: cf.id,
        label: cf.label,
        x: cf.x,
        y: cf.y,
        z: cf.z,
        lit: cf.lit,
      };
      const localX = (ctx.rand() - 0.5) * 0.34;
      const localZ = (ctx.rand() - 0.5) * 0.34;
      cf.fire.addFuelLog(localX, 0.16, localZ, ctx.rand() * Math.PI);
      if (cf.lit) {
        ctx.sound.playFireSparkBurst();
      } else if (!ctx.handlers?.onCampfireLogImpact || !ctx.sound.getSoundscapeEngine?.()) {
        ctx.sound.playPhysicalImpactFallback?.(0.55) ?? ctx.sound.playImpact(0.55);
      }
      ctx.handlers?.onCampfireLogImpact?.(info, cf.lit, cf.x + localX, cf.y + 0.18, cf.z + localZ);
      return { ok: true, lit: cf.lit, campfire: info };
    },
    feedDynamicFirewoodIntoCampfires: (dt = 1 / 60, carriedEntry = null) => {
      emberClockSec += Math.max(0, dt);
      const hits: Array<{
        campfire: CampfireInfo;
        lit: boolean;
        x: number;
        y: number;
        z: number;
      }> = [];
      if (campfires.length === 0) return hits;

      for (let i = 0; i < ctx.dynamicObjects.length; i++) {
        const obj = ctx.dynamicObjects[i];
        if (
          obj.gathered ||
          !obj.mesh.visible ||
          obj === carriedEntry ||
          obj.pickupItemId !== 'firewood'
        ) {
          continue;
        }
        const px = obj.mesh.position.x;
        const py = obj.mesh.position.y;
        const pz = obj.mesh.position.z;
        const speedSq = obj.vel.lengthSq();
        const cf = stepFirewoodHeatState(
          firewoodHeat,
          obj,
          px,
          py,
          pz,
          speedSq,
          obj.resting,
          campfires,
          dt
        );
        if (!cf) continue;

        obj.gathered = true;
        obj.resting = true;
        obj.mesh.visible = false;
        ctx.interactiveIndex.delete(obj);
        ctx.markLightShadowsDirty();

        cf.fire.addFuelLog(
          px - cf.x,
          Math.max(0.08, py - cf.y),
          pz - cf.z,
          obj.mesh.rotation.y,
          obj.mesh.quaternion
        );
        const cfInfo: CampfireInfo = {
          id: cf.id,
          label: cf.label,
          x: cf.x,
          y: cf.y,
          z: cf.z,
          lit: cf.lit,
        };
        if (cf.lit) {
          ctx.sound.playFireSparkBurst();
        } else if (!ctx.handlers?.onCampfireLogImpact || !ctx.sound.getSoundscapeEngine?.()) {
          ctx.sound.playPhysicalImpactFallback?.(0.55) ?? ctx.sound.playImpact(0.55);
        }
        ctx.handlers?.onCampfireLogImpact?.(cfInfo, cf.lit, px, py, pz);
        hits.push({ campfire: cfInfo, lit: cf.lit, x: px, y: py, z: pz });
      }
      return hits;
    },
    notifyCampfireImpact: (x, y, z, intensity) => {
      const cf = findCampfireEmberHit(campfires, x, y, z);
      if (!cf) return;
      const prevAt = lastSparkBurstAt.get(cf) ?? -Infinity;
      if (emberClockSec - prevAt < 0.12) return;
      lastSparkBurstAt.set(cf, emberClockSec);
      cf.fire.triggerSparkBurst(
        x - cf.x,
        Math.max(0.08, y - cf.y),
        z - cf.z,
        clamp(intensity * 1.15, 0.35, 1.4)
      );
      ctx.sound.playFireSparkBurst();
    },
    spawnCampfireAt: (x, z, lit = true) => {
      const id = `fire_debug_${campfires.length + 1}`;
      const created = buildCampfirePit(id, 'Debug', x, z, lit);
      ctx.markLightShadowsDirty();
      return {
        id: created.id,
        label: created.label,
        x: created.x,
        y: created.y,
        z: created.z,
        lit: created.lit,
      };
    },
    getEnvironmentStateAt: (px, pz) => selectWorldEnvironmentAt(ctx, campfires, px, pz),
    getStructureAcousticsAt: (px, pz) => selectStructureAcousticsAt(ctx, px, pz),
  };
}
