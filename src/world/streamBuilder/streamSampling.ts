import { smoothstep } from '../terrainRelief';
import type { StreamBlueprint } from '../worldBlueprint';

export interface DenseStreamSample {
  x: number;
  z: number;
  waterY: number;
  halfWidth: number;
  leftHalfW: number;
  rightHalfW: number;
  depth: number;
  slope: number;
  /** Local turning rate in rad/m (higher in bends/curves, near 0 in straight stretches). */
  curvature: number;
  /** 1 inside a road/trail culvert pipe embankment, 0 in open stream. */
  culvertMask: number;
  flowX: number;
  flowZ: number;
  perpX: number;
  perpZ: number;
  accumDist: number;
  distFromEnd: number;
  progress: number;
}

export function lateralOffset(s: DenseStreamSample, frac: number): number {
  return frac < 0 ? frac * s.leftHalfW : frac * s.rightHalfW;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Resamples a coarse StreamBlueprint polyline into a smooth ~0.44m-step centerline
 * while strictly preserving monotonic downhill waterY.
 */
export function resampleStreamCenterline(stream: StreamBlueprint, streamIndex: number): DenseStreamSample[] {
  const src = stream.points;
  const n = src.length;
  const raw: Array<{
    x: number;
    z: number;
    waterY: number;
    halfWidth: number;
    depth: number;
    progress: number;
  }> = [];

  for (let i = 0; i < n - 1; i++) {
    const p0 = src[Math.max(0, i - 1)];
    const p1 = src[i];
    const p2 = src[i + 1];
    const p3 = src[Math.min(n - 1, i + 2)];
    const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const subSteps = Math.max(4, Math.min(28, Math.round(segLen / 0.44)));

    for (let s = 0; s < subSteps; s++) {
      const t = s / subSteps;
      const x = catmullRom(p0.x, p1.x, p2.x, p3.x, t);
      const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);
      const waterY = p1.waterY + (p2.waterY - p1.waterY) * t;
      const halfWidth = p1.halfWidth + (p2.halfWidth - p1.halfWidth) * t;
      const depth = p1.depth + (p2.depth - p1.depth) * t;
      const progress = (i + t) / (n - 1);
      raw.push({ x, z, waterY, halfWidth, depth, progress });
    }
  }
  const last = src[n - 1];
  raw.push({
    x: last.x,
    z: last.z,
    waterY: last.waterY,
    halfWidth: last.halfWidth,
    depth: last.depth,
    progress: 1,
  });

  const dists = new Float64Array(raw.length);
  for (let i = 1; i < raw.length; i++) {
    dists[i] = dists[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].z - raw[i - 1].z);
  }
  const totalDist = dists[raw.length - 1];
  const phaseL = streamIndex * 2.17 + 0.65;
  const phaseR = streamIndex * 3.41 + 2.30;

  const out: DenseStreamSample[] = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const prev = raw[Math.max(0, i - 1)];
    const next = raw[Math.min(raw.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const dl = Math.hypot(dx, dz) || 1;
    const flowX = dx / dl;
    const flowZ = dz / dl;

    const iBack = Math.max(0, i - 3);
    const iFwd = Math.min(raw.length - 1, i + 3);
    const spanDist = Math.max(0.4, dists[iFwd] - dists[iBack]);
    const slope = Math.max(0, (raw[iBack].waterY - raw[iFwd].waterY) / spanDist);

    // Local turning curvature (rad/m) so curves flow visibly faster than straight sections
    const iCurveA = Math.max(0, i - 4);
    const iCurveB = Math.min(raw.length - 1, i + 4);
    const prevTanX = raw[i].x - raw[iCurveA].x;
    const prevTanZ = raw[i].z - raw[iCurveA].z;
    const nextTanX = raw[iCurveB].x - raw[i].x;
    const nextTanZ = raw[iCurveB].z - raw[i].z;
    const lenA = Math.hypot(prevTanX, prevTanZ);
    const lenB = Math.hypot(nextTanX, nextTanZ);
    let curvature = 0;
    if (lenA > 0.25 && lenB > 0.25) {
      const dot = (prevTanX * nextTanX + prevTanZ * nextTanZ) / (lenA * lenB);
      const cross = (prevTanX * nextTanZ - prevTanZ * nextTanX) / (lenA * lenB);
      const turnRad = Math.abs(Math.atan2(cross, Math.max(-1, Math.min(1, dot))));
      const curveSpan = Math.max(0.8, dists[iCurveB] - dists[iCurveA]);
      curvature = turnRad / curveSpan;
    }

    // Check whether this centerline sample passes under a road/trail culvert drainage pipe
    let culvertMask = 0;
    const culverts = stream.culverts;
    if (culverts && culverts.length > 0) {
      for (let cIdx = 0; cIdx < culverts.length; cIdx++) {
        const cv = culverts[cIdx];
        const cd = Math.hypot(raw[i].x - cv.x, raw[i].z - cv.z);
        const halfPipe = cv.pipeLength * 0.5;
        if (cd < halfPipe + 0.45) {
          const m = 1 - smoothstep(halfPipe - 0.85, halfPipe + 0.35, cd);
          if (m > culvertMask) culvertMask = m;
        }
      }
    }

    const distFromEnd = totalDist - dists[i];
    // Organic asymmetric bank width variation (pinched rocky narrows + widened natural pools),
    // tapering cleanly to symmetric 1.0 over the final 8m before the lake/bog mouth.
    const wobbleEnv = smoothstep(2.0, 9.5, distFromEnd) * smoothstep(0.0, 2.5, dists[i]) * (1 - culvertMask);
    const dist = dists[i];
    const leftWobble =
      1 +
      wobbleEnv *
        (Math.sin(dist * 0.42 + phaseL) * 0.16 + Math.sin(dist * 1.07 + phaseL * 1.9) * 0.08);
    const rightWobble =
      1 +
      wobbleEnv *
        (Math.sin(dist * 0.37 + phaseR) * 0.16 + Math.cos(dist * 0.94 + phaseR * 1.5) * 0.08);

    out[i] = {
      x: raw[i].x,
      z: raw[i].z,
      waterY: raw[i].waterY,
      halfWidth: raw[i].halfWidth,
      leftHalfW: raw[i].halfWidth * leftWobble,
      rightHalfW: raw[i].halfWidth * rightWobble,
      depth: raw[i].depth,
      slope,
      curvature,
      culvertMask,
      flowX,
      flowZ,
      perpX: -flowZ,
      perpZ: flowX,
      accumDist: dist,
      distFromEnd,
      progress: raw[i].progress,
    };
  }

  return out;
}
