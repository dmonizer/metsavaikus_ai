import React from 'react';
import { Compass, Eraser, Hand, MapPin, Minus, RotateCcw, RotateCw } from 'lucide-react';
import { useLanguage } from '../../i18n/i18n';

export type RealisticMapTool = 'pan' | 'mark' | 'line';

interface RealisticMapToolbarProps {
  tool: RealisticMapTool;
  rotationDeg: number;
  markCount: number;
  lineCount: number;
  hasPaperMap: boolean;
  onSelectTool: (tool: RealisticMapTool) => void;
  onRotateBy: (deltaDeg: number) => void;
  onResetNorth: () => void;
  onClearPencil: () => void;
}

export const RealisticMapToolbar: React.FC<RealisticMapToolbarProps> = ({
  tool,
  rotationDeg,
  markCount,
  lineCount,
  hasPaperMap,
  onSelectTool,
  onRotateBy,
  onResetNorth,
  onClearPencil,
}) => {
  const { t } = useLanguage();
  if (!hasPaperMap) return null;

  const totalPencil = markCount + lineCount;
  const displayDeg = ((Math.round(rotationDeg) % 360) + 360) % 360;

  return (
    <div
      data-testid="realistic-map-toolbar"
      className="px-5 py-2 bg-[#121914] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-testid="map-tool-pan"
          onClick={() => onSelectTool('pan')}
          className={`h-7 px-2.5 rounded border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tool === 'pan'
              ? 'bg-[#2c4734] border-[#78a682]/60 text-[#eef5ec]'
              : 'bg-[#17211b] hover:bg-[#223027] border-white/10 text-[#b7c7b6]'
          }`}
        >
          <Hand className="w-3.5 h-3.5" />
          {t('fullMap.realistic.toolPan')}
        </button>
        <button
          type="button"
          data-testid="map-tool-mark"
          onClick={() => onSelectTool('mark')}
          className={`h-7 px-2.5 rounded border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tool === 'mark'
              ? 'bg-[#2c4734] border-[#78a682]/60 text-[#eef5ec]'
              : 'bg-[#17211b] hover:bg-[#223027] border-white/10 text-[#b7c7b6]'
          }`}
        >
          <MapPin className="w-3.5 h-3.5" />
          {t('fullMap.realistic.toolMark')}
        </button>
        <button
          type="button"
          data-testid="map-tool-line"
          onClick={() => onSelectTool('line')}
          className={`h-7 px-2.5 rounded border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            tool === 'line'
              ? 'bg-[#2c4734] border-[#78a682]/60 text-[#eef5ec]'
              : 'bg-[#17211b] hover:bg-[#223027] border-white/10 text-[#b7c7b6]'
          }`}
        >
          <Minus className="w-3.5 h-3.5 -rotate-45" />
          {t('fullMap.realistic.toolLine')}
        </button>
        <button
          type="button"
          data-testid="map-clear-pencil"
          onClick={onClearPencil}
          disabled={totalPencil === 0}
          className="h-7 px-2.5 rounded border border-white/10 bg-[#17211b] hover:bg-[#2a2220] disabled:opacity-40 text-xs font-medium text-[#d7cbc2] inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
        >
          <Eraser className="w-3.5 h-3.5" />
          {t('fullMap.realistic.clearPencil', { count: totalPencil })}
        </button>
      </div>

      <div className="flex items-center gap-1">
        <span className="text-[11px] text-[#98ac97] mr-1">
          {t('fullMap.realistic.sheetOrientation')}
        </span>
        <button
          type="button"
          data-testid="map-rotate-left"
          onClick={() => onRotateBy(-15)}
          aria-label={t('fullMap.realistic.rotateLeft')}
          className="h-7 px-2 rounded border border-white/10 bg-[#17211b] hover:bg-[#223027] text-xs text-[#d4e0d3] inline-flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Q
        </button>
        <button
          type="button"
          data-testid="map-rotate-reset"
          onClick={onResetNorth}
          title={t('fullMap.realistic.resetNorth')}
          className="h-7 px-2 rounded border border-white/10 bg-[#17211b] hover:bg-[#223027] font-mono tabular-nums text-xs text-[#e6eedf] inline-flex items-center gap-1 cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5 text-[#c84b38]" />
          {String(displayDeg).padStart(3, '0')}°
        </button>
        <button
          type="button"
          data-testid="map-rotate-right"
          onClick={() => onRotateBy(15)}
          aria-label={t('fullMap.realistic.rotateRight')}
          className="h-7 px-2 rounded border border-white/10 bg-[#17211b] hover:bg-[#223027] text-xs text-[#d4e0d3] inline-flex items-center gap-1 cursor-pointer"
        >
          E
          <RotateCw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
