import React, { useEffect, useRef } from 'react';
import {
  drawRealisticTabletopCompass,
  formatCompassLabel,
} from '../../world/minimapMath';
import { useLanguage } from '../../i18n/i18n';

interface TabletopCompassProps {
  playerYaw: number;
  declinationDeg?: number;
}

const COMPASS_CSS_SIZE = 126;

export const TabletopCompass: React.FC<TabletopCompassProps> = ({
  playerYaw,
  declinationDeg = 0,
}) => {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

  return (
    <div
      data-testid="full-map-tabletop-compass"
      className="pointer-events-none absolute bottom-3 left-3 flex flex-col items-center gap-1 rounded-lg bg-[#0d1410]/88 border border-white/15 p-2 shadow-[0_12px_28px_rgba(0,0,0,0.65)]"
    >
      <canvas
        ref={canvasRef}
        data-testid="full-map-tabletop-compass-canvas"
        width={COMPASS_CSS_SIZE}
        height={COMPASS_CSS_SIZE}
        className="w-[126px] h-[126px] block"
      />
      <div
        data-testid="full-map-tabletop-compass-readout"
        className="px-2 py-0.5 rounded bg-black/45 border border-white/10 font-mono tabular-nums text-[10px] tracking-wider text-[#e5ede3]"
      >
        {t('fullMap.realistic.tabletopCompass')} · {formatCompassLabel(playerYaw)}
      </div>
    </div>
  );
};
