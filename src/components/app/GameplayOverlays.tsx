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
  import('../SleepModal').then((m) => ({ default: m.SleepModal }))
);
const LazyCampfireHearthModal = makeLazyComponent(() =>
  import('../CampfireHearthModal').then((m) => ({ default: m.CampfireHearthModal }))
);
const LazyContainerModal = makeLazyComponent(() =>
  import('../ContainerModal').then((m) => ({ default: m.ContainerModal }))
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
    activeContainer,
    setBackpackOpen,
    setFullMapOpen,
    setActiveSleepSpot,
    setActiveCampfire,
    setActiveContainer,
  } = modals;

  const handleRenderFullMap = useCallback(
    (
      canvas: HTMLCanvasElement,
      zoom: number,
      panX: number,
      panZ: number,
      extraOpts?: import('../worldRuntimeContracts').RenderFullMapExtraOptions
    ) => {
      actionsRef.current?.renderFullMap(canvas, zoom, panX, panZ, extraOpts);
    },
    [actionsRef]
  );

  const getMapPinsState = useCallback(
    () => actionsRef.current?.getMapPinsState() ?? { pins: [], activePinId: null },
    [actionsRef]
  );

  const handleAddMapPin = useCallback(
    (x: number, z: number, label: string, selectForNav = true) =>
      actionsRef.current?.addMapPin(x, z, label, selectForNav) ?? { pins: [], activePinId: null },
    [actionsRef]
  );

  const handleRenameMapPin = useCallback(
    (id: string, label: string) =>
      actionsRef.current?.renameMapPin(id, label) ?? { pins: [], activePinId: null },
    [actionsRef]
  );

  const handleDeleteMapPin = useCallback(
    (id: string) =>
      actionsRef.current?.deleteMapPin(id) ?? { pins: [], activePinId: null },
    [actionsRef]
  );

  const handleSelectMapPin = useCallback(
    (id: string | null) =>
      actionsRef.current?.selectMapPin(id) ?? { pins: [], activePinId: null },
    [actionsRef]
  );

  const handleSetCompassBezelBearing = useCallback(
    (deg: number) => {
      actionsRef.current?.setCompassBezelBearing(deg);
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

  const controllerActionButton = controller
    ? GAMEPAD_BUTTONS[getBackpackActionButton(controller.bindings)]
    : null;

  return (
    <>
      {backpackOpen && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyBackpackStatusDrawer.reset()}
          onClose={() => setBackpackOpen(false)}
        >
          <LazyBackpackStatusDrawer.Component
            controllerActionButton={controllerActionButton}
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
            navigationUiStyle={snapshot.navigationUiStyle}
            compassBezelDeg={snapshot.compassBezelDeg}
            compassDeclinationEnabled={snapshot.compassDeclinationEnabled}
            compassShowNumericBearing={snapshot.compassShowNumericBearing}
            compassNeedleYawRad={snapshot.compassNeedleYawRad}
            discoveredPercent={snapshot.discoveredPercent}
            playerX={snapshot.playerX}
            playerZ={snapshot.playerZ}
            playerYaw={snapshot.playerYaw}
            fogVersion={snapshot.fogVersion}
            mapStickInput={mapStickInput}
            controllerConnected={controllerConnected}
            getMapPinsState={getMapPinsState}
            onAddMapPin={handleAddMapPin}
            onRenameMapPin={handleRenameMapPin}
            onDeleteMapPin={handleDeleteMapPin}
            onSelectMapPin={handleSelectMapPin}
            onSetCompassBezelBearing={handleSetCompassBezelBearing}
            navigationCourse={snapshot.navigationCourse}
            onAdvanceCourseLeg={() => actionsRef.current?.advanceNavigationCourseLeg()}
            onRetryCourseLeg={() => actionsRef.current?.retryNavigationCourseLeg()}
            onCheckCourseDebrief={() => actionsRef.current?.openNavigationDebriefCheck()}
            onDismissCourseDebrief={() => actionsRef.current?.dismissNavigationDebrief()}
            onStopCourse={() => actionsRef.current?.stopNavigationCourse()}
            onChangeCourseDifficulty={(diff) => actionsRef.current?.setNavigationDifficulty(diff)}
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
            controllerConnected={controllerConnected}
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
            controllerActionButton={controllerActionButton}
            onThrowLog={handleThrowLogActiveCampfire}
            onCook={(recipe) => actionsRef.current?.cookAtCampfire(activeCampfire.id, recipe) ?? false}
            onEat={(recipe) => actionsRef.current?.eatItem(recipe)}
            onBoilBottle={(uid) => actionsRef.current?.boilBottle(activeCampfire.id, uid)}
            onOpenRest={handleOpenCampfireRest}
            onClose={() => setActiveCampfire(null)}
          />
        </LazyChunkBoundary>
      )}

      {activeContainer && (
        <LazyChunkBoundary
          fallback={<LazyOverlayLoadingFallback />}
          onRetry={() => LazyContainerModal.reset()}
          onClose={() => setActiveContainer(null)}
        >
          <LazyContainerModal.Component
            container={activeContainer}
            inventory={snapshot.inventory}
            controllerConnected={controllerConnected}
            onTakeStack={(itemId, qty) => {
              const updated = actionsRef.current?.takeFromContainer(activeContainer.id, itemId, qty);
              if (updated) setActiveContainer(updated);
            }}
            onStoreStack={(itemId, qty) => {
              const updated = actionsRef.current?.storeInContainer(activeContainer.id, itemId, qty);
              if (updated) setActiveContainer(updated);
            }}
            onTakeBottle={(uid) => {
              const updated = actionsRef.current?.takeBottleFromContainer(activeContainer.id, uid);
              if (updated) setActiveContainer(updated);
            }}
            onStoreBottle={(uid) => {
              const updated = actionsRef.current?.storeBottleInContainer(activeContainer.id, uid);
              if (updated) setActiveContainer(updated);
            }}
            onLootAll={() => {
              const updated = actionsRef.current?.lootAllContainer(activeContainer.id);
              if (updated) setActiveContainer(updated);
            }}
            onCarryCrate={() => {
              if (actionsRef.current?.carryContainer(activeContainer.id)) {
                setActiveContainer(null);
              }
            }}
            onClose={() => setActiveContainer(null)}
          />
        </LazyChunkBoundary>
      )}
    </>
  );
}
