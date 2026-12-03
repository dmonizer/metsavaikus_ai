import type { RefObject } from 'react';
import {
  LazyChunkBoundary,
  LazyOverlayLoadingFallback,
  makeLazyComponent,
} from '../LazyChunkBoundary';
import type { GamePhase, WorldActions } from '../worldRuntimeContracts';
import type { DebugOverlayState } from './useDebugOverlayState';

const LazySoundscapeDiagnosticsOverlay = makeLazyComponent(() =>
  import('../SoundscapeDiagnosticsOverlay').then((m) => ({
    default: m.SoundscapeDiagnosticsOverlay,
  }))
);
const LazyDebugConsoleOverlay = makeLazyComponent(() =>
  import('../DebugConsoleOverlay').then((m) => ({ default: m.DebugConsoleOverlay }))
);
const LazyDebugOverlayHud = makeLazyComponent(() =>
  import('../DebugOverlayHud').then((m) => ({ default: m.DebugOverlayHud }))
);

export interface DebugOverlaysProps {
  phase: GamePhase;
  actionsRef: RefObject<WorldActions | null>;
  debug: DebugOverlayState;
}

export function DebugOverlays({ phase, actionsRef, debug }: DebugOverlaysProps) {
  const {
    diagnosticsOpen,
    setDiagnosticsOpen,
    diagSnapshot,
    setDiagSnapshot,
    debugPanelOpen,
    setDebugPanelOpen,
    debugOverlayActive,
    debugSnapshot,
  } = debug;

  return (
    <>
      {(phase === 'playing' || phase === 'paused') && diagnosticsOpen && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazySoundscapeDiagnosticsOverlay.reset()}
          onClose={() => setDiagnosticsOpen(false)}
        >
          <LazySoundscapeDiagnosticsOverlay.Component
            open={diagnosticsOpen}
            snapshot={diagSnapshot}
            onClose={() => setDiagnosticsOpen(false)}
            onTriggerEvent={(type, intensity) => {
              actionsRef.current?.triggerSoundscapeEvent(type, intensity);
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
            }}
            onAuditionSound={(soundId) => {
              const ok = actionsRef.current?.auditionSoundscapeSound(soundId) ?? false;
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
              return ok;
            }}
            onStopAudition={() => {
              const count = actionsRef.current?.stopSoundscapeAudition() ?? 0;
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
              return count;
            }}
            onClearQuotas={() => {
              actionsRef.current?.resetSoundscapeQuotas();
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
            }}
            onPauseVoice={(instanceId) => {
              const ok = actionsRef.current?.pauseSoundscapeVoice(instanceId) ?? false;
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
              return ok;
            }}
            onResumeVoice={(instanceId) => {
              const ok = actionsRef.current?.resumeSoundscapeVoice(instanceId) ?? false;
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
              return ok;
            }}
            onStopVoice={(instanceId) => {
              const ok = actionsRef.current?.stopSoundscapeVoice(instanceId) ?? false;
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
              return ok;
            }}
            onSetBusVolume={(busId, vol) => {
              actionsRef.current?.setSoundscapeBusVolume(busId, vol);
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
            }}
            onSetBusMuted={(busId, muted) => {
              actionsRef.current?.setSoundscapeBusMuted(busId, muted);
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
            }}
            onSetMusicEnabled={(enabled) => {
              actionsRef.current?.setSoundscapeMusicEnabled(enabled);
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
            }}
            onSetMusicVolume={(vol) => {
              actionsRef.current?.setSoundscapeMusicVolume(vol);
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
            }}
            onGetConfigJson={() => actionsRef.current?.getSoundscapeConfigJson() ?? '{}'}
            onReloadConfigJson={(json) => {
              const res = actionsRef.current?.reloadSoundscapeConfigJson(json) ?? {
                ok: false,
                issues: [
                  {
                    file: 'config.json',
                    definition: 'engine',
                    property: 'runtime',
                    message: 'Engine not initialized',
                    severity: 'error' as const,
                  },
                ],
              };
              setDiagSnapshot(actionsRef.current?.getSoundscapeDiagnostics() ?? null);
              return res;
            }}
          />
        </LazyChunkBoundary>
      )}

      {(phase === 'playing' || phase === 'paused') &&
        (debugOverlayActive || Boolean(debugSnapshot?.overlayEnabled)) && (
          <LazyChunkBoundary fallback={null} onRetry={() => LazyDebugOverlayHud.reset()}>
            <LazyDebugOverlayHud.Component
              open={debugSnapshot?.overlayEnabled ?? false}
              consoleOpen={debugPanelOpen}
              snapshot={debugSnapshot}
            />
          </LazyChunkBoundary>
        )}
      {(phase === 'playing' || phase === 'paused') && debugPanelOpen && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyDebugConsoleOverlay.reset()}
          onClose={() => setDebugPanelOpen(false)}
        >
          <LazyDebugConsoleOverlay.Component
            open={debugPanelOpen}
            snapshot={debugSnapshot}
            actions={actionsRef.current?.getDebugActions() ?? null}
            onClose={() => setDebugPanelOpen(false)}
          />
        </LazyChunkBoundary>
      )}
    </>
  );
}
