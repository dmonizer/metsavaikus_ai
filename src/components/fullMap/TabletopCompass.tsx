import React, { useEffect, useRef, useState } from 'react';
import {
  drawRealisticTabletopCompass,
  formatCompassLabel,
} from '../../world/minimapMath';
import { useLanguage } from '../../i18n/i18n';

interface TabletopCompassProps {
  playerYaw: number;
  declinationDeg?: number;
}

const COMPASS_CSS_SIZE = 252;
const EDGE_MARGIN_PX = 8;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export const TabletopCompass: React.FC<TabletopCompassProps> = ({
  playerYaw,
  declinationDeg = 0,
}) => {
  const { t } = useLanguage();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);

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
    drawRealisticTabletopCompass(ctx, COMPASS_CSS_SIZE, dpr, playerYaw, declinationDeg);
  }, [playerYaw, declinationDeg]);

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

  return (
    <div
      ref={rootRef}
      data-testid="full-map-tabletop-compass"
      onMouseDown={handleMouseDown}
      onWheel={(e) => e.stopPropagation()}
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
        className="w-[252px] h-[252px] block drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
      />
      <div
        data-testid="full-map-tabletop-compass-readout"
        className="px-2.5 py-0.5 rounded bg-[#0c110e]/75 border border-white/15 font-mono tabular-nums text-[11px] tracking-wider text-[#e5ede3]"
      >
        {t('fullMap.realistic.tabletopCompass')} · {formatCompassLabel(playerYaw)}
      </div>
    </div>
  );
};
