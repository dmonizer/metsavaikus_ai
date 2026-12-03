import { useCallback } from 'react';
import type { RefObject } from 'react';
import {
  GAMEPAD_BUTTONS,
  getBackpackActionButton,
  type GamepadSettings,
} from '../../game/gamepadInput';
import type { ItemId } from '../../game/itemCatalog';
import type { SleepSpotInfo } from '../../world/architectureAndProps';
import {
  LazyChunkBoundary,
  LazyOverlayLoadingFallback,
  makeLazyComponent,
} from '../LazyChunkBoundary';
import type { MapStickInput } from '../useGamepadMenu';
import type { GamePhase, WorldActions, WorldSurvivalSnapshot } from '../worldRuntimeContracts';
import type { GameplayModals } from './useGameplayModals';

const LazyBackpackStatusDrawer = makeLazyComponent(() =>
  import('../BackpackStatusDrawer').then((m) => ({ default: m.BackpackStatusDrawer }))
);
const LazySleepModal = makeLazyComponent(() =>
  import('../SleepAndHearthModals').then((m) => ({ default: m.SleepModal }))
);
const LazyCampfireHearthModal = makeLazyComponent(() =>
  import('../SleepAndHearthModals').then((m) => ({ default: m.CampfireHearthModal }))
);
const LazyFullMapModal = makeLazyComponent(() =>
  import('../FullMapModal').then((m) => ({ default: m.FullMapModal }))
);

export interface GameplayOverlaysProps {
  phase: GamePhase;
  snapshot: WorldSurvivalSnapshot | null;
  actionsRef: RefObject<WorldActions | null>;
  modals: GameplayModals;
  worldSeed: number;
  mapStickInput: RefObject<MapStickInput | null>;
  controller: GamepadSettings | null;
  controllerConnected: boolean;
}

export function GameplayOverlays({
  phase,
  snapshot,
  actionsRef,
  modals,
  worldSeed,
  mapStickInput,
  controller,
  controllerConnected,
}: GameplayOverlaysProps) {
  const {
    backpackOpen,
    fullMapOpen,
    activeSleepSpot,
    activeCampfire,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
  } = modals;

  const handleRenderFullMap = useCallback(
    (canvas: HTMLCanvasElement, zoom: number, panX: number, panZ: number) => {
      actionsRef.current?.renderFullMap(canvas, zoom, panX, panZ);
    },
    [actionsRef]
  );

  const handleConfirmSleep = useCallback(
    (hours: number) => {
      if (!activeSleepSpot) return;
      const spot = activeSleepSpot;
      setActiveSleepSpot(null);
      actionsRef.current?.startSleep(spot, hours);
    },
    [activeSleepSpot, setActiveSleepSpot, actionsRef]
  );

  const handleSitInTent = useCallback(
    (spot: SleepSpotInfo) => {
      setActiveSleepSpot(null);
      actionsRef.current?.sitInTent(spot.tentId);
    },
    [setActiveSleepSpot, actionsRef]
  );

  const handleIgniteActiveCampfire = useCallback(() => {
    if (!activeCampfire) return;
    const updated = actionsRef.current?.igniteCampfire(activeCampfire.id);
    if (updated) {
      setActiveCampfire(updated);
    }
  }, [activeCampfire, setActiveCampfire, actionsRef]);

  const handleBankActiveCampfire = useCallback(() => {
    if (!activeCampfire) return;
    const updated = actionsRef.current?.bankCampfire(activeCampfire.id);
    if (updated) {
      setActiveCampfire(updated);
    }
  }, [activeCampfire, setActiveCampfire, actionsRef]);

  const handleThrowLogActiveCampfire = useCallback(() => {
    if (!activeCampfire) return;
    const updated = actionsRef.current?.throwFirewoodIntoCampfire(activeCampfire.id);
    if (updated) {
      setActiveCampfire(updated);
    }
  }, [activeCampfire, setActiveCampfire, actionsRef]);

  const handleOpenCampfireRest = useCallback(() => {
    if (!activeCampfire) return;
    const fire = activeCampfire;
    setActiveCampfire(null);
    setActiveSleepSpot({
      kind: 'campfire',
      label: fire.label,
      x: fire.x,
      y: fire.y,
      z: fire.z,
      shelter: 'outdoor',
      campfireId: fire.id,
    });
  }, [activeCampfire, setActiveCampfire, setActiveSleepSpot]);

  if (phase !== 'playing' || !snapshot) return null;

  return (
    <>
      {backpackOpen && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyBackpackStatusDrawer.reset()}
          onClose={() => setBackpackOpen(false)}
        >
          <LazyBackpackStatusDrawer.Component
            controllerActionButton={controller
              ? GAMEPAD_BUTTONS[getBackpackActionButton(controller.bindings)] : null}
            survival={snapshot.survival}
            inventory={snapshot.inventory}
            discoveredPercent={snapshot.discoveredPercent}
            shelterLabel={snapshot.shelterLabel}
            nearLitFire={snapshot.nearLitCampfireFactor > 0.2}
            onClose={() => setBackpackOpen(false)}
            onDrinkBottle={(uid) => actionsRef.current?.drinkBottle(uid)}
            onEatItem={(itemId: ItemId) => actionsRef.current?.eatItem(itemId)}
            onLoadBattery={() => actionsRef.current?.loadBattery()}
            onPlaceCampfire={() => {
              setBackpackOpen(false);
              actionsRef.current?.placeCampfireFromWood();
            }}
            onPitchTent={() => {
              setBackpackOpen(false);
              actionsRef.current?.pitchTent();
            }}
            onSleepInBag={() => {
              setBackpackOpen(false);
              actionsRef.current?.sleepInSleepingBag();
            }}
            onToggleWearItem={(itemId: ItemId) => actionsRef.current?.toggleWearItem(itemId)}
            onOpenFullMap={() => {
              setBackpackOpen(false);
              setFullMapOpen(true);
            }}
            onDropItem={(itemId: ItemId) => actionsRef.current?.dropItem(itemId)}
            onDropBottle={(uid) => actionsRef.current?.dropBottleByUid(uid)}
            onDropBallast={() => actionsRef.current?.dropBallast()}
          />
        </LazyChunkBoundary>
      )}

      {fullMapOpen && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyFullMapModal.reset()}
          onClose={() => setFullMapOpen(false)}
        >
          <LazyFullMapModal.Component
            worldSeed={worldSeed}
            navigationMode={snapshot.navigationMode}
            discoveredPercent={snapshot.discoveredPercent}
            playerX={snapshot.playerX}
            playerZ={snapshot.playerZ}
            playerYaw={snapshot.playerYaw}
            fogVersion={snapshot.fogVersion}
            mapStickInput={mapStickInput}
            controllerConnected={controllerConnected}
            onRenderMap={handleRenderFullMap}
            onClose={() => setFullMapOpen(false)}
          />
        </LazyChunkBoundary>
      )}

      {activeSleepSpot && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazySleepModal.reset()}
          onClose={() => setActiveSleepSpot(null)}
        >
          <LazySleepModal.Component
            spot={activeSleepSpot}
            survival={snapshot.survival}
            inventory={snapshot.inventory}
            hourOfDay={snapshot.hourOfDay}
            weather={snapshot.weather}
            windStrength={snapshot.windStrength}
            nearLitCampfireFactor={
              activeSleepSpot.kind === 'campfire'
                ? Math.max(snapshot.nearLitCampfireFactor, 0.85)
                : snapshot.nearLitCampfireFactor
            }
            onConfirmSleep={handleConfirmSleep}
            onSitInTent={handleSitInTent}
            onClose={() => setActiveSleepSpot(null)}
          />
        </LazyChunkBoundary>
      )}

      {activeCampfire && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyCampfireHearthModal.reset()}
          onClose={() => setActiveCampfire(null)}
        >
          <LazyCampfireHearthModal.Component
            campfire={activeCampfire}
            inventory={snapshot.inventory}
            onIgnite={handleIgniteActiveCampfire}
            onBank={handleBankActiveCampfire}
            onThrowLog={handleThrowLogActiveCampfire}
            onCook={(recipe) => actionsRef.current?.cookAtCampfire(recipe)}
            onBoilBottle={(uid) => actionsRef.current?.boilBottle(uid)}
            onOpenRest={handleOpenCampfireRest}
            onClose={() => setActiveCampfire(null)}
          />
        </LazyChunkBoundary>
      )}
    </>
  );
}
