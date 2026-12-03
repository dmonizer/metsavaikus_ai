import React, { useEffect, useRef } from 'react';
import type { GamepadSettings } from '../game/gamepadInput';
import type { PackingSelection } from '../game/itemCatalog';
import type { MushroomBasket } from '../game/gameLogic';
import { FpsDropLogger } from '../game/perfLogger';
import type { QualityMode } from '../game/qualityGovernor';
import { setActiveWorldSeed } from '../world/terrainMath';
import { formatWorldInitError } from '../world/worldInit';
import { detectGpuInfo, QualityAndDrsController } from './runtime/gpuAndQuality';
import type {
  GamePhase,
  WorldActions,
  WorldCallbacks,
  WorldHudRefs,
} from './worldRuntimeContracts';
import { attachWorldControllers } from './world/metsavaikusWorldControllers';
import { createWorldFrameLoop } from './world/metsavaikusWorldFrame';
import { startWorldInitialization } from './world/metsavaikusWorldInit';
import { createWorldInput } from './world/metsavaikusWorldInput';
import { createQualitySceneRefresher } from './world/metsavaikusWorldQualityScene';
import {
  attachWorldAudioWeatherResources,
  attachWorldRenderResources,
  createWorldRenderer,
  reportDisplayMetrics,
} from './world/metsavaikusWorldResourceSetup';
import { WorldRuntime } from './world/metsavaikusWorldRuntime';
import { subscribeWorldLanguageChanges } from './world/metsavaikusWorldRuntimeOperations';
import { disposeWorldRuntime } from './world/metsavaikusWorldTeardown';

export type {
  GamePhase,
  WorldActions,
  WorldCallbacks,
  WorldHudRefs,
  WorldSurvivalSnapshot,
} from './worldRuntimeContracts';

interface MetsavaikusWorldProps {
  worldSeed: number;
  phase: GamePhase;
  resolutionScale: number | null;
  qualityMode: QualityMode;
  initialPacking: PackingSelection;
  hudRefs: WorldHudRefs;
  callbacks: WorldCallbacks;
  actionsRef: React.MutableRefObject<WorldActions | null>;
  basket: MushroomBasket;
  gamepadSettings: GamepadSettings;
}

export const MetsavaikusWorld: React.FC<MetsavaikusWorldProps> = ({
  worldSeed,
  phase,
  resolutionScale,
  qualityMode,
  initialPacking,
  hudRefs,
  callbacks,
  actionsRef,
  gamepadSettings,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const gamepadSettingsRef = useRef(gamepadSettings);
  gamepadSettingsRef.current = gamepadSettings;

  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;

  const resolutionScaleRef = useRef<number | null>(resolutionScale);
  resolutionScaleRef.current = resolutionScale;

  const qualityModeRef = useRef<QualityMode>(qualityMode);
  qualityModeRef.current = qualityMode;

  const initialPackingRef = useRef<PackingSelection>(initialPacking);
  initialPackingRef.current = initialPacking;

  const callbacksRef = useRef<WorldCallbacks>(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      actionsRef.current?.setResolutionScale(resolutionScale);
    }, 110);
    return () => window.clearTimeout(timer);
  }, [resolutionScale, actionsRef]);

  useEffect(() => {
    actionsRef.current?.setQualityMode(qualityMode);
  }, [qualityMode, actionsRef]);

  useEffect(() => {
    const mountEl = mountRef.current;
    if (!mountEl) return;

    setActiveWorldSeed(worldSeed);

    const gpu = detectGpuInfo();
    const perfLogger = new FpsDropLogger(performance.now());
    const qualityCtrl = new QualityAndDrsController({
      gpu,
      initialMode: qualityModeRef.current,
      initialResolutionScale: resolutionScaleRef.current,
      getCallbacks: () => callbacksRef.current,
      perfLogger,
    });

    const runtime = new WorldRuntime({
      worldSeed,
      mountEl,
      gpu,
      perfLogger,
      qualityCtrl,
      phaseRef,
      callbacksRef,
      actionsRef,
      hudRefs,
      gamepadSettingsRef,
      resolutionScaleRef,
      initialPackingRef,
    });

    reportDisplayMetrics(runtime);

    try {
      runtime.renderer = createWorldRenderer();
    } catch (err) {
      callbacksRef.current.onWorldError?.(formatWorldInitError(err));
      return () => {
        runtime.disposed = true;
      };
    }

    attachWorldRenderResources(runtime);
    attachWorldAudioWeatherResources(runtime);
    attachWorldControllers(runtime);

    runtime.input = createWorldInput(runtime);
    runtime.input.bind();
    runtime.refreshQualitySceneNow = createQualitySceneRefresher(runtime);
    runtime.unsubscribeLang = subscribeWorldLanguageChanges(runtime);

    const frameLoop = createWorldFrameLoop(runtime);
    startWorldInitialization(runtime, frameLoop);

    return () => {
      runtime.disposed = true;
      disposeWorldRuntime(runtime, frameLoop);
    };
  }, [worldSeed, actionsRef, hudRefs]);

  return (
    <div
      ref={mountRef}
      data-testid="world-canvas"
      className="fixed inset-0 w-full h-full overflow-hidden"
    />
  );
};
