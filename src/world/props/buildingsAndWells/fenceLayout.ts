import { ROAD_STYLES, type RoadKind } from '../../roadStyles';
import type { RoadDistanceInfo } from '../../terrainMath';

export interface FenceGateSpan {
  startS: number;
  endS: number;
  kind: RoadKind;
}

export interface FenceLayoutResult {
  fenceSpans: Array<{ startS: number; endS: number }>;
  gates: FenceGateSpan[];
}

function fenceGateHalfClearance(kind: RoadKind): number {
  const style = ROAD_STYLES[kind];
  if (kind === 'gravel_road') return style.halfWidth + 0.55;
  if (kind === 'forest_track') return style.halfWidth + 0.45;
  return style.halfWidth + 0.55;
}

function fenceGateMinWidth(kind: RoadKind): number {
  if (kind === 'gravel_road') return 4.6;
  if (kind === 'forest_track') return 3.0;
  return 1.6;
}

function roadKindRank(kind: RoadKind): number {
  if (kind === 'gravel_road') return 2;
  if (kind === 'forest_track') return 1;
  return 0;
}

export function computeFenceRoadGateSpans(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  sampleRoad: (x: number, z: number) => RoadDistanceInfo
): FenceLayoutResult {
  const totalLen = Math.hypot(x1 - x0, z1 - z0);
  if (totalLen < 0.5) {
    return { fenceSpans: [], gates: [] };
  }
  const dx = (x1 - x0) / totalLen;
  const dz = (z1 - z0) / totalLen;
  const step = 0.4;
  const count = Math.max(2, Math.ceil(totalLen / step));

  const rawGates: FenceGateSpan[] = [];
  let runStart = -1;
  let runKind: RoadKind = 'single_track';

  for (let i = 0; i <= count; i++) {
    const s = (i / count) * totalLen;
    const px = x0 + dx * s;
    const pz = z0 + dz * s;
    const info = sampleRoad(px, pz);
    const hitsRoad = info.dist <= fenceGateHalfClearance(info.kind);
    if (hitsRoad) {
      if (runStart < 0) {
        runStart = s;
        runKind = info.kind;
      } else if (roadKindRank(info.kind) > roadKindRank(runKind)) {
        runKind = info.kind;
      }
    } else if (runStart >= 0) {
      rawGates.push({ startS: runStart, endS: s, kind: runKind });
      runStart = -1;
    }
  }
  if (runStart >= 0) {
    rawGates.push({ startS: runStart, endS: totalLen, kind: runKind });
  }

  const expanded: FenceGateSpan[] = rawGates.map((g) => {
    const pad = 0.35;
    let startS = Math.max(0, g.startS - pad);
    let endS = Math.min(totalLen, g.endS + pad);
    const minW = Math.min(totalLen, fenceGateMinWidth(g.kind));
    if (endS - startS < minW) {
      const center = (startS + endS) * 0.5;
      startS = Math.max(0, center - minW * 0.5);
      endS = Math.min(totalLen, startS + minW);
      if (endS - startS < minW) {
        startS = Math.max(0, endS - minW);
      }
    }
    return { startS, endS, kind: g.kind };
  });

  const gates: FenceGateSpan[] = [];
  for (const g of expanded) {
    const prev = gates[gates.length - 1];
    if (prev && g.startS - prev.endS < 1.1) {
      prev.endS = Math.max(prev.endS, g.endS);
      if (roadKindRank(g.kind) > roadKindRank(prev.kind)) {
        prev.kind = g.kind;
      }
    } else {
      gates.push({ ...g });
    }
  }

  const fenceSpans: Array<{ startS: number; endS: number }> = [];
  let cursor = 0;
  for (const g of gates) {
    if (g.startS - cursor >= 0.75) {
      fenceSpans.push({ startS: cursor, endS: g.startS });
    }
    cursor = g.endS;
  }
  if (totalLen - cursor >= 0.75) {
    fenceSpans.push({ startS: cursor, endS: totalLen });
  }

  return { fenceSpans, gates };
}
