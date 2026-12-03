import * as THREE from 'three';
import { sphereIntersectsFrustum } from '../forestFrustumCuller';
import type { FreshwaterSystem } from '../freshwaterMeshes';
import type { HorizonFadeUniforms } from '../horizonClip';
import { syncHorizonFadeUniforms } from '../horizonClip';
import type { CampfiresSystem } from '../props/campfiresAndTents';
import type { MushroomSystem } from '../props/mushroomBuilder';
import type {
  InteractiveEntry,
  StructureNode,
  VirtualPointLight,
  WorldInteractionHandlers,
  WorldPropsContext,
} from '../props/propTypes';
import { freezeStaticObject, unfreezeObject } from '../staticTransforms';
import type { SoundEngine } from '../soundEngine';
import { clamp, SWAMP_WATER_Y } from '../terrainMath';
import type { ReflectiveWaterController } from '../waterSurface';
import type { SkyFrameState, WeatherId } from '../weatherAndSky';
import type { WorldResources } from '../worldResources';

export type PooledPointLights = [THREE.PointLight, THREE.PointLight];

export interface LightShadowState {
  dirty: boolean;
}

export interface DynamicPropsUpdaterDeps {
  campfires: CampfiresSystem;
  sound: SoundEngine;
  handlers?: WorldInteractionHandlers;
  virtualPointLights: VirtualPointLight[];
  pooledPointLights: PooledPointLights;
  horizonUniforms: HorizonFadeUniforms;
  bogWater: ReflectiveWaterController;
  swampWater: THREE.Mesh;
  mistInst: THREE.InstancedMesh;
  bogWaterX: number;
  bogWaterZ: number;
  waterRadius: number;
  freshwater: FreshwaterSystem;
  activeWindowMaterial: THREE.MeshStandardMaterial;
  mushrooms: MushroomSystem;
  structureNodes: StructureNode[];
  dynamicObjects: InteractiveEntry[];
  breakableStumps: readonly { x: number; z: number; entry: InteractiveEntry }[];
  lightShadowState: LightShadowState;
}

export function createPooledPointLights(
  resources: WorldResources,
  isSoftwareGl: boolean
): PooledPointLights {
  const pooledPointLights: PooledPointLights = [
    new THREE.PointLight(0xff8c36, 0, 22, 1.6),
    new THREE.PointLight(0xffaa44, 0, 16, 1.5),
  ];
  for (const light of pooledPointLights) {
    light.castShadow = true;
    light.shadow.mapSize.set(isSoftwareGl ? 256 : 512, isSoftwareGl ? 256 : 512);
    light.shadow.camera.near = 0.05;
    light.shadow.bias = -0.0001;
    light.shadow.normalBias = 0.015;
    light.shadow.autoUpdate = false;
  }
  pooledPointLights[0].visible = true;
  pooledPointLights[1].visible = true;
  resources.add(pooledPointLights[0], pooledPointLights[1]);
  resources.own(...pooledPointLights);
  return pooledPointLights;
}

export function createDynamicPropsUpdater(
  deps: DynamicPropsUpdaterDeps
): WorldPropsContext['updateDynamicProps'] {
  const {
    campfires,
    sound,
    handlers,
    virtualPointLights,
    pooledPointLights,
    horizonUniforms,
    bogWater,
    swampWater,
    mistInst,
    bogWaterX,
    bogWaterZ,
    waterRadius,
    freshwater,
    activeWindowMaterial,
    mushrooms,
    structureNodes,
    dynamicObjects,
    breakableStumps,
    lightShadowState,
  } = deps;
  let prevPropsElapsed: number | null = null;

  return (
    elapsed: number,
    camX: number,
    camZ: number,
    skyState?: SkyFrameState,
    frustumPlanes?: Float32Array,
    maxRenderDist = 225,
    weather?: string,
    mushroomDist = 38
  ) => {
    const propsDt = prevPropsElapsed !== null ? clamp(elapsed - prevPropsElapsed, 0, 0.1) : 1 / 60;
    prevPropsElapsed = elapsed;

    let chosenBoost = 0;
    for (let i = 0; i < campfires.campfires.length; i++) {
      const cf = campfires.campfires[i];
      if (cf.lit) {
        const cfDx = cf.x - camX;
        const cfDz = cf.z - camZ;
        if (cfDx * cfDx + cfDz * cfDz <= (maxRenderDist + 20) * (maxRenderDist + 20)) {
          cf.fire.update(elapsed, propsDt, () => {
            sound.playFireLogCatch();
            handlers?.onCampfireLogCaughtFire?.({
              id: cf.id,
              label: cf.label,
              x: cf.x,
              y: cf.y,
              z: cf.z,
              lit: cf.lit,
            });
          });
        }
      }
    }

    let best0 = -1;
    let best0Sq = 38 * 38;
    let best1 = -1;
    let best1Sq = 38 * 38;
    for (let i = 0; i < virtualPointLights.length; i++) {
      const src = virtualPointLights[i];
      if (!src.isLit()) continue;
      const dx = src.anchor.position.x - camX;
      const dz = src.anchor.position.z - camZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < best0Sq) {
        best1 = best0;
        best1Sq = best0Sq;
        best0 = i;
        best0Sq = dSq;
      } else if (dSq < best1Sq) {
        best1 = i;
        best1Sq = dSq;
      }
    }
    const chosen0 = best0 >= 0 ? virtualPointLights[best0] : null;
    const chosen1 = best1 >= 0 ? virtualPointLights[best1] : null;
    const flickerDelta =
      Math.sin(elapsed * 13.7) * 0.24 +
      Math.sin(elapsed * 23.3 + 1.1) * 0.16 +
      Math.sin(elapsed * 5.9) * 0.2;
    for (let slot = 0; slot < 2; slot++) {
      const pl = pooledPointLights[slot];
      const src = slot === 0 ? chosen0 : chosen1;
      if (src) {
        chosenBoost = 0;
        if (src.flicker) {
          for (let ci = 0; ci < campfires.campfires.length; ci++) {
            const cf = campfires.campfires[ci];
            if (cf.pitGroup === src.anchor) {
              chosenBoost = cf.fire.getIntensityBoost() * 1.4;
              break;
            }
          }
        }
        const nextX = src.anchor.position.x;
        const nextY = src.anchor.position.y + src.yOffset;
        const nextZ = src.anchor.position.z;
        const ldx = nextX - pl.position.x;
        const ldy = nextY - pl.position.y;
        const ldz = nextZ - pl.position.z;
        if (
          lightShadowState.dirty ||
          ldx * ldx + ldy * ldy + ldz * ldz > 0.000001 ||
          pl.intensity === 0
        ) {
          pl.shadow.needsUpdate = true;
        }
        pl.position.set(nextX, nextY, nextZ);
        pl.color.setHex(src.colorHex);
        pl.distance = src.distance + chosenBoost * 3.0;
        pl.decay = src.decay;
        pl.intensity = src.flicker ? 2.55 + flickerDelta + chosenBoost : src.baseIntensity;
      } else {
        pl.intensity = 0;
      }
    }

    lightShadowState.dirty = false;
    syncHorizonFadeUniforms(horizonUniforms, maxRenderDist);

    const bogDx = camX - bogWaterX;
    const bogDz = camZ - bogWaterZ;
    const bogDistSq = bogDx * bogDx + bogDz * bogDz;
    const bogVisLimit = waterRadius + maxRenderDist + 16;
    let nearBog = bogDistSq <= bogVisLimit * bogVisLimit;
    if (nearBog && frustumPlanes && bogDistSq > (waterRadius + 10) * (waterRadius + 10)) {
      nearBog = sphereIntersectsFrustum(
        frustumPlanes,
        bogWaterX,
        SWAMP_WATER_Y,
        bogWaterZ,
        waterRadius + 6
      );
    }
    swampWater.visible = nearBog;
    const isPrecip = weather === 'rain' || weather === 'storm';
    mistInst.visible = !isPrecip && nearBog && bogDistSq <= (waterRadius + 75) * (waterRadius + 75);

    if (nearBog) {
      bogWater.updateUniforms(elapsed, skyState, weather as WeatherId | undefined);
    }
    freshwater.updateUniforms(elapsed, skyState, weather as WeatherId | undefined);
    freshwater.updateVisibility(camX, camZ, maxRenderDist, 64, frustumPlanes, pooledPointLights);
    if (skyState) {
      const duskGlow = THREE.MathUtils.clamp((0.86 - skyState.dayFactor) / 0.36, 0, 1);
      activeWindowMaterial.emissiveIntensity = 0.02 + duskGlow * 1.65;
    }

    mushrooms.updateVisibility(camX, camZ, mushroomDist, frustumPlanes);

    const fogCapSq = (maxRenderDist + 16) * (maxRenderDist + 16);
    for (let i = 0; i < structureNodes.length; i++) {
      const s = structureNodes[i];
      const capSq = Math.min(s.maxDistSq, fogCapSq);
      if ('bounds' in s) {
        const { min, max } = s.bounds;
        const dx = Math.max(min.x - camX, 0, camX - max.x);
        const dz = Math.max(min.z - camZ, 0, camZ - max.z);
        s.obj.visible = dx * dx + dz * dz < capSq;
        continue;
      }
      const dx = s.x - camX;
      const dz = s.z - camZ;
      const dSq = dx * dx + dz * dz;
      if (dSq >= capSq) {
        s.obj.visible = false;
      } else if (frustumPlanes && dSq > 26 * 26) {
        s.obj.visible = sphereIntersectsFrustum(
          frustumPlanes,
          s.x,
          s.obj.position.y + 4.5,
          s.z,
          18.0
        );
      } else {
        s.obj.visible = true;
      }
    }

    for (let i = 0; i < breakableStumps.length; i++) {
      const s = breakableStumps[i];
      if (s.entry.gathered) continue;
      const dx = s.x - camX;
      const dz = s.z - camZ;
      const dSq = dx * dx + dz * dz;
      if (dSq >= fogCapSq) {
        s.entry.mesh.visible = false;
      } else if (frustumPlanes && dSq > 16 * 16) {
        s.entry.mesh.visible = sphereIntersectsFrustum(
          frustumPlanes,
          s.x,
          s.entry.mesh.position.y + 0.5,
          s.z,
          2.5
        );
      } else {
        s.entry.mesh.visible = true;
      }
    }

    for (let i = 0; i < dynamicObjects.length; i++) {
      const entry = dynamicObjects[i];
      if (entry.gathered) continue;
      if (!entry.resting) {
        unfreezeObject(entry.mesh);
        entry.mesh.visible = true;
        continue;
      }
      if (entry.mesh.matrixAutoUpdate) {
        freezeStaticObject(entry.mesh);
      }
      const dx = entry.mesh.position.x - camX;
      const dz = entry.mesh.position.z - camZ;
      const dSq = dx * dx + dz * dz;
      if (dSq >= fogCapSq) {
        entry.mesh.visible = false;
      } else if (frustumPlanes && dSq > 16 * 16) {
        entry.mesh.visible = sphereIntersectsFrustum(
          frustumPlanes,
          entry.mesh.position.x,
          entry.mesh.position.y + 0.3,
          entry.mesh.position.z,
          Math.max(1.5, entry.radius * 2)
        );
      } else {
        entry.mesh.visible = true;
      }
    }
  };
}
