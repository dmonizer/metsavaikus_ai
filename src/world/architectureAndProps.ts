import * as THREE from 'three';
import type { WorldPropModels } from './props/authoredModel';
import { MushroomSpecies } from '../game/gameLogic';
import { createBogMist } from './architectureAndProps/bogMist';
import {
  createDynamicPropsUpdater,
  createPooledPointLights,
  type LightShadowState,
} from './architectureAndProps/dynamicPropsUpdater';
import { createInteractiveRegistration } from './architectureAndProps/interactionRegistration';
import { createArchitectureColliderRegistrar } from './architectureAndProps/obbColliderHelpers';
import { createBogAndFreshwaterWater } from './architectureAndProps/waterBodies';
import { createHorizonFadeUniforms } from './horizonClip';
import { PointSpatialIndex } from './pointSpatialIndex';
import { WorldTextures } from './proceduralTextures';
import { buildSignpostAndBoardwalk } from './props/boardwalkBuilder';
import { buildBuildingsAndWells } from './props/buildingsAndWells';
import { createCampfiresSystem, createTentsSystem } from './props/campfiresAndTents';
import { createDynamicPropsSystem } from './props/dynamicPropsBuilder';
import { createMushroomSystem, MushroomSystem } from './props/mushroomBuilder';
import { createNavigationPropsSystem } from './props/navigationProps';
import { createPropSharedAssets } from './props/propMaterials';
import {
  BoardwalkZone,
  CircleCollider,
  InteractiveEntry,
  PropBuildContext,
  StructureAcousticMeta,
  StructureNode,
  VirtualPointLight,
  WorldInteractionHandlers,
  WorldPropsContext,
} from './props/propTypes';
import { createSeededRandom } from './seededRandom';
import { createRigidBodyWorldIfReady } from './rigidBodyWorld';
import { ShelterGeometry } from './shelterGeometry';
import { SoundEngine } from './soundEngine';
import { BoxCollider } from './spatialPhysics';
import { StreamBoulderPromoter } from './streamBoulderPromotion';
import { getActiveBlueprint, getTerrainHeight } from './terrainMath';
import type { WaterSimSharedUniforms } from './waterSimulation';
import { HutDecayState } from './worldBlueprint';
import { WorldResources } from './worldResources';

export type { BoxCollider } from './props/propTypes';
export {
  isPointOnBoardwalkZone,
  type BoardwalkZone,
  type CampfireInfo,
  type CircleCollider,
  type InteractiveEntry,
  type SleepSpotInfo,
  type StructureAcousticsInfo,
  type TentInfo,
  type WorldEnvironmentAtPoint,
  type WorldInteractionHandlers,
  type WorldPropsContext,
} from './props/propTypes';

const seededRand = (seed: number) => createSeededRandom(seed, 0x517cc1b7);

export function buildArchitectureAndProps(
  scene: THREE.Scene,
  textures: WorldTextures,
  sound: SoundEngine,
  showToast: (msg: string) => void,
  isSoftwareGl: boolean,
  handlers?: WorldInteractionHandlers,
  isLowPowerGpu = false,
  waterSimUniforms?: WaterSimSharedUniforms,
  propModels?: WorldPropModels
): WorldPropsContext {
  const bp = getActiveBlueprint();
  const rand = seededRand(bp.seed + 1337);
  const circleColliders: CircleCollider[] = [];
  const boxColliders: BoxCollider[] = [];
  const shelters = new ShelterGeometry();
  const horizonUniforms = createHorizonFadeUniforms(225);
  const lightShadowState: LightShadowState = { dirty: true };
  const boardwalkZones: BoardwalkZone[] = [];
  const interactiveObjects: InteractiveEntry[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  const dynamicObjects: InteractiveEntry[] = [];
  const interactiveIndex = new PointSpatialIndex<InteractiveEntry>();
  const structureNodes: StructureNode[] = [];
  const structureMetas: StructureAcousticMeta[] = [];
  const virtualPointLights: VirtualPointLight[] = [];
  const resources = new WorldResources(scene);
  resources.own(shelters);

  const shadows = !isSoftwareGl;

  const { addBoxCollider, addLocalOrientedBoxCollider } =
    createArchitectureColliderRegistrar(boxColliders);
  const { registerInteractive, updateInteractivePosition } = createInteractiveRegistration({
    interactiveIndex,
    interactiveObjects,
    interactiveMeshes,
    dynamicObjects,
  });

  const { waterReflection, bogWaters, freshwaterSystem } =
    createBogAndFreshwaterWater({
      bp,
      resources,
      shelters,
      horizonUniforms,
      waterSimUniforms,
      isSoftwareGl,
      isLowPowerGpu,
    });

  const streamBoulderPromoter = new StreamBoulderPromoter({
    boulderBatch: freshwaterSystem.streamBoulderAssets.batch,
    boulderGeometry: freshwaterSystem.streamBoulderAssets.geometry,
    boulderMaterial: freshwaterSystem.streamBoulderAssets.material,
    specs: freshwaterSystem.streamBoulderAssets.specs,
    obstacles: freshwaterSystem.streamObstacles,
    resources,
    registerInteractive,
    shadows,
  });

  const mistInst = createBogMist({
    bp,
    rand,
    resources,
    bogMistTex: textures.bogMistTex,
  });

  const assets = createPropSharedAssets(textures, resources);

  const pooledPointLights = createPooledPointLights(resources, isSoftwareGl);

  const buildCtx: PropBuildContext = {
    resources,
    textures,
    sound,
    showToast,
    handlers,
    rand,
    shadows,
    shelters,
    horizonUniforms,
    circleColliders,
    boxColliders,
    boardwalkZones,
    interactiveObjects,
    interactiveMeshes,
    dynamicObjects,
    interactiveIndex,
    structureNodes,
    structureMetas,
    virtualPointLights,
    markLightShadowsDirty: () => {
      lightShadowState.dirty = true;
    },
    addBoxCollider,
    addLocalOrientedBoxCollider,
    registerInteractive,
    updateInteractivePosition,
  };

  const buildings = buildBuildingsAndWells(buildCtx, assets);
  const campfiresSys = createCampfiresSystem(buildCtx, assets);
  buildSignpostAndBoardwalk(buildCtx, assets.timberTrimMat);

  let mushroomSystem!: MushroomSystem;
  const dynamicProps = createDynamicPropsSystem(buildCtx, (x, z, species) =>
    mushroomSystem.spawnMushroom(x, z, species), propModels
  );
  mushroomSystem = createMushroomSystem(buildCtx);
  const tentsSys = createTentsSystem(buildCtx, assets, campfiresSys);
  const navPropsSys = createNavigationPropsSystem(buildCtx, assets.timberTrimMat);

  const updateDynamicProps = createDynamicPropsUpdater({
    campfires: campfiresSys,
    sound,
    handlers,
    virtualPointLights,
    pooledPointLights,
    horizonUniforms,
    bogWaters,
    mistInst,
    freshwater: freshwaterSystem,
    activeWindowMaterial: assets.activeWinMat,
    mushrooms: mushroomSystem,
    structureNodes,
    dynamicObjects,
    breakableStumps: dynamicProps.breakableStumps,
    lightShadowState,
  });

  const reflectionHiddenProps: THREE.Object3D[] = [];
  const rigidBodyWorld = createRigidBodyWorldIfReady({
    boxColliders,
    circleColliders,
    boardwalkZones,
    shelters,
    campfires: campfiresSys.campfires,
    dynamicObjects,
    updateInteractivePosition,
    invalidateLightShadows: () => {
      lightShadowState.dirty = true;
    },
    queryNearbyStreamBoulders: (x, z, searchRadius, out) =>
      streamBoulderPromoter.queryNearbyUnpromoted(x, z, searchRadius, out),
    promoteStreamBoulder: (instanceIndex) => streamBoulderPromoter.promote(instanceIndex),
  });

  return {
    shelters,
    invalidateLightShadows: () => {
      lightShadowState.dirty = true;
    },
    needsLightShadowUpdate: () =>
      pooledPointLights.some((light) => light.castShadow && light.intensity > 0 && light.shadow.needsUpdate),
    circleColliders,
    boxColliders,
    boardwalkZones,
    interactiveObjects,
    queryInteractiveObjects: (x, z, radius, out) => {
      interactiveIndex.queryRadius(x, z, radius, out);
      let count = 0;
      for (let i = 0; i < out.length; i++) {
        const entry = out[i];
        if (!entry.gathered && entry.mesh.visible) out[count++] = entry;
      }
      out.length = count;
    },
    updateInteractivePosition,
    interactiveMeshes,
    dynamicObjects,
    mushroomCountTotal: mushroomSystem.mushroomCountTotal,
    heroMushroomPos: mushroomSystem.heroMushroomPos,
    primaryCampfirePos: campfiresSys.primaryCampfirePos,
    updateDynamicProps,
    gatherMushroom: mushroomSystem.gatherMushroom,
    collectPickupItem: dynamicProps.collectPickupItem,
    shatterWoodAt: dynamicProps.shatterWoodAt,
    placePlayerCampfire: tentsSys.placePlayerCampfire,
    placePlayerTent: tentsSys.placePlayerTent,
    packUpPlayerTent: tentsSys.packUpPlayerTent,
    getTents: tentsSys.getTents,
    getBreakableStumps: dynamicProps.getBreakableStumps,
    getPickupItems: dynamicProps.getPickupItems,
    getEnvironmentStateAt: campfiresSys.getEnvironmentStateAt,
    getStructureAcousticsAt: campfiresSys.getStructureAcousticsAt,
    setCampfireLit: campfiresSys.setCampfireLit,
    getCampfireInfo: campfiresSys.getCampfireInfo,
    getCampfires: campfiresSys.getCampfires,
    throwFirewoodAtCampfire: (campfireId, startX, startY, startZ) =>
      campfiresSys.throwFirewoodAtCampfire(
        campfireId,
        startX,
        startY,
        startZ,
        dynamicProps.spawnFirewoodLog
      ),
    feedCampfireWithLog: campfiresSys.feedCampfireWithLog,
    feedDynamicFirewoodIntoCampfires: campfiresSys.feedDynamicFirewoodIntoCampfires,
    notifyCampfireImpact: campfiresSys.notifyCampfireImpact,
    isWaterVisible: () => bogWaters.some((water) => water.mesh.visible),
    isMistVisible: () => mistInst.visible,
    getBogShoreDepthInfo: (x, z) => {
      let nearest = bogWaters[0];
      let bestDistance = Infinity;
      for (const water of bogWaters) {
        const distance = Math.hypot(water.centerX - x, water.centerZ - z) - water.radius;
        if (distance >= bestDistance) continue;
        nearest = water;
        bestDistance = distance;
      }
      return nearest && {
        texture: nearest.smoothDepthTex,
        centerX: nearest.centerX,
        centerZ: nearest.centerZ,
        radius: nearest.radius,
      };
    },
    getStreamObstacles: () => freshwaterSystem.streamObstacles,
    findTargetStreamBoulder: (rayOrigin, rayDir, maxDist, isObstructed) =>
      streamBoulderPromoter.findTarget(rayOrigin, rayDir, maxDist, isObstructed),
    promoteStreamBoulder: (instanceIndex) => streamBoulderPromoter.promote(instanceIndex),
    queryNearbyStreamBoulders: (x, z, searchRadius, out) =>
      streamBoulderPromoter.queryNearbyUnpromoted(x, z, searchRadius, out),
    renderWaterReflection: (renderer, renderScene, cam, enabled, onBeforeRender) =>
      waterReflection.render(renderer, renderScene, cam, enabled, (scope) => {
        const restoreMushrooms = mushroomSystem.beginReflectionPass(scope.edgeDist);
        const restoreFreshwater = freshwaterSystem.beginReflectionPass();
        reflectionHiddenProps.length = 0;
        if (scope.edgeDist > 20) {
          for (let i = 0; i < dynamicObjects.length; i++) {
            const entry = dynamicObjects[i];
            if (!entry.gathered && entry.resting && entry.radius < 0.45 && entry.mesh.visible) {
              entry.mesh.visible = false;
              reflectionHiddenProps.push(entry.mesh);
            }
          }
        }
        const restoreCaller = onBeforeRender?.(scope);
        return () => {
          restoreCaller?.();
          for (let i = 0; i < reflectionHiddenProps.length; i++) {
            reflectionHiddenProps[i].visible = true;
          }
          reflectionHiddenProps.length = 0;
          restoreFreshwater();
          restoreMushrooms();
        };
      }),
    spawnMushroomAt: (x: number, z: number, species: MushroomSpecies) => {
      mushroomSystem.spawnMushroom(x, z, species);
      lightShadowState.dirty = true;
      return { x, y: getTerrainHeight(x, z), z, species };
    },
    spawnHutAt: (
      x: number,
      z: number,
      rotY = 0,
      decayState: HutDecayState = 'intact',
      name?: string
    ) => {
      buildings.buildEstonianLogHouse(x, z, rotY, {
        w: 6.4,
        d: 4.8,
        h: 2.55,
        roofStyle: decayState === 'intact' ? 'shingle' : 'thatch',
        warmWood: decayState === 'intact',
        abandoned: decayState !== 'intact',
        decayState,
        porch: decayState === 'intact',
        name: name ?? `Debug Hut (${decayState})`,
      });
      lightShadowState.dirty = true;
      return { x, y: getTerrainHeight(x, z), z, decayState };
    },
    spawnCampfireAt: campfiresSys.spawnCampfireAt,
    buildSplitPoleFence: buildings.buildSplitPoleFence,
    spawnPickupItemAt: dynamicProps.spawnPickupItemAt,
    spawnCrateAt: dynamicProps.spawnCrateAt,
    getContainerEntryById: (containerId: string) =>
      dynamicObjects.find((e) => !e.gathered && e.container?.id === containerId) ?? null,
    getInspectableMeshes: () => {
      const out: THREE.Object3D[] = [...bogWaters.map((water) => water.mesh), ...freshwaterSystem.meshes];
      const seen = new Set<THREE.Object3D>(out);
      for (let i = 0; i < structureNodes.length; i++) {
        const obj = structureNodes[i].obj;
        if (obj.visible && !seen.has(obj)) {
          seen.add(obj);
          out.push(obj);
        }
      }
      for (let i = 0; i < interactiveObjects.length; i++) {
        const entry = interactiveObjects[i];
        if (entry.gathered || !entry.mesh.visible) continue;
        if (!seen.has(entry.mesh)) {
          seen.add(entry.mesh);
          out.push(entry.mesh);
        }
      }
      return out;
    },
    setNavigationCourseVisible: navPropsSys.setVisible,
    setNavigationCourseLegs: navPropsSys.setLegs,
    rigidBodyWorld,
    dispose: () => {
      rigidBodyWorld?.dispose();
      interactiveIndex.clear();
      mushroomSystem.clear();
      resources.dispose();
    },
  };
}
