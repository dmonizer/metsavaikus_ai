import React from 'react';
import { RefreshCw } from 'lucide-react';
import type { ValidationIssue } from '../../soundscape/types';

export interface SoundscapeDiagnosticsConfigReloadStatus {
  ok: boolean;
  message: string;
  issues: ValidationIssue[];
}

export interface SoundscapeDiagnosticsConfigTabProps {
  configText: string;
  onConfigTextChange: (text: string) => void;
  reloadStatus: SoundscapeDiagnosticsConfigReloadStatus | null;
  onLoadCurrentJson: () => void;
  onApplyReload: () => void;
}

export const SoundscapeDiagnosticsConfigTab: React.FC<SoundscapeDiagnosticsConfigTabProps> = ({
  configText,
  onConfigTextChange,
  reloadStatus,
  onLoadCurrentJson,
  onApplyReload,
}) => (
  <div className="flex flex-col h-full gap-2.5">
    <div className="flex items-center justify-between gap-2">
      <span className="text-[10px] uppercase tracking-wider text-[#95ab94]">
        Live JSON Config Hot-Reload
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-testid="diag-config-load-btn"
          onClick={onLoadCurrentJson}
          className="px-2.5 py-1 rounded bg-[#18241d] hover:bg-[#233429] border border-white/14 text-[11px] text-[#dce8da] flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          Load Current
        </button>
        <button
          type="button"
          data-testid="diag-config-apply-btn"
          onClick={onApplyReload}
          className="px-3 py-1 rounded bg-[#2d4a34] hover:bg-[#3a6043] border border-[#729e7a]/60 text-[11px] font-medium text-[#eef5ec] cursor-pointer"
        >
          Validate & Hot-Reload
        </button>
      </div>
    </div>

    {reloadStatus && (
      <div
        data-testid="diag-config-status"
        className={`p-2.5 rounded border text-[11px] font-mono ${
          reloadStatus.ok
            ? 'bg-[#122618] border-[#619c6c] text-[#bfe8c4]'
            : 'bg-[#2a1414] border-[#b05b54] text-[#f4b9b2]'
        }`}
      >
        <div className="font-semibold">{reloadStatus.message}</div>
        {reloadStatus.issues.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-[10.5px] list-disc pl-4">
            {reloadStatus.issues.slice(0, 8).map((iss, idx) => (
              <li key={idx}>
                [{iss.severity}] {iss.file}/{iss.definition}.{iss.property}: {iss.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    )}

    <textarea
      data-testid="diag-config-editor"
      value={configText}
      onChange={(e) => onConfigTextChange(e.target.value)}
      spellCheck={false}
      className="flex-1 min-h-[340px] w-full p-2.5 rounded bg-[#080d0a] border border-white/15 font-mono text-[11px] leading-relaxed text-[#d7e5d5] focus:outline-none focus:border-[#78a180]"
    />
  </div>
);
