import React, { useEffect, useRef, useState } from 'react';
import {
  computeMapBaseplateAzimuth,
  getActiveDeclinationDeg,
  normalizeDegrees,
} from '../../game/compassInstrument';
import {
  drawRealisticTabletopCompass,
  formatCompassLabel,
} from '../../world/minimapMath';
import { useLanguage } from '../../i18n/i18n';

interface TabletopCompassProps {
  metersPerPixel?: number;
  playerYaw: number;
  needleYawRad?: number;
  bezelBearingDeg?: number;
  sheetRotationRad?: number;
  declinationEnabled?: boolean;
  showNumericBearing?: boolean;
  hasPaperMap?: boolean;
  onBezelChange?: (deg: number) => void;
}

const COMPASS_CSS_SIZE = 304;
const EDGE_MARGIN_PX = 8;

let savedScrollStepDeg: 1 | 5 = 5;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export const TabletopCompass: React.FC<TabletopCompassProps> = ({
  metersPerPixel,
  playerYaw,
  needleYawRad = 0,
  bezelBearingDeg = 0,
  sheetRotationRad = 0,
  declinationEnabled = false,
  showNumericBearing = true,
  hasPaperMap = true,
  onBezelChange,
}) => {
  const { t } = useLanguage();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [plateRotationDeg, setPlateRotationDeg] = useState<number>(0);
  const [scrollStepDeg, setScrollStepDeg] = useState<1 | 5>(() => savedScrollStepDeg);

  const selectScrollStep = (next: 1 | 5) => {
    savedScrollStepDeg = next;
    setScrollStepDeg(next);
  };

  const declinationDeg = getActiveDeclinationDeg(declinationEnabled);

  const dragRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    startLeft: number;
    startTop: number;
    maxX: number;
    maxY: number;
  }>({
    active: false,
    startClientX: 0,
    startClientY: 0,
    startLeft: 0,
    startTop: 0,
    maxX: 0,
    maxY: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const pxSize = Math.round(COMPASS_CSS_SIZE * dpr);
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawRealisticTabletopCompass(
      ctx,
      COMPASS_CSS_SIZE,
      dpr,
      playerYaw,
      declinationDeg,
      bezelBearingDeg,
      plateRotationDeg,
      needleYawRad,
      hasPaperMap ? metersPerPixel : undefined
    );
  }, [metersPerPixel, hasPaperMap, playerYaw, declinationDeg, bezelBearingDeg, plateRotationDeg, needleYawRad]);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current.active) return;
      const d = dragRef.current;
      const nx = clamp(d.startLeft + (e.clientX - d.startClientX), EDGE_MARGIN_PX, d.maxX);
      const ny = clamp(d.startTop + (e.clientY - d.startClientY), EDGE_MARGIN_PX, d.maxY);
      setPos({ x: nx, y: ny });
    };
    const onMouseUp = () => {
      if (!dragRef.current.active) return;
      dragRef.current.active = false;
      setDragging(false);
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  useEffect(() => {
    const el = rootRef.current;
    const parent = el?.parentElement;
    if (!el || !parent || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setPos((prev) => {
        if (!prev) return prev;
        const maxX = Math.max(EDGE_MARGIN_PX, parent.clientWidth - el.offsetWidth - EDGE_MARGIN_PX);
        const maxY = Math.max(EDGE_MARGIN_PX, parent.clientHeight - el.offsetHeight - EDGE_MARGIN_PX);
        const cx = clamp(prev.x, EDGE_MARGIN_PX, maxX);
        const cy = clamp(prev.y, EDGE_MARGIN_PX, maxY);
        return cx === prev.x && cy === prev.y ? prev : { x: cx, y: cy };
      });
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const el = rootRef.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const maxX = Math.max(EDGE_MARGIN_PX, parent.clientWidth - el.offsetWidth - EDGE_MARGIN_PX);
    const maxY = Math.max(EDGE_MARGIN_PX, parent.clientHeight - el.offsetHeight - EDGE_MARGIN_PX);
    const startLeft = pos ? pos.x : el.offsetLeft;
    const startTop = pos ? pos.y : el.offsetTop;
    dragRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft,
      startTop,
      maxX,
      maxY,
    };
    setPos({ x: clamp(startLeft, EDGE_MARGIN_PX, maxX), y: clamp(startTop, EDGE_MARGIN_PX, maxY) });
    setDragging(true);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const step = (e.deltaY < 0 ? 1 : -1) * scrollStepDeg;
    if (e.shiftKey) {
      setPlateRotationDeg((deg) => normalizeDegrees(deg + step));
    } else {
      onBezelChange?.(normalizeDegrees(bezelBearingDeg + step));
    }
  };

  const handleAlignMeridians = () => {
    const res = computeMapBaseplateAzimuth({
      plateScreenDeg: plateRotationDeg,
      sheetRotationRad,
      declinationDeg,
    });
    onBezelChange?.(res.magneticBearingDeg);
  };

  const displayBezel = String(Math.round(normalizeDegrees(bezelBearingDeg)) % 360).padStart(3, '0');
  const displayPlate = String(Math.round(normalizeDegrees(plateRotationDeg)) % 360).padStart(3, '0');

  return (
    <div
      ref={rootRef}
      data-testid="full-map-tabletop-compass"
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px` } : undefined}
      className={`pointer-events-auto select-none absolute flex flex-col items-center gap-1 rounded-xl bg-transparent transition-colors ${
        pos ? '' : 'bottom-3 left-3'
      } ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
    >
      <canvas
        ref={canvasRef}
        data-testid="full-map-tabletop-compass-canvas"
        width={COMPASS_CSS_SIZE}
        height={COMPASS_CSS_SIZE}
        className="w-[304px] h-[304px] block drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
      />
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="flex flex-col items-center gap-1 rounded-md bg-[#0c120e]/86 border border-white/15 px-2 py-1.5 text-[10px] font-mono text-[#e5ede3] cursor-default"
      >
        {showNumericBearing && (
          <div
            data-testid="full-map-tabletop-compass-readout"
            className="tabular-nums tracking-wider text-center"
          >
            {formatCompassLabel(playerYaw - needleYawRad)} · {t('hud.bezelShort', { deg: displayBezel })}
          </div>
        )}
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="tabletop-plate-left"
            onClick={() =>
              setPlateRotationDeg((d) => normalizeDegrees(d - (scrollStepDeg === 1 ? 1 : 15)))
            }
            className="px-1.5 py-0.5 rounded bg-[#18221c] hover:bg-[#25362c] border border-white/12 cursor-pointer"
            title={t('fullMap.realistic.plateRotateHint')}
          >
            ↺
          </button>
          <button
            type="button"
            data-testid="tabletop-plate-reset"
            onClick={() => setPlateRotationDeg(0)}
            className="px-1.5 py-0.5 rounded bg-[#18221c] hover:bg-[#25362c] border border-white/12 tabular-nums cursor-pointer"
          >
            {t('fullMap.realistic.plateLabel', { deg: showNumericBearing ? `${displayPlate}°` : '0°' })}
          </button>
          <button
            type="button"
            data-testid="tabletop-plate-right"
            onClick={() =>
              setPlateRotationDeg((d) => normalizeDegrees(d + (scrollStepDeg === 1 ? 1 : 15)))
            }
            className="px-1.5 py-0.5 rounded bg-[#18221c] hover:bg-[#25362c] border border-white/12 cursor-pointer"
            title={t('fullMap.realistic.plateRotateHint')}
          >
            ↻
          </button>
          <button
            type="button"
            data-testid="tabletop-bezel-dec"
            onClick={() => onBezelChange?.(normalizeDegrees(bezelBearingDeg - scrollStepDeg))}
            className="px-1.5 py-0.5 rounded bg-[#231918] hover:bg-[#352422] border border-[#d94d3f]/40 cursor-pointer tabular-nums"
          >
            -{scrollStepDeg}°
          </button>
          <button
            type="button"
            data-testid="tabletop-bezel-inc"
            onClick={() => onBezelChange?.(normalizeDegrees(bezelBearingDeg + scrollStepDeg))}
            className="px-1.5 py-0.5 rounded bg-[#231918] hover:bg-[#352422] border border-[#d94d3f]/40 cursor-pointer tabular-nums"
          >
            +{scrollStepDeg}°
          </button>
          {hasPaperMap && (
            <button
              type="button"
              data-testid="tabletop-align-meridians"
              onClick={handleAlignMeridians}
              className="px-2 py-0.5 rounded bg-[#2a4432] hover:bg-[#365941] border border-[#729e7a]/55 text-[#eff6ee] cursor-pointer"
            >
              {t('fullMap.realistic.alignMeridians')}
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 w-full">
          <div
            data-testid="tabletop-wheel-hint"
            className="text-[9.5px] text-[#98ac97] tracking-tight"
          >
            {t('fullMap.realistic.wheelHint')}
          </div>
          <div
            className="inline-flex items-center gap-1 shrink-0"
            title={t('fullMap.realistic.scrollStepTitle')}
          >
            <span className="text-[9.5px] text-[#9eb29d]">{t('fullMap.realistic.scrollStepLabel')}</span>
            <div className="inline-flex rounded bg-black/50 border border-white/12 p-0.5 gap-0.5">
              {([5, 1] as const).map((stepOpt) => (
                <button
                  key={stepOpt}
                  type="button"
                  data-testid={`tabletop-step-${stepOpt}`}
                  onClick={() => selectScrollStep(stepOpt)}
                  className={`px-1.5 py-0.2 rounded text-[9.5px] tabular-nums cursor-pointer ${
                    scrollStepDeg === stepOpt
                      ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                      : 'text-[#8ea18d] hover:text-[#dce7da]'
                  }`}
                >
                  {stepOpt}°
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
