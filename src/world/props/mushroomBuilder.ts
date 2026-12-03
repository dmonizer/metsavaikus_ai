import * as THREE from 'three';
import type { MushroomSpecies } from '../../game/gameLogic';
import { sphereIntersectsFrustum } from '../forestFrustumCuller';
import { PointSpatialIndex } from '../pointSpatialIndex';
import { freezeStaticObject } from '../staticTransforms';
import { getActiveBlueprint, getTerrainHeight } from '../terrainMath';
import type { InteractiveEntry, PropBuildContext } from './propTypes';
import { registerMushroomEntry } from './mushroomBuilder/mushroomInteractionRegistration';
import { createMushroomMaterialPalette } from './mushroomBuilder/mushroomMaterialPalette';
import { placeMushrooms } from './mushroomBuilder/mushroomPlacement';
import { createMushroomSpeciesGeometries } from './mushroomBuilder/mushroomSpeciesGeometries';
import { addMushroomSpeciesMeshes } from './mushroomBuilder/mushroomSpeciesMeshes';

export interface MushroomSystem {
  mushroomCountTotal: number;
  heroMushroomPos: { x: number; z: number } | null;
  spawnMushroom: (x: number, z: number, species: MushroomSpecies) => void;
  gatherMushroom: (entry: InteractiveEntry) => MushroomSpecies | null;
  updateVisibility: (
    camX: number,
    camZ: number,
    mushroomDist: number,
    frustumPlanes?: Float32Array
  ) => void;
  beginReflectionPass: (edgeDist: number) => () => void;
  clear: () => void;
}

export function createMushroomSystem(ctx: PropBuildContext): MushroomSystem {
  const bp = getActiveBlueprint();
  const mushroomIndex = new PointSpatialIndex<InteractiveEntry>();
  const nearbyMushrooms: InteractiveEntry[] = [];
  const visibleMushrooms: InteractiveEntry[] = [];
  let lastMushroomDist = 0;
  let hiddenForReflection = false;
  const restoreReflectionMushrooms = () => {
    if (!hiddenForReflection) return;
    hiddenForReflection = false;
    for (let i = 0; i < visibleMushrooms.length; i++) {
      visibleMushrooms[i].mesh.visible = true;
    }
  };

  const materials = createMushroomMaterialPalette(ctx);
  const geometries = createMushroomSpeciesGeometries(ctx);
  const { mushShadowMat, mushShadowGeo, hitProxyMat, hitProxyGeo } = materials;

  let mushroomCountTotal = 0;

  function spawnMushroom(x: number, z: number, species: MushroomSpecies): void {
    const y = getTerrainHeight(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const padMesh = new THREE.Mesh(mushShadowGeo, mushShadowMat);
    g.add(padMesh);

    addMushroomSpeciesMeshes(g, species, ctx, geometries, materials);

    const hitProxy = new THREE.Mesh(hitProxyGeo, hitProxyMat);
    hitProxy.position.y = 0.16;
    g.add(hitProxy);

    ctx.resources.add(g);
    freezeStaticObject(g);
    mushroomCountTotal++;

    registerMushroomEntry(ctx, g, species, mushroomIndex, x, z);
  }

  const { heroMushroomPos } = placeMushrooms(ctx, bp, spawnMushroom);

  return {
    mushroomCountTotal,
    heroMushroomPos,
    spawnMushroom,
    gatherMushroom: (entry) => {
      if (!entry.gatherable || entry.gathered || !entry.species) return null;
      entry.gathered = true;
      ctx.interactiveIndex.delete(entry);
      mushroomIndex.delete(entry);
      entry.mesh.visible = false;
      const idx = ctx.interactiveMeshes.indexOf(entry.mesh);
      if (idx !== -1) ctx.interactiveMeshes.splice(idx, 1);
      ctx.sound.playGatherMushroom();
      return entry.species;
    },
    updateVisibility: (camX, camZ, mushroomDist, frustumPlanes) => {
      lastMushroomDist = mushroomDist;
      const maxMushSq = mushroomDist * mushroomDist;
      const mushFadeStart = Math.max(8, mushroomDist - 10);
      const mushFadeStartSq = mushFadeStart * mushFadeStart;
      const mushFadeSpan = Math.max(1, mushroomDist - mushFadeStart);
      for (const entry of visibleMushrooms) entry.mesh.visible = false;
      visibleMushrooms.length = 0;
      mushroomIndex.queryRadius(camX, camZ, mushroomDist, nearbyMushrooms);
      for (let i = 0; i < nearbyMushrooms.length; i++) {
        const m = nearbyMushrooms[i];
        const dx = m.mesh.position.x - camX;
        const dz = m.mesh.position.z - camZ;
        const dSq = dx * dx + dz * dz;
        if (dSq >= maxMushSq) {
          m.mesh.visible = false;
        } else {
          const isVis =
            frustumPlanes && dSq > 25
              ? sphereIntersectsFrustum(
                  frustumPlanes,
                  m.mesh.position.x,
                  m.mesh.position.y + 0.25,
                  m.mesh.position.z,
                  1.2
                )
              : true;
          m.mesh.visible = isVis;
          if (isVis) {
            visibleMushrooms.push(m);
            let nextScale = 1.0;
            if (dSq > mushFadeStartSq) {
              const tScale = Math.min(1, Math.max(0, (mushroomDist - Math.sqrt(dSq)) / mushFadeSpan));
              nextScale = 0.05 + 0.95 * tScale * tScale * (3 - 2 * tScale);
            }
            if (Math.abs(m.mesh.scale.x - nextScale) > 0.0005) {
              m.mesh.scale.setScalar(nextScale);
              m.mesh.updateMatrix();
              m.mesh.updateMatrixWorld(true);
            }
          }
        }
      }
    },
    beginReflectionPass: (edgeDist) => {
      if (visibleMushrooms.length === 0 || edgeDist <= lastMushroomDist + 2) {
        return restoreReflectionMushrooms;
      }
      hiddenForReflection = true;
      for (let i = 0; i < visibleMushrooms.length; i++) {
        visibleMushrooms[i].mesh.visible = false;
      }
      return restoreReflectionMushrooms;
    },
    clear: () => {
      mushroomIndex.clear();
      nearbyMushrooms.length = 0;
      visibleMushrooms.length = 0;
    },
  };
}
