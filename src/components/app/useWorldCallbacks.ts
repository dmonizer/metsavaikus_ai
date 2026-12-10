import { useMemo } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import {
  addMushroomToBasket,
  type InteractionPromptData,
  type MushroomBasket,
  type MushroomSpecies,
} from '../../game/gameLogic';
import type {
  GamePhase,
  WorldCallbacks,
  WorldLoadingStage,
  WorldSurvivalSnapshot,
} from '../worldRuntimeContracts';
import type { DebugOverlayState } from './useDebugOverlayState';
import type { DisplayPreferences } from './useDisplayPreferences';
import type { GameplayModals } from './useGameplayModals';

export interface WorldCallbackDeps {
  showToast: (msg: string) => void;
  setBasket: Dispatch<SetStateAction<MushroomBasket>>;
  setPrompt: Dispatch<SetStateAction<InteractionPromptData | null>>;
  setCarryLabel: Dispatch<SetStateAction<string>>;
  setPhase: Dispatch<SetStateAction<GamePhase>>;
  setLoadingStage: Dispatch<SetStateAction<WorldLoadingStage | null>>;
  setWorldError: Dispatch<SetStateAction<string | null>>;
  setTotalWorldMushrooms: Dispatch<SetStateAction<number>>;
  setSnapshot: Dispatch<SetStateAction<WorldSurvivalSnapshot | null>>;
  modals: GameplayModals;
  display: DisplayPreferences;
  debug: DebugOverlayState;
}

export function useWorldCallbacks(deps: WorldCallbackDeps): WorldCallbacks {
  const {
    showToast,
    setBasket,
    setPrompt,
    setCarryLabel,
    setPhase,
    setLoadingStage,
    setWorldError,
    setTotalWorldMushrooms,
    setSnapshot,
    modals,
    display,
    debug,
  } = deps;
  const {
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setActiveContainer,
    closeAllModals,
  } = modals;
  const { setActiveQuality, setDisplayMetrics } = display;
  const { setDiagnosticsOpen, setDebugPanelOpen } = debug;

  return useMemo<WorldCallbacks>(
    () => ({
      onGatherMushroom: (species: MushroomSpecies) => {
        setBasket((prev) => addMushroomToBasket(prev, species));
      },
      onPromptChange: (next) => {
        setPrompt(next);
      },
      onCarryChange: (label) => {
        setCarryLabel(label);
      },
      onToast: showToast,
      onPhaseChange: (nextPhase) => {
        document.body.dataset.state = nextPhase;
        setPhase(nextPhase);
      },
      onWorldLoading: setLoadingStage,
      onWorldReady: ({ totalMushrooms }) => {
        setLoadingStage(null);
        setWorldError(null);
        setTotalWorldMushrooms(totalMushrooms);
      },
      onWorldError: (message) => {
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        closeAllModals();
        setWorldError(message);
      },
      onDisplayMetrics: (info) => {
        setDisplayMetrics(info);
      },
      onQualityChange: (info) => {
        setActiveQuality(info);
      },
      onSurvivalSnapshot: (nextSnap) => {
        setSnapshot(nextSnap);
      },
      onOpenSleepModal: (spot) => {
        setBackpackOpen(false);
        setFullMapOpen(false);
        setActiveCampfire(null);
        setActiveContainer(null);
        setActiveSleepSpot(spot);
      },
      onOpenCampfireModal: (campfire) => {
        setBackpackOpen(false);
        setFullMapOpen(false);
        setActiveSleepSpot(null);
        setActiveContainer(null);
        setActiveCampfire(campfire);
      },
      onOpenContainerModal: (container) => {
        setBackpackOpen(false);
        setFullMapOpen(false);
        setActiveSleepSpot(null);
        setActiveCampfire(null);
        setActiveContainer(container);
      },
      onToggleBackpack: () => {
        setFullMapOpen(false);
        setActiveSleepSpot(null);
        setActiveCampfire(null);
        setActiveContainer(null);
        setBackpackOpen((prev) => !prev);
      },
      onToggleFullMap: () => {
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        setBackpackOpen(false);
        setActiveSleepSpot(null);
        setActiveCampfire(null);
        setActiveContainer(null);
        setFullMapOpen((prev) => !prev);
      },
      onOpenCourseDebrief: () => {
        if (document.pointerLockElement) {
          document.exitPointerLock?.();
        }
        setBackpackOpen(false);
        setActiveSleepSpot(null);
        setActiveCampfire(null);
        setActiveContainer(null);
        setFullMapOpen(true);
      },
      onCloseModals: closeAllModals,
      onToggleDiagnostics: () => {
        setDiagnosticsOpen((prev) => !prev);
      },
      onToggleDebugPanel: () => {
        setDebugPanelOpen((prev) => !prev);
      },
    }),
    [
      showToast,
      setBackpackOpen,
      setFullMapOpen,
      setActiveSleepSpot,
      setActiveCampfire,
      setActiveContainer,
      closeAllModals,
      setActiveQuality,
      setDisplayMetrics,
      setDiagnosticsOpen,
      setDebugPanelOpen,
      setBasket,
      setPrompt,
      setCarryLabel,
      setPhase,
      setLoadingStage,
      setWorldError,
      setTotalWorldMushrooms,
      setSnapshot,
    ]
  );
}
