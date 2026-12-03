import { getActiveBlueprint, getTerrainHeight, SWAMP_WATER_Y } from '../terrainMath';
import { PropSharedAssets } from './propMaterials';
import { PropBuildContext } from './propTypes';
import { createLogHouseBuilder, type LogHouseOptions } from './buildingsAndWells/logHouseBuilder';
import { createSplitPoleFenceBuilder } from './buildingsAndWells/splitPoleFence';
import { buildWaterWell } from './buildingsAndWells/waterWell';

export {
  computeFenceRoadGateSpans,
  type FenceGateSpan,
  type FenceLayoutResult,
} from './buildingsAndWells/fenceLayout';

export interface BuildingsSystem {
  buildEstonianLogHouse: (
    x: number,
    z: number,
    rotY: number,
    opts?: LogHouseOptions
  ) => void;
  buildSplitPoleFence: (x0: number, z0: number, x1: number, z1: number) => void;
}

export function buildBuildingsAndWells(
  ctx: PropBuildContext,
  assets: PropSharedAssets
): BuildingsSystem {
  const bp = getActiveBlueprint();
  const { buildEstonianLogHouse } = createLogHouseBuilder(ctx, assets);
  const { buildSplitPoleFence } = createSplitPoleFenceBuilder(ctx, assets, bp);

  for (let vi = 0; vi < bp.villages.length; vi++) {
    const v = bp.villages[vi];
    for (const b of v.buildings) {
      buildEstonianLogHouse(v.x + b.offsetX, v.z + b.offsetZ, b.rotY, {
        w: b.w,
        d: b.d,
        h: b.h,
        roofStyle: b.roofStyle === 'shingle' ? 'shingle' : 'thatch',
        warmWood: !b.abandoned && b.decayState === 'intact',
        porch: !b.abandoned && b.decayState === 'intact',
        abandoned: b.abandoned,
        decayState: b.decayState,
        name: b.label,
        pantry: b === v.buildings[0],
      });
    }
    if (!v.abandoned && v.buildings.length > 0) {
      const b0 = v.buildings[0];
      const fx = v.x + b0.offsetX;
      const fz = v.z + b0.offsetZ;
      const cosR = Math.cos(b0.rotY);
      const sinR = Math.sin(b0.rotY);
      const toYard = (lx: number, lz: number): [number, number] => [
        fx + lx * cosR + lz * sinR,
        fz - lx * sinR + lz * cosR,
      ];
      const [bx0, bz0] = toYard(-9.5, -8.5);
      const [bx1, bz1] = toYard(9.5, -8.5);
      const [sx1, sz1] = toYard(-9.5, 6.5);
      buildSplitPoleFence(bx0, bz0, bx1, bz1);
      buildSplitPoleFence(bx0, bz0, sx1, sz1);
    }
    if (v.hasWell) {
      buildWaterWell(ctx, assets, v.x + v.wellOffsetX, v.z + v.wellOffsetZ, v.name, v.abandoned);
    }
  }

  for (const isl of bp.swampIslands) {
    if (!isl.hut) continue;
    buildEstonianLogHouse(isl.x, isl.z, isl.hut.rotY, {
      w: isl.hut.w,
      d: isl.hut.d,
      h: isl.hut.h,
      roofStyle: isl.hut.decayState === 'intact' ? 'shingle' : 'thatch',
      abandoned: true,
      decayState: isl.hut.decayState,
      porch: isl.hut.decayState === 'intact',
      name: `${isl.name} — ${isl.hut.label}`,
    });

    const wellX = isl.x + Math.cos(isl.hut.rotY + 0.7) * (isl.hut.w * 0.5 + 3.2);
    const wellZ = isl.z + Math.sin(isl.hut.rotY + 0.7) * (isl.hut.d * 0.5 + 3.2);
    if (getTerrainHeight(wellX, wellZ) > SWAMP_WATER_Y + 0.08) {
      const isDecrepit = isl.hut.decayState !== 'intact';
      buildWaterWell(ctx, assets, wellX, wellZ, isl.name, isDecrepit);
    }
  }

  for (const fh of bp.forestHuts) {
    buildEstonianLogHouse(fh.x, fh.z, fh.rotY, {
      w: fh.w,
      d: fh.d,
      h: fh.h,
      roofStyle: fh.roofStyle === 'shingle' ? 'shingle' : 'thatch',
      warmWood: false,
      abandoned: true,
      decayState: fh.decayState,
      porch: false,
      name: fh.name,
      pantry: false,
    });
  }

  for (const site of bp.majorStructures) {
    buildEstonianLogHouse(site.x, site.z, site.rotY, {
      w: Math.min(12, site.footprintW),
      d: Math.min(8, site.footprintD),
      h: 3.1,
      roofStyle: 'shingle',
      warmWood: false,
      abandoned: site.decayState !== 'intact',
      decayState: site.decayState,
      porch: false,
      name: site.name,
      pantry: false,
    });
  }

  return { buildEstonianLogHouse, buildSplitPoleFence };
}
