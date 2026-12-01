import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCode2,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import type { ValidationIssue } from '../../soundscape/types';
import type { SoundscapeConfigFileName } from '../configSerializer';
import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY } from './FieldPrimitives';

const ALL_FILE_NAMES: readonly SoundscapeConfigFileName[] = [
  'assets.ts',
  'sounds.ts',
  'biomes.ts',
  'buses.ts',
  'materials.ts',
  'acoustics.ts',
  'disturbances.ts',
  'music.ts',
  'index.ts',
];

export const SaveConfigModal: React.FC<{
  open: boolean;
  apiAvailable: boolean;
  canReloadFromDisk: boolean;
  configDir?: string;
  allFiles: Record<SoundscapeConfigFileName, string>;
  changedFiles: Partial<Record<SoundscapeConfigFileName, string>>;
  errorIssues: ValidationIssue[];
  saving: boolean;
  reloading: boolean;
  lastSavedAt: string | null;
  onClose: () => void;
  onSaveChanged: () => Promise<void>;
  onSaveAll: () => Promise<void>;
  onDiscardChanges: () => void;
  onReloadFromDisk: () => Promise<void>;
  onDownloadJson: () => void;
}> = ({
  open,
  apiAvailable,
  canReloadFromDisk,
  configDir,
  allFiles,
  changedFiles,
  errorIssues,
  saving,
  reloading,
  lastSavedAt,
  onClose,
  onSaveChanged,
  onSaveAll,
  onDiscardChanges,
  onReloadFromDisk,
  onDownloadJson,
}) => {
  const changedNames = Object.keys(changedFiles) as SoundscapeConfigFileName[];
  const [selectedFile, setSelectedFile] = useState<SoundscapeConfigFileName>(
    changedNames[0] ?? 'sounds.ts'
  );
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedFile(changedNames[0] ?? 'sounds.ts');
      setCopiedFile(null);
    }
  }, [open]);

  if (!open) return null;

  const activeContent = allFiles[selectedFile] ?? '';

  const handleCopyFile = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopiedFile(selectedFile);
      window.setTimeout(() => setCopiedFile(null), 2000);
    } catch {
      setCopiedFile(null);
    }
  };

  const handleDownloadTsFile = (fileName: SoundscapeConfigFileName) => {
    const content = allFiles[fileName] ?? '';
    const blob = new Blob([content], { type: 'text/typescript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      data-testid="save-config-modal"
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-5xl h-[82vh] rounded-lg bg-[#0d1410] border border-white/15 shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-white/12 bg-[#0b110d] flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileCode2 className="w-4 h-4 text-[#84be8b]" />
              <h2 className="text-sm font-semibold text-[#eff7ee]">
                Save &amp; Inspect Soundscape Configuration Files
              </h2>
              <span className="px-2 py-0.5 rounded bg-[#18261e] border border-white/10 font-mono text-[10.5px] text-[#b4d2b5]">
                {changedNames.length} modified
              </span>
            </div>
            <div className="text-[11px] font-mono text-[#7f967e] mt-0.5">
              {apiAvailable
                ? `Target directory: ${configDir ?? 'src/config/soundscape/'}${lastSavedAt ? ` · Last saved ${new Date(lastSavedAt).toLocaleTimeString()}` : ''}`
                : 'Local save server unavailable — copy or download generated TypeScript files below'}
            </div>
          </div>
          <button
            type="button"
            data-testid="save-modal-close-btn"
            onClick={onClose}
            className="w-8 h-8 rounded bg-[#16221b] hover:bg-[#233529] border border-white/12 flex items-center justify-center text-[#cfe0cd] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorIssues.length > 0 && (
          <div className="px-4 py-2 bg-[#321716] border-b border-[#bf635d]/50 text-xs font-mono text-[#f7c1bc] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#f28c84]" />
            <span>
              {errorIssues.length} validation error{errorIssues.length > 1 ? 's' : ''} present (
              {errorIssues[0].file}: {errorIssues[0].definition} — {errorIssues[0].message}). You
              can still save WIP files to disk if needed.
            </span>
          </div>
        )}

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <div className="w-60 shrink-0 border-r border-white/10 bg-[#0b110d] p-2 space-y-1 overflow-y-auto">
            {ALL_FILE_NAMES.map((fileName) => {
              const isModified = Boolean(changedFiles[fileName]);
              const isSelected = selectedFile === fileName;
              const sizeKb = (new Blob([allFiles[fileName] ?? '']).size / 1024).toFixed(1);
              return (
                <button
                  key={fileName}
                  type="button"
                  onClick={() => setSelectedFile(fileName)}
                  className={`w-full text-left px-2.5 py-2 rounded border font-mono text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#1b3022] border-[#6ca378]/60 text-[#f2f9f1]'
                      : 'bg-transparent border-transparent hover:bg-[#142019] text-[#bfd2be]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{fileName}</span>
                    {isModified && (
                      <span className="px-1.5 py-0.5 rounded bg-[#2a4a33] text-[9.5px] text-[#d9f3dc]">
                        MOD
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-[#7a9279] mt-0.5 tabular-nums">{sizeKb} KB</div>
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-w-0 flex flex-col bg-[#080d0a]">
            <div className="px-3.5 py-2 border-b border-white/10 bg-[#0c130f] flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-[#d6e6d5]">
                src/config/soundscape/{selectedFile}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyFile()}
                  className={BTN_SECONDARY}
                >
                  {copiedFile === selectedFile ? (
                    <Check className="w-3.5 h-3.5 text-[#84d48f]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedFile === selectedFile ? 'Copied' : 'Copy TS'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTsFile(selectedFile)}
                  className={BTN_SECONDARY}
                >
                  <Download className="w-3.5 h-3.5" />
                  Download {selectedFile}
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto p-3.5 font-mono text-[11px] leading-relaxed text-[#cfe0cd] select-text">
              {activeContent}
            </pre>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-white/12 bg-[#0b110d] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {canReloadFromDisk && (
              <button
                type="button"
                data-testid="modal-reload-disk-btn"
                disabled={reloading}
                onClick={() => void onReloadFromDisk()}
                className={BTN_SECONDARY}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
                {reloading ? 'Reloading...' : 'Reload From Disk'}
              </button>
            )}
            <button
              type="button"
              disabled={changedNames.length === 0}
              onClick={onDiscardChanges}
              className={`${BTN_DANGER} disabled:opacity-40`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Discard Unsaved
            </button>
            <button type="button" onClick={onDownloadJson} className={BTN_SECONDARY}>
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {apiAvailable && (
              <>
                <button
                  type="button"
                  data-testid="modal-save-all-btn"
                  disabled={saving}
                  onClick={() => void onSaveAll()}
                  className={BTN_SECONDARY}
                >
                  <Save className="w-3.5 h-3.5" />
                  Write All 9 Files
                </button>
                <button
                  type="button"
                  data-testid="modal-save-changed-btn"
                  disabled={saving || changedNames.length === 0}
                  onClick={() => void onSaveChanged()}
                  className={`${BTN_PRIMARY} disabled:opacity-40`}
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving
                    ? 'Saving...'
                    : errorIssues.length > 0
                      ? `Save Anyway (${changedNames.length} file${changedNames.length === 1 ? '' : 's'})`
                      : `Save Changed (${changedNames.length} file${changedNames.length === 1 ? '' : 's'})`}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
