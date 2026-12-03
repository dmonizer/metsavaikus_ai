import type { DebugPerfPoint, DebugPerfSnapshot } from '../../../game/debugTypes';
import { classifyBottleneck, type FramePerfSample } from '../../../game/perfLogger';
import type { DebugControllerDeps } from './debugControllerTypes';

export interface DebugPerfSnapshotHost {
  readonly deps: Pick<
    DebugControllerDeps,
    'perfSample' | 'renderer' | 'getHasLivePerfSample' | 'getCurrentDpr' | 'getLastFogCullDist'
  >;
  readonly perfHistory: readonly DebugPerfPoint[];
}

export function createInitialPerfSample(
  gpu: { isSoftwareGl: boolean; isLowPowerGpu: boolean; gpuRenderer: string },
  currentDpr: number
): FramePerfSample {
  return {
    nowMs: 0,
    rawDtMs: 0,
    fpsEma: 60,
    fpsInstant: 60,
    playerMs: 0,
    propsMs: 0,
    skyMs: 0,
    terrainMs: 0,
    vegMs: 0,
    minimapMs: 0,
    renderMs: 0,
    tickCpuMs: 0,
    externalWaitMs: 0,
    pos: [0, 0, 0],
    chunk: [0, 0],
    biome: '',
    heading: '',
    timeOfDay: '09:15',
    weather: 'clear',
    wind: 0,
    flashlightOn: false,
    sunCastShadow: false,
    isSoftwareGl: gpu.isSoftwareGl,
    calls: 0,
    triangles: 0,
    points: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    visibleChunks: 0,
    lodCounts: [0, 0, 0],
    treesRendered: 0,
    foliageRendered: 0,
    terrainCacheSize: 0,
    terrainBuilds: 0,
    terrainWorkerBuilds: 0,
    terrainEvictions: 0,
    terrainRecenters: 0,
    foliageCacheSize: 0,
    foliageBakes: 0,
    foliageEvictions: 0,
    foliageVisRebuilds: 0,
    grassRebuilds: 0,
    grassCount: 0,
    colliderCells: 0,
    jsHeapMB: null,
    gpuRenderer: gpu.gpuRenderer,
    pixelRatio: currentDpr,
    backbufferPx: [0, 0],
    antialias: false,
    shadowUpdates: 0,
    fogCullDist: 225,
    culledInstances: 0,
    candidateInstances: 0,
    overlays: 'none',
    lowPowerGpu: gpu.isLowPowerGpu,
    programsDelta: 0,
    drsMs: 0,
  };
}

export function buildDebugPerfSnapshot(host: DebugPerfSnapshotHost): DebugPerfSnapshot | null {
  if (!host.deps.getHasLivePerfSample()) return null;
  const s = host.deps.perfSample;
  return {
    fpsEma: s.fpsEma,
    fpsInstant: s.fpsInstant,
    rawDtMs: s.rawDtMs,
    tickCpuMs: s.tickCpuMs,
    externalWaitMs: s.externalWaitMs,
    renderMs: s.renderMs,
    terrainMs: s.terrainMs,
    vegMs: s.vegMs,
    skyMs: s.skyMs,
    propsMs: s.propsMs,
    playerMs: s.playerMs,
    minimapMs: s.minimapMs,
    bottleneck: classifyBottleneck(s),
    calls: s.calls,
    triangles: s.triangles,
    geometries: s.geometries,
    textures: s.textures,
    programs: s.programs,
    visibleChunks: s.visibleChunks,
    lodCounts: [...s.lodCounts],
    treesRendered: s.treesRendered,
    foliageRendered: s.foliageRendered,
    culledInstances: s.culledInstances ?? 0,
    candidateInstances: s.candidateInstances ?? 0,
    grassCount: s.grassCount,
    pixelRatio: s.pixelRatio ?? host.deps.getCurrentDpr(),
    backbufferPx: [
      s.backbufferPx?.[0] ?? host.deps.renderer.domElement.width,
      s.backbufferPx?.[1] ?? host.deps.renderer.domElement.height,
    ],
    fogCullDist: s.fogCullDist ?? host.deps.getLastFogCullDist(),
    jsHeapMB: s.jsHeapMB,
    overlays: s.overlays ?? 'none',
    history: host.perfHistory.slice(),
  };
}
