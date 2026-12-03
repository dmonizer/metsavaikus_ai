import { useEffect, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { DebugSnapshot } from '../../game/debugTypes';
import type { DiagnosticsSnapshot } from '../../soundscape/types';
import type { GamePhase, WorldActions } from '../worldRuntimeContracts';

export interface DebugOverlayState {
  diagnosticsOpen: boolean;
  diagSnapshot: DiagnosticsSnapshot | null;
  debugPanelOpen: boolean;
  debugOverlayActive: boolean;
  debugSnapshot: DebugSnapshot | null;
  setDiagnosticsOpen: Dispatch<SetStateAction<boolean>>;
  setDiagSnapshot: Dispatch<SetStateAction<DiagnosticsSnapshot | null>>;
  setDebugPanelOpen: Dispatch<SetStateAction<boolean>>;
  setDebugOverlayActive: Dispatch<SetStateAction<boolean>>;
  setDebugSnapshot: Dispatch<SetStateAction<DebugSnapshot | null>>;
}

export function useDebugOverlayState(
  actionsRef: RefObject<WorldActions | null>,
  phase: GamePhase
): DebugOverlayState {
  const [diagnosticsOpen, setDiagnosticsOpen] = useState<boolean>(false);
  const [diagSnapshot, setDiagSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [debugPanelOpen, setDebugPanelOpen] = useState<boolean>(false);
  const [debugOverlayActive, setDebugOverlayActive] = useState<boolean>(false);
  const [debugSnapshot, setDebugSnapshot] = useState<DebugSnapshot | null>(null);

  useEffect(() => {
    actionsRef.current?.setDiagnosticsOpen(diagnosticsOpen);
    if (!diagnosticsOpen) return;
    setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
    const timer = window.setInterval(() => {
      setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
    }, 250);
    return () => window.clearInterval(timer);
  }, [diagnosticsOpen, actionsRef]);

  useEffect(() => {
    actionsRef.current?.setDebugPanelOpen(debugPanelOpen);
    if ((!debugPanelOpen && !debugOverlayActive) || (phase !== 'playing' && phase !== 'paused')) {
      return;
    }
    const pullSnapshot = () => {
      const next = actionsRef.current?.getDebugSnapshot() ?? null;
      setDebugSnapshot(next);
      if (next) {
        setDebugOverlayActive(next.overlayEnabled);
      }
    };
    pullSnapshot();
    const timer = window.setInterval(pullSnapshot, 120);
    return () => window.clearInterval(timer);
  }, [debugPanelOpen, debugOverlayActive, phase, actionsRef]);

  useEffect(() => {
    if (phase === 'playing' || phase === 'paused') return;
    setDiagnosticsOpen(false);
    setDebugPanelOpen(false);
    setDebugOverlayActive(false);
    setDebugSnapshot(null);
  }, [phase]);

  return {
    diagnosticsOpen,
    diagSnapshot,
    debugPanelOpen,
    debugOverlayActive,
    debugSnapshot,
    setDiagnosticsOpen,
    setDiagSnapshot,
    setDebugPanelOpen,
    setDebugOverlayActive,
    setDebugSnapshot,
  };
}
