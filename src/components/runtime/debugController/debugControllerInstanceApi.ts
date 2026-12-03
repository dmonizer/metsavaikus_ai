import * as THREE from 'three';
import {
  addItemToInventory,
  cloneInventory,
  getNavigationMode,
  isWearingRainJacket,
} from '../../../game/itemCatalog';
import type { PerfCapture } from '../../../game/perfCapture';
import { t } from '../../../i18n/i18n';
import type { PersistedSoundscapeState } from '../../../soundscape/types';
import type { SpatialClipKind } from '../../../world/soundEngine';
import { saveSoundscapeSnapshotToStorage } from '../../../world/soundscapeAdapter';
import { getBiomeInfo, getTerrainHeight, SWAMP_WATER_Y, WORLD_HALF } from '../../../world/terrainMath';
import type { WeatherId } from '../../../world/weatherAndSky';
import { getEntryName } from '../interactionController';
import type { ReplayProbe } from '../replayProbe';
import type { DebugControllerDeps, MetsavaikusDebugApi } from './debugControllerTypes';

export interface DebugInstanceApiHost {
  readonly deps: DebugControllerDeps;
  readonly perfCapture: PerfCapture;
  replayProbe: ReplayProbe | null;
  readonly interactiveProbe: ReplayProbe | null;
  createCaptureProbe(): ReplayProbe | null;
}

export function createInstanceDebugApi(host: DebugInstanceApiHost): MetsavaikusDebugApi {
  return {
    getState: () => ({
      survival: { ...host.deps.getSurvival() },
      inventory: cloneInventory(host.deps.getInventory()),
      navigationMode: getNavigationMode(host.deps.getInventory()),
      phase: host.deps.getPhase(),
      hour: host.deps.weatherSky.timeOfDay,
      exploredPercent: host.deps.fogOfWar.getExploredPercent(),
      fogVersion: host.deps.fogOfWar.version,
      seatedInTent: host.deps.player.seatedTent !== null,
      wearingRainJacket: isWearingRainJacket(host.deps.getInventory()),
    }),
    setReplayView: (yaw, pitch) => {
      const { player } = host.deps;
      player.yaw = yaw;
      player.pitch = pitch;
    },
    startReplayCapture: (input) => {
      if (host.perfCapture.active || host.replayProbe || host.interactiveProbe) {
        throw new Error('The recorder must be idle.');
      }
      host.replayProbe = host.createCaptureProbe();
      if (!host.replayProbe) throw new Error('The world must be ready.');
      host.deps.player.replayWalkingInput = input;
      host.perfCapture.start();
    },
    finishReplayCapture: () => {
      host.deps.player.replayWalkingInput = undefined;
      if (!host.replayProbe) throw new Error('No active replay.');
      const result = host.replayProbe.finish();
      host.replayProbe = null;
      return { ...result, frames: host.perfCapture.takeFrames() };
    },
    movePlayerForTest: (x: number, z: number) => {
      const { player, discovery, fogOfWar, hudBridge } = host.deps;
      const cx = THREE.MathUtils.clamp(x, -WORLD_HALF + 20, WORLD_HALF - 20);
      const cz = THREE.MathUtils.clamp(z, -WORLD_HALF + 20, WORLD_HALF - 20);
      player.pos.set(cx, getTerrainHeight(cx, cz), cz);
      discovery.markAroundWorldPos(cx, cz, 1);
      fogOfWar.revealAt(cx, cz);
      host.deps.onSetLastFogReveal(cx, cz);
      hudBridge.drawMinimapImmediate(
        host.deps.getMinimap(),
        host.deps.getInventory(),
        fogOfWar,
        cx,
        cz,
        player.yaw,
        true
      );
      host.deps.onPushSurvivalSnapshot();
      return {
        x: cx,
        z: cz,
        exploredPercent: fogOfWar.getExploredPercent(),
        fogVersion: fogOfWar.version,
      };
    },
    lookAtForTest: (tx: number, ty: number, tz: number) => {
      const { player, camera } = host.deps;
      const dx = tx - player.pos.x;
      const dz = tz - player.pos.z;
      const dy = ty - (player.pos.y + player.currentEye);
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.max(-1.45, Math.min(1.45, Math.atan2(dy, Math.hypot(dx, dz))));
      camera.position.set(player.pos.x, player.pos.y + player.currentEye, player.pos.z);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      camera.updateMatrixWorld();
    },
    openPrimaryCampfire: () => {
      const info = host.deps.getPropsCtx()?.getCampfireInfo('fire_v0');
      if (info) {
        host.deps.setUiModalOpen(true);
        host.deps.player.resetIdleMotionFlags();
        host.deps.getCallbacks().onOpenCampfireModal(info);
      }
    },
    openCampfireById: (id: string) => {
      const info = host.deps.getPropsCtx()?.getCampfireInfo(id);
      if (info) {
        host.deps.setUiModalOpen(true);
        host.deps.player.resetIdleMotionFlags();
        host.deps.getCallbacks().onOpenCampfireModal(info);
      }
    },
    kickNearestStump: () => {
      const propsCtx = host.deps.getPropsCtx();
      if (!propsCtx) return { broken: false, woodPiecesNear: 0 };
      const stumps = propsCtx.getBreakableStumps();
      if (stumps.length === 0) return { broken: false, woodPiecesNear: 0 };
      const { player, camera, interaction } = host.deps;
      let nearest = stumps[0];
      let bestSq = Infinity;
      for (const s of stumps) {
        const dSq = (s.x - player.pos.x) ** 2 + (s.z - player.pos.z) ** 2;
        if (dSq < bestSq) {
          bestSq = dSq;
          nearest = s;
        }
      }
      const tx = nearest.x;
      const tz = nearest.z;
      const ty = getTerrainHeight(tx, tz) + 0.28;
      player.pos.set(tx + 1.9, getTerrainHeight(tx + 1.9, tz + 1.4), tz + 1.4);
      const dx = tx - player.pos.x;
      const dz = tz - player.pos.z;
      const dy = ty - (player.pos.y + player.currentEye);
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      camera.position.set(player.pos.x, player.pos.y + player.currentEye, player.pos.z);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      camera.updateMatrixWorld();
      interaction.updateInteractionHover();
      interaction.handleInteractF();
      return {
        broken: !!nearest.entry.gathered,
        woodPiecesNear: propsCtx.getPickupItems().length,
      };
    },
    kickNearestDeadfallReal: () => {
      const propsCtx = host.deps.getPropsCtx();
      const vegetation = host.deps.getVegetation();
      if (!vegetation || !propsCtx) {
        return { hoveredTitle: null, broken: false, woodPiecesNear: 0 };
      }
      const { player, camera, interaction } = host.deps;
      const log = vegetation.getNearestDeadfall(player.pos.x, player.pos.z);
      if (!log) return { hoveredTitle: null, broken: false, woodPiecesNear: 0 };
      const px = log.x + 2.0;
      const pz = log.z + 1.2;
      player.pos.set(px, getTerrainHeight(px, pz), pz);
      const dx = log.x - player.pos.x;
      const dz = log.z - player.pos.z;
      const dy = log.y + 0.2 * log.scale - (player.pos.y + player.currentEye);
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      camera.position.set(player.pos.x, player.pos.y + player.currentEye, player.pos.z);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      camera.updateMatrixWorld();
      interaction.updateInteractionHover();
      const hoveredTitle = interaction.hoveredDeadfall
        ? 'Fallen Log (Lamav palk)'
        : interaction.hoveredObj?.name ?? null;
      interaction.handleInteractF();
      return {
        hoveredTitle,
        broken: log.broken,
        woodPiecesNear: propsCtx.getPickupItems().length,
      };
    },
    pickNearestBirchFirewoodReal: () => {
      const propsCtx = host.deps.getPropsCtx();
      const survival = host.deps.getSurvival();
      const inventory = host.deps.getInventory();
      if (!propsCtx) {
        return { hoveredTitle: null, picked: false, totalWood: 0, packKg: survival.backpackWeightKg };
      }
      const birchLogs = propsCtx
        .getPickupItems()
        .filter(
          (p) =>
            p.entry.pickupItemId === 'firewood' &&
            (getEntryName(p.entry).includes('Birch') || getEntryName(p.entry).includes('Kasehalg'))
        );
      if (birchLogs.length === 0) {
        return {
          hoveredTitle: null,
          picked: false,
          totalWood: inventory.stacks.firewood ?? 0,
          packKg: survival.backpackWeightKg,
        };
      }
      const { player, camera, interaction } = host.deps;
      const target = birchLogs[0];
      const tx = target.x;
      const tz = target.z;
      const ty = target.entry.mesh.position.y;
      const px = tx + 1.3;
      const pz = tz + 1.1;
      player.pos.set(px, getTerrainHeight(px, pz), pz);
      const dx = tx - player.pos.x;
      const dz = tz - player.pos.z;
      const dy = ty - (player.pos.y + player.currentEye);
      player.yaw = Math.atan2(-dx, -dz);
      player.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      camera.position.set(player.pos.x, player.pos.y + player.currentEye, player.pos.z);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      camera.updateMatrixWorld();
      interaction.updateInteractionHover();
      const hoveredTitle = interaction.hoveredObj?.name ?? null;
      const before = inventory.stacks.firewood ?? 0;
      interaction.handleInteractE();
      const after = inventory.stacks.firewood ?? 0;
      return {
        hoveredTitle,
        picked: after > before,
        totalWood: after,
        packKg: survival.backpackWeightKg,
      };
    },
    gatherNearbyWood: (maxCount = 3) => {
      const propsCtx = host.deps.getPropsCtx();
      const survival = host.deps.getSurvival();
      const inventory = host.deps.getInventory();
      if (!propsCtx) return { collected: 0, totalWood: 0, packKg: survival.backpackWeightKg };
      const { player } = host.deps;
      const items = propsCtx
        .getPickupItems()
        .sort(
          (a, b) =>
            (a.x - player.pos.x) ** 2 +
            (a.z - player.pos.z) ** 2 -
            ((b.x - player.pos.x) ** 2 + (b.z - player.pos.z) ** 2)
        );
      let collected = 0;
      for (const item of items) {
        if (collected >= maxCount) break;
        const id = propsCtx.collectPickupItem(item.entry);
        if (id) {
          addItemToInventory(inventory, id, 1);
          collected++;
        }
      }
      if (collected > 0) host.deps.onFinishInventoryChange();
      return {
        collected,
        totalWood: inventory.stacks.firewood ?? 0,
        packKg: survival.backpackWeightKg,
      };
    },
    placeCampfire: () => {
      return host.deps.getActions()?.placeCampfireFromWood() ?? null;
    },
    pitchTentForTest: () => {
      return host.deps.getActions()?.pitchTent() ?? null;
    },
    openTentSleepForTest: () => {
      const list = host.deps.getPropsCtx()?.getTents() ?? [];
      if (list.length === 0) return false;
      const tt = list[0];
      host.deps.setUiModalOpen(true);
      host.deps.player.resetIdleMotionFlags();
      if (document.pointerLockElement) document.exitPointerLock?.();
      host.deps.onPushSurvivalSnapshot();
      host.deps.getCallbacks().onOpenSleepModal({
        kind: 'tent',
        label: t('prop.tentSpotLabel'),
        x: tt.x,
        y: tt.y + 0.15,
        z: tt.z,
        shelter: 'tent',
        tentId: tt.id,
      });
      return true;
    },
    sitInTentForTest: () => {
      return host.deps.getActions()?.sitInTent() ?? false;
    },
    standUpFromTentForTest: () => {
      host.deps.getActions()?.standUpFromTent();
    },
    packUpTentForTest: () => {
      const propsCtx = host.deps.getPropsCtx();
      const list = propsCtx?.getTents() ?? [];
      if (list.length === 0 || !propsCtx) return false;
      const tt = list[0];
      if (host.deps.player.seatedTent?.id === tt.id) host.deps.player.exitTentSeat(true);
      if (!propsCtx.packUpPlayerTent(tt.id)) return false;
      addItemToInventory(host.deps.getInventory(), 'tent', 1);
      host.deps.getCallbacks().onToast(t('prop.tentPackedUp'));
      host.deps.onFinishInventoryChange();
      return true;
    },
    toggleRainJacketForTest: () => {
      host.deps.getActions()?.toggleWearItem('rain_jacket');
      return isWearingRainJacket(host.deps.getInventory());
    },
    triggerSpatialSoundForTest: (kind: SpatialClipKind) => {
      host.deps.sound.init();
      host.deps.sound.resume();
      const angle = Math.PI * 0.25;
      const dist = kind === 'insect' ? 2.4 : kind === 'cricket' ? 8.0 : 12.0;
      const dy = kind === 'bird' ? 5.0 : kind === 'cricket' ? -1.1 : 0.0;
      return host.deps.sound.triggerSpatialClip(
        kind,
        host.deps.camera.position.x + Math.cos(angle) * dist,
        host.deps.camera.position.y + dy,
        host.deps.camera.position.z + Math.sin(angle) * dist,
        1.0,
        {
          biome: getBiomeInfo(host.deps.player.pos.x, host.deps.player.pos.z).id,
          weather: host.deps.weatherSky.currentWeather,
          hourOfDay: host.deps.weatherSky.timeOfDay,
        }
      );
    },
    getSpatialAudioStats: () => host.deps.sound.getSpatialAmbienceStats(),
    setWeatherForTest: (w: WeatherId) => {
      host.deps.weatherSky.setWeather(w, true);
      host.deps.onSetObservedWeather(w);
      host.deps.onPushSurvivalSnapshot();
    },
    setWindForTest: (wind: number | null) => {
      host.deps.weatherSky.windOverride = wind;
    },
    getWaterStateForTest: () => {
      const wY = host.deps.player.lastWaterY ?? SWAMP_WATER_Y;
      return {
        x: host.deps.player.pos.x,
        y: host.deps.player.pos.y,
        z: host.deps.player.pos.z,
        cameraY: host.deps.camera.position.y,
        waterY: wY,
        eyeAboveWater: host.deps.camera.position.y - wY,
        waterDepth: host.deps.player.lastWaterDepthM,
        isSwimming: host.deps.player.lastIsSwimming,
        isSwampWading: host.deps.player.lastIsSwampWading,
        onBoardwalk: host.deps.player.lastOnBoardwalk,
        windStrength: host.deps.getLastWindStrength(),
      };
    },
    setHourForTest: (hour: number) => {
      host.deps.weatherSky.timeOfDay = ((hour % 24) + 24) % 24;
      host.deps.onPushSurvivalSnapshot();
    },
    triggerLethalCollapse: (cause = 'Fatal Valge kärbseseen (Amatoxin)') => {
      const survival = host.deps.getSurvival();
      survival.health = 0;
      survival.deathCause = cause;
      survival.deathFactors = ['Empty stomach', 'Hypothermia (34.4°C)'];
      host.deps.onBeginCollapse();
    },
    setVitalsForTest: (patch) => {
      Object.assign(host.deps.getSurvival(), patch);
      host.deps.onSyncHudAndSnapshot();
    },
    getSoundscapeDiagnostics: () => host.deps.soundscape.engine.getDiagnosticsSnapshot(),
    triggerSoundscapeEvent: (type: string, intensity = 1) => {
      host.deps.sound.init();
      host.deps.sound.resume();
      const { player } = host.deps;
      host.deps.soundscape.engine.emitEvent({
        type,
        origin: 'player',
        simulationTimestamp: host.deps.getSimClockMs(),
        position: { x: player.pos.x, y: player.pos.y + 1.2, z: player.pos.z },
        intensity,
        payload: { material: 'wood', source: 'debug' },
      });
    },
    auditionSoundscapeSound: (soundId: string) => {
      host.deps.sound.init();
      host.deps.sound.resume();
      return host.deps.soundscape.engine.auditionSound(soundId);
    },
    stopSoundscapeAudition: () => host.deps.soundscape.engine.stopAuditionSounds(),
    resetSoundscapeQuotas: () => {
      host.deps.soundscape.engine.resetQuotasAndCooldowns();
      saveSoundscapeSnapshotToStorage(host.deps.worldSeed, host.deps.soundscape.engine);
    },
    reloadSoundscapeConfigJson: (json: string) => host.deps.soundscape.engine.reloadConfigFromJson(json),
    exportSoundscapeSnapshot: () => host.deps.soundscape.engine.exportSnapshot(),
    importSoundscapeSnapshot: (snap: PersistedSoundscapeState) => {
      host.deps.soundscape.engine.importSnapshot(snap);
    },
  };
}
