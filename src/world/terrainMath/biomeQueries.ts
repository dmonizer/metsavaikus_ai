import type { WorldBlueprint } from '../worldBlueprint';
import { ROAD_STYLES } from '../roadStyles';
import { smoothNoise, smoothstep } from '../terrainRelief';
import { getLakeSampleAt, getNearestSwampIsland, getStreamSampleAt, getSwampFactor } from './hydrography';
import { distToRoadDetail, getNearestBuildingPad } from './roadQueries';

export type BiomeId = 'village' | 'abandoned' | 'swamp' | 'island' | 'road' | 'thicket' | 'forest';

export function getThicketFactor(x: number, z: number, bp: WorldBlueprint): number {
  const n = smoothNoise(x * 0.015 + bp.thicketPhaseX, z * 0.015 + bp.thicketPhaseZ);
  return smoothstep(0.56, 0.82, n);
}

export function getBiomeInfo(x: number, z: number, bp: WorldBlueprint): { id: BiomeId; label: string } {
  const padInfo = getNearestBuildingPad(x, z, bp);
  if (padInfo.pad && padInfo.dist < padInfo.pad.clearingRadius + 10) {
    const p = padInfo.pad;
    if (p.kind === 'forest_hut') {
      return { id: 'abandoned', label: p.label };
    }
    if (p.villageIndex >= 0) {
      const v = bp.villages[p.villageIndex];
      return {
        id: v.abandoned || p.abandoned ? 'abandoned' : 'village',
        label: v.estonianLabel,
      };
    }
    return {
      id: p.abandoned ? 'abandoned' : 'village',
      label: p.label,
    };
  }

  const isl = getNearestSwampIsland(x, z, bp);
  if (isl.island && isl.islandMask > 0.42) {
    return { id: 'island', label: isl.island.name };
  }

  const swamp = getSwampFactor(x, z, bp);
  if (swamp > 0.42) return { id: 'swamp', label: 'Kõrgesoo raba' };

  const roadInfo = distToRoadDetail(x, z, bp);
  const roadStyle = ROAD_STYLES[roadInfo.kind];
  if (roadInfo.dist < roadStyle.biomeRadius) {
    return { id: 'road', label: roadStyle.biomeLabel };
  }

  const lake = getLakeSampleAt(x, z, bp);
  if (lake && lake.normDist < 1.18) {
    return { id: 'forest', label: lake.lake.name };
  }

  const stream = getStreamSampleAt(x, z, bp);
  if (stream && stream.dist < stream.halfWidth + 8) {
    return { id: 'forest', label: stream.stream.name };
  }

  if (getThicketFactor(x, z, bp) > 0.52) return { id: 'thicket', label: 'Tihe kuusik' };
  return { id: 'forest', label: 'Metsavaikus' };
}
