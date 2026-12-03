import { useCallback } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import { createEmptyBasket, type InteractionPromptData, type MushroomBasket } from '../../game/gameLogic';
import type { PackingSelection } from '../../game/itemCatalog';
import { t as translate } from '../../i18n/i18n';
import type {
  GamePhase,
  WorldActions,
  WorldLoadingStage,
  WorldSurvivalSnapshot,
} from '../worldRuntimeContracts';
import { pickRandomWorldSeed } from './appSettings';
import type { GameplayModals } from './useGameplayModals';

export interface WorldSessionDeps {
  packingSelection: PackingSelection;
  actionsRef: RefObject<WorldActions | null>;
  loadingStage: WorldLoadingStage | null;
  worldError: string | null;
  showToast: (msg: string) => void;
  setBasket: Dispatch<SetStateAction<MushroomBasket>>;
  setCarryLabel: Dispatch<SetStateAction<string>>;
  setPrompt: Dispatch<SetStateAction<InteractionPromptData | null>>;
  setSnapshot: Dispatch<SetStateAction<WorldSurvivalSnapshot | null>>;
  setLoadingStage: Dispatch<SetStateAction<WorldLoadingStage | null>>;
  setWorldError: Dispatch<SetStateAction<string | null>>;
  setWorldSeed: Dispatch<SetStateAction<number>>;
  setWorldKey: Dispatch<SetStateAction<number>>;
  setPhase: Dispatch<SetStateAction<GamePhase>>;
  modals: GameplayModals;
}

export interface WorldSessionActions {
  handleOpenPacking: () => void;
  handleBeginFromPacking: () => void;
  handleResumeClick: () => void;
  handleRespawnAtHomestead: () => void;
  handleRetryWorldInit: () => void;
  handleRestartClick: () => void;
  handleNewProceduralMap: () => void;
  handleReturnToTitle: () => void;
}

export function useWorldSessionActions(deps: WorldSessionDeps): WorldSessionActions {
  const {
    packingSelection,
    actionsRef,
    loadingStage,
    worldError,
    showToast,
    setBasket,
    setCarryLabel,
    setPrompt,
    setSnapshot,
    setLoadingStage,
    setWorldError,
    setWorldSeed,
    setWorldKey,
    setPhase,
    modals,
  } = deps;
  const { setBackpackOpen, setFullMapOpen, setActiveSleepSpot, setActiveCampfire } = modals;

  const handleOpenPacking = useCallback(() => {
    if (loadingStage !== null || worldError) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    document.body.dataset.state = 'packing';
    setPhase('packing');
  }, [loadingStage, worldError, setPhase]);

  const handleBeginFromPacking = useCallback(() => {
    setBasket(createEmptyBasket());
    setCarryLabel('');
    setPrompt(null);
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    document.body.dataset.state = 'playing';
    setPhase('playing');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    actionsRef.current?.startPlaying(packingSelection);
  }, [
    packingSelection,
    actionsRef,
    setBasket,
    setCarryLabel,
    setPrompt,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setPhase,
  ]);

  const handleResumeClick = useCallback(() => {
    document.body.dataset.state = 'playing';
    setPhase('playing');
    actionsRef.current?.resumePlaying();
  }, [actionsRef, setPhase]);

  const handleRespawnAtHomestead = useCallback(() => {
    setBasket(createEmptyBasket());
    setCarryLabel('');
    setPrompt(null);
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    document.body.dataset.state = 'playing';
    setPhase('playing');
    actionsRef.current?.restartWorld(packingSelection);
  }, [
    packingSelection,
    actionsRef,
    setBasket,
    setCarryLabel,
    setPrompt,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setPhase,
  ]);

  const handleRetryWorldInit = useCallback(() => {
    setWorldError(null);
    setBasket(createEmptyBasket());
    setCarryLabel('');
    setPrompt(null);
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    setSnapshot(null);
    setLoadingStage('starting');
    setWorldKey((k) => k + 1);
  }, [
    setWorldError,
    setBasket,
    setCarryLabel,
    setPrompt,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setSnapshot,
    setLoadingStage,
    setWorldKey,
  ]);

  const handleRestartClick = useCallback(() => {
    setWorldError(null);
    setBasket(createEmptyBasket());
    setCarryLabel('');
    setPrompt(null);
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    setLoadingStage('starting');
    setWorldKey((k) => k + 1);
    document.body.dataset.state = 'playing';
    setPhase('playing');
  }, [
    setWorldError,
    setBasket,
    setCarryLabel,
    setPrompt,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setLoadingStage,
    setWorldKey,
    setPhase,
  ]);

  const handleNewProceduralMap = useCallback(() => {
    const nextSeed = pickRandomWorldSeed();
    setWorldError(null);
    setWorldSeed(nextSeed);
    setBasket(createEmptyBasket());
    setCarryLabel('');
    setPrompt(null);
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    setLoadingStage('starting');
    setWorldKey((k) => k + 1);
    document.body.dataset.state = 'playing';
    setPhase('playing');
    showToast(translate('toast.newMap', { seed: nextSeed }));
  }, [
    showToast,
    setWorldError,
    setWorldSeed,
    setBasket,
    setCarryLabel,
    setPrompt,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setLoadingStage,
    setWorldKey,
    setPhase,
  ]);

  const handleReturnToTitle = useCallback(() => {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    document.body.dataset.state = 'title';
    setPhase('title');
  }, [setBackpackOpen, setFullMapOpen, setActiveSleepSpot, setActiveCampfire, setPhase]);

  return {
    handleOpenPacking,
    handleBeginFromPacking,
    handleResumeClick,
    handleRespawnAtHomestead,
    handleRetryWorldInit,
    handleRestartClick,
    handleNewProceduralMap,
    handleReturnToTitle,
  };
}
