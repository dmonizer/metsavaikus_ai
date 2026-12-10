import { useEffect, useState, type RefObject } from 'react';
import type { GamepadAction, GamepadSettings } from '../../game/gamepadInput';
import type { MushroomBasket } from '../../game/gameLogic';
import type { PackingSelection } from '../../game/itemCatalog';
import type { NavigationDifficulty } from '../../game/navigationCourse';
import type { NavigationCourseConfig } from '../../game/navigationCourseConfig';
import { GamepadSettingsDialog } from '../GamepadSettingsDialog';
import {
  LazyChunkBoundary,
  LazyOverlayLoadingFallback,
  makeLazyComponent,
} from '../LazyChunkBoundary';
import { PauseModal } from '../PauseModal';
import { SleepingOverlay } from '../SleepingOverlay';
import { TitleScreen } from '../TitleScreen';
import type { GamePhase, WorldLoadingStage, WorldSurvivalSnapshot } from '../worldRuntimeContracts';
import type { DisplayPreferences } from './useDisplayPreferences';

const LazyPackingModal = makeLazyComponent(() =>
  import('../PackingModal').then((m) => ({ default: m.PackingModal }))
);
const LazyCollapseOverlay = makeLazyComponent(() =>
  import('../CollapseOverlay').then((m) => ({ default: m.CollapseOverlay }))
);
const LazyNavigationTrainingModal = makeLazyComponent(() =>
  import('../NavigationTrainingModal').then((m) => ({ default: m.NavigationTrainingModal }))
);

export interface PhaseViewsProps {
  phase: GamePhase;
  snapshot: WorldSurvivalSnapshot | null;
  basket: MushroomBasket;
  edibleCount: number;
  totalWorldMushrooms: number;
  worldSeed: number;
  loadingStage: WorldLoadingStage | null;
  packingSelection: PackingSelection;
  display: DisplayPreferences;
  fpsEl: RefObject<HTMLSpanElement | null>;
  gamepadSettings: GamepadSettings;
  gamepadConnected: boolean;
  captureAction: GamepadAction | null;
  controlsOpen: boolean;
  onPackingSelectionChange: (next: PackingSelection) => void;
  onGamepadSettingsChange: (settings: GamepadSettings) => void;
  onCaptureActionChange: (action: GamepadAction | null) => void;
  onOpenControls: () => void;
  onCloseControls: () => void;
  onStartPacking: () => void;
  onStartNavigationTraining: (difficulty: NavigationDifficulty, config: NavigationCourseConfig) => void;
  onBeginFromPacking: () => void;
  onResume: () => void;
  onNewMap: () => void;
  onRestart: () => void;
  onReturnToTitle: () => void;
  onRespawn: () => void;
  onWakeEarly: () => void;
}

export function PhaseViews({
  phase,
  snapshot,
  basket,
  edibleCount,
  totalWorldMushrooms,
  worldSeed,
  loadingStage,
  packingSelection,
  display,
  fpsEl,
  gamepadSettings,
  gamepadConnected,
  captureAction,
  controlsOpen,
  onPackingSelectionChange,
  onGamepadSettingsChange,
  onCaptureActionChange,
  onOpenControls,
  onCloseControls,
  onStartPacking,
  onStartNavigationTraining,
  onBeginFromPacking,
  onResume,
  onNewMap,
  onRestart,
  onReturnToTitle,
  onRespawn,
  onWakeEarly,
}: PhaseViewsProps) {
  const {
    resolutionScale,
    qualityMode,
    activeQuality,
    isManualScale,
    effectiveResolutionScale,
    resolutionSummary,
    handleResolutionSliderChange,
    handleResolutionAutoReset,
    handleQualityModeChange,
  } = display;
  const [navSetupOpen, setNavSetupOpen] = useState(false);

  useEffect(() => {
    if (phase !== 'title') {
      setNavSetupOpen(false);
    }
  }, [phase]);

  return (
    <>
      {phase === 'sleeping' && snapshot?.sleepProgress && (
        <SleepingOverlay
          sleepProgress={snapshot.sleepProgress}
          hourOfDay={snapshot.hourOfDay}
          survival={snapshot.survival}
          onWakeEarly={onWakeEarly}
        />
      )}

      {(phase === 'collapsing' || phase === 'collapsed') && snapshot && (
        <LazyChunkBoundary
          fallback={null}
          onRetry={() => LazyCollapseOverlay.reset()}
        >
          <LazyCollapseOverlay.Component
            phase={phase}
            collapseProgress={snapshot.collapseProgress}
            survival={snapshot.survival}
            basket={basket}
            worldSeed={worldSeed}
            onRespawn={onRespawn}
            onNewMap={onNewMap}
            onTitle={onReturnToTitle}
          />
        </LazyChunkBoundary>
      )}

      {phase === 'packing' && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyPackingModal.reset()}
          onClose={onReturnToTitle}
        >
          <LazyPackingModal.Component
            selection={packingSelection}
            onChange={onPackingSelectionChange}
            onBack={onReturnToTitle}
            onBegin={onBeginFromPacking}
          />
        </LazyChunkBoundary>
      )}

      {phase === 'title' && (
        <TitleScreen
          loadingStage={loadingStage}
          worldSeed={worldSeed}
          fpsEl={fpsEl}
          resolutionSummary={resolutionSummary}
          effectiveResolutionScale={effectiveResolutionScale}
          isManualScale={isManualScale}
          qualityMode={qualityMode}
          activeTierName={activeQuality.tierName}
          onResolutionSliderChange={handleResolutionSliderChange}
          onResolutionAutoReset={handleResolutionAutoReset}
          onQualityModeChange={handleQualityModeChange}
          onOpenControls={onOpenControls}
          onStartPacking={onStartPacking}
          onOpenNavigationTraining={() => setNavSetupOpen(true)}
        />
      )}

      {phase === 'title' && navSetupOpen && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyNavigationTrainingModal.reset()}
          onClose={() => setNavSetupOpen(false)}
        >
          <LazyNavigationTrainingModal.Component
            loadingDisabled={loadingStage !== null}
            onStart={(diff, cfg) => {
              setNavSetupOpen(false);
              onStartNavigationTraining(diff, cfg);
            }}
            onClose={() => setNavSetupOpen(false)}
          />
        </LazyChunkBoundary>
      )}

      {phase === 'paused' && (
        <PauseModal
          worldSeed={worldSeed}
          edibleCount={edibleCount}
          basketTotal={basket.total}
          totalWorldMushrooms={totalWorldMushrooms}
          resolutionSummary={resolutionSummary}
          effectiveResolutionScale={effectiveResolutionScale}
          isManualScale={isManualScale}
          qualityMode={qualityMode}
          activeTierName={activeQuality.tierName}
          onResolutionSliderChange={handleResolutionSliderChange}
          onResolutionAutoReset={handleResolutionAutoReset}
          onQualityModeChange={handleQualityModeChange}
          onOpenControls={onOpenControls}
          onResume={onResume}
          onNewMap={onNewMap}
          onRestart={onRestart}
          onReturnToTitle={onReturnToTitle}
        />
      )}

      {controlsOpen && (phase === 'title' || phase === 'paused') && (
        <GamepadSettingsDialog
          settings={gamepadSettings}
          connected={gamepadConnected}
          onChange={onGamepadSettingsChange}
          captureAction={captureAction}
          onCaptureActionChange={onCaptureActionChange}
          onClose={onCloseControls}
        />
      )}
    </>
  );
}
