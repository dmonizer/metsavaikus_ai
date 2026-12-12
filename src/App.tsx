import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import {
  createEmptyBasket,
  InteractionPromptData,
  MushroomBasket,
} from './game/gameLogic';
import {
  computeInventoryWeightKg,
  createDefaultPackingSelection,
  PackingSelection,
} from './game/itemCatalog';
import {
  loadGamepadSettings,
  rebindGamepad,
  resolveGamepadBindings,
  saveGamepadSettings,
  TOUCHPAD_BUTTON,
  type GamepadAction,
} from './game/gamepadInput';
import type {
  GamePhase,
  WorldActions,
  WorldLoadingStage,
  WorldHudRefs,
  WorldSurvivalSnapshot,
} from './components/worldRuntimeContracts';
import { GameplayHud } from './components/GameplayHud';
import { InputModeProvider } from './components/InputModeContext';
import { LazyChunkBoundary, makeLazyComponent } from './components/LazyChunkBoundary';
import { WorldErrorOverlay } from './components/WorldErrorOverlay';
import { useGamepadMenu, type MapStickInput } from './components/useGamepadMenu';
import { DebugOverlays } from './components/app/DebugOverlays';
import { GameplayOverlays } from './components/app/GameplayOverlays';
import { PhaseViews } from './components/app/PhaseViews';
import { getInitialPhase, getInitialSeed } from './components/app/appSettings';
import { useDebugOverlayState } from './components/app/useDebugOverlayState';
import { useDisplayPreferences } from './components/app/useDisplayPreferences';
import { useGameplayModals } from './components/app/useGameplayModals';
import { useWorldCallbacks } from './components/app/useWorldCallbacks';
import { useWorldSessionActions } from './components/app/useWorldSessionActions';
import { t as translate } from './i18n/i18n';

const LazyMetsavaikusWorld = makeLazyComponent(() =>
  import('./components/MetsavaikusWorld').then((m) => ({ default: m.MetsavaikusWorld }))
);

export default function App() {
  const appRef = useRef<HTMLDivElement>(null);
  const mapStickInput = useRef<MapStickInput>(null);
  const [gamepadSettings, setGamepadSettings] = useState(loadGamepadSettings);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [captureAction, setCaptureAction] = useState<GamepadAction | null>(null);
  const closeControls = () => {
    setCaptureAction(null);
    setControlsOpen(false);
  };
  useEffect(() => saveGamepadSettings(gamepadSettings), [gamepadSettings]);
  const [worldSeed, setWorldSeed] = useState<number>(getInitialSeed);
  const [phase, setPhase] = useState<GamePhase>(getInitialPhase);
  const [packingSelection, setPackingSelection] = useState<PackingSelection>(
    createDefaultPackingSelection
  );
  const [basket, setBasket] = useState<MushroomBasket>(createEmptyBasket);
  const [totalWorldMushrooms, setTotalWorldMushrooms] = useState<number>(250);
  const [prompt, setPrompt] = useState<InteractionPromptData | null>(null);
  const [carryLabel, setCarryLabel] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<string>('');
  const [toastVisible, setToastVisible] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [worldKey, setWorldKey] = useState<number>(0);
  const [loadingStage, setLoadingStage] = useState<WorldLoadingStage | null>('starting');
  const [worldError, setWorldError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<WorldSurvivalSnapshot | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const actionsRef = useRef<WorldActions | null>(null);

  const display = useDisplayPreferences(actionsRef);
  const modals = useGameplayModals(phase);
  const debug = useDebugOverlayState(actionsRef, phase);
  const { resolutionScale, qualityMode } = display;
  const {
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
  } = modals;
  const { diagnosticsOpen, debugPanelOpen, setDiagnosticsOpen, setDebugPanelOpen } = debug;

  const fpsEl = useRef<HTMLSpanElement | null>(null);
  const biomeEl = useRef<HTMLDivElement | null>(null);
  const timeWeatherEl = useRef<HTMLDivElement | null>(null);
  const flashEl = useRef<HTMLDivElement | null>(null);
  const minimapHoldEl = useRef<HTMLDivElement | null>(null);
  const minimapCanvasEl = useRef<HTMLCanvasElement | null>(null);
  const compassHeadingEl = useRef<HTMLDivElement | null>(null);
  const healthFillEl = useRef<HTMLDivElement | null>(null);
  const energyFillEl = useRef<HTMLDivElement | null>(null);
  const hydrationFillEl = useRef<HTMLDivElement | null>(null);
  const fullnessFillEl = useRef<HTMLDivElement | null>(null);
  const tirednessFillEl = useRef<HTMLDivElement | null>(null);
  const bodyTempEl = useRef<HTMLSpanElement | null>(null);
  const conditionsEl = useRef<HTMLDivElement | null>(null);
  const frostVignetteEl = useRef<HTMLDivElement | null>(null);
  const nauseaVignetteEl = useRef<HTMLDivElement | null>(null);
  const drowsyVignetteEl = useRef<HTMLDivElement | null>(null);

  const hudRefs = useMemo<WorldHudRefs>(
    () => ({
      fpsEl,
      biomeEl,
      timeWeatherEl,
      flashEl,
      minimapHoldEl,
      minimapCanvasEl,
      compassHeadingEl,
      healthFillEl,
      energyFillEl,
      hydrationFillEl,
      fullnessFillEl,
      tirednessFillEl,
      bodyTempEl,
      conditionsEl,
      frostVignetteEl,
      nauseaVignetteEl,
      drowsyVignetteEl,
    }),
    []
  );

  const anyGameplayModalOpen =
    phase === 'playing' &&
    (backpackOpen ||
      fullMapOpen ||
      activeSleepSpot !== null ||
      activeCampfire !== null ||
      activeContainer !== null);

  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  useEffect(() => {
    actionsRef.current?.setUiModalOpen(anyGameplayModalOpen);
  }, [anyGameplayModalOpen]);

  useEffect(() => {
    if (snapshot?.isSwimming && backpackOpen) {
      setBackpackOpen(false);
    }
  }, [snapshot?.isSwimming, backpackOpen, setBackpackOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (anyGameplayModalOpen) {
          e.preventDefault();
          closeAllModals();
        } else if (diagnosticsOpen) {
          e.preventDefault();
          setDiagnosticsOpen(false);
        } else if (debugPanelOpen) {
          e.preventDefault();
          setDebugPanelOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyGameplayModalOpen,
    diagnosticsOpen,
    debugPanelOpen,
    closeAllModals,
    setDiagnosticsOpen,
    setDebugPanelOpen,
  ]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setToastVisible(true);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
    }, 3600);
  }, []);

  const callbacks = useWorldCallbacks({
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
  });

  const {
    handleOpenPacking,
    handleBeginFromPacking,
    handleStartNavigationTraining,
    handleResumeClick,
    handleRespawnAtHomestead,
    handleRetryWorldInit,
    handleRestartClick,
    handleNewProceduralMap,
    handleReturnToTitle,
  } = useWorldSessionActions({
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
  });

  const handleAdjustCompassBezel = useCallback((deltaDeg: number) => {
    actionsRef.current?.adjustCompassBezelBearing(deltaDeg);
  }, []);

  const handleToggleMute = useCallback((e?: MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    if (actionsRef.current) {
      setMuted(actionsRef.current.toggleMute());
    }
  }, []);

  const handleToggleBackpackBtn = useCallback(
    (e?: MouseEvent<HTMLButtonElement>) => {
      e?.currentTarget.blur();
      if (snapshot?.isSwimming) {
        showToast(translate('toast.cannotUsePackSwimming'));
        return;
      }
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      setFullMapOpen(false);
      setActiveSleepSpot(null);
      setActiveCampfire(null);
      setActiveContainer(null);
      setBackpackOpen((prev) => !prev);
    },
    [
      snapshot?.isSwimming,
      showToast,
      setBackpackOpen,
      setFullMapOpen,
      setActiveSleepSpot,
      setActiveCampfire,
      setActiveContainer,
    ]
  );

  const handleToggleFullMapBtn = useCallback((e?: MouseEvent<HTMLElement>) => {
    if (e && e.currentTarget instanceof HTMLElement) {
      e.currentTarget.blur();
    }
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setBackpackOpen(false);
    setActiveSleepSpot(null);
    setActiveCampfire(null);
    setActiveContainer(null);
    setFullMapOpen((prev) => !prev);
  }, [setBackpackOpen, setFullMapOpen, setActiveSleepSpot, setActiveCampfire, setActiveContainer]);

  const handlePauseBtn = useCallback((e?: MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    closeAllModals();
    document.body.dataset.state = 'paused';
    setPhase('paused');
  }, [closeAllModals, setPhase]);

  const handleOpenSleepForSeatedTent = useCallback(() => {
    actionsRef.current?.openSleepForSeatedTent();
  }, []);

  const handleStandUpFromTent = useCallback(() => {
    actionsRef.current?.standUpFromTent();
  }, []);

  const handleWakeEarly = useCallback(() => {
    actionsRef.current?.wakeEarly();
  }, []);

  const gamepadButtonCount = useGamepadMenu(
    appRef,
    phase !== 'playing' || anyGameplayModalOpen || diagnosticsOpen || debugPanelOpen,
    gamepadSettings.bindings,
    () => {
      if (controlsOpen) closeControls();
      else if (diagnosticsOpen) setDiagnosticsOpen(false);
      else if (debugPanelOpen) setDebugPanelOpen(false);
      else if (anyGameplayModalOpen) callbacks.onCloseModals();
      else if (phase === 'paused') handleResumeClick();
      else if (phase === 'packing') handleReturnToTitle();
    },
    controlsOpen && captureAction ? (button) => {
      setGamepadSettings((settings) => rebindGamepad(settings, captureAction, button));
      setCaptureAction(null);
    } : null,
    mapStickInput,
  );
  const activeController = gamepadButtonCount ? {
    ...gamepadSettings,
    bindings: resolveGamepadBindings(gamepadSettings.bindings, gamepadButtonCount > TOUCHPAD_BUTTON),
  } : null;
  const edibleCount = basket.edible;
  const boleteEdibleCount = basket.bySpecies.kivipuravik + basket.bySpecies.kasepuravik;
  const packWeightKg = snapshot ? computeInventoryWeightKg(snapshot.inventory) : 0;

  return (
    <InputModeProvider controller={activeController} controllerConnected={gamepadButtonCount > 0}>
      <div ref={appRef} className="relative w-screen h-screen overflow-hidden bg-[#0b100d] text-[#eef3ec]">
      <LazyChunkBoundary
        fallback={<div data-testid="world-loading-fallback" className="fixed inset-0 bg-[#0b100d]" />}
        onRetry={() => {
          LazyMetsavaikusWorld.reset();
          handleRetryWorldInit();
        }}
      >
        <LazyMetsavaikusWorld.Component
          key={`${worldKey}-${worldSeed}`}
          worldSeed={worldSeed}
          phase={phase}
          resolutionScale={resolutionScale}
          qualityMode={qualityMode}
          initialPacking={packingSelection}
          hudRefs={hudRefs}
          callbacks={callbacks}
          actionsRef={actionsRef}
          basket={basket}
          gamepadSettings={gamepadSettings}
        />
      </LazyChunkBoundary>

      <div
        ref={frostVignetteEl}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-10 opacity-0 transition-opacity duration-200"
        style={{
          background:
            'radial-gradient(circle at center, rgba(160,210,245,0) 48%, rgba(125,188,232,0.52) 100%)',
        }}
      />
      <div
        ref={nauseaVignetteEl}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-10 opacity-0 transition-opacity duration-200"
        style={{
          background:
            'radial-gradient(circle at center, rgba(95,120,55,0) 52%, rgba(92,118,46,0.55) 100%)',
        }}
      />
      <div
        ref={drowsyVignetteEl}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-10 opacity-0 transition-opacity duration-200"
        style={{
          background:
            'radial-gradient(circle at center, rgba(6,10,8,0) 42%, rgba(4,7,5,0.78) 100%)',
        }}
      />
      <div
        ref={flashEl}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none z-20 bg-white opacity-0"
      />

      {phase === 'playing' && (
        <GameplayHud
          hudRefs={hudRefs}
          anyGameplayModalOpen={anyGameplayModalOpen}
          prompt={prompt}
          controller={activeController}
          basket={basket}
          totalWorldMushrooms={totalWorldMushrooms}
          edibleCount={edibleCount}
          boleteEdibleCount={boleteEdibleCount}
          snapshot={snapshot}
          packWeightKg={packWeightKg}
          fullMapOpen={fullMapOpen}
          backpackOpen={backpackOpen}
          muted={muted}
          carryLabel={carryLabel}
          toastVisible={toastVisible}
          toastMsg={toastMsg}
          onToggleFullMap={handleToggleFullMapBtn}
          onToggleBackpack={handleToggleBackpackBtn}
          onToggleMute={handleToggleMute}
          onPause={handlePauseBtn}
          onOpenSleepForSeatedTent={handleOpenSleepForSeatedTent}
          onStandUpFromTent={handleStandUpFromTent}
          onPaceAction={(action) => actionsRef.current?.paceAction(action)}
          onAdjustCompassBezel={handleAdjustCompassBezel}
        />
      )}

      <GameplayOverlays
        phase={phase}
        snapshot={snapshot}
        actionsRef={actionsRef}
        modals={modals}
        worldSeed={worldSeed}
        mapStickInput={mapStickInput}
        controller={activeController}
        controllerConnected={gamepadButtonCount > 0}
      />

      <PhaseViews
        phase={phase}
        snapshot={snapshot}
        basket={basket}
        edibleCount={edibleCount}
        totalWorldMushrooms={totalWorldMushrooms}
        worldSeed={worldSeed}
        loadingStage={loadingStage}
        packingSelection={packingSelection}
        display={display}
        fpsEl={fpsEl}
        gamepadSettings={gamepadSettings}
        gamepadConnected={gamepadButtonCount > 0}
        captureAction={captureAction}
        controlsOpen={controlsOpen}
        onPackingSelectionChange={setPackingSelection}
        onGamepadSettingsChange={setGamepadSettings}
        onCaptureActionChange={setCaptureAction}
        onOpenControls={() => setControlsOpen(true)}
        onCloseControls={closeControls}
        onStartPacking={handleOpenPacking}
        onStartNavigationTraining={handleStartNavigationTraining}
        onBeginFromPacking={handleBeginFromPacking}
        onResume={handleResumeClick}
        onNewMap={handleNewProceduralMap}
        onRestart={handleRestartClick}
        onReturnToTitle={handleReturnToTitle}
        onRespawn={handleRespawnAtHomestead}
        onWakeEarly={handleWakeEarly}
      />

      <DebugOverlays phase={phase} actionsRef={actionsRef} debug={debug} />

      {worldError !== null && (
        <WorldErrorOverlay
          message={worldError}
          onRetry={handleRetryWorldInit}
          onNewMap={handleNewProceduralMap}
        />
      )}
      </div>
    </InputModeProvider>
  );
}
