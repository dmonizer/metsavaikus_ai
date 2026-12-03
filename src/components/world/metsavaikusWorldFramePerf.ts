import { getBiomeInfo, worldToVirtualChunk } from '../../world/terrainMath';
import { formatCompassLabel } from '../../world/minimapMath';
import type { WorldRuntime } from './metsavaikusWorldRuntime';
import type { WorldFrame } from './metsavaikusWorldFrameState';

export function updateWorldFramePerf(runtime: WorldRuntime, frame: WorldFrame): void {
  if (frame.curPhase === 'playing') {
    const fpsInstant = 1000 / frame.rawDtMs;
    const isLowNow = runtime.fpsEma < 15 || fpsInstant < 15;
    const mightReport = !!frame.probe || isLowNow || runtime.fpsEma >= 22 || !runtime.hasLivePerfSample;
    if (mightReport) {
      const needDiag = !!frame.probe || isLowNow || !runtime.hasLivePerfSample;
      const tDiag = needDiag && runtime.terrainMgr ? runtime.terrainMgr.consumeDiagnostics() : null;
      const vDiag = needDiag && runtime.vegetation ? runtime.vegetation.consumeDiagnostics() : null;
      const vc = worldToVirtualChunk(runtime.player.pos.x, runtime.player.pos.z);

      runtime.perfSample.nowMs = frame.tr1;
      runtime.perfSample.rawDtMs = frame.rawDtMs;
      runtime.perfSample.fpsEma = runtime.fpsEma;
      runtime.perfSample.fpsInstant = fpsInstant;
      runtime.perfSample.playerMs = frame.playerMs;
      runtime.perfSample.propsMs = frame.propsMs;
      runtime.perfSample.skyMs = frame.skyMs;
      runtime.perfSample.terrainMs = frame.terrainMs;
      runtime.perfSample.vegMs = frame.vegMs;
      runtime.perfSample.minimapMs = frame.minimapMs;
      runtime.perfSample.renderMs = frame.renderMs;
      runtime.perfSample.tickCpuMs = frame.tickCpuMs;
      runtime.perfSample.externalWaitMs = frame.externalWaitMs;
      runtime.perfSample.pos[0] = runtime.player.pos.x;
      runtime.perfSample.pos[1] = runtime.player.pos.y;
      runtime.perfSample.pos[2] = runtime.player.pos.z;
      runtime.perfSample.chunk[0] = vc.vcx;
      runtime.perfSample.chunk[1] = vc.vcz;
      runtime.perfSample.biome = getBiomeInfo(runtime.player.pos.x, runtime.player.pos.z).id;
      runtime.perfSample.heading = formatCompassLabel(runtime.player.yaw);
      runtime.perfSample.timeOfDay = frame.skyTimeLabel;
      runtime.perfSample.weather = runtime.weatherSky.currentWeather;
      runtime.perfSample.wind = frame.skyWindStrength;
      runtime.perfSample.flashlightOn = runtime.flashlightOn;
      runtime.perfSample.sunCastShadow = runtime.weatherSky.isSunCastingShadow;
      runtime.perfSample.calls = runtime.renderer.info.render.calls;
      runtime.perfSample.triangles = runtime.renderer.info.render.triangles;
      runtime.perfSample.points = runtime.renderer.info.render.points;
      runtime.perfSample.geometries = runtime.renderer.info.memory.geometries;
      runtime.perfSample.textures = runtime.renderer.info.memory.textures;
      const curProgs = runtime.renderer.info.programs ? runtime.renderer.info.programs.length : 0;
      if (runtime.lastProgramCount > 0 && curProgs > runtime.lastProgramCount) {
        runtime.programsDeltaWindow += curProgs - runtime.lastProgramCount;
      }
      runtime.lastProgramCount = curProgs;
      runtime.perfSample.programsDelta = runtime.programsDeltaWindow;
      runtime.perfSample.drsMs = runtime.qualityCtrl.drsMsWindow;
      runtime.perfSample.programs = curProgs;
      runtime.perfSample.visibleChunks = runtime.chunkStats.visibleChunks;
      runtime.perfSample.lodCounts[0] = runtime.chunkStats.lod0;
      runtime.perfSample.lodCounts[1] = runtime.chunkStats.lod1;
      runtime.perfSample.lodCounts[2] = runtime.chunkStats.lod2;
      runtime.perfSample.treesRendered = runtime.vegStats.treesRendered;
      runtime.perfSample.foliageRendered = runtime.vegStats.foliageRendered;
      runtime.perfSample.culledInstances = runtime.vegStats.culledInstances ?? 0;
      runtime.perfSample.candidateInstances = runtime.vegStats.candidateInstances ?? 0;
      runtime.perfSample.fogCullDist = runtime.qualityCtrl.lastFogCullDist;
      runtime.perfSample.pixelRatio = runtime.qualityCtrl.currentDpr;
      runtime.perfSample.backbufferPx![0] = runtime.renderer.domElement.width;
      runtime.perfSample.backbufferPx![1] = runtime.renderer.domElement.height;
      runtime.perfSample.shadowUpdates = runtime.shadowUpdatesWindow;
      runtime.perfSample.survival = {
        hp: Math.round(runtime.survival.health),
        en: Math.round(runtime.survival.energy),
        hyd: Math.round(runtime.survival.hydration),
        full: Math.round(runtime.survival.stomachFullness),
        tempC: Math.round(runtime.survival.bodyTempC * 10) / 10,
        wet: Math.round(runtime.survival.wetness),
        kg: runtime.survival.backpackWeightKg,
      };

      const activeOv: string[] = [];
      if (runtime.propsCtx?.isWaterVisible()) activeOv.push('water');
      if (runtime.propsCtx?.isMistVisible()) activeOv.push('mist');
      if (runtime.weatherSky.isSunbeamsVisible) activeOv.push('sunbeams');
      if (runtime.weatherSky.isRainVisible) activeOv.push('rain');
      runtime.perfSample.overlays = activeOv.length > 0 ? activeOv.join('+') : 'none';

      if (tDiag) {
        runtime.perfSample.terrainCacheSize = tDiag.cacheSize;
        runtime.perfSample.terrainBuilds += tDiag.geoBuilds;
        runtime.perfSample.terrainWorkerBuilds += tDiag.workerBuilds;
        runtime.perfSample.terrainEvictions += tDiag.geoEvictions;
        runtime.perfSample.terrainRecenters += tDiag.recenters;
      }
      if (vDiag) {
        runtime.perfSample.foliageCacheSize = vDiag.chunkCacheSize;
        runtime.perfSample.foliageBakes += vDiag.chunkBakes;
        runtime.perfSample.foliageEvictions += vDiag.chunkEvictions;
        runtime.perfSample.foliageVisRebuilds += vDiag.visRebuilds;
        runtime.perfSample.grassRebuilds += vDiag.grassRebuilds;
        runtime.perfSample.grassCount = vDiag.grassCount;
        runtime.perfSample.colliderCells = vDiag.colliderCells;
      }

      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      runtime.perfSample.jsHeapMB = mem ? mem.usedJSHeapSize / (1024 * 1024) : null;
      if (frame.probe) {
        // perfSample is reused and its log-window counters can reset after this tick.
        // Keep both the live logger fields and the exact deltas since the preceding draw.
        runtime.perfCapture.attachDiagnostics({
          ...runtime.perfSample, pos: [...runtime.perfSample.pos], chunk: [...runtime.perfSample.chunk],
          lodCounts: [...runtime.perfSample.lodCounts], backbufferPx: [...runtime.perfSample.backbufferPx!],
          terrainDelta: tDiag, foliageDelta: vDiag, ...frame.probe.drawStats(),
          frameStartMs: frame.now - frame.probe.startMs, shadowUpdateRequested: frame.shadowUpdateRequested,
        });
      }
      runtime.hasLivePerfSample = true;

      if (!runtime.debugCtrl.debugSimPaused) {
        runtime.debugCtrl.perfHistory.push({
          fps: fpsInstant,
          rawDtMs: frame.rawDtMs,
          renderMs: frame.renderMs,
          terrainMs: frame.terrainMs,
          vegMs: frame.vegMs,
          skyMs: frame.skyMs,
          propsMs: frame.propsMs,
          playerMs: frame.playerMs,
          minimapMs: frame.minimapMs,
          externalWaitMs: frame.externalWaitMs,
        });
        if (runtime.debugCtrl.perfHistory.length > 120) {
          runtime.debugCtrl.perfHistory.shift();
        }
      }

      const emitted = runtime.perfLogger.observe(runtime.perfSample, document.hidden);
      if (emitted) {
        frame.probe?.reports.push(emitted);
        runtime.perfSample.terrainBuilds = 0;
        runtime.perfSample.terrainWorkerBuilds = 0;
        runtime.perfSample.terrainEvictions = 0;
        runtime.perfSample.terrainRecenters = 0;
        runtime.perfSample.foliageBakes = 0;
        runtime.perfSample.foliageEvictions = 0;
        runtime.perfSample.foliageVisRebuilds = 0;
        runtime.perfSample.grassRebuilds = 0;
        runtime.shadowUpdatesWindow = 0;
        runtime.programsDeltaWindow = 0;
        runtime.qualityCtrl.drsMsWindow = 0;
      }
    }

    if (runtime.diagResetTimer >= 1.5 && runtime.fpsEma >= 18) {
      runtime.diagResetTimer = 0;
      const td = runtime.terrainMgr?.consumeDiagnostics();
      const vd = runtime.vegetation?.consumeDiagnostics();
      if (td) runtime.perfSample.terrainCacheSize = td.cacheSize;
      if (vd) {
        runtime.perfSample.foliageCacheSize = vd.chunkCacheSize;
        runtime.perfSample.grassCount = vd.grassCount;
        runtime.perfSample.colliderCells = vd.colliderCells;
      }
      runtime.perfSample.terrainBuilds = 0;
      runtime.perfSample.terrainWorkerBuilds = 0;
      runtime.perfSample.terrainEvictions = 0;
      runtime.perfSample.terrainRecenters = 0;
      runtime.perfSample.foliageBakes = 0;
      runtime.perfSample.foliageEvictions = 0;
      runtime.perfSample.foliageVisRebuilds = 0;
      runtime.perfSample.grassRebuilds = 0;
      runtime.shadowUpdatesWindow = 0;
      runtime.programsDeltaWindow = 0;
      runtime.qualityCtrl.drsMsWindow = 0;
    }
  }
}
