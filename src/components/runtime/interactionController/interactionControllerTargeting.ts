import * as THREE from 'three';
import { evaluateBogWaterFocusTarget, SWIM_ENTER_DEPTH, SWIM_EXIT_DEPTH } from '../../../game/waterPhysics';
import type { InteractiveEntry, WorldPropsContext } from '../../../world/architectureAndProps';
import type { DeadfallLogTarget, WorldVegetationSystem } from '../../../world/foliageFactory';
import { selectUnobstructedInteractiveHitDetail } from '../../../world/interactionTargeting';
import {
  findNearestColliderObstructionDistance,
  sweepSphere,
} from '../../../world/spatialPhysics';
import type { StreamBoulderHoverTarget } from '../../../world/streamBoulderPromotion';
import { getActiveBlueprint, getTerrainHeight, getWaterSurfaceAt } from '../../../world/terrainMath';
import type { PlayerController } from '../playerController';

const _rayCenter = new THREE.Vector2(0, 0);
const _camForward = new THREE.Vector3(0, 0, -1);
const _waterAimHit = new THREE.Vector3();

export interface HoverTargetingInput {
  camera: THREE.PerspectiveCamera;
  player: PlayerController;
  propsCtx: WorldPropsContext;
  vegetation: WorldVegetationSystem | null;
  hasBottles: boolean;
}

export interface HoverTargets {
  hoveredObj: InteractiveEntry | null;
  hoveredHitPoint: THREE.Vector3 | null;
  hoveredStreamBoulder: StreamBoulderHoverTarget | null;
  hoveredDeadfall: DeadfallLogTarget | null;
  canRefillBogWater: boolean;
}

export class InteractionTargetResolver {
  private readonly raycaster = new THREE.Raycaster();
  private readonly nearbyInteractiveEntries: InteractiveEntry[] = [];
  private readonly nearbyInteractives: THREE.Object3D[] = [];

  constructor() {
    this.raycaster.far = 4.2;
  }

  resolveHoverTargets(input: HoverTargetingInput): HoverTargets {
    const { camera, player, propsCtx, vegetation, hasBottles } = input;

    this.nearbyInteractives.length = 0;
    propsCtx.queryInteractiveObjects(
      camera.position.x,
      camera.position.z,
      6.5,
      this.nearbyInteractiveEntries
    );
    for (const entry of this.nearbyInteractiveEntries) {
      this.nearbyInteractives.push(entry.mesh);
    }

    let nextHover: InteractiveEntry | null = null;
    let nextHitPoint: THREE.Vector3 | null = null;
    if (this.nearbyInteractives.length > 0) {
      this.raycaster.setFromCamera(_rayCenter, camera);
      const hits = this.raycaster.intersectObjects(this.nearbyInteractives, true);
      const hitDetail = selectUnobstructedInteractiveHitDetail(
        camera.position,
        hits,
        propsCtx.boxColliders
      );
      if (hitDetail) {
        nextHover = hitDetail.entry;
        nextHitPoint = hitDetail.point;
      }
    }
    const hoveredObj: InteractiveEntry | null = nextHover;
    const hoveredHitPoint: THREE.Vector3 | null = nextHitPoint;

    let hoveredStreamBoulder: StreamBoulderHoverTarget | null = null;
    let hoveredDeadfall: DeadfallLogTarget | null = null;
    camera.getWorldDirection(_camForward);
    if (!hoveredObj) {
      const colliders = propsCtx.boxColliders;
      const isBlocked = (hitDist: number) =>
        findNearestColliderObstructionDistance(
          camera.position,
          _camForward,
          Math.max(0, hitDist - 0.02),
          colliders
        ) !== null;
      hoveredStreamBoulder = propsCtx.findTargetStreamBoulder(
        camera.position,
        _camForward,
        4.2,
        isBlocked
      );
      if (!hoveredStreamBoulder && vegetation) {
        hoveredDeadfall = vegetation.findTargetDeadfall(
          camera.position,
          _camForward,
          4.8,
          isBlocked
        );
      }
    }

    let canRefillBogWater = false;
    if (!hoveredObj && !hoveredStreamBoulder && !hoveredDeadfall && hasBottles) {
      const bp = getActiveBlueprint();
      const waterRadius = bp.bogRadius + 28;
      const onBoardwalkNow = player.isOnBoardwalk(player.pos.x, player.pos.z);
      const rawGroundYNow = getTerrainHeight(player.pos.x, player.pos.z);
      const waterNow = getWaterSurfaceAt(player.pos.x, player.pos.z, bp, rawGroundYNow);
      const waterDepthNow = onBoardwalkNow || !waterNow.hasWater ? 0 : waterNow.depth;
      const swimThreshold = player.lastIsSwimming ? SWIM_EXIT_DEPTH : SWIM_ENTER_DEPTH;
      const isSwimmingNow = !onBoardwalkNow && waterDepthNow >= swimThreshold;
      const colliders = propsCtx.boxColliders;

      canRefillBogWater = evaluateBogWaterFocusTarget({
        playerX: player.pos.x,
        playerZ: player.pos.z,
        onGround: player.onGround,
        onBoardwalk: onBoardwalkNow,
        isSwimming: isSwimmingNow,
        waterDepth: waterDepthNow,
        rawGroundY: rawGroundYNow,
        camX: camera.position.x,
        camY: camera.position.y,
        camZ: camera.position.z,
        dirX: _camForward.x,
        dirY: _camForward.y,
        dirZ: _camForward.z,
        bogCenterX: bp.bogCenterX,
        bogCenterZ: bp.bogCenterZ,
        waterRadius,
        getTerrainHeightAt: getTerrainHeight,
        getSurfaceHeightAt: (x, z) => player.getSurfaceHeightAt(x, z),
        getWaterSurfaceAt: (x, z) => getWaterSurfaceAt(x, z, bp),
        isSegmentBlocked: (hitX, hitY, hitZ) => {
          _waterAimHit.set(hitX, hitY, hitZ);
          for (let i = 0; i < colliders.length; i++) {
            if (sweepSphere(camera.position, _waterAimHit, 0, colliders[i])) {
              return true;
            }
          }
          return false;
        },
      });
    }

    return { hoveredObj, hoveredHitPoint, hoveredStreamBoulder, hoveredDeadfall, canRefillBogWater };
  }
}
