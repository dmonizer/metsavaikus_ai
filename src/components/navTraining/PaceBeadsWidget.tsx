import React from 'react';
import { HoldActionButton } from '../HoldActionButton';
import type { PaceAction, PaceSnapshot } from '../../game/paceTracker';
import { useLanguage } from '../../i18n/i18n';

interface PaceBeadsWidgetProps {
  pace: PaceSnapshot;
  onAction: (action: PaceAction) => void;
}

export function PaceBeadsWidget({ pace, onAction }: PaceBeadsWidgetProps) {
  const { t } = useLanguage();
  const lower = pace.hundreds % 10;
  const upper = Math.floor(pace.hundreds / 10);
  return (
    <div data-testid="pace-beads" className="pointer-events-auto rounded-lg bg-[#0d1712]/90 border border-white/20 p-2 text-[10px] text-[#e2eada] w-[164px]">
      <div className="flex justify-between items-center gap-1">
        <span>{t('pace.title')}</span>
        <HoldActionButton holdMs={0} data-testid="pace-mode" aria-pressed={pace.assisted}
          className="cursor-pointer rounded border border-white/20 px-1 py-0.5"
          onAction={() => onAction('toggle_assistance')}>
          {t(pace.assisted ? 'pace.assisted' : 'pace.manual')}
        </HoldActionButton>
      </div>
      <div className="flex justify-center gap-1.5 my-2" role="img" aria-label={t('pace.kilometerBeads', { count: upper })}>
        {Array.from({ length: 4 }, (_, i) => <span key={i}
          className={`w-3 h-3 rounded-full border border-white/40 ${i < upper ? 'bg-amber-400' : 'bg-[#26382e]'}`} />)}
      </div>
      <div className="flex justify-center gap-1 my-2" aria-label={t('pace.hundredBeads', { count: lower })}>
        {Array.from({ length: 9 }, (_, i) => <button key={i} type="button"
          aria-label={t('pace.moveBead')} title={t('pace.moveBead')} onClick={() => onAction('bead')}
          className={`cursor-pointer w-3 h-4 rounded-full border border-white/40 ${i < lower ? 'bg-[#d6b77a]' : 'bg-[#26382e]'}`} />)}
      </div>
      {pace.assisted && <output data-testid="pace-counter" className="block text-center font-mono text-sm">
        {t('pace.doublePaces', { count: pace.doublePaces })}
      </output>}
      <div className="flex justify-between gap-1 mt-1">
        <HoldActionButton holdMs={0} kbShortcut="V" data-testid="pace-bead-advance" className="cursor-pointer border border-white/20 rounded px-1"
          onAction={() => onAction('bead')}>{t('pace.moveBeadShort')}</HoldActionButton>
        <HoldActionButton holdMs={0} kbShortcut="N" data-testid="pace-reset" className="cursor-pointer border border-white/20 rounded px-1"
          onAction={() => onAction('reset')}>{t('pace.reset')}</HoldActionButton>
      </div>
      <p className="mt-1 text-[#aebfad]">{t('pace.hint')}</p>
    </div>
  );
}
