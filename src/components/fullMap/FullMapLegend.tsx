import React from 'react';
import type { NavigationUiStyle } from '../../world/minimapMath';
import { useLanguage } from '../../i18n/i18n';

interface FullMapLegendProps {
  navigationUiStyle: NavigationUiStyle;
  hasLivePos: boolean;
}

export const FullMapLegend: React.FC<FullMapLegendProps> = ({
  navigationUiStyle,
  hasLivePos,
}) => {
  const { t } = useLanguage();
  const isRealistic = navigationUiStyle === 'realistic';

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-5 py-2.5 border-t border-white/10 bg-[#0b110d] text-[11px] text-[#9eb19d] shrink-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {isRealistic ? (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs border border-[#dee8e2]/60 inline-block" />
              {t('fullMap.realistic.legendGrid')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#8a7d61] border border-white/20 inline-block" />
              {t('fullMap.realistic.legendContours')}
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#587c4b] border border-white/25 inline-block" />
              {t('fullMap.legend.explored')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#131d17] border border-white/20 inline-block" />
              {t('fullMap.legend.fog')}
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 rounded-xs bg-[#d7be92] inline-block" />
          {t('fullMap.legend.road')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 border-t-[1.5px] border-dashed border-[#dac69c] inline-block" />
          {t('fullMap.legend.boardwalk')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 12 10" className="w-3 h-2.5 shrink-0" aria-hidden="true">
            <path
              d="M1 8.5h10M3.5 8.5 2.5 4M6 8.5V3M8.5 8.5 9.5 4"
              stroke="#9ce0f0"
              strokeWidth="1.2"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          {t('fullMap.legend.wetArea')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#f0ca8a] border border-[#181610] inline-block" />
          {t('fullMap.legend.village')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#2c4e59] border border-white/20 inline-block" />
          {t('fullMap.legend.bog')}
        </span>
        {!isRealistic && (
          <>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#ff9d47] border border-[#121511] inline-block" />
              {t('fullMap.legend.campfire')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-0 h-0 border-l-[4.5px] border-l-transparent border-r-[4.5px] border-r-transparent border-b-[8px] border-b-[#8ad192] inline-block" />
              {t('fullMap.legend.tent')}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#f4dfb0]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f4b942] border border-[#121511] inline-block" />
              {t('fullMap.legend.pin')}
            </span>
            {hasLivePos && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#fff5d6] border border-[#111612] inline-block" />
                {t('fullMap.legend.player')}
              </span>
            )}
          </>
        )}
        {isRealistic && (
          <span className="inline-flex items-center gap-1.5 text-[#ede4c6]">
            <span className="w-2.5 h-2.5 rounded-full border border-[#f0e8ca] inline-block" />
            {t('fullMap.realistic.legendPencil')}
          </span>
        )}
      </div>
      <span className="text-[#80957f] font-mono">
        {isRealistic ? t('fullMap.realistic.hintTable') : t('fullMap.hintPanZoom')}
      </span>
    </div>
  );
};
