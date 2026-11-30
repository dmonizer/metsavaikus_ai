import * as THREE from 'three';
import {
  buildInteractionPrompt,
  InteractionPromptData,
  MUSHROOM_SPECIES_INFO,
  MushroomSpecies,
} from '../../game/gameLogic';
import {
  addItemToInventory,
  CAMPFIRE_WOOD_COST,
  InventoryState,
  ITEM_CATALOG,
  MUSHROOM_TO_ITEM_ID,
} from '../../game/itemCatalog';
import { PlayerSurvivalState, refillBottlesFromSource } from '../../game/survivalEngine';
import { evaluateBogWaterFocusTarget, SWIM_ENTER_DEPTH, SWIM_EXIT_DEPTH } from '../../game/waterPhysics';
import { getItemName, getMushroomCopy, t } from '../../i18n/i18n';
import type { SurfaceMaterial } from '../../soundscape/types';
import type { CircleCollider, InteractiveEntry, WorldPropsContext } from '../../world/architectureAndProps';
import type { DeadfallLogTarget, WorldVegetationSystem } from '../../world/foliageFactory';
import type {
  StreamBoulderHoverTarget,
  StreamBoulderInstanceSpec,
} from '../../world/streamBoulderPromotion';
import { selectUnobstructedInteractiveHit } from '../../world/interactionTargeting';
import type { SoundEngine } from '../../world/soundEngine';
import type { SimulatorSoundscape } from '../../world/soundscapeAdapter';
import {
  findNearestColliderObstructionDistance,
  moveSphere,
  resolveDynamicSpherePair,
  resolveDynamicVsStaticSphere,
  sweepSphere,
} from '../../world/spatialPhysics';
import {
  computePropSplashImpulse,
  computeStreamBedFloorY,
  isHeavySinkingProp,
  resolveWaterImpactEventType,
  type WaterDisturbanceQueue,
} from '../../world/waterInteraction';
import type { WaterImpulse } from '../../world/waterSimulationMath';
import { getActiveBlueprint, getTerrainHeight, getWaterSurfaceAt } from '../../world/terrainMath';
import type { GamePhase } from '../worldRuntimeContracts';
import type { PlayerController } from './playerController';

const _rayCenter = new THREE.Vector2(0, 0);
const _camForward = new THREE.Vector3(0, 0, -1);
const _lookDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _waterAimHit = new THREE.Vector3();

export const getEntryName = (entry: InteractiveEntry): string =>
  entry.getName ? entry.getName() : entry.name;
export const getEntryDesc = (entry: InteractiveEntry): string =>
  entry.getDesc ? entry.getDesc() : entry.desc;
export const getEntryPickupLabel = (entry: InteractiveEntry): string | undefined =>
  entry.getPickupLabel ? entry.getPickupLabel() : entry.pickupLabel;
export const getEntrySecondaryActionLabel = (entry: InteractiveEntry): string | undefined =>
  entry.getSecondaryActionLabel ? entry.getSecondaryActionLabel() : undefined;

export interface InteractionControllerDeps {
  camera: THREE.PerspectiveCamera;
  player: PlayerController;
  sound: SoundEngine;
  soundscape: SimulatorSoundscape;
  getPhase: () => GamePhase;
  getUiModalOpen: () => boolean;
  getPropsCtx: () => WorldPropsContext | null;
  getVegetation: () => WorldVegetationSystem | null;
  getInventory: () => InventoryState;
  getSurvival: () => PlayerSurvivalState;
  getElapsed: () => number;
  getSimClockMs: () => number;
  onPromptChange: (prompt: InteractionPromptData | null) => void;
  onCarryChange: (label: string) => void;
  onToast: (msg: string) => void;
  onGatherMushroom: (species: MushroomSpecies) => void;
  onFinishInventoryChange: (beforePublish?: () => void) => void;
  onSyncHudAndSnapshot: () => void;
  onWaterImpulse?: (impulse: WaterImpulse) => void;
  waterDisturbances?: WaterDisturbanceQueue;
}

export class InteractionController {
  hoveredObj: InteractiveEntry | null = null;
  hoveredStreamBoulder: StreamBoulderHoverTarget | null = null;
  hoveredDeadfall: DeadfallLogTarget | null = null;
  canRefillBogWater = false;
  lastPromptKey = '';

  private readonly raycaster = new THREE.Raycaster();
  private readonly nearbyInteractiveEntries: InteractiveEntry[] = [];
  private readonly nearbyInteractives: THREE.Object3D[] = [];
  private readonly nearbyStreamBoulders: StreamBoulderInstanceSpec[] = [];
  private readonly nearbyVegColliders: CircleCollider[] = [];
  private readonly propInWater = new WeakSet<InteractiveEntry>();

  constructor(private readonly deps: InteractionControllerDeps) {
    this.raycaster.far = 4.2;
  }

  clearPrompt(forceNotify = false): void {
    this.canRefillBogWater = false;
    if (
      forceNotify ||
      this.hoveredObj !== null ||
      this.hoveredStreamBoulder !== null ||
      this.hoveredDeadfall !== null ||
      this.lastPromptKey !== ''
    ) {
      this.hoveredObj = null;
      this.hoveredStreamBoulder = null;
      this.hoveredDeadfall = null;
      this.lastPromptKey = '';
      this.deps.onPromptChange(null);
    }
  }

  emitPhysicalOutcome(opts: {
    type: 'object.impact' | 'object.break';
    origin: 'player' | 'environment';
    x: number;
    y: number;
    z: number;
    intensity: number;
    fallbackStrength: number;
    material: SurfaceMaterial;
    breakable: boolean;
    broken: boolean;
    correlationId?: string;
    dedupeKey?: string;
  }): void {
    this.deps.soundscape.engine.emitEvent({
      type: opts.type,
      origin: opts.origin,
      simulationTimestamp: this.deps.getSimClockMs(),
      position: { x: opts.x, y: opts.y, z: opts.z },
      intensity: opts.intensity,
      correlationId: opts.correlationId,
      dedupeKey: opts.dedupeKey,
      dedupeWindowMs: 120,
      payload: {
        material: opts.material,
        breakable: opts.breakable,
        broken: opts.broken,
      },
    });
    this.deps.sound.playPhysicalImpactFallback(opts.fallbackStrength);
  }

  updateInteractionHover(): void {
    const { camera, player, getPhase, getUiModalOpen, getPropsCtx, getVegetation, getInventory } =
      this.deps;
    const propsCtx = getPropsCtx();
    const vegetation = getVegetation();
    const inventory = getInventory();

    if (!propsCtx || getPhase() !== 'playing' || getUiModalOpen() || player.carrying || player.seatedTent) {
      this.clearPrompt();
      return;
    }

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
    if (this.nearbyInteractives.length > 0) {
      this.raycaster.setFromCamera(_rayCenter, camera);
      const hits = this.raycaster.intersectObjects(this.nearbyInteractives, true);
      nextHover = selectUnobstructedInteractiveHit(camera.position, hits, propsCtx.boxColliders);
    }
    this.hoveredObj = nextHover;

    this.hoveredStreamBoulder = null;
    this.hoveredDeadfall = null;
    camera.getWorldDirection(_camForward);
    if (!this.hoveredObj) {
      const colliders = propsCtx.boxColliders;
      const isBlocked = (hitDist: number) =>
        findNearestColliderObstructionDistance(
          camera.position,
          _camForward,
          Math.max(0, hitDist - 0.02),
          colliders
        ) !== null;
      this.hoveredStreamBoulder = propsCtx.findTargetStreamBoulder(
        camera.position,
        _camForward,
        4.2,
        isBlocked
      );
      if (!this.hoveredStreamBoulder && vegetation) {
        this.hoveredDeadfall = vegetation.findTargetDeadfall(
          camera.position,
          _camForward,
          4.8,
          isBlocked
        );
      }
    }

    this.canRefillBogWater = false;
    if (!this.hoveredObj && !this.hoveredStreamBoulder && !this.hoveredDeadfall && inventory.bottles.length > 0) {
      const bp = getActiveBlueprint();
      const waterRadius = bp.bogRadius + 28;
      const onBoardwalkNow = player.isOnBoardwalk(player.pos.x, player.pos.z);
      const rawGroundYNow = getTerrainHeight(player.pos.x, player.pos.z);
      const waterNow = getWaterSurfaceAt(player.pos.x, player.pos.z, bp, rawGroundYNow);
      const waterDepthNow = onBoardwalkNow || !waterNow.hasWater ? 0 : waterNow.depth;
      const swimThreshold = player.lastIsSwimming ? SWIM_EXIT_DEPTH : SWIM_ENTER_DEPTH;
      const isSwimmingNow = !onBoardwalkNow && waterDepthNow >= swimThreshold;
      const colliders = propsCtx.boxColliders;

      this.canRefillBogWater = evaluateBogWaterFocusTarget({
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

    let nextPrompt: InteractionPromptData | null = null;
    if (this.hoveredObj) {
      nextPrompt = buildInteractionPrompt(
        {
          name: getEntryName(this.hoveredObj),
          desc: getEntryDesc(this.hoveredObj),
          gatherable: this.hoveredObj.gatherable,
          carryable: this.hoveredObj.carryable,
          kickable: this.hoveredObj.kickable,
          breakable: this.hoveredObj.breakable,
          pickupLabel: getEntryPickupLabel(this.hoveredObj),
          secondaryActionLabel: getEntrySecondaryActionLabel(this.hoveredObj),
          hasUse: !!this.hoveredObj.onUse,
        },
        false
      );
    } else if (this.hoveredStreamBoulder) {
      const isCarry = this.hoveredStreamBoulder.mobility === 'carry_kick';
      nextPrompt = buildInteractionPrompt(
        {
          name: isCarry ? t('prop.streamCobbleName') : t('prop.streamBoulderName'),
          desc: isCarry ? t('prop.streamCobbleDesc') : t('prop.streamBoulderDesc'),
          carryable: isCarry,
          kickable: true,
        },
        false
      );
    } else if (this.hoveredDeadfall) {
      nextPrompt = {
        title: t('prompt.fallenLogTitle'),
        actionsText:
          this.hoveredDeadfall.kicksRemaining <= 1
            ? t('prompt.fallenLogShatter')
            : t('prompt.fallenLogBreak'),
      };
    } else if (this.canRefillBogWater && inventory.bottles.length > 0) {
      const bp = getActiveBlueprint();
      const nearestStream = bp.streams.find((st) =>
        st.points.some((pt) => Math.hypot(pt.x - player.pos.x, pt.z - player.pos.z) < 6.5)
      );
      const nearestLake = !nearestStream
        ? bp.lakes.find((lk) => Math.hypot(lk.x - player.pos.x, lk.z - player.pos.z) < Math.max(lk.rx, lk.rz) * 1.35 + 8)
        : undefined;
      nextPrompt = {
        title: nearestStream
          ? `${nearestStream.name} (Forest Stream)`
          : nearestLake
            ? `${nearestLake.name} (Forest Lake)`
            : t('prompt.bogWaterTitle'),
        actionsText: t('prompt.bogWaterAction'),
      };
    }

    const key = nextPrompt ? `${nextPrompt.title}|${nextPrompt.actionsText}` : '';
    if (key !== this.lastPromptKey) {
      this.lastPromptKey = key;
      this.deps.onPromptChange(nextPrompt);
    }
  }

  handleInteractE(): void {
    const { player, sound, getPropsCtx, getInventory, getSurvival } = this.deps;
    const propsCtx = getPropsCtx();
    const inventory = getInventory();
    const survival = getSurvival();

    if (player.carrying) {
      player.dropCarried(1.5);
      sound.playImpact(0.4);
      return;
    }
    this.updateInteractionHover();
    if (!this.hoveredObj) {
      if (this.hoveredStreamBoulder && propsCtx) {
        if (this.hoveredStreamBoulder.mobility === 'carry_kick') {
          const promoted = propsCtx.promoteStreamBoulder(this.hoveredStreamBoulder.instanceIndex);
          if (promoted) {
            player.carrying = promoted;
            this.hoveredStreamBoulder = null;
            this.lastPromptKey = '';
            this.deps.onPromptChange(null);
            this.deps.onCarryChange(t('hud.carrying', { name: getEntryName(promoted) }));
            sound.playImpact(0.35);
          }
        } else {
          this.deps.onToast(t('prop.streamBoulderDesc'));
        }
        return;
      }
      if (!this.hoveredDeadfall && this.canRefillBogWater && inventory.bottles.length > 0) {
        const res = refillBottlesFromSource(inventory, 'bog_lake');
        this.deps.onToast(res.message);
        if (res.refilledCount > 0) {
          sound.playFootstep('water');
          this.deps.onFinishInventoryChange();
        }
      }
      return;
    }

    if (this.hoveredObj.gatherable && propsCtx) {
      const gatheredSpecies = propsCtx.gatherMushroom(this.hoveredObj);
      if (gatheredSpecies) {
        const meta = MUSHROOM_SPECIES_INFO[gatheredSpecies];
        const localizedName = getMushroomCopy(gatheredSpecies).name;
        addItemToInventory(inventory, MUSHROOM_TO_ITEM_ID[gatheredSpecies], 1);
        this.deps.onGatherMushroom(gatheredSpecies);
        if (meta.edibility === 'poisonous') {
          this.deps.onToast(t('toast.gatherPoisonous', { name: localizedName }));
        } else if (meta.edibility === 'inedible') {
          this.deps.onToast(t('toast.gatherInedible', { name: localizedName }));
        } else {
          this.deps.onToast(t('toast.gatherEdible', { name: localizedName }));
        }
        this.hoveredObj = null;
        this.lastPromptKey = '';
        this.deps.onPromptChange(null);
        this.deps.onFinishInventoryChange();
      }
      return;
    }

    if (this.hoveredObj.pickupItemId && propsCtx) {
      const pickedId = propsCtx.collectPickupItem(this.hoveredObj);
      if (pickedId) {
        addItemToInventory(inventory, pickedId, 1);
        this.deps.onFinishInventoryChange(() => {
          const woodCount = inventory.stacks.firewood ?? 0;
          const totalKg = survival.backpackWeightKg.toFixed(2);
          const readyHint =
            pickedId === 'firewood' && woodCount >= CAMPFIRE_WOOD_COST
              ? t('toast.packedWoodReady')
              : pickedId === 'firewood'
                ? t('toast.packedWoodCount', { have: woodCount, need: CAMPFIRE_WOOD_COST })
                : '';
          this.deps.onToast(
            t('toast.packedItem', {
              name: getItemName(pickedId),
              unitKg: ITEM_CATALOG[pickedId].weightKg.toFixed(2),
              totalKg,
              hint: readyHint,
            })
          );
          this.hoveredObj = null;
          this.lastPromptKey = '';
          this.deps.onPromptChange(null);
        });
      }
      return;
    }

    if (this.hoveredObj.carryable) {
      player.carrying = this.hoveredObj;
      this.deps.onCarryChange(t('hud.carrying', { name: getEntryName(this.hoveredObj) }));
      sound.playImpact(0.35);
    } else if (this.hoveredObj.onUse) {
      this.hoveredObj.onUse();
    }
  }

  handleInteractF(): void {
    const { player, camera, soundscape, getPropsCtx, getVegetation, getSurvival, getElapsed, getSimClockMs } =
      this.deps;
    const propsCtx = getPropsCtx();
    const vegetation = getVegetation();
    const survival = getSurvival();
    const elapsed = getElapsed();
    const simClockMs = getSimClockMs();

    if (player.carrying) {
      const thrownMaterial = player.carrying.materialType ?? 'wood';
      player.dropCarried(11.5);
      this.emitPhysicalOutcome({
        type: 'object.impact',
        origin: 'player',
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        intensity: 0.7,
        fallbackStrength: 1.1,
        material: thrownMaterial,
        breakable: false,
        broken: false,
        dedupeKey: `throw_${Math.floor(elapsed * 5)}`,
      });
      return;
    }
    this.updateInteractionHover();
    if (!this.hoveredObj && this.hoveredStreamBoulder && propsCtx) {
      const promoted = propsCtx.promoteStreamBoulder(this.hoveredStreamBoulder.instanceIndex);
      this.hoveredStreamBoulder = null;
      if (promoted) {
        this.hoveredObj = promoted;
      }
    }
    if (!this.hoveredObj && this.hoveredDeadfall && vegetation && propsCtx) {
      survival.physicalTiredness = Math.min(100, survival.physicalTiredness + 3.5);
      const res = vegetation.kickDeadfall(this.hoveredDeadfall.id);
      if (res && res.hit) {
        const corrId = `kick_deadfall_${this.hoveredDeadfall.id}_${Math.round(simClockMs)}`;
        soundscape.engine.emitEvent({
          type: 'player.kick',
          origin: 'player',
          simulationTimestamp: simClockMs,
          position: { x: res.x, y: res.y, z: res.z },
          intensity: res.broken ? 1.2 : 0.95,
          correlationId: corrId,
          dedupeKey: `kick_${this.hoveredDeadfall.id}_${Math.floor(elapsed * 5)}`,
          dedupeWindowMs: 120,
          payload: { material: 'wood', broken: res.broken },
        });
        if (!res.broken) {
          this.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'player',
            x: res.x,
            y: res.y,
            z: res.z,
            intensity: 0.95,
            fallbackStrength: 1.1,
            material: 'wood',
            breakable: true,
            broken: false,
            correlationId: corrId,
            dedupeKey: `impact_${this.hoveredDeadfall.id}_${Math.floor(elapsed * 5)}`,
          });
          this.deps.onToast(t('toast.deadfallCracked'));
        } else {
          this.emitPhysicalOutcome({
            type: 'object.break',
            origin: 'player',
            x: res.x,
            y: res.y,
            z: res.z,
            intensity: 1.25,
            fallbackStrength: 1.45,
            material: 'wood',
            breakable: true,
            broken: true,
            correlationId: corrId,
            dedupeKey: `break_${this.hoveredDeadfall.id}_${Math.floor(elapsed * 5)}`,
          });
          const pieces = propsCtx.shatterWoodAt(res.x, res.y, res.z, res.rotY, 4);
          this.hoveredDeadfall = null;
          this.lastPromptKey = '';
          this.deps.onPromptChange(null);
          this.deps.onToast(t('toast.deadfallShattered', { count: pieces }));
        }
        this.deps.onSyncHudAndSnapshot();
      }
      return;
    }
    if (!this.hoveredObj) return;
    if (this.hoveredObj.gatherable) {
      this.deps.onToast(t('toast.gatherGently'));
      return;
    }
    if (this.hoveredObj.onSecondaryAction) {
      this.hoveredObj.onSecondaryAction();
      this.deps.onSyncHudAndSnapshot();
      return;
    }
    if (this.hoveredObj.onKick) {
      survival.physicalTiredness = Math.min(100, survival.physicalTiredness + 3.5);
      this.hoveredObj.onKick();
      if (this.hoveredObj.gathered) {
        this.hoveredObj = null;
        this.lastPromptKey = '';
        this.deps.onPromptChange(null);
      }
      this.deps.onSyncHudAndSnapshot();
      return;
    }
    if (this.hoveredObj.kickable) {
      _euler.set(player.pitch, player.yaw, 0, 'YXZ');
      _lookDir.set(0, 0, -1).applyEuler(_euler);
      _lookDir.y = 0.28;
      _lookDir.normalize();
      const force = 9.5 / Math.sqrt(this.hoveredObj.mass);
      this.hoveredObj.vel.addScaledVector(_lookDir, force);
      this.hoveredObj.angVel.set(
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 9
      );
      this.hoveredObj.resting = false;
      this.emitPhysicalOutcome({
        type: 'object.impact',
        origin: 'player',
        x: this.hoveredObj.mesh.position.x,
        y: this.hoveredObj.mesh.position.y,
        z: this.hoveredObj.mesh.position.z,
        intensity: 1.0,
        fallbackStrength: 1.2,
        material: this.hoveredObj.materialType ?? 'wood',
        breakable: Boolean(this.hoveredObj.breakable),
        broken: false,
        dedupeKey: `kickprop_${this.hoveredObj.name}_${Math.floor(elapsed * 5)}`,
      });
    } else {
      this.emitPhysicalOutcome({
        type: 'object.impact',
        origin: 'player',
        x: this.hoveredObj.mesh.position.x,
        y: this.hoveredObj.mesh.position.y,
        z: this.hoveredObj.mesh.position.z,
        intensity: 0.75,
        fallbackStrength: 0.8,
        material: this.hoveredObj.materialType ?? 'wood',
        breakable: false,
        broken: false,
        dedupeKey: `solid_${this.hoveredObj.name}_${Math.floor(elapsed * 5)}`,
      });
      this.deps.onToast(t('toast.wontBudge', { name: getEntryName(this.hoveredObj) }));
    }
  }

  handleInteractR(): void {
    if (this.deps.player.carrying) return;
    this.updateInteractionHover();
    if (this.hoveredObj) {
      if (this.hoveredObj.onTouch) this.hoveredObj.onTouch();
      else {
        this.deps.onToast(`${getEntryName(this.hoveredObj)}: ${getEntryDesc(this.hoveredObj)}`);
      }
      return;
    }
    if (this.hoveredStreamBoulder) {
      const isCarry = this.hoveredStreamBoulder.mobility === 'carry_kick';
      const title = isCarry ? t('prop.streamCobbleName') : t('prop.streamBoulderName');
      const desc = isCarry ? t('prop.streamCobbleDesc') : t('prop.streamBoulderDesc');
      this.deps.onToast(`${title}: ${desc}`);
      return;
    }
    if (this.hoveredDeadfall) {
      this.deps.onToast(t('toast.deadfallInspect'));
    }
  }

  updateDynamicObjects(dt: number): void {
    const propsCtx = this.deps.getPropsCtx();
    if (!propsCtx) return;
    const { player } = this.deps;
    const elapsed = this.deps.getElapsed();

    for (let i = 0; i < propsCtx.dynamicObjects.length; i++) {
      const obj = propsCtx.dynamicObjects[i];
      if (obj === player.carrying) {
        this.propInWater.delete(obj);
        continue;
      }
      if (obj.resting) continue;

      propsCtx.invalidateLightShadows();
      obj.vel.y -= 15.0 * dt;
      moveSphere(obj.mesh.position, obj.vel, dt, obj.radius, propsCtx.boxColliders);

      const bodyA = {
        pos: obj.mesh.position,
        vel: obj.vel,
        angVel: obj.angVel,
        radius: obj.radius,
        mass: obj.mass,
        resting: obj.resting,
      };

      for (let j = 0; j < propsCtx.dynamicObjects.length; j++) {
        if (j === i) continue;
        const other = propsCtx.dynamicObjects[j];
        if (other === player.carrying || other.gathered || !other.mesh.visible) continue;
        if (!other.resting && j < i) continue;
        const bodyB = {
          pos: other.mesh.position,
          vel: other.vel,
          angVel: other.angVel,
          radius: other.radius,
          mass: other.mass,
          resting: other.resting,
        };
        const hit = resolveDynamicSpherePair(bodyA, bodyB, 0.44);
        if (!hit) continue;
        obj.resting = bodyA.resting;
        other.resting = bodyB.resting;
        propsCtx.updateInteractivePosition(other);
        if (hit.impactSpeed >= 0.45) {
          const matA = obj.materialType ?? 'wood';
          const matB = other.materialType ?? 'wood';
          const impactMat: SurfaceMaterial =
            matA === 'stone' || matB === 'stone'
              ? 'stone'
              : matA === 'metal' || matB === 'metal'
                ? 'metal'
                : matA;
          const intensity = Math.min(1.25, Math.max(0.25, hit.impactSpeed / 7.2));
          this.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: hit.x,
            y: hit.y,
            z: hit.z,
            intensity,
            fallbackStrength: intensity,
            material: impactMat,
            breakable: Boolean(obj.breakable || other.breakable),
            broken: false,
            dedupeKey: `prop_col_${Math.min(i, j)}_${Math.max(i, j)}_${Math.floor(elapsed * 9)}`,
          });
        }
      }

      const nearbyBoulderCount = propsCtx.queryNearbyStreamBoulders(
        obj.mesh.position.x,
        obj.mesh.position.z,
        obj.radius + 0.15,
        this.nearbyStreamBoulders
      );
      for (let bIdx = 0; bIdx < nearbyBoulderCount; bIdx++) {
        const spec = this.nearbyStreamBoulders[bIdx];
        const dx = obj.mesh.position.x - spec.px;
        const dy = obj.mesh.position.y - spec.py;
        const dz = obj.mesh.position.z - spec.pz;
        const sumR = obj.radius + spec.radius;
        if (dx * dx + dy * dy + dz * dz >= sumR * sumR) continue;

        let impactHit = null;
        if (spec.mobility !== 'immovable' && obj.vel.lengthSq() >= 1.25) {
          const promoted = propsCtx.promoteStreamBoulder(spec.instanceIndex);
          if (promoted) {
            const bodyB = {
              pos: promoted.mesh.position,
              vel: promoted.vel,
              angVel: promoted.angVel,
              radius: promoted.radius,
              mass: promoted.mass,
              resting: promoted.resting,
            };
            impactHit = resolveDynamicSpherePair(bodyA, bodyB, 0.45);
            obj.resting = bodyA.resting;
            promoted.resting = bodyB.resting;
            propsCtx.updateInteractivePosition(promoted);
          }
        }
        if (!impactHit) {
          impactHit = resolveDynamicVsStaticSphere(
            bodyA,
            spec.px,
            spec.py,
            spec.pz,
            spec.radius,
            0.46
          );
        }
        if (impactHit && impactHit.impactSpeed >= 0.45) {
          const intensity = Math.min(1.25, Math.max(0.25, impactHit.impactSpeed / 7.2));
          this.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: impactHit.x,
            y: impactHit.y,
            z: impactHit.z,
            intensity,
            fallbackStrength: intensity,
            material: 'stone',
            breakable: Boolean(obj.breakable),
            broken: false,
            dedupeKey: `boulder_col_${i}_${spec.instanceIndex}_${Math.floor(elapsed * 9)}`,
          });
        }
      }

      for (let cIdx = 0; cIdx < propsCtx.circleColliders.length; cIdx++) {
        const c = propsCtx.circleColliders[cIdx];
        const hit = resolveDynamicVsStaticSphere(
          bodyA,
          c.x,
          obj.mesh.position.y,
          c.z,
          c.r,
          0.42
        );
        if (hit && hit.impactSpeed >= 0.65) {
          const intensity = Math.min(1.2, Math.max(0.25, hit.impactSpeed / 7.5));
          this.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: hit.x,
            y: hit.y,
            z: hit.z,
            intensity,
            fallbackStrength: intensity,
            material: obj.materialType ?? 'stone',
            breakable: Boolean(obj.breakable),
            broken: false,
            dedupeKey: `circle_col_${i}_${cIdx}_${Math.floor(elapsed * 9)}`,
          });
        }
      }

      const vegetation = this.deps.getVegetation();
      if (vegetation) {
        vegetation.queryNearbyColliders(
          obj.mesh.position.x,
          obj.mesh.position.z,
          this.nearbyVegColliders
        );
        for (let vIdx = 0; vIdx < this.nearbyVegColliders.length; vIdx++) {
          const c = this.nearbyVegColliders[vIdx];
          const hit = resolveDynamicVsStaticSphere(
            bodyA,
            c.x,
            obj.mesh.position.y,
            c.z,
            c.r,
            0.4
          );
          if (hit && hit.impactSpeed >= 0.65) {
            const intensity = Math.min(1.2, Math.max(0.25, hit.impactSpeed / 7.5));
            this.emitPhysicalOutcome({
              type: 'object.impact',
              origin: 'environment',
              x: hit.x,
              y: hit.y,
              z: hit.z,
              intensity,
              fallbackStrength: intensity,
              material: obj.materialType === 'stone' ? 'stone' : 'wood',
              breakable: Boolean(obj.breakable),
              broken: false,
              dedupeKey: `veg_col_${i}_${Math.round(c.x)}_${Math.round(c.z)}_${Math.floor(elapsed * 9)}`,
            });
          }
        }
      }

      obj.mesh.rotation.x += obj.angVel.x * dt;
      obj.mesh.rotation.y += obj.angVel.y * dt;
      obj.mesh.rotation.z += obj.angVel.z * dt;

      const rawSurfY = player.getSurfaceHeightAt(obj.mesh.position.x, obj.mesh.position.z);
      const objSurfY = computeStreamBedFloorY(obj.mesh.position.x, obj.mesh.position.z, rawSurfY);
      const objWater = getWaterSurfaceAt(obj.mesh.position.x, obj.mesh.position.z);
      const inWaterNow =
        objWater.hasWater &&
        objWater.depth > 0.02 &&
        obj.mesh.position.y - obj.radius <= objWater.waterY + 0.03;
      const wasInWater = this.propInWater.has(obj);
      const sinksInWater = isHeavySinkingProp(obj.materialType, obj.mass);

      if (inWaterNow && !wasInWater) {
        this.propInWater.add(obj);
        const horizSpeed = Math.hypot(obj.vel.x, obj.vel.z);
        const splash = computePropSplashImpulse(
          obj.radius,
          obj.mass,
          Math.max(0, -obj.vel.y),
          horizSpeed
        );
        if (splash) {
          splash.impulse.x = obj.mesh.position.x;
          splash.impulse.z = obj.mesh.position.z;
          this.deps.onWaterImpulse?.(splash.impulse);
          this.deps.waterDisturbances?.push(
            'prop_impact',
            obj.mesh.position.x,
            objWater.waterY,
            obj.mesh.position.z,
            splash.impulse.radius,
            splash.energy,
            objWater.kind,
            obj.vel.x,
            obj.vel.z
          );
          const objMaterial = obj.materialType ?? 'wood';
          const waterImpactEvent = resolveWaterImpactEventType(objMaterial);
          const impactSpeed = Math.hypot(obj.vel.x, obj.vel.y, obj.vel.z);
          this.deps.soundscape.engine.emitEvent({
            type: waterImpactEvent,
            origin: 'environment',
            simulationTimestamp: this.deps.getSimClockMs(),
            position: {
              x: obj.mesh.position.x,
              y: objWater.waterY,
              z: obj.mesh.position.z,
            },
            intensity: 0.35 + splash.energy * 0.9,
            dedupeKey: `${waterImpactEvent}_${obj.name}_${Math.floor(elapsed * 6)}`,
            dedupeWindowMs: 140,
            payload: {
              material: objMaterial,
              surface: 'water',
              waterKind: objWater.kind,
              massKg: Math.round(obj.mass * 100) / 100,
              radiusM: Math.round(obj.radius * 100) / 100,
              impactSpeed: Math.round(impactSpeed * 100) / 100,
              energy: Math.round(splash.energy * 100) / 100,
            },
          });
          if (obj.vel.y < -0.5) obj.vel.y *= sinksInWater ? 0.55 : 0.4;
          obj.vel.x *= 0.72;
          obj.vel.z *= 0.72;
        }
      } else if (!inWaterNow && wasInWater) {
        this.propInWater.delete(obj);
      }

      if (inWaterNow && sinksInWater && obj.mesh.position.y < objWater.waterY) {
        obj.vel.y += 7.4 * dt;
        if (obj.vel.y < -2.4) {
          obj.vel.y = THREE.MathUtils.lerp(obj.vel.y, -2.4, Math.min(1, dt * 6));
        }
        obj.vel.x *= Math.pow(0.14, dt);
        obj.vel.z *= Math.pow(0.14, dt);
        obj.angVel.multiplyScalar(Math.pow(0.16, dt));
      }

      const floorY = sinksInWater
        ? objSurfY + obj.onGroundYOffset
        : Math.max(
            objSurfY,
            objWater.hasWater ? objWater.waterY - Math.min(0.16, obj.radius * 0.45) : -999
          ) + obj.onGroundYOffset;
      if (obj.mesh.position.y <= floorY) {
        if (obj.vel.y < -2.2 && !inWaterNow) {
          const impactIntensity = Math.min(1.0, Math.abs(obj.vel.y) / 8);
          this.emitPhysicalOutcome({
            type: 'object.impact',
            origin: 'environment',
            x: obj.mesh.position.x,
            y: obj.mesh.position.y,
            z: obj.mesh.position.z,
            intensity: impactIntensity,
            fallbackStrength: impactIntensity,
            material: obj.materialType ?? 'wood',
            breakable: Boolean(obj.breakable),
            broken: false,
            dedupeKey: `dyn_impact_${obj.name}_${Math.floor(elapsed * 8)}`,
          });
        }
        obj.mesh.position.y = floorY;
        obj.vel.y = !inWaterNow && Math.abs(obj.vel.y) > 1.8 ? -obj.vel.y * 0.3 : 0;
        obj.vel.x *= Math.pow(0.05, dt);
        obj.vel.z *= Math.pow(0.05, dt);
        obj.angVel.multiplyScalar(Math.pow(0.08, dt));

        if (obj.vel.lengthSq() < 0.01 && obj.angVel.lengthSq() < 0.02) {
          obj.vel.set(0, 0, 0);
          obj.angVel.set(0, 0, 0);
          obj.resting = true;
        }
      }
      propsCtx.updateInteractivePosition(obj);
    }
    propsCtx.feedDynamicFirewoodIntoCampfires();
  }
}
