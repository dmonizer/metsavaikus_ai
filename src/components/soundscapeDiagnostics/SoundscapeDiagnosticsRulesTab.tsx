import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { DiagnosticsSnapshot } from '../../soundscape/types';

export interface SoundscapeDiagnosticsRulesTabProps {
  snapshot: DiagnosticsSnapshot;
  ruleFilter: string;
  onRuleFilterChange: (filter: string) => void;
  quotaFeedback: string | null;
  onClearQuotas: () => void;
}

export const SoundscapeDiagnosticsRulesTab: React.FC<SoundscapeDiagnosticsRulesTabProps> = ({
  snapshot,
  ruleFilter,
  onRuleFilterChange,
  quotaFeedback,
  onClearQuotas,
}) => {
  const filteredRules = snapshot.rules.filter((r) => {
    if (!ruleFilter.trim()) return true;
    const q = ruleFilter.trim().toLowerCase();
    return (
      r.soundId.toLowerCase().includes(q) ||
      r.bus.toLowerCase().includes(q) ||
      r.reasons.some((rs) => rs.toLowerCase().includes(q))
    );
  });

  return (
    <>
      <div className="flex items-center gap-2">
        <input
          type="text"
          data-testid="diag-rule-filter"
          value={ruleFilter}
          onChange={(e) => onRuleFilterChange(e.target.value)}
          placeholder="Filter rules by soundId, bus, or block reason..."
          className="flex-1 px-2.5 py-1.5 rounded bg-[#0f1712] border border-white/15 text-xs text-[#e6efe4] placeholder-[#6e826d] focus:outline-none focus:border-[#78a180]"
        />
        <span className="font-mono text-[11px] text-[#9eb29d] tabular-nums">
          {filteredRules.length} rules
        </span>
        <button
          type="button"
          data-testid="diag-clear-quotas-btn"
          onClick={onClearQuotas}
          className="px-2.5 py-1.5 rounded bg-[#2a1f1a] hover:bg-[#3b2b23] border border-[#9e7762]/50 text-[11px] font-medium text-[#f2dfd3] flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3 h-3" />
          Clear Quotas
        </button>
      </div>
      {quotaFeedback && (
        <div
          data-testid="diag-clear-quotas-status"
          className="font-mono text-[11px] text-[#a7d4aa]"
        >
          {quotaFeedback}
        </div>
      )}

      <div className="rounded bg-[#111914] border border-white/10 overflow-hidden">
        <table className="w-full text-left border-collapse font-mono text-[11px]">
          <thead>
            <tr className="border-b border-white/10 text-[#8fa58e] bg-[#0e1510]">
              <th className="py-1.5 px-2">Sound / Type</th>
              <th className="py-1.5 px-2">Quota</th>
              <th className="py-1.5 px-2">Status & Reasons</th>
            </tr>
          </thead>
          <tbody>
            {filteredRules.map((r) => (
              <tr key={r.soundId} className="border-b border-white/5 align-top">
                <td className="py-1.5 px-2">
                  <div className="text-[#e7f0e5]">{r.soundId}</div>
                  <div className="text-[10px] text-[#839782]">
                    {r.triggerType} · {r.bus}
                  </div>
                </td>
                <td className="py-1.5 px-2 tabular-nums text-[#bfd2bd]">
                  {r.quotaUsed}
                  {r.quotaTarget !== null ? `/${r.quotaTarget}` : ''}
                  {r.quotaMax !== null ? ` (max ${r.quotaMax})` : ''}
                  {r.cooldownRemainingSimSec > 0 && (
                    <div className="text-[10px] text-[#dfb86c]">
                      cd {r.cooldownRemainingSimSec.toFixed(0)}s
                    </div>
                  )}
                  {r.nextScheduledSimSec !== null && r.eligible && (
                    <div className="text-[10px] text-[#8dc2a8]">
                      next {Math.round(r.nextScheduledSimSec)}s sim
                    </div>
                  )}
                </td>
                <td className="py-1.5 px-2">
                  <span
                    className={
                      r.eligible ? 'text-[#89cb91] font-semibold' : 'text-[#e38c7c]'
                    }
                  >
                    {r.eligible ? 'eligible' : 'blocked'}
                  </span>
                  {r.reasons.length > 0 && (
                    <div className="text-[10px] text-[#9eb29d] mt-0.5">
                      {r.reasons.join('; ')}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
};
