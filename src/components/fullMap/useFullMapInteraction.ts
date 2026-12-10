import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeFullMapViewport,
  fullMapScreenToWorld,
  fullMapWorldToScreen,
  type MapPencilState,
} from '../../world/minimapMath';
import { FULL_MAP_MAX_ZOOM } from '../../world/minimapMath/fullMapView';
import { WORLD_HALF, WORLD_SIZE } from '../../world/terrainMath';
import {
  addPencilLineToState,
  addPencilMarkToState,
} from '../runtime/mapPencilStore';
import type { MapPin, MapPinsState } from '../worldRuntimeContracts';
import type { MapStickInput } from '../useGamepadMenu';
import type { PinDraft } from './MapPinsOverlay';
import type { RealisticMapTool } from './RealisticMapToolbar';

export const FULL_MAP_MIN_ZOOM = 1.0;
const STICK_ZOOM_RATE = 1.25;
const STICK_PAN_RATE = WORLD_SIZE * 0.55;
const FITTED_VIEW = { zoom: FULL_MAP_MIN_ZOOM, x: 0, z: 0 };

export interface FullMapViewState {
  zoom: number;
  x: number;
  z: number;
}

const persistedMapViews = new Map<number, FullMapViewState>();

function clampZoom(zoom: number): number {
  return Math.max(FULL_MAP_MIN_ZOOM, Math.min(FULL_MAP_MAX_ZOOM, zoom));
}

function clampPanCoords(px: number, pz: number, z: number): { x: number; z: number } {
  const maxPan = WORLD_HALF * Math.max(0, 1 - 1 / z);
  return {
    x: Math.max(-maxPan, Math.min(maxPan, px)),
    z: Math.max(-maxPan, Math.min(maxPan, pz)),
  };
}

export function getSavedFullMapView(seed: number): FullMapViewState {
  const saved = persistedMapViews.get(seed);
  if (!saved || !Number.isFinite(saved.zoom)) return FITTED_VIEW;
  const zoom = clampZoom(saved.zoom);
  const clamped = clampPanCoords(
    Number.isFinite(saved.x) ? saved.x : 0,
    Number.isFinite(saved.z) ? saved.z : 0,
    zoom
  );
  return { zoom, x: clamped.x, z: clamped.z };
}

export function saveFullMapView(seed: number, view: FullMapViewState): void {
  const zoom = clampZoom(view.zoom);
  const clamped = clampPanCoords(view.x, view.z, zoom);
  persistedMapViews.set(seed, { zoom, x: clamped.x, z: clamped.z });
}

export function clearSavedFullMapViews(): void {
  persistedMapViews.clear();
}

export interface UseFullMapInteractionParams {
  worldSeed: number;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  isRealistic: boolean;
  hasPaperMap: boolean;
  realisticTool: RealisticMapTool;
  rotationRad: number;
  pinsState: MapPinsState;
  pencilState: MapPencilState;
  mapStickInput: React.RefObject<MapStickInput | null>;
  onSelectMapPin: (id: string | null) => MapPinsState;
  setPinsState: React.Dispatch<React.SetStateAction<MapPinsState>>;
  setPinDraft: React.Dispatch<React.SetStateAction<PinDraft | null>>;
  commitPencilState: (next: MapPencilState) => void;
}

export function useFullMapInteraction(params: UseFullMapInteractionParams) {
  const {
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
  } = params;

  const [{ zoom, x: panX, z: panZ }, setView] = useState<FullMapViewState>(() =>
    getSavedFullMapView(worldSeed)
  );
  const [isDragging, setIsDragging] = useState(false);
  const [draftLine, setDraftLine] = useState<{
    x0: number;
    z0: number;
    x1: number;
    z1: number;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    mode: 'pan' | 'line';
    moved: boolean;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanZ: number;
    lineStartX: number;
    lineStartZ: number;
  }>({
    active: false,
    mode: 'pan',
    moved: false,
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanZ: 0,
    lineStartX: 0,
    lineStartZ: 0,
  });

  const clampPan = useCallback((px: number, pz: number, z: number) => clampPanCoords(px, pz, z), []);

  useEffect(() => {
    setView(getSavedFullMapView(worldSeed));
  }, [worldSeed]);

  useEffect(() => {
    saveFullMapView(worldSeed, { zoom, x: panX, z: panZ });
  }, [worldSeed, zoom, panX, panZ]);

  const handleMapClick = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const vp = computeFullMapViewport(rect.width, rect.height, zoom, panX, panZ, rotationRad);
      const worldPt = fullMapScreenToWorld(vp, sx, sy);

      if (isRealistic) {
        if (hasPaperMap && realisticTool === 'mark') {
          commitPencilState(addPencilMarkToState(pencilState, worldPt.x, worldPt.z));
        }
        return;
      }

      if (
        sx < vp.topLeftX ||
        sx > vp.topLeftX + vp.worldDrawSize ||
        sy < vp.topLeftY ||
        sy > vp.topLeftY + vp.worldDrawSize
      ) {
        return;
      }

      let hitPin: MapPin | null = null;
      let hitDist = 16;
      for (const pin of pinsState.pins) {
        const pScreen = fullMapWorldToScreen(vp, pin.x, pin.z);
        const d = Math.hypot(sx - pScreen.sx, sy - (pScreen.sy - 8));
        if (d < hitDist) {
          hitDist = d;
          hitPin = pin;
        }
      }

      if (hitPin) {
        setPinsState(onSelectMapPin(hitPin.id));
        setPinDraft({
          mode: 'edit',
          pinId: hitPin.id,
          x: hitPin.x,
          z: hitPin.z,
          sx,
          sy,
          label: hitPin.label,
        });
        return;
      }

      setPinDraft({
        mode: 'create',
        x: worldPt.x,
        z: worldPt.z,
        sx,
        sy,
        label: '',
      });
    },
    [
      canvasRef,
      zoom,
      panX,
      panZ,
      rotationRad,
      isRealistic,
      hasPaperMap,
      realisticTool,
      pencilState,
      commitPencilState,
      pinsState.pins,
      onSelectMapPin,
      setPinsState,
      setPinDraft,
    ]
  );

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current.active || !canvasRef.current) return;
      const moveDist = Math.hypot(
        e.clientX - dragRef.current.startClientX,
        e.clientY - dragRef.current.startClientY
      );
      if (moveDist > 5) {
        dragRef.current.moved = true;
      }
      if (!dragRef.current.moved) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const vp = computeFullMapViewport(rect.width, rect.height, zoom, panX, panZ, rotationRad);

      if (dragRef.current.mode === 'line') {
        const pt = fullMapScreenToWorld(vp, e.clientX - rect.left, e.clientY - rect.top);
        setDraftLine({
          x0: dragRef.current.lineStartX,
          z0: dragRef.current.lineStartZ,
          x1: pt.x,
          z1: pt.z,
        });
        return;
      }

      const rawDx = e.clientX - dragRef.current.startClientX;
      const rawDy = e.clientY - dragRef.current.startClientY;
      const cosR = Math.cos(rotationRad);
      const sinR = Math.sin(rotationRad);
      const dxM = (rawDx * cosR + rawDy * sinR) / vp.pxPerMeter;
      const dzM = (-rawDx * sinR + rawDy * cosR) / vp.pxPerMeter;
      const { startPanX, startPanZ } = dragRef.current;
      setView({ zoom, ...clampPan(startPanX - dxM, startPanZ - dzM, zoom) });
    };

    const onMouseUp = (e: MouseEvent) => {
      if (!dragRef.current.active) return;
      const wasMoved = dragRef.current.moved;
      const dragMode = dragRef.current.mode;
      const lineStartX = dragRef.current.lineStartX;
      const lineStartZ = dragRef.current.lineStartZ;
      dragRef.current.active = false;
      dragRef.current.moved = false;
      setIsDragging(false);

      if (dragMode === 'line') {
        setDraftLine(null);
        if (wasMoved && canvasRef.current) {
          const rect = canvasRef.current.getBoundingClientRect();
          const vp = computeFullMapViewport(rect.width, rect.height, zoom, panX, panZ, rotationRad);
          const endPt = fullMapScreenToWorld(vp, e.clientX - rect.left, e.clientY - rect.top);
          commitPencilState(
            addPencilLineToState(pencilState, lineStartX, lineStartZ, endPt.x, endPt.z)
          );
        }
        return;
      }

      if (!wasMoved) {
        handleMapClick(e.clientX, e.clientY);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [
    canvasRef,
    zoom,
    panX,
    panZ,
    rotationRad,
    clampPan,
    handleMapClick,
    pencilState,
    commitPencilState,
  ]);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = clampZoom(Math.round(nextZoom * 100) / 100);
      setView((previous) => ({ zoom: clamped, ...clampPan(previous.x, previous.z, clamped) }));
    },
    [clampPan]
  );

  useEffect(() => {
    mapStickInput.current = (zoomY, stickX, stickY, deltaSeconds) => {
      if (dragRef.current.active || deltaSeconds <= 0) return;
      setView((previous) => {
        const nextZoom = clampZoom(previous.zoom * Math.exp(-zoomY * STICK_ZOOM_RATE * deltaSeconds));
        const panStep = (STICK_PAN_RATE * deltaSeconds) / nextZoom;
        const cosR = Math.cos(rotationRad);
        const sinR = Math.sin(rotationRad);
        const rotX = stickX * cosR + stickY * sinR;
        const rotY = -stickX * sinR + stickY * cosR;
        const { x, z } = clampPan(previous.x + rotX * panStep, previous.z + rotY * panStep, nextZoom);
        return nextZoom === previous.zoom && x === previous.x && z === previous.z
          ? previous
          : { zoom: nextZoom, x, z };
      });
    };
    return () => {
      mapStickInput.current = null;
    };
  }, [clampPan, rotationRad, mapStickInput]);

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      applyZoom(zoom * factor);
    },
    [zoom, applyZoom]
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 || !canvasRef.current) return;
      const rect = canvasRef.current.getBoundingClientRect();
      const lineMode = isRealistic && hasPaperMap && realisticTool === 'line';
      let startWorldX = 0;
      let startWorldZ = 0;
      if (lineMode) {
        const vp = computeFullMapViewport(rect.width, rect.height, zoom, panX, panZ, rotationRad);
        const pt = fullMapScreenToWorld(vp, e.clientX - rect.left, e.clientY - rect.top);
        startWorldX = pt.x;
        startWorldZ = pt.z;
      }
      dragRef.current = {
        active: true,
        mode: lineMode ? 'line' : 'pan',
        moved: false,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: panX,
        startPanZ: panZ,
        lineStartX: startWorldX,
        lineStartZ: startWorldZ,
      };
      setIsDragging(true);
    },
    [canvasRef, isRealistic, hasPaperMap, realisticTool, zoom, panX, panZ, rotationRad]
  );

  const focusOnWorldPoint = useCallback(
    (wx: number, wz: number, minZoom: number) => {
      const nextZoom = Math.max(zoom, minZoom);
      setView({ zoom: nextZoom, ...clampPan(wx, wz, nextZoom) });
    },
    [zoom, clampPan]
  );

  const resetView = useCallback(() => {
    setView(FITTED_VIEW);
  }, []);

  return {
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
  };
}
