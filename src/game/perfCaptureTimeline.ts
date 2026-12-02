import type { CapturedFrame } from './perfCapture';

export interface CaptureMeasurements {
  gpuTimerSupported: boolean;
  gpu: Array<{ elapsedMs: number; mainGpuMs: number; reflectionGpuMs: number }>;
  shaderEvents: Array<{ elapsedMs: number; operation: string; wallMs: number }>;
  events: Array<{ elapsedMs: number; label: string }>;
}

function rounded(value: number) {
  return Math.round(value * 10) / 10;
}

export function captureTimeline(frames: CapturedFrame[], measurements?: CaptureMeasurements) {
  const groups = new Map<number, CapturedFrame[]>();
  const gpuByStart = new Map(measurements?.gpu.map(sample => [sample.elapsedMs, sample]));
  for (const frame of frames) {
    const second = Math.floor((frame.elapsedMs - frame.timingsMs.frame) / 1000);
    const group = groups.get(second);
    if (group) group.push(frame);
    else groups.set(second, [frame]);
  }
  return Array.from(groups, ([second, group]) => {
    const last = group[group.length - 1];
    const duration = group.reduce((sum, f) => sum + f.timingsMs.frame, 0);
    const mean = (read: (f: CapturedFrame) => number) =>
      rounded(group.reduce((sum, f) => sum + read(f), 0) / group.length);
    const delta = (field: string, key: string) => group.reduce((sum, f) => {
      const row = f.diagnostics?.[field] as Record<string, number> | undefined;
      return sum + (row?.[key] ?? 0);
    }, 0);
    const gpu = group.flatMap(f => gpuByStart.get(Number(f.diagnostics?.frameStartMs)) ?? []);
    const diag = last.diagnostics;
    return {
      second, frames: group.length, fps: rounded(group.length * 1000 / duration),
      maxFrameMs: Math.max(...group.map(f => f.timingsMs.frame)),
      meanMs: Object.fromEntries((Object.keys(last.timingsMs) as Array<keyof CapturedFrame['timingsMs']>)
        .map(key => [key, mean(f => f.timingsMs[key])])),
      gpuSamples: gpu.length,
      mainGpuMs: gpu.length ? rounded(gpu.reduce((sum, f) => sum + f.mainGpuMs, 0) / gpu.length) : null,
      reflectionGpuMs: gpu.length ? rounded(gpu.reduce((sum, f) => sum + f.reflectionGpuMs, 0) / gpu.length) : null,
      reflectedFrames: group.filter(f => f.reflected).length,
      shadowFrames: group.filter(f => f.diagnostics?.shadowUpdateRequested).length,
      position: last.context.position.map(rounded), chunk: diag?.chunk, biome: diag?.biome,
      pixelRatio: last.context.pixelRatio, calls: mean(f => f.context.calls), triangles: mean(f => f.context.triangles),
      trees: last.context.trees, grass: last.context.grass, programs: diag?.programs,
      visibleChunks: diag?.visibleChunks, lodCounts: diag?.lodCounts,
      foliageCalls: diag?.foliageDrawCalls, foliageTriangles: diag?.foliageDrawTriangles,
      foliageSubmitMs: mean(f => Number(f.diagnostics?.foliageSubmitMs ?? 0)),
      terrainBuilds: delta('terrainDelta', 'geoBuilds'), workerBuilds: delta('terrainDelta', 'workerBuilds'),
      foliageBakes: delta('foliageDelta', 'chunkBakes'), foliageRebuilds: delta('foliageDelta', 'visRebuilds'),
      grassRebuilds: delta('foliageDelta', 'grassRebuilds'),
    };
  });
}
