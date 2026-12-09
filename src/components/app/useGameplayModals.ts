import { useCallback, useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { ContainerSnapshot } from '../../game/containerState';
import type { CampfireInfo, SleepSpotInfo } from '../../world/architectureAndProps';
import type { GamePhase } from '../worldRuntimeContracts';

export interface GameplayModals {
  backpackOpen: boolean;
  fullMapOpen: boolean;
  activeSleepSpot: SleepSpotInfo | null;
  activeCampfire: CampfireInfo | null;
  activeContainer: ContainerSnapshot | null;
  setBackpackOpen: Dispatch<SetStateAction<boolean>>;
  setFullMapOpen: Dispatch<SetStateAction<boolean>>;
  setActiveSleepSpot: Dispatch<SetStateAction<SleepSpotInfo | null>>;
  setActiveCampfire: Dispatch<SetStateAction<CampfireInfo | null>>;
  setActiveContainer: Dispatch<SetStateAction<ContainerSnapshot | null>>;
  closeAllModals: () => void;
}

export function useGameplayModals(phase: GamePhase): GameplayModals {
  const [backpackOpen, setBackpackOpen] = useState<boolean>(false);
  const [fullMapOpen, setFullMapOpen] = useState<boolean>(false);
  const [activeSleepSpot, setActiveSleepSpot] = useState<SleepSpotInfo | null>(null);
  const [activeCampfire, setActiveCampfire] = useState<CampfireInfo | null>(null);
  const [activeContainer, setActiveContainer] = useState<ContainerSnapshot | null>(null);

  const closeAllModals = useCallback(() => {
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    setActiveContainer(null);
  }, []);

  useEffect(() => {
    if (phase === 'playing') return;
    closeAllModals();
  }, [phase, closeAllModals]);

  return {
    backpackOpen,
    fullMapOpen,
    activeSleepSpot,
    activeCampfire,
    activeContainer,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setActiveContainer,
    closeAllModals,
  };
}
