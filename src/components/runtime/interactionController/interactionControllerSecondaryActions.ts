import * as THREE from 'three';
import { computeKickImpulseMagnitude } from '../../../game/throwPhysics';
import { t } from '../../../i18n/i18n';
import { getEntryDesc, getEntryName } from './interactionControllerLabels';
import type { InteractionActionHost } from './interactionControllerTypes';

const _lookDir = new THREE.Vector3();
const _kickImpulse = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

export const handleInteractionSecondaryAction = (host: InteractionActionHost): void => {
  const { player, camera, soundscape, getPropsCtx, getVegetation, getSurvival, getElapsed, getSimClockMs } =
    host.deps;
  const propsCtx = getPropsCtx();
  const vegetation = getVegetation();
  const survival = getSurvival();
  const elapsed = getElapsed();
  const simClockMs = getSimClockMs();

  if (player.carrying) {
    const thrownMaterial = player.carrying.materialType ?? 'wood';
    player.dropCarried(11.5);
    host.emitPhysicalOutcome({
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
  host.updateInteractionHover();
  if (!host.hoveredObj && host.hoveredStreamBoulder && propsCtx) {
    const promoted = propsCtx.promoteStreamBoulder(host.hoveredStreamBoulder.instanceIndex);
    host.hoveredStreamBoulder = null;
    if (promoted) {
      host.hoveredObj = promoted;
    }
  }
  if (!host.hoveredObj && host.hoveredDeadfall && vegetation && propsCtx) {
    survival.physicalTiredness = Math.min(100, survival.physicalTiredness + 3.5);
    const res = vegetation.kickDeadfall(host.hoveredDeadfall.id);
    if (res && res.hit) {
      const corrId = `kick_deadfall_${host.hoveredDeadfall.id}_${Math.round(simClockMs)}`;
      soundscape.engine.emitEvent({
        type: 'player.kick',
        origin: 'player',
        simulationTimestamp: simClockMs,
        position: { x: res.x, y: res.y, z: res.z },
        intensity: res.broken ? 1.2 : 0.95,
        correlationId: corrId,
        dedupeKey: `kick_${host.hoveredDeadfall.id}_${Math.floor(elapsed * 5)}`,
        dedupeWindowMs: 120,
        payload: { material: 'wood', broken: res.broken },
      });
      if (!res.broken) {
        host.emitPhysicalOutcome({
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
          dedupeKey: `impact_${host.hoveredDeadfall.id}_${Math.floor(elapsed * 5)}`,
        });
        host.deps.onToast(t('toast.deadfallCracked'));
      } else {
        host.emitPhysicalOutcome({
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
          dedupeKey: `break_${host.hoveredDeadfall.id}_${Math.floor(elapsed * 5)}`,
        });
        const pieces = propsCtx.shatterWoodAt(res.x, res.y, res.z, res.rotY, 4);
        host.hoveredDeadfall = null;
        host.lastPromptKey = '';
        host.deps.onPromptChange(null);
        host.deps.onToast(t('toast.deadfallShattered', { count: pieces }));
      }
      host.deps.onSyncHudAndSnapshot();
    }
    return;
  }
  if (!host.hoveredObj) return;
  if (host.hoveredObj.gatherable) {
    host.deps.onToast(t('toast.gatherGently'));
    return;
  }
  if (host.hoveredObj.onSecondaryAction) {
    host.hoveredObj.onSecondaryAction();
    host.deps.onSyncHudAndSnapshot();
    return;
  }
  if (host.hoveredObj.onKick) {
    survival.physicalTiredness = Math.min(100, survival.physicalTiredness + 3.5);
    host.hoveredObj.onKick();
    if (host.hoveredObj.gathered) {
      host.hoveredObj = null;
      host.lastPromptKey = '';
      host.deps.onPromptChange(null);
    }
    host.deps.onSyncHudAndSnapshot();
    return;
  }
  if (host.hoveredObj.kickable) {
    _euler.set(player.pitch, player.yaw, 0, 'YXZ');
    _lookDir.set(0, 0, -1).applyEuler(_euler);
    _lookDir.y = 0.24;
    _lookDir.normalize();
    const impulseMag = computeKickImpulseMagnitude(host.hoveredObj.mass);
    _kickImpulse.copy(_lookDir).multiplyScalar(impulseMag);
    const appliedPoint =
      propsCtx?.rigidBodyWorld && host.hoveredHitPoint
        ? propsCtx.rigidBodyWorld.applyImpulseAtPoint(
            host.hoveredObj,
            _kickImpulse,
            host.hoveredHitPoint
          )
        : false;
    if (!appliedPoint) {
      const speedDelta = impulseMag / Math.max(0.4, host.hoveredObj.mass);
      host.hoveredObj.vel.addScaledVector(_lookDir, speedDelta);
      host.hoveredObj.angVel.set(
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 6
      );
      host.hoveredObj.resting = false;
    }
    host.emitPhysicalOutcome({
      type: 'object.impact',
      origin: 'player',
      x: host.hoveredObj.mesh.position.x,
      y: host.hoveredObj.mesh.position.y,
      z: host.hoveredObj.mesh.position.z,
      intensity: 1.0,
      fallbackStrength: 1.2,
      material: host.hoveredObj.materialType ?? 'wood',
      breakable: Boolean(host.hoveredObj.breakable),
      broken: false,
      dedupeKey: `kickprop_${host.hoveredObj.name}_${Math.floor(elapsed * 5)}`,
    });
  } else {
    host.emitPhysicalOutcome({
      type: 'object.impact',
      origin: 'player',
      x: host.hoveredObj.mesh.position.x,
      y: host.hoveredObj.mesh.position.y,
      z: host.hoveredObj.mesh.position.z,
      intensity: 0.75,
      fallbackStrength: 0.8,
      material: host.hoveredObj.materialType ?? 'wood',
      breakable: false,
      broken: false,
      dedupeKey: `solid_${host.hoveredObj.name}_${Math.floor(elapsed * 5)}`,
    });
    host.deps.onToast(t('toast.wontBudge', { name: getEntryName(host.hoveredObj) }));
  }
};

export const handleInteractionInspect = (host: InteractionActionHost): void => {
  if (host.deps.player.carrying) return;
  host.updateInteractionHover();
  if (host.hoveredObj) {
    if (host.hoveredObj.onTouch) host.hoveredObj.onTouch();
    else {
      host.deps.onToast(`${getEntryName(host.hoveredObj)}: ${getEntryDesc(host.hoveredObj)}`);
    }
    return;
  }
  if (host.hoveredStreamBoulder) {
    const isCarry = host.hoveredStreamBoulder.mobility === 'carry_kick';
    const title = isCarry ? t('prop.streamCobbleName') : t('prop.streamBoulderName');
    const desc = isCarry ? t('prop.streamCobbleDesc') : t('prop.streamBoulderDesc');
    host.deps.onToast(`${title}: ${desc}`);
    return;
  }
  if (host.hoveredDeadfall) {
    host.deps.onToast(t('toast.deadfallInspect'));
  }
};
