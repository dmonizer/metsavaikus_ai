import type { WorldActions } from '../worldRuntimeContracts';
import { buildWorldContainerActions } from './worldActionsBuilder/worldActionsBuilderContainerActions';
import { buildWorldInteractionHandlers } from './worldActionsBuilder/worldActionsBuilderInteractionHandlers';
import { buildWorldItemActions } from './worldActionsBuilder/worldActionsBuilderItemActions';
import { buildWorldSessionActions } from './worldActionsBuilder/worldActionsBuilderSessionActions';
import type { WorldActionsBuilderDeps } from './worldActionsBuilder/worldActionsBuilderTypes';
import { buildWorldStateActions } from './worldActionsBuilder/worldActionsBuilderWorldStateActions';

export type {
  SleepSession,
  WorldActionsBuilderDeps,
} from './worldActionsBuilder/worldActionsBuilderTypes';
export { buildWorldInteractionHandlers };

export function buildWorldActions(deps: WorldActionsBuilderDeps): WorldActions {
  const session = buildWorldSessionActions(deps);
  const worldState = buildWorldStateActions(deps);
  const items = buildWorldItemActions(deps);
  const containers = buildWorldContainerActions(deps);
  return {
    startPlaying: session.startPlaying,
    resumePlaying: session.resumePlaying,
    restartWorld: session.restartWorld,
    cycleWeather: worldState.cycleWeather,
    advanceTime: worldState.advanceTime,
    toggleFlashlight: worldState.toggleFlashlight,
    toggleMute: worldState.toggleMute,
    setResolutionScale: worldState.setResolutionScale,
    setQualityMode: worldState.setQualityMode,
    setUiModalOpen: worldState.setUiModalOpen,
    setDiagnosticsOpen: worldState.setDiagnosticsOpen,
    setDebugPanelOpen: worldState.setDebugPanelOpen,
    getSoundscapeDiagnostics: worldState.getSoundscapeDiagnostics,
    triggerSoundscapeEvent: worldState.triggerSoundscapeEvent,
    auditionSoundscapeSound: worldState.auditionSoundscapeSound,
    stopSoundscapeAudition: worldState.stopSoundscapeAudition,
    resetSoundscapeQuotas: worldState.resetSoundscapeQuotas,
    setSoundscapeBusVolume: worldState.setSoundscapeBusVolume,
    setSoundscapeBusMuted: worldState.setSoundscapeBusMuted,
    setSoundscapeMusicEnabled: worldState.setSoundscapeMusicEnabled,
    setSoundscapeMusicVolume: worldState.setSoundscapeMusicVolume,
    pauseSoundscapeVoice: worldState.pauseSoundscapeVoice,
    resumeSoundscapeVoice: worldState.resumeSoundscapeVoice,
    stopSoundscapeVoice: worldState.stopSoundscapeVoice,
    reloadSoundscapeConfigJson: worldState.reloadSoundscapeConfigJson,
    getSoundscapeConfigJson: worldState.getSoundscapeConfigJson,
    eatItem: items.eatItem,
    drinkBottle: items.drinkBottle,
    loadBattery: items.loadBattery,
    dropItem: items.dropItem,
    dropBottleByUid: items.dropBottleByUid,
    dropBallast: items.dropBallast,
    takeFromContainer: containers.takeFromContainer,
    storeInContainer: containers.storeInContainer,
    takeBottleFromContainer: containers.takeBottleFromContainer,
    storeBottleInContainer: containers.storeBottleInContainer,
    lootAllContainer: containers.lootAllContainer,
    carryContainer: containers.carryContainer,
    igniteCampfire: items.igniteCampfire,
    bankCampfire: items.bankCampfire,
    throwFirewoodIntoCampfire: items.throwFirewoodIntoCampfire,
    placeCampfireFromWood: items.placeCampfireFromWood,
    pitchTent: items.pitchTent,
    sitInTent: session.sitInTent,
    standUpFromTent: session.standUpFromTent,
    openSleepForSeatedTent: session.openSleepForSeatedTent,
    toggleWearItem: items.toggleWearItem,
    sleepInSleepingBag: session.sleepInSleepingBag,
    cookAtCampfire: items.cookAtCampfire,
    boilBottle: items.boilBottle,
    startSleep: session.startSleep,
    wakeEarly: session.wakeEarly,
    renderFullMap: worldState.renderFullMap,
    setCompassBezelBearing: worldState.setCompassBezelBearing,
    paceAction: worldState.paceAction,
    adjustCompassBezelBearing: worldState.adjustCompassBezelBearing,
    startNavigationCourse: worldState.startNavigationCourse,
    stopNavigationCourse: worldState.stopNavigationCourse,
    setNavigationDifficulty: worldState.setNavigationDifficulty,
    advanceNavigationCourseLeg: worldState.advanceNavigationCourseLeg,
    retryNavigationCourseLeg: worldState.retryNavigationCourseLeg,
    jumpToNavigationCourseLeg: worldState.jumpToNavigationCourseLeg,
    openNavigationDebriefCheck: worldState.openNavigationDebriefCheck,
    dismissNavigationDebrief: worldState.dismissNavigationDebrief,
    getMapPinsState: worldState.getMapPinsState,
    addMapPin: worldState.addMapPin,
    renameMapPin: worldState.renameMapPin,
    deleteMapPin: worldState.deleteMapPin,
    selectMapPin: worldState.selectMapPin,
    getDebugSnapshot: worldState.getDebugSnapshot,
    getDebugActions: worldState.getDebugActions,
  };
}
