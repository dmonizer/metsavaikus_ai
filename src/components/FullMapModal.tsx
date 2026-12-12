import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, MapPin as MapPinIcon, Maximize2, Minus, Plus, X } from 'lucide-react';
import { NavigationMode } from '../game/itemCatalog';
import type { NavigationCourseSnapshot, NavigationDifficulty } from '../game/navigationCourse';
import {
  computeFullMapViewport,
  DEFAULT_NAVIGATION_UI_STYLE,
  formatCompassLabel,
  type MapPencilState,
  type NavigationUiStyle,
} from '../world/minimapMath';
import { FULL_MAP_MAX_ZOOM } from '../world/minimapMath/fullMapView';
import { getNavigationModeLabel, useLanguage } from '../i18n/i18n';
import { CourseDebriefCard } from './fullMap/CourseDebriefCard';
import { FullMapLegend } from './fullMap/FullMapLegend';
import { MapPinsOverlay, type PinDraft } from './fullMap/MapPinsOverlay';
import {
  RealisticMapToolbar,
  type RealisticMapTool,
} from './fullMap/RealisticMapToolbar';
import { TabletopCompass } from './fullMap/TabletopCompass';
import {
  FULL_MAP_MIN_ZOOM,
  useFullMapInteraction,
} from './fullMap/useFullMapInteraction';
import { HoldActionButton } from './HoldActionButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import {
  clearPencilAnnotationsFromState,
  loadMapPencilState,
  saveMapPencilState,
} from './runtime/mapPencilStore';
import type {
  MapPin,
  MapPinsState,
  RenderFullMapExtraOptions,
} from './worldRuntimeContracts';
import type { MapStickInput } from './useGamepadMenu';

interface FullMapModalProps {
  worldSeed: number;
  navigationMode: NavigationMode;
  navigationUiStyle?: NavigationUiStyle;
  compassBezelDeg?: number;
  compassDeclinationEnabled?: boolean;
  compassShowNumericBearing?: boolean;
  compassNeedleYawRad?: number;
  discoveredPercent: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  fogVersion: number;
  mapStickInput: React.RefObject<MapStickInput | null>;
  controllerConnected: boolean;
  getMapPinsState: () => MapPinsState;
  onAddMapPin: (x: number, z: number, label: string, selectForNav?: boolean) => MapPinsState;
  onRenameMapPin: (id: string, label: string) => MapPinsState;
  onDeleteMapPin: (id: string) => MapPinsState;
  onSelectMapPin: (id: string | null) => MapPinsState;
  onSetCompassBezelBearing?: (deg: number) => void;
  navigationCourse?: NavigationCourseSnapshot;
  onAdvanceCourseLeg?: () => void;
  onRetryCourseLeg?: () => void;
  onCheckCourseDebrief?: () => void;
  onDismissCourseDebrief?: () => void;
  onStopCourse?: () => void;
  onChangeCourseDifficulty?: (difficulty: NavigationDifficulty) => void;
  onRenderMap: (
    canvas: HTMLCanvasElement,
    zoom: number,
    panX: number,
    panZ: number,
    extraOpts?: RenderFullMapExtraOptions
  ) => void;
  onClose: () => void;
}

const ZOOM_BUTTON_FACTOR = 1.4;

export const FullMapModal: React.FC<FullMapModalProps> = ({
  worldSeed,
  navigationMode,
  navigationUiStyle = DEFAULT_NAVIGATION_UI_STYLE,
  compassBezelDeg = 0,
  compassDeclinationEnabled = false,
  compassShowNumericBearing = true,
  compassNeedleYawRad = 0,
  discoveredPercent,
  playerX,
  playerZ,
  playerYaw,
  fogVersion,
  mapStickInput,
  controllerConnected,
  getMapPinsState,
  onAddMapPin,
  onRenameMapPin,
  onDeleteMapPin,
  onSelectMapPin,
  onSetCompassBezelBearing,
  navigationCourse,
  onAdvanceCourseLeg,
  onRetryCourseLeg,
  onCheckCourseDebrief,
  onDismissCourseDebrief,
  onStopCourse,
  onChangeCourseDifficulty,
  onRenderMap,
  onClose,
}) => {
  const { t, lang } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewportTick, setViewportTick] = useState<number>(0);
  const [pinsState, setPinsState] = useState<MapPinsState>(() => getMapPinsState());
  const [pinsOpen, setPinsOpen] = useState<boolean>(false);
  const [pinDraft, setPinDraft] = useState<PinDraft | null>(null);
  const [realisticTool, setRealisticTool] = useState<RealisticMapTool>('pan');
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [pencilState, setPencilState] = useState<MapPencilState>(() =>
    loadMapPencilState(worldSeed)
  );

  const isRealistic = navigationUiStyle === 'realistic';
  const rotationRad = isRealistic ? (rotationDeg * Math.PI) / 180 : 0;
  const hasPaperMap = navigationMode === 'map' || navigationMode === 'both';
  const hasCompass = navigationMode === 'compass' || navigationMode === 'both';
  const hasLivePos = !isRealistic && navigationMode === 'both';

  const commitPencilState = useCallback(
    (next: MapPencilState) => {
      setPencilState(next);
      saveMapPencilState(worldSeed, next);
    },
    [worldSeed]
  );

  const {
    zoom,
    panX,
    panZ,
    isDragging,
    draftLine,
    applyZoom,
    handleWheel,
    handleMouseDown,
    focusOnWorldPoint,
    resetView,
  } = useFullMapInteraction({
    worldSeed,
    canvasRef,
    isRealistic,
    hasPaperMap,
    realisticTool,
    rotationRad,
    pinsState,
    pencilState,
    mapStickInput,
    onSelectMapPin,
    setPinsState,
    setPinDraft,
    commitPencilState,
  });

  useEffect(() => {
    setPinsState(getMapPinsState());
    setPencilState(loadMapPencilState(worldSeed));
  }, [worldSeed, getMapPinsState]);

  const activeDebrief = navigationCourse?.activeDebrief;
  useEffect(() => {
    if (!activeDebrief) return;
    const midX = (activeDebrief.startX + activeDebrief.targetX) * 0.5;
    const midZ = (activeDebrief.startZ + activeDebrief.targetZ) * 0.5;
    focusOnWorldPoint(midX, midZ, 5.2);
  }, [activeDebrief, focusOnWorldPoint]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onRenderMap(
      canvas,
      zoom,
      panX,
      panZ,
      isRealistic
        ? {
            rotationRad,
            pencilMarks: pencilState.marks,
            pencilLines: pencilState.lines,
            pencilDraftLine: draftLine,
          }
        : undefined
    );
  }, [
    onRenderMap,
    zoom,
    panX,
    panZ,
    fogVersion,
    navigationMode,
    navigationUiStyle,
    compassDeclinationEnabled,
    rotationRad,
    pencilState,
    draftLine,
    isRealistic,
    lang,
    viewportTick,
    pinsState,
    navigationCourse,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setViewportTick((n) => n + 1);
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!isRealistic || !hasPaperMap) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyQ') {
        e.preventDefault();
        setRotationDeg((deg) => (deg - 15 + 360) % 360);
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        setRotationDeg((deg) => (deg + 15) % 360);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRealistic, hasPaperMap]);

  const handleRecenter = useCallback(() => {
    if (!hasLivePos) return;
    focusOnWorldPoint(playerX, playerZ, 7.2);
  }, [hasLivePos, playerX, playerZ, focusOnWorldPoint]);

  const handleSubmitDraft = useCallback(() => {
    if (!pinDraft) return;
    if (pinDraft.mode === 'create') {
      setPinsState(onAddMapPin(pinDraft.x, pinDraft.z, pinDraft.label, true));
    } else if (pinDraft.pinId) {
      setPinsState(onRenameMapPin(pinDraft.pinId, pinDraft.label));
    }
    setPinDraft(null);
  }, [pinDraft, onAddMapPin, onRenameMapPin]);

  const handleAddPinAtSpot = useCallback(() => {
    const x = hasLivePos ? playerX : panX;
    const z = hasLivePos ? playerZ : panZ;
    const rect = canvasRef.current?.getBoundingClientRect();
    const sx = rect ? rect.width * 0.5 : 320;
    const sy = rect ? rect.height * 0.5 : 220;
    setPinDraft({ mode: 'create', x, z, sx, sy, label: '' });
  }, [hasLivePos, playerX, playerZ, panX, panZ]);

  const handleCenterOnPin = useCallback(
    (pin: MapPin) => {
      focusOnWorldPoint(pin.x, pin.z, 6.0);
    },
    [focusOnWorldPoint]
  );

  const canvasRect = canvasRef.current?.getBoundingClientRect();

  return (
    <div
      data-testid="full-map-modal"
      data-gamepad-map
      data-nav-mode={navigationMode}
      data-nav-ui-style={navigationUiStyle}
      data-explored-pct={discoveredPercent}
      role="dialog"
      aria-modal="true"
      aria-label={t('fullMap.ariaLabel')}
      className="fixed inset-0 z-30 flex items-center justify-center bg-[#060a08]/78 px-4 py-4 pointer-events-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-[85vw] h-[85vh] min-w-[300px] min-h-[320px] rounded-xl bg-[#0d1410]/96 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold tracking-tight text-[#edf3eb] leading-tight">
                {hasPaperMap ? t('fullMap.title') : t('fullMap.titleSketch')}
              </h2>
              {isRealistic && (
                <span
                  data-testid="full-map-realistic-badge"
                  className="px-2 py-0.5 rounded bg-[#233328] border border-[#729e7a]/45 text-[10px] font-mono uppercase tracking-wider text-[#cfe5cf]"
                >
                  {t('fullMap.realisticBadge')}
                </span>
              )}
            </div>
            <p
              data-testid="full-map-summary"
              className="mt-0.5 text-xs text-[#9cb09b] tabular-nums"
            >
              {t('fullMap.summary', {
                seed: worldSeed,
                pct: discoveredPercent,
                nav: getNavigationModeLabel(navigationMode, lang),
              })}
              {!isRealistic && hasCompass ? ` · ${formatCompassLabel(playerYaw)}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isRealistic && (
              <HoldActionButton
                holdMs={0}
                data-testid="full-map-pins-toggle"
                onAction={() => setPinsOpen((open) => !open)}
                aria-label={t('fullMap.pins.toggleAria')}
                className={`h-8 px-2.5 flex items-center gap-1.5 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer ${
                  pinsOpen || pinsState.activePinId
                    ? 'bg-[#262112] border-[#f4b942]/50 text-[#f8e1a6]'
                    : 'bg-[#16201a] hover:bg-[#223027] border-white/10 text-[#d4e0d3]'
                }`}
              >
                <MapPinIcon className="w-3.5 h-3.5 text-[#f4b942]" />
                {t('fullMap.pins.toggle', { count: pinsState.pins.length })}
              </HoldActionButton>
            )}

            <HoldActionButton
              holdMs={0}
              data-testid="full-map-zoom-out"
              onAction={() => applyZoom(zoom / ZOOM_BUTTON_FACTOR)}
              disabled={zoom <= FULL_MAP_MIN_ZOOM + 0.01}
              aria-label={t('fullMap.zoomOutAria')}
              className="w-8 h-8 flex items-center justify-center rounded-md bg-[#16201a] hover:bg-[#223027] disabled:opacity-40 border border-white/10 text-[#d4e0d3] cursor-pointer disabled:cursor-not-allowed"
            >
              <Minus className="w-3.5 h-3.5" />
            </HoldActionButton>
            <span
              data-testid="full-map-zoom-readout"
              className="w-11 text-center font-mono tabular-nums text-xs text-[#dce7da]"
            >
              {zoom.toFixed(1)}×
            </span>
            <HoldActionButton
              holdMs={0}
              data-testid="full-map-zoom-in"
              onAction={() => applyZoom(zoom * ZOOM_BUTTON_FACTOR)}
              disabled={zoom >= FULL_MAP_MAX_ZOOM - 0.01}
              aria-label={t('fullMap.zoomInAria')}
              className="w-8 h-8 flex items-center justify-center rounded-md bg-[#16201a] hover:bg-[#223027] disabled:opacity-40 border border-white/10 text-[#d4e0d3] cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
            </HoldActionButton>

            {hasLivePos && (
              <HoldActionButton
                holdMs={0}
                data-testid="full-map-recenter-btn"
                onAction={handleRecenter}
                aria-label={t('fullMap.recenterAria')}
                className="h-8 px-2.5 flex items-center gap-1.5 rounded-md bg-[#1a2820] hover:bg-[#263a2e] border border-[#6c9273]/40 text-xs font-medium text-[#e3eee2] whitespace-nowrap cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-[#a9d0ad]" />
                {t('fullMap.recenter')}
              </HoldActionButton>
            )}

            <HoldActionButton
              holdMs={0}
              data-testid="full-map-reset-btn"
              onAction={resetView}
              aria-label={t('fullMap.resetViewAria')}
              className="h-8 px-2.5 flex items-center gap-1.5 rounded-md bg-[#16201a] hover:bg-[#223027] border border-white/10 text-xs text-[#c7d6c6] whitespace-nowrap cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              {t('fullMap.resetView')}
            </HoldActionButton>

            <LanguageSwitcher compact />

            <HoldActionButton
              holdMs={0}
              data-testid="full-map-close-btn"
              onAction={onClose}
              kbShortcut="M / Esc"
              gamepadAction="menuBack"
              aria-label={t('fullMap.closeAria')}
              className="h-8 px-2 flex items-center justify-center gap-1.5 rounded-md bg-[#18221c] hover:bg-[#243229] border border-white/10 text-[#cdd9cc] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </HoldActionButton>
          </div>
        </div>

        {isRealistic && (
          <RealisticMapToolbar
            tool={realisticTool}
            rotationDeg={rotationDeg}
            markCount={pencilState.marks.length}
            lineCount={pencilState.lines.length}
            hasPaperMap={hasPaperMap}
            onSelectTool={setRealisticTool}
            onRotateBy={(delta) => setRotationDeg((deg) => (deg + delta + 360) % 360)}
            onResetNorth={() => setRotationDeg(0)}
            onClearPencil={() => commitPencilState(clearPencilAnnotationsFromState())}
          />
        )}

        {((!isRealistic && !hasLivePos) || (isRealistic && !hasPaperMap)) && (
          <div
            data-testid="full-map-mode-notice"
            className="px-5 py-2 bg-[#131c17] border-b border-white/8 text-xs text-[#c6c8b6] shrink-0"
          >
            {isRealistic
              ? hasCompass
                ? t('fullMap.noticeTableCompassOnly')
                : t('fullMap.noticeNoMap')
              : hasPaperMap
                ? t('fullMap.noticeNoCompass')
                : t('fullMap.noticeNoMap')}
          </div>
        )}

        <div className="relative flex-1 min-h-0 bg-[#090e0b] overflow-hidden">
          <canvas
            ref={canvasRef}
            data-testid="full-map-canvas"
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            className={`w-full h-full block select-none ${
              isDragging ? 'cursor-grabbing' : 'cursor-crosshair'
            }`}
          />

          {isRealistic && hasCompass && (
            <TabletopCompass
              metersPerPixel={1 / computeFullMapViewport(
                canvasRef.current?.clientWidth ?? 800, canvasRef.current?.clientHeight ?? 600,
                zoom, panX, panZ, rotationRad
              ).pxPerMeter}
              playerYaw={playerYaw}
              needleYawRad={compassNeedleYawRad}
              bezelBearingDeg={compassBezelDeg}
              sheetRotationRad={rotationRad}
              declinationEnabled={compassDeclinationEnabled}
              showNumericBearing={compassShowNumericBearing}
              hasPaperMap={hasPaperMap}
              onBezelChange={onSetCompassBezelBearing}
            />
          )}

          {navigationCourse?.active && (
            <CourseDebriefCard
              course={navigationCourse}
              onAdvanceLeg={onAdvanceCourseLeg}
              onRetryLeg={onRetryCourseLeg}
              onCheckDebrief={onCheckCourseDebrief}
              onDismissDebrief={onDismissCourseDebrief}
              onStopCourse={onStopCourse}
              onChangeDifficulty={onChangeCourseDifficulty}
            />
          )}

          {!isRealistic && (
            <MapPinsOverlay
              pinsOpen={pinsOpen}
              pinsState={pinsState}
              hasLivePos={hasLivePos}
              playerX={playerX}
              playerZ={playerZ}
              draft={pinDraft}
              containerW={canvasRect?.width ?? 720}
              containerH={canvasRect?.height ?? 560}
              onDraftLabelChange={(label) =>
                setPinDraft((prev) => (prev ? { ...prev, label } : null))
              }
              onSubmitDraft={handleSubmitDraft}
              onCancelDraft={() => setPinDraft(null)}
              onStartRenamePin={(pin, sx, sy) =>
                setPinDraft({
                  mode: 'edit',
                  pinId: pin.id,
                  x: pin.x,
                  z: pin.z,
                  sx,
                  sy,
                  label: pin.label,
                })
              }
              onSelectPin={(id) => setPinsState(onSelectMapPin(id))}
              onDeletePin={(id) => setPinsState(onDeleteMapPin(id))}
              onCenterOnPin={handleCenterOnPin}
              onAddPinAtSpot={handleAddPinAtSpot}
              onClosePanel={() => setPinsOpen(false)}
            />
          )}
        </div>

        <FullMapLegend navigationUiStyle={navigationUiStyle} hasLivePos={hasLivePos} />
      </div>
    </div>
  );
};
