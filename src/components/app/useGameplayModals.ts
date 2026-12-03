import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { CampfireInfo, SleepSpotInfo } from '../../world/architectureAndProps';
import type { GamePhase } from '../worldRuntimeContracts';

export interface GameplayModals {
  backpackOpen: boolean;
  fullMapOpen: boolean;
  activeSleepSpot: SleepSpotInfo | null;
  activeCampfire: CampfireInfo | null;
  setBackpackOpen: Dispatch<SetStateAction<boolean>>;
  setFullMapOpen: Dispatch<SetStateAction<boolean>>;
  setActiveSleepSpot: Dispatch<SetStateAction<SleepSpotInfo | null>>;
  setActiveCampfire: Dispatch<SetStateAction<CampfireInfo | null>>;
}

export function useGameplayModals(phase: GamePhase): GameplayModals {
  const [backpackOpen, setBackpackOpen] = useState<boolean>(false);
  const [fullMapOpen, setFullMapOpen] = useState<boolean>(false);
  const [activeSleepSpot, setActiveSleepSpot] = useState<SleepSpotInfo | null>(null);
  const [activeCampfire, setActiveCampfire] = useState<CampfireInfo | null>(null);

  useEffect(() => {
    if (phase === 'playing') return;
    setBackpackOpen(false);
    setFullMapOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
  }, [phase]);

  return {
    backpackOpen,
    fullMapOpen,
    activeSleepSpot,
    activeCampfire,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
  };
}
