import { ROAD_STYLES } from '../roadStyles';
import {
  type BogLobeBlueprint,
  type HillMassifBlueprint,
  type WorldBounds2D,
} from '../terrainRelief';
import { distToRoadSegments, roadKindPriority, sampleBaseDryTerrain } from './terrainSampling';
import type { RoadKind, RoadSegmentBlueprint, StreamBlueprint } from './types';

export function populateStreamCulverts(
  streams: readonly StreamBlueprint[],
  roadSegments: readonly RoadSegmentBlueprint[],
  hills: readonly HillMassifBlueprint[],
  bogLobes: readonly BogLobeBlueprint[],
  bogBounds: WorldBounds2D
): void {
  if (roadSegments.length === 0) return;

  for (let sIdx = 0; sIdx < streams.length; sIdx++) {
    const st = streams[sIdx];
    st.culverts.length = 0;
    const pts = st.points;
    if (pts.length < 2) continue;

    interface CrossingHit {
      x: number;
      z: number;
      waterY: number;
      flowX: number;
      flowZ: number;
      roadDist: number;
      roadKind: RoadKind;
    }
    let currentRun: CrossingHit[] = [];

    const flushRun = (): void => {
      if (currentRun.length === 0) return;
      let best = currentRun[0];
      let highestKind: RoadKind = best.roadKind;
      for (let i = 1; i < currentRun.length; i++) {
        const c = currentRun[i];
        if (roadKindPriority(c.roadKind) > roadKindPriority(highestKind)) {
          highestKind = c.roadKind;
        }
        if (c.roadDist < best.roadDist) best = c;
      }
      const style = ROAD_STYLES[highestKind];
      const baseGround = sampleBaseDryTerrain(best.x, best.z, hills, bogLobes, bogBounds);
      const coverAllowance = highestKind === 'gravel_road' ? 0.28 : 0.16;
      const roadY = Math.max(baseGround, best.waterY + style.culvertPipeRadius * 2 + coverAllowance);

      const tooClose = st.culverts.some((c) => Math.hypot(c.x - best.x, c.z - best.z) < 12);
      if (!tooClose) {
        st.culverts.push({
          x: best.x,
          z: best.z,
          flowX: best.flowX,
          flowZ: best.flowZ,
          waterY: best.waterY,
          roadY,
          pipeRadius: style.culvertPipeRadius,
          pipeLength: style.culvertPipeLength,
          isTrail: style.isTrail,
          roadKind: highestKind,
        });
      }
      currentRun = [];
    };

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(2, Math.ceil(segLen / 1.2));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const progress = (i + t) / (pts.length - 1);
        if (progress > 0.9) {
          flushRun();
          continue;
        }
        const px = a.x + (b.x - a.x) * t;
        const pz = a.z + (b.z - a.z) * t;
        const r = distToRoadSegments(px, pz, roadSegments);
        const threshold = ROAD_STYLES[r.kind].culvertThreshold;
        if (r.dist < threshold) {
          let fx = a.flowX + (b.flowX - a.flowX) * t;
          let fz = a.flowZ + (b.flowZ - a.flowZ) * t;
          const fl = Math.hypot(fx, fz) || 1;
          fx /= fl;
          fz /= fl;
          currentRun.push({
            x: px,
            z: pz,
            waterY: a.waterY + (b.waterY - a.waterY) * t,
            flowX: fx,
            flowZ: fz,
            roadDist: r.dist,
            roadKind: r.kind,
          });
        } else {
          flushRun();
        }
      }
    }
    flushRun();
  }
}
