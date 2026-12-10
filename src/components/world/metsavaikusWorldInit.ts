import {
  buildWorldInteractionHandlers,
} from '../runtime/worldActionsBuilder';
import { buildArchitectureAndProps } from '../../world/architectureAndProps';
import { getActiveBlueprint, getTerrainHeight } from '../../world/terrainMath';
import { createMinimapRenderer } from '../../world/minimapMath';
import { createWorldTextures } from '../../world/proceduralTextures';
import { collectDynamicWaterObstacles } from '../../world/streamBoulderPromotion';
import { createWaterSplashVfx } from '../../world/waterSplashVfx';
import { TerrainChunkManager } from '../../world/terrainChunkManager';
import { WorldVegetationSystem } from '../../world/foliageFactory';
import { ComputeEngine } from '../../world/wasmCompute';
import { initRigidBodyPhysics } from '../../world/rigidBodyWorld';
import { startAsyncWorldInit } from '../../world/worldInit';
import type { WeatherId } from '../../world/weatherAndSky';
import type { WorldLoadingStage } from '../worldRuntimeContracts';
import {
  finishInventoryChange,
  pushSurvivalSnapshot,
  syncHudAndSnapshot,
} from './metsavaikusWorldRuntimeOperations';
import { disposeWorldRuntime } from './metsavaikusWorldTeardown';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrameLoop } from './metsavaikusWorldFrame';

export function startWorldInitialization(
  runtime: WorldRuntime,
  frameLoop: WorldFrameLoop
): void {
  runtime.interactionHandlers = buildWorldInteractionHandlers({
    player: runtime.player,
    camera: runtime.camera,
    sound: runtime.sound,
    soundscape: runtime.soundscape,
    debugCtrl: runtime.debugCtrl,
    onToggleCampfire: ({ id, lit }) => {
      if (lit) runtime.instanceActions.bankCampfire(id);
      else runtime.instanceActions.igniteCampfire(id);
    },
    onPunchOrienteeringControl: (code, x, z) => {
      runtime.navigationCourseCtrl.handlePunchControl(code, x, z);
    },
    getPropsCtx: () => runtime.propsCtx,
    getInventory: () => runtime.inventory,
    getElapsed: () => runtime.elapsed,
    getSimClockMs: () => runtime.simClockMs,
    setUiModalOpen: (open) => {
      runtime.uiModalOpen = open;
    },
    getCallbacks: () => runtime.callbacksRef.current,
    onFinishInventoryChange: (beforePublish) => finishInventoryChange(runtime, beforePublish),
    onPushSurvivalSnapshot: () => pushSurvivalSnapshot(runtime),
    onClearHoverPromptKey: () => {
      runtime.interaction.lastPromptKey = '';
    },
  });

  async function showLoadingStage(stage: WorldLoadingStage): Promise<boolean> {
    if (runtime.disposed || runtime.cleanedUp) return false;
    runtime.callbacksRef.current.onWorldLoading(stage);
    if (runtime.phaseRef.current !== 'title') return true;
    // Let the browser paint the label before synchronous generation occupies the main thread.
    await new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    return !runtime.disposed && !runtime.cleanedUp;
}

  runtime.callbacksRef.current.onWorldLoading('textures');
  runtime.asyncInitHandle = startAsyncWorldInit({
    loadComputeEngine: async () => {
      const [engine] = await Promise.all([ComputeEngine.create(), initRigidBodyPhysics()]);
      return engine;
    },
    loadTextures: () =>
      createWorldTextures(Math.min(4, runtime.renderer.capabilities.getMaxAnisotropy())),
    buildWorld: async (engine, loadedTextures) => {
      runtime.computeEngine = engine;
      runtime.textures = loadedTextures;
      if (runtime.phaseRef.current === 'title') {
        if (!await showLoadingStage('audio')) return;
        await runtime.audioBackend.preloadRecordings();
      }
      if (!await showLoadingStage('map')) return;

      runtime.propsCtx = buildArchitectureAndProps(
        runtime.scene,
        loadedTextures,
        runtime.sound,
        (msg) => runtime.callbacksRef.current.onToast(msg),
        runtime.gpu.isSoftwareGl,
        runtime.interactionHandlers,
        runtime.gpu.isLowPowerGpu,
        runtime.waterSim?.uniforms,
        loadedTextures.propModels
      );
      runtime.soundscape.spatialQuery.setBoxColliders(runtime.propsCtx.boxColliders);
      runtime.weatherSky.setShelterGeometry(runtime.propsCtx.shelters);
      runtime.propCircleColliders = runtime.propsCtx.circleColliders;
      const activeBp = getActiveBlueprint();
      runtime.waterSplashVfx = createWaterSplashVfx({
        initialTier: runtime.qualityCtrl.governor.getProfile().tier,
        isSoftwareGl: runtime.gpu.isSoftwareGl,
      });
      runtime.scene.add(runtime.waterSplashVfx.group);
      runtime.minimap = createMinimapRenderer(activeBp, runtime.propsCtx.boardwalkZones, runtime.fogOfWar);

      const searchParams = new URLSearchParams(window.location.search);
      const viewParam = searchParams.get('view');
      const weatherParam = searchParams.get('weather') as WeatherId | null;
      const windParam = searchParams.get('wind');
      if (windParam !== null) {
        const parsedWind = Number(windParam);
        if (Number.isFinite(parsedWind)) {
          runtime.weatherSky.windOverride = Math.max(0, Math.min(2, parsedWind));
        }
      }
      if (
        weatherParam === 'clear' ||
        weatherParam === 'mist' ||
        weatherParam === 'rain' ||
        weatherParam === 'storm'
      ) {
        runtime.weatherSky.setWeather(weatherParam, true);
        runtime.lastObservedWeather = weatherParam;
      }
      if (viewParam === 'mushrooms' && runtime.propsCtx.heroMushroomPos) {
        const hx = runtime.propsCtx.heroMushroomPos.x;
        const hz = runtime.propsCtx.heroMushroomPos.z;
        const mx = hx + 0.12;
        const mz = hz + 1.08;
        runtime.player.pos.set(mx, getTerrainHeight(mx, mz), mz);
        runtime.player.yaw = 0.02;
        runtime.player.pitch = -0.58;
        runtime.player.currentEye = 0.78;
      } else if (viewParam === 'bog' && runtime.propsCtx.boardwalkZones.length > 0) {
        const bw = runtime.propsCtx.boardwalkZones[Math.floor(runtime.propsCtx.boardwalkZones.length * 0.28)];
        const bx = (bw.minX + bw.maxX) * 0.5;
        const bz = (bw.minZ + bw.maxZ) * 0.5;
        runtime.player.pos.set(bx, bw.y, bz);
        const aimTarget = activeBp.bogPools[0] ?? { x: activeBp.bogCenterX, z: activeBp.bogCenterZ };
        runtime.player.yaw = Math.atan2(-(aimTarget.x - bx), -(aimTarget.z - bz));
        runtime.player.pitch = -0.14;
      } else {
        const camXRaw = searchParams.get('camX');
        const camZRaw = searchParams.get('camZ');
        if (camXRaw !== null && camZRaw !== null) {
          const cx = Number(camXRaw);
          const cz = Number(camZRaw);
          if (Number.isFinite(cx) && Number.isFinite(cz)) {
            runtime.player.pos.set(cx, getTerrainHeight(cx, cz), cz);
            const cyaw = Number(searchParams.get('camYaw'));
            const cpitch = Number(searchParams.get('camPitch'));
            if (Number.isFinite(cyaw)) runtime.player.yaw = cyaw;
            if (Number.isFinite(cpitch)) runtime.player.pitch = cpitch;
          }
        }
      }

      if (!await showLoadingStage('landscape')) return;
      runtime.vegetation = new WorldVegetationSystem(
        loadedTextures,
        runtime.gpu.isSoftwareGl,
        runtime.gpu.isLowPowerGpu,
        runtime.propsCtx.shelters
      );
      runtime.scene.add(runtime.vegetation.group);

      runtime.terrainMgr = new TerrainChunkManager(
        engine,
        loadedTextures.groundDetail,
        loadedTextures.groundNormal,
        {
          forestTex: loadedTextures.terrainForestTex,
          meadowTex: loadedTextures.terrainMeadowTex,
          roadTex: loadedTextures.terrainRoadTex,
          trackTex: loadedTextures.terrainTrackTex,
          mossTex: loadedTextures.mossCarpetTex,
        }
      );
      const distances = runtime.qualityCtrl.smoothedQuality;
      await Promise.all([
        runtime.vegetation.prewarmAround(runtime.player.pos.x, runtime.player.pos.z, runtime.qualityCtrl.governor.getProfile()),
        runtime.terrainMgr.prewarmAround(runtime.player.pos.x, runtime.player.pos.z, distances.maxRenderDist,
          distances.terrainLod0Dist, distances.terrainLod1Dist),
      ]);
      if (runtime.disposed || runtime.cleanedUp) return;
      runtime.scene.add(runtime.terrainMgr.group);
      runtime.renderer.shadowMap.needsUpdate = true;

      runtime.renderer.domElement.dataset.wasmActive = String(engine.isWasmActive);

      if (!await showLoadingStage('rendering')) return;
      if (!runtime.gpu.isSoftwareGl) {
        runtime.weatherSky.setShaderCompilePreview(true);
        runtime.vegetation.setShaderCompilePreview(true);
        runtime.renderer.compile(runtime.scene, runtime.camera);
        runtime.vegetation.setShaderCompilePreview(false);
        runtime.weatherSky.setShaderCompilePreview(false);
        runtime.lastProgramCount = runtime.renderer.info.programs ? runtime.renderer.info.programs.length : 0;
      }

      runtime.worldInitReady = true;
      syncHudAndSnapshot(runtime);

      frameLoop.start();
      runtime.callbacksRef.current.onWorldReady({
        wasmActive: engine.isWasmActive,
        totalMushrooms: runtime.propsCtx.mushroomCountTotal,
      });
    },
    cleanupResources: () => disposeWorldRuntime(runtime, frameLoop),
    onError: (message) => {
      runtime.callbacksRef.current.onWorldError?.(message);
    },
    isDisposed: () => runtime.disposed,
  });
}
