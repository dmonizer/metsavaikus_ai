import * as THREE from 'three';
import type { QualityProfile } from '../../game/qualityGovernor';
import { computeFogCullDistance } from '../../world/forestFrustumCuller';
import { getSwampFactor } from '../../world/terrainMath';
import { camForward } from './metsavaikusWorldScratch';
import type { WorldRuntime } from './metsavaikusWorldRuntime';

export function createQualitySceneRefresher(
  runtime: WorldRuntime
): (profile: QualityProfile) => void {
  return (profile: QualityProfile): void => {
    runtime.qualityCtrl.slewDistances(0);
    runtime.camera.getWorldDirection(camForward);
    const skyInfo = runtime.weatherSky.update(
      0,
      runtime.player.pos,
      runtime.scene,
      runtime.sound,
      runtime.hudRefs.flashEl.current,
      camForward,
      2,
      'outdoor',
      profile.fogDensityScale
    );
    const swampHere = getSwampFactor(runtime.player.pos.x, runtime.player.pos.z);
    let targetFog = (0.0052 + swampHere * 0.0095) * profile.fogDensityScale;
    const w = runtime.weatherSky.currentWeather;
    if (w === 'mist') targetFog += 0.0135 * Math.min(1.04, profile.fogDensityScale);
    else if (w === 'rain') targetFog += 0.0085;
    else if (w === 'storm') targetFog += 0.014;
    if (runtime.scene.fog && 'density' in runtime.scene.fog) {
      (runtime.scene.fog as THREE.FogExp2).density = targetFog;
    }
    runtime.lastFogDensity = targetFog;
    const nextCullDist = computeFogCullDistance(
      targetFog,
      profile.minRenderDist,
      profile.maxRenderDist
    );
    runtime.qualityCtrl.lastFogCullDist = nextCullDist;
    runtime.renderer.domElement.dataset.fogCullDist = nextCullDist.toFixed(1);
    runtime.renderer.domElement.dataset.qualityGrassRing = String(profile.grassMaxRing);

    if (runtime.terrainMgr && runtime.vegetation) {
      runtime.terrainMgr.update(
        runtime.camera,
        runtime.chunkStats,
        nextCullDist,
        profile.terrainLod0Dist,
        profile.terrainLod1Dist
      );
      runtime.vegQualityOpts.lod0Dist = profile.treeLod0Dist;
      runtime.vegQualityOpts.lod1Dist = profile.treeLod1Dist;
      runtime.vegQualityOpts.bushDist = profile.bushDist;
      runtime.vegQualityOpts.understoryDist = profile.understoryDist;
      runtime.vegQualityOpts.boulderDist = profile.boulderDist;
      runtime.vegQualityOpts.bogDist = profile.bogDist;
      runtime.vegQualityOpts.grassMaxRing = profile.grassMaxRing;
      runtime.vegQualityOpts.grassRing1Step = profile.grassRing1Step;
      runtime.vegQualityOpts.grassRing2Step = profile.grassRing2Step;
      runtime.vegQualityOpts.grassRing3Step = profile.grassRing3Step;
      runtime.vegQualityOpts.grassRing4Step = profile.grassRing4Step;
      runtime.vegetation.update(
        runtime.terrainMgr.activeSlots,
        runtime.terrainMgr.chunkLods,
        runtime.terrainMgr.chunkSpheres,
        runtime.camera.position,
        runtime.elapsed,
        skyInfo.windStrength,
        runtime.vegStats,
        skyInfo.sunDir,
        skyInfo.sunColor,
        runtime.terrainMgr.frustumPlanes,
        camForward,
        nextCullDist,
        runtime.vegQualityOpts
      );
      runtime.propsCtx?.updateDynamicProps(
        runtime.elapsed,
        runtime.camera.position.x,
        runtime.camera.position.z,
        skyInfo,
        runtime.terrainMgr.frustumPlanes,
        nextCullDist,
        runtime.weatherSky.currentWeather,
        profile.mushroomDist
      );
      runtime.renderer.domElement.dataset.visibleChunks = String(runtime.chunkStats.visibleChunks);
      runtime.renderer.domElement.dataset.treesRendered = String(runtime.vegStats.treesRendered);
      runtime.renderer.domElement.dataset.foliageRendered = String(runtime.vegStats.foliageRendered);
    }
  };
}
