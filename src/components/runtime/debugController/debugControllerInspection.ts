import * as THREE from 'three';
import type { DebugTargetHit } from '../../../game/debugTypes';
import { getLocalizedBiomeLabel } from '../../../i18n/i18n';
import type { InteractiveEntry } from '../../../world/architectureAndProps';
import { ROAD_STYLES } from '../../../world/roadStyles';
import {
  distToRoadDetail,
  getActiveBlueprint,
  getBiomeInfo,
  getDistanceToNearestVillage,
  getNearestSwampIsland,
  getSwampFactor,
  getTerrainHeight,
  getThicketFactor,
  getWaterSurfaceAt,
} from '../../../world/terrainMath';
import { getEntryName } from '../interactionController';
import type { DebugControllerDeps } from './debugControllerTypes';

const inspectNdc = new THREE.Vector2();
const inspectMat4 = new THREE.Matrix4();
const inspectScale = new THREE.Vector3();
const inspectPos = new THREE.Vector3();
const inspectQuat = new THREE.Quaternion();

function computeBiomeWeightsAt(
  x: number,
  z: number
): Array<{ id: string; label: string; weight: number }> {
  const { village, dist: vDist, clearingRadius: vClearR } = getDistanceToNearestVillage(x, z);
  const vWeight =
    village && vDist < vClearR + 16
      ? THREE.MathUtils.clamp(1 - (vDist - vClearR * 0.5) / 26, 0, 1)
      : 0;
  const isl = getNearestSwampIsland(x, z);
  const islWeight = isl.island ? isl.islandMask : 0;
  const swampWeight = getSwampFactor(x, z);
  const roadInfo = distToRoadDetail(x, z);
  const roadWeight = THREE.MathUtils.clamp(1 - roadInfo.dist / 6.0, 0, 1);
  const thicketWeight = THREE.MathUtils.clamp((getThicketFactor(x, z) - 0.52) / 0.35, 0, 1);
  const raw: Array<{ id: string; label: string; weight: number }> = [];
  if (vWeight > 0.02 && village) {
    raw.push({
      id: village.abandoned ? 'abandoned' : 'village',
      label: village.abandoned ? 'Abandoned' : 'Village',
      weight: vWeight,
    });
  }
  if (islWeight > 0.02 && isl.island) {
    raw.push({ id: 'island', label: 'Bog Island', weight: islWeight });
  }
  if (swampWeight > 0.02) raw.push({ id: 'swamp', label: 'Peat Bog', weight: swampWeight });
  if (roadWeight > 0.02) {
    raw.push({
      id: 'road',
      label: ROAD_STYLES[roadInfo.kind].debugLabel,
      weight: roadWeight,
    });
  }
  if (thicketWeight > 0.02) raw.push({ id: 'thicket', label: 'Thicket', weight: thicketWeight });
  const nonForestSum = raw.reduce((acc, r) => acc + r.weight, 0);
  const forestWeight = Math.max(0.05, 1 - Math.min(0.95, nonForestSum * 0.8));
  raw.push({ id: 'forest', label: 'Forest', weight: forestWeight });
  const total = raw.reduce((acc, r) => acc + r.weight, 0) || 1;
  return raw
    .map((r) => ({ ...r, weight: r.weight / total }))
    .sort((a, b) => b.weight - a.weight);
}

export interface DebugInspectionHost {
  readonly deps: DebugControllerDeps;
}

export interface DebugInspection {
  inspectAtNdc(ndcX: number, ndcY: number, source: 'center' | 'cursor'): DebugTargetHit | null;
}

export function createDebugInspection(host: DebugInspectionHost): DebugInspection {
  const raycaster = new THREE.Raycaster();
  raycaster.far = 140;

  function inspectAtNdc(
    ndcX: number,
    ndcY: number,
    source: 'center' | 'cursor'
  ): DebugTargetHit | null {
    const terrainMgr = host.deps.getTerrainMgr();
    const propsCtx = host.deps.getPropsCtx();
    const vegetation = host.deps.getVegetation();
    const targets: THREE.Object3D[] = [];
    if (terrainMgr) targets.push(terrainMgr.group);
    if (propsCtx) targets.push(...propsCtx.getInspectableMeshes());
    if (vegetation) targets.push(...vegetation.inspectableMeshes);
    if (targets.length === 0) return null;

    inspectNdc.set(ndcX, ndcY);
    raycaster.setFromCamera(inspectNdc, host.deps.camera);
    const hits = raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return null;

    let best = hits[0];
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.object.visible) continue;
      best = h;
      break;
    }

    const pt = best.point;
    const terrainY = getTerrainHeight(pt.x, pt.z);
    const hX = getTerrainHeight(pt.x + 0.35, pt.z) - getTerrainHeight(pt.x - 0.35, pt.z);
    const hZ = getTerrainHeight(pt.x, pt.z + 0.35) - getTerrainHeight(pt.x, pt.z - 0.35);
    const grad = Math.hypot(hX / 0.7, hZ / 0.7);
    const slopeDeg = (Math.atan(grad) * 180) / Math.PI;

    const bp = getActiveBlueprint();
    const waterSample = getWaterSurfaceAt(pt.x, pt.z, bp, terrainY);
    const inWaterBasin = waterSample.hasWater;
    const waterDepthM = waterSample.hasWater ? waterSample.depth : 0;
    const onBw = host.deps.player.isOnBoardwalk(pt.x, pt.z);
    const swamp = getSwampFactor(pt.x, pt.z);
    const roadDist = distToRoadDetail(pt.x, pt.z).dist;
    const envAt = propsCtx?.getEnvironmentStateAt(pt.x, pt.z);

    let layer = 'world';
    let name = best.object.name || 'World Geometry';
    const meta: Record<string, string | number | boolean> = {};

    let node: THREE.Object3D | null = best.object;
    while (node) {
      const ud = node.userData as Record<string, unknown>;
      if (ud) {
        if (typeof ud.debugLayer === 'string' && layer === 'world') {
          layer = ud.debugLayer;
        }
        if (typeof ud.debugName === 'string' && name === (best.object.name || 'World Geometry')) {
          name = ud.debugName;
        }
        if (ud.debugMeta && typeof ud.debugMeta === 'object') {
          for (const [k, v] of Object.entries(ud.debugMeta as Record<string, unknown>)) {
            if (
              meta[k] === undefined &&
              (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
            ) {
              meta[k] = v;
            }
          }
        }
        if (ud.interactive && typeof ud.interactive === 'object') {
          const inter = ud.interactive as InteractiveEntry;
          if (layer === 'world') {
            layer = inter.gatherable ? 'mushroom' : inter.pickupItemId ? 'item' : 'prop';
          }
          name = getEntryName(inter);
          if (inter.species) meta.species = inter.species;
          if (inter.pickupItemId) meta.itemId = inter.pickupItemId;
          if (inter.materialType) meta.material = inter.materialType;
        }
      }
      node = node.parent;
    }

    if (best.instanceId !== undefined && best.object instanceof THREE.InstancedMesh) {
      meta.instanceId = best.instanceId;
      best.object.getMatrixAt(best.instanceId, inspectMat4);
      inspectMat4.decompose(inspectPos, inspectQuat, inspectScale);
      meta.instanceScale = Number(inspectScale.x.toFixed(2));
    }

    let surfaceMaterial: string = host.deps.player.resolveSurfaceMaterialAt(
      pt.x,
      pt.z,
      onBw,
      waterDepthM > 0.02 && !onBw,
      swamp > 0.42 && !onBw && waterDepthM <= 0.02
    );
    if (layer === 'water') surfaceMaterial = 'water';
    else if (meta.material === 'stone' || layer === 'boulder') surfaceMaterial = 'stone';
    else if (layer === 'boardwalk') surfaceMaterial = 'wooden_boardwalk';

    const biomeInfo = getBiomeInfo(pt.x, pt.z);
    const biomeWeights = computeBiomeWeightsAt(pt.x, pt.z);

    return {
      layer,
      name,
      point: { x: pt.x, y: pt.y, z: pt.z },
      distanceM: best.distance,
      biomeLabel: getLocalizedBiomeLabel(biomeInfo.id, biomeInfo.label),
      biomeWeights,
      terrainY,
      slopeDeg,
      surfaceMaterial,
      waterDepthM,
      inWaterBasin,
      shelterQuality: envAt?.shelter ?? 'outdoor',
      shelterLabel: envAt?.shelterLabel ?? null,
      nearCampfireFactor: envAt?.nearLitCampfireFactor ?? 0,
      roadDistanceM: roadDist,
      meta,
      capturedAtMs: Date.now(),
      source,
    };
  }

  return { inspectAtNdc };
}
