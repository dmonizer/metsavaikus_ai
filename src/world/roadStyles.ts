export type RoadKind = 'gravel_road' | 'forest_track' | 'single_track';

export interface RoadStyleSpec {
  readonly kind: RoadKind;
  readonly isTrail: boolean;
  readonly biomeLabel: string;
  readonly debugLabel: string;
  readonly biomeRadius: number;
  readonly halfWidth: number;
  readonly shoulderOuter: number;
  readonly segmentBoundsPad: number;
  readonly gridMargin: number;
  readonly culvertThreshold: number;
  readonly culvertDeckHalf: number;
  readonly culvertPipeRadius: number;
  readonly culvertPipeLength: number;
  readonly culvertMinCover: number;
  readonly treeClearance: number;
  readonly bushClearance: number;
  readonly understoryClearance: number;
  readonly propClearance: number;
  readonly opennessInner: number;
  readonly opennessOuter: number;
  readonly opennessPeak: number;
}

export const FOREST_TRACK_RUT_OFFSET = 0.8;
export const FOREST_TRACK_RUT_HALF_WIDTH = 0.34;
export const FOREST_TRACK_CENTER_MAX = 0.48;

export const ROAD_HILLSIDE_CANT_THRESHOLD = 0.01;
export const ROAD_HILLSIDE_TARGET_CANT = 0.006;
export const ROAD_HILLSIDE_GRAVEL_MAX_REACH = 17.0;
export const ROAD_HILLSIDE_TRACK_MAX_REACH = 12.0;

export const ROAD_FIELD_RESOLUTION = 512;
export const ROAD_FIELD_SPAN_METERS = 128;
export const ROAD_FIELD_TEXEL_METERS = ROAD_FIELD_SPAN_METERS / ROAD_FIELD_RESOLUTION;
export const ROAD_FIELD_RECENTER_THRESHOLD = 16;
export const ROAD_FIELD_SNAP_METERS = 4;
export const ROAD_FIELD_MAX_DIST_GRAVEL = 8.0;
export const ROAD_FIELD_MAX_DIST_TRACK = 6.0;
export const ROAD_FIELD_MAX_DIST_SINGLE = 4.0;

export const ROAD_STYLES: Record<RoadKind, RoadStyleSpec> = {
  gravel_road: {
    kind: 'gravel_road',
    isTrail: false,
    biomeLabel: 'Kruusatee',
    debugLabel: 'Gravel Road',
    biomeRadius: 4.8,
    halfWidth: 3.05,
    shoulderOuter: 3.7,
    segmentBoundsPad: 11,
    gridMargin: 15,
    culvertThreshold: 4.25,
    culvertDeckHalf: 3.85,
    culvertPipeRadius: 0.36,
    culvertPipeLength: 9.2,
    culvertMinCover: 0.82,
    treeClearance: 6.0,
    bushClearance: 4.6,
    understoryClearance: 3.5,
    propClearance: 4.5,
    opennessInner: 6.6,
    opennessOuter: 12.2,
    opennessPeak: 1.0,
  },
  forest_track: {
    kind: 'forest_track',
    isTrail: true,
    biomeLabel: 'Metsatee',
    debugLabel: 'Forest Track',
    biomeRadius: 3.0,
    halfWidth: 1.48,
    shoulderOuter: 2.05,
    segmentBoundsPad: 7,
    gridMargin: 11,
    culvertThreshold: 2.45,
    culvertDeckHalf: 2.15,
    culvertPipeRadius: 0.27,
    culvertPipeLength: 5.4,
    culvertMinCover: 0.58,
    treeClearance: 3.15,
    bushClearance: 2.55,
    understoryClearance: 1.85,
    propClearance: 2.8,
    opennessInner: 2.6,
    opennessOuter: 5.4,
    opennessPeak: 0.68,
  },
  single_track: {
    kind: 'single_track',
    isTrail: true,
    biomeLabel: 'Metsarada',
    debugLabel: 'Single Track',
    biomeRadius: 2.0,
    halfWidth: 0.42,
    shoulderOuter: 0.9,
    segmentBoundsPad: 5,
    gridMargin: 8,
    culvertThreshold: 1.45,
    culvertDeckHalf: 1.25,
    culvertPipeRadius: 0.22,
    culvertPipeLength: 3.4,
    culvertMinCover: 0.48,
    treeClearance: 1.55,
    bushClearance: 1.35,
    understoryClearance: 0.95,
    propClearance: 1.5,
    opennessInner: 1.0,
    opennessOuter: 2.4,
    opennessPeak: 0.24,
  },
};

export function resolveRoadKind(kindOrIsTrail: RoadKind | boolean): RoadKind {
  if (typeof kindOrIsTrail === 'boolean') {
    return kindOrIsTrail ? 'forest_track' : 'gravel_road';
  }
  return kindOrIsTrail;
}

export function getRoadStyle(kindOrIsTrail: RoadKind | boolean): RoadStyleSpec {
  return ROAD_STYLES[resolveRoadKind(kindOrIsTrail)];
}

export function evaluateForestTrackMedianPatch(x: number, z: number): number {
  const raw =
    Math.sin(x * 0.55 + Math.cos(z * 0.48)) * 0.42 +
    Math.cos(x * 1.35 - z * 1.18) * 0.34 +
    Math.sin(x * 2.75 + z * 2.35) * 0.24;
  const norm = raw * 0.5 + 0.5;
  return norm < 0 ? 0 : norm > 1 ? 1 : norm;
}

function quinticSmoothstep01(t: number): number {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export interface RoadHillsideCutResult {
  height: number;
  weight: number;
}

export function evaluateRoadHillsideCut(
  baseH: number,
  centerH: number,
  dist: number,
  cant: number,
  kind: RoadKind
): RoadHillsideCutResult {
  if (kind === 'single_track' || cant <= 0.008) {
    return { height: baseH, weight: 0 };
  }

  const flatHalf = kind === 'gravel_road' ? 3.25 : 1.65;
  const edgeDrop = cant * flatHalf;
  const isUphillCut = baseH > centerH;
  const bankSpan =
    kind === 'gravel_road'
      ? Math.min(isUphillCut ? 13.5 : 11.5, (isUphillCut ? 4.8 : 4.2) + edgeDrop * (isUphillCut ? 5.2 : 4.4))
      : Math.min(isUphillCut ? 10.0 : 8.5, (isUphillCut ? 3.4 : 3.0) + edgeDrop * (isUphillCut ? 4.8 : 4.0));

  const outer = flatHalf + bankSpan;
  if (dist >= outer) {
    return { height: baseH, weight: 0 };
  }

  const targetCant = Math.min(cant, ROAD_HILLSIDE_TARGET_CANT);
  const requiredFlatten = Math.min(0.985, (cant - targetCant) / cant);
  const activate = quinticSmoothstep01((cant - 0.008) / 0.006);
  const flattenStrength = requiredFlatten * activate;
  if (flattenStrength <= 0.001) {
    return { height: baseH, weight: 0 };
  }

  const profileWeight =
    dist <= flatHalf ? 1 : 1 - quinticSmoothstep01((dist - flatHalf) / Math.max(0.5, bankSpan));
  const weight = flattenStrength * profileWeight;
  return {
    height: baseH + (centerH - baseH) * weight,
    weight,
  };
}

export interface RoadFieldSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  kind: RoadKind;
}

export function bakeRoadFieldBuffer(
  segments: readonly RoadFieldSegment[],
  originX: number,
  originZ: number,
  outBytes: Uint8Array,
  resolution = ROAD_FIELD_RESOLUTION,
  spanMeters = ROAD_FIELD_SPAN_METERS
): void {
  outBytes.fill(255);
  const texelSize = spanMeters / resolution;
  const invTexel = 1 / texelSize;
  const maxX = originX + spanMeters;
  const maxZ = originZ + spanMeters;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const channel = seg.kind === 'gravel_road' ? 0 : seg.kind === 'forest_track' ? 1 : 2;
    const maxDist =
      channel === 0
        ? ROAD_FIELD_MAX_DIST_GRAVEL
        : channel === 1
          ? ROAD_FIELD_MAX_DIST_TRACK
          : ROAD_FIELD_MAX_DIST_SINGLE;
    const invMaxDist = 255 / maxDist;
    const maxDistSq = maxDist * maxDist;

    const segMinX = Math.min(seg.ax, seg.bx) - maxDist;
    const segMaxX = Math.max(seg.ax, seg.bx) + maxDist;
    if (segMaxX < originX || segMinX > maxX) continue;
    const segMinZ = Math.min(seg.az, seg.bz) - maxDist;
    const segMaxZ = Math.max(seg.az, seg.bz) + maxDist;
    if (segMaxZ < originZ || segMinZ > maxZ) continue;

    const tx0 = Math.max(0, Math.floor((segMinX - originX) * invTexel));
    const tx1 = Math.min(resolution - 1, Math.ceil((segMaxX - originX) * invTexel));
    const tz0 = Math.max(0, Math.floor((segMinZ - originZ) * invTexel));
    const tz1 = Math.min(resolution - 1, Math.ceil((segMaxZ - originZ) * invTexel));

    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const lenSq = dx * dx + dz * dz;
    const invLenSq = lenSq > 1e-6 ? 1 / lenSq : 0;

    for (let tz = tz0; tz <= tz1; tz++) {
      const wz = originZ + (tz + 0.5) * texelSize;
      const pz = wz - seg.az;
      const rowBase = tz * resolution * 4;
      for (let tx = tx0; tx <= tx1; tx++) {
        const wx = originX + (tx + 0.5) * texelSize;
        const px = wx - seg.ax;
        let t = (px * dx + pz * dz) * invLenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const ex = px - dx * t;
        const ez = pz - dz * t;
        const dSq = ex * ex + ez * ez;
        if (dSq >= maxDistSq) continue;
        const encoded = Math.min(254, Math.round(Math.sqrt(dSq) * invMaxDist));
        const off = rowBase + tx * 4 + channel;
        if (encoded < outBytes[off]) {
          outBytes[off] = encoded;
        }
      }
    }
  }
}
