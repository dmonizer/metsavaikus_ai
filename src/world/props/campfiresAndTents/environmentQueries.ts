import { ShelterQuality } from '../../../game/survivalEngine';
import { containsFootprint } from '../../shelterGeometry';
import { clamp } from '../../terrainMath';
import {
  CampfireEntry,
  CampfireInfo,
  PropBuildContext,
  StructureAcousticsInfo,
  WorldEnvironmentAtPoint,
} from '../propTypes';

export function selectWorldEnvironmentAt(
  ctx: PropBuildContext,
  campfires: CampfireEntry[],
  px: number,
  pz: number
): WorldEnvironmentAtPoint {
  let shelter: ShelterQuality = 'outdoor';
  let shelterLabel: string | null = null;
  for (const area of ctx.shelters.footprints) {
    if (area.shelter && containsFootprint(area, px, pz, -0.1)) {
      shelter = area.shelter.quality;
      shelterLabel = area.shelter.label;
      break;
    }
  }

  let nearLitCampfireFactor = 0;
  let nearestCampfire: CampfireInfo | null = null;
  let nearestDistSq = 100;
  for (let i = 0; i < campfires.length; i++) {
    const cf = campfires[i];
    const dx = px - cf.x;
    const dz = pz - cf.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < nearestDistSq) {
      nearestDistSq = dSq;
      nearestCampfire = {
        id: cf.id,
        label: cf.label,
        x: cf.x,
        y: cf.y,
        z: cf.z,
        lit: cf.lit,
      };
    }
    if (cf.lit && dSq < 9.5 * 9.5) {
      const d = Math.sqrt(dSq);
      const factor = clamp(1 - (d - 1.5) / 7.5, 0, 1);
      if (factor > nearLitCampfireFactor) nearLitCampfireFactor = factor;
    }
  }

  return { shelter, shelterLabel, nearLitCampfireFactor, nearestCampfire };
}

export function selectStructureAcousticsAt(
  ctx: PropBuildContext,
  px: number,
  pz: number
): StructureAcousticsInfo {
  let nearestShelterDist = Infinity;
  let nearestRoofedDrainage: { x: number; y: number; z: number } | undefined;
  let nearestHasRoof = false;

  for (const s of ctx.structureMetas) {
    const dx = px - s.x;
    const dz = pz - s.z;
    const dEdge = Math.max(0, Math.hypot(dx, dz) - Math.max(s.halfW, s.halfD));
    if (dEdge < nearestShelterDist) {
      nearestShelterDist = dEdge;
      if (s.roofDrainagePoint) {
        nearestRoofedDrainage = s.roofDrainagePoint;
        nearestHasRoof = true;
      }
    }
  }

  for (const area of ctx.shelters.footprints) {
    const distApprox = Math.max(
      0,
      Math.hypot(px - area.x, pz - area.z) - Math.max(area.halfW, area.halfD)
    );
    if (distApprox < nearestShelterDist) {
      nearestShelterDist = distApprox;
    }

    if (containsFootprint(area, px, pz, -0.05)) {
      if (area.shelter?.quality === 'tent') {
        return {
          id: area.id,
          quality: 'tent',
          profileId: 'tent',
          enclosure: 0.58,
          roofCoverage: 1.0,
          hasRoof: true,
          roofMaterial: 'canvas',
          wallMaterial: 'canvas',
          condition: 'intact',
          portalOpenness: 0.28,
          abandoned: false,
          floorMaterial: 'forest_floor',
          nearestShelterDistanceM: 0,
          roofDrainagePoint: { x: area.x + 1.1, y: area.floorY + 0.8, z: area.z },
        };
      }

      const meta = ctx.structureMetas.find((m) => m.id === area.id);
      if (meta) {
        const doorOpen = meta.hasDoor && meta.getDoorOpen();
        const decay = meta.decay;
        const profileId =
          decay === 'ruins'
            ? 'outdoor'
            : decay === 'roofless'
              ? 'decrepit_missing_roof'
              : meta.abandoned || decay === 'sagging'
                ? 'drafty_hut'
                : 'wooden_house';
        const enclosure =
          decay === 'ruins' ? 0.35 : decay === 'roofless' ? 0.5 : decay === 'sagging' ? 0.68 : 0.92;
        const roofCoverage =
          decay === 'ruins' ? 0 : decay === 'roofless' ? 0.15 : decay === 'sagging' ? 0.72 : 1.0;
        const portalOpenness = !meta.hasDoor ? 0.85 : doorOpen ? 0.68 : 0.08;
        return {
          id: meta.id,
          quality: meta.abandoned || decay !== 'intact' ? 'drafty_hut' : 'warm_house',
          profileId,
          enclosure,
          roofCoverage,
          hasRoof: roofCoverage > 0.3,
          roofMaterial: meta.roofMaterial,
          wallMaterial: meta.wallMaterial,
          condition:
            decay === 'ruins'
              ? 'ruins'
              : meta.abandoned
                ? 'decrepit'
                : decay === 'sagging'
                  ? 'sagging'
                  : 'intact',
          portalOpenness,
          abandoned: meta.abandoned,
          floorMaterial: meta.abandoned || decay !== 'intact' ? 'decrepit_wooden_floor' : 'wooden_floor',
          nearestShelterDistanceM: 0,
          roofDrainagePoint: meta.roofDrainagePoint ?? nearestRoofedDrainage,
        };
      }
    }
  }

  return {
    id: null,
    quality: 'outdoor',
    profileId: 'outdoor',
    enclosure: 0,
    roofCoverage: 0,
    hasRoof: nearestShelterDist <= 30 && nearestHasRoof,
    roofMaterial: 'none',
    wallMaterial: 'none',
    condition: 'intact',
    portalOpenness: 1,
    abandoned: false,
    floorMaterial: 'forest_floor',
    nearestShelterDistanceM: nearestShelterDist,
    roofDrainagePoint: nearestRoofedDrainage,
  };
}
