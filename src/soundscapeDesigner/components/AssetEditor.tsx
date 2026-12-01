import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FileAudio,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import type { AssetDefinition } from '../../soundscape/types';
import type { DiskAudioFile } from '../configHelpers';
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  FieldRow,
  INPUT_CLASS,
  OptionalNumberInput,
  SectionCard,
  SELECT_CLASS,
  TagListEditor,
  ToggleField,
} from './FieldPrimitives';

export const AssetEditor: React.FC<{
  asset: AssetDefinition;
  diskFiles: readonly DiskAudioFile[];
  unregisteredDiskFiles: readonly DiskAudioFile[];
  usedBy: string[];
  isMissingFile: boolean;
  isUnused: boolean;
  apiAvailable: boolean;
  onChange: (next: AssetDefinition) => void;
  onRenameId: (oldId: string, newId: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPreview: (asset: AssetDefinition | string) => void;
  onStopPreview: () => void;
  onProbeDuration: (file: string) => Promise<number | null>;
  onImportDiskFile: (file: string) => void;
  onJumpToUsage: (ref: string) => void;
}> = ({
  asset,
  diskFiles,
  unregisteredDiskFiles,
  usedBy,
  isMissingFile,
  isUnused,
  apiAvailable,
  onChange,
  onRenameId,
  onDuplicate,
  onDelete,
  onPreview,
  onStopPreview,
  onProbeDuration,
  onImportDiskFile,
  onJumpToUsage,
}) => {
  const [idDraft, setIdDraft] = useState(asset.id);
  const [probing, setProbing] = useState(false);
  const [probeMsg, setProbeMsg] = useState<string | null>(null);
  const [diskFilter, setDiskFilter] = useState('');

  useEffect(() => {
    setIdDraft(asset.id);
    setProbeMsg(null);
  }, [asset.id]);

  const commitRename = () => {
    const clean = idDraft.trim();
    if (clean && clean !== asset.id) {
      onRenameId(asset.id, clean);
    } else {
      setIdDraft(asset.id);
    }
  };

  const handleProbe = async () => {
    if (!asset.file || asset.procedural) return;
    setProbing(true);
    setProbeMsg(null);
    const sec = await onProbeDuration(asset.file);
    setProbing(false);
    if (sec !== null) {
      onChange({ ...asset, durationSec: sec });
      setProbeMsg(`Probed ${sec.toFixed(3)}s`);
    } else {
      setProbeMsg('Probe failed or file missing');
    }
  };

  const filteredUnregistered = unregisteredDiskFiles.filter((f) =>
    !diskFilter.trim() ? true : f.path.toLowerCase().includes(diskFilter.trim().toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FileAudio className="w-4 h-4 text-[#87ba8d] shrink-0" />
            <h2 className="text-base font-mono font-semibold text-[#eef6ed] truncate">{asset.id}</h2>
            {isMissingFile && (
              <span className="px-2 py-0.5 rounded bg-[#3b1c1b] border border-[#be655f]/50 text-[10.5px] font-mono text-[#f7b8b3] inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" />
                missing file
              </span>
            )}
            {isUnused && (
              <span className="px-2 py-0.5 rounded bg-[#322916] border border-[#b5944d]/50 text-[10.5px] font-mono text-[#ecd08a]">
                unused
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => onPreview(asset)} className={BTN_PRIMARY}>
              <Play className="w-3.5 h-3.5" />
              Play Asset
            </button>
            <button type="button" onClick={onStopPreview} className={BTN_SECONDARY}>
              <Square className="w-3 h-3" />
              Stop
            </button>
            <button type="button" onClick={onDuplicate} className={BTN_SECONDARY}>
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
            <button type="button" onClick={onDelete} className={BTN_DANGER}>
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#8fa78e]">
          <span>Referenced by ({usedBy.length}):</span>
          {usedBy.length === 0 ? (
            <span className="text-[#c9b06e]">none</span>
          ) : (
            usedBy.map((ref) => (
              <button
                key={ref}
                type="button"
                onClick={() => onJumpToUsage(ref)}
                className="px-1.5 py-0.5 rounded bg-[#18261e] hover:bg-[#22382b] border border-white/10 text-[#b7d6b9] cursor-pointer"
              >
                {ref}
              </button>
            ))
          )}
        </div>
      </div>

      <SectionCard title="Asset Source & Timing">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FieldRow label="Asset ID" hint="Enter/blur updates sound & music refs">
            <input
              type="text"
              value={idDraft}
              onChange={(e) => setIdDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
              }}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>

          <FieldRow label="File Path (relative to src/assets/sounds/)">
            <input
              type="text"
              list="soundscape-disk-audio-files"
              value={asset.file}
              onChange={(e) => onChange({ ...asset, file: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
            />
            <datalist id="soundscape-disk-audio-files">
              {diskFiles.map((f) => (
                <option key={f.path} value={f.path} />
              ))}
            </datalist>
          </FieldRow>
        </div>

        {diskFiles.length > 0 && !asset.procedural && (
          <FieldRow label="Pick Existing File From src/assets/sounds/">
            <select
              value={diskFiles.some((f) => f.path === asset.file) ? asset.file : ''}
              onChange={(e) => {
                if (!e.target.value) return;
                onChange({ ...asset, file: e.target.value });
              }}
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">-- keep current ({asset.file}) --</option>
              {diskFiles.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path} ({Math.round(f.sizeBytes / 1024)} KB)
                </option>
              ))}
            </select>
          </FieldRow>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <FieldRow label="Duration (sec)" hint="ffprobe accurate length">
            <div className="flex gap-1.5">
              <OptionalNumberInput
                value={asset.durationSec}
                onChange={(durationSec) => onChange({ ...asset, durationSec })}
                min={0}
                step={0.01}
                placeholder="unprobed"
              />
              {apiAvailable && !asset.procedural && (
                <button
                  type="button"
                  disabled={probing}
                  onClick={() => void handleProbe()}
                  className={BTN_SECONDARY}
                >
                  <Clock className="w-3.5 h-3.5" />
                  {probing ? '...' : 'Probe'}
                </button>
              )}
            </div>
            {probeMsg && <div className="text-[10.5px] font-mono text-[#9ecda3] mt-1">{probeMsg}</div>}
          </FieldRow>

          <FieldRow label="Gain Scale">
            <OptionalNumberInput
              value={asset.gainScale}
              onChange={(gainScale) => onChange({ ...asset, gainScale })}
              min={0}
              max={4}
              step={0.05}
              placeholder="1.0"
            />
          </FieldRow>

          <FieldRow label="Default Weight">
            <OptionalNumberInput
              value={asset.weight}
              onChange={(weight) => onChange({ ...asset, weight })}
              min={0}
              step={0.1}
              placeholder="1.0"
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 pt-1">
          <ToggleField
            label="Preload"
            checked={Boolean(asset.preload)}
            onChange={(preload) => onChange({ ...asset, preload })}
          />
          <ToggleField
            label="Loopable"
            checked={Boolean(asset.loopable)}
            onChange={(loopable) => onChange({ ...asset, loopable })}
          />
          <ToggleField
            label="Streaming"
            checked={Boolean(asset.streaming)}
            onChange={(streaming) => onChange({ ...asset, streaming: streaming || undefined })}
          />
          <ToggleField
            label="Procedural"
            checked={Boolean(asset.procedural)}
            onChange={(procedural) => onChange({ ...asset, procedural: procedural || undefined })}
          />
          <ToggleField
            label="Embedded Thunder"
            checked={Boolean(asset.embeddedThunder)}
            onChange={(embeddedThunder) =>
              onChange({ ...asset, embeddedThunder: embeddedThunder || undefined })
            }
          />
          <ToggleField
            label="Placeholder"
            checked={Boolean(asset.placeholder)}
            onChange={(placeholder) =>
              onChange({ ...asset, placeholder: placeholder || undefined })
            }
          />
        </div>

        {asset.procedural && (
          <FieldRow label="Procedural Kind" hint="Synthesizer recipe key in audioBackend.ts">
            <input
              type="text"
              value={asset.proceduralKind ?? ''}
              onChange={(e) =>
                onChange({ ...asset, proceduralKind: e.target.value.trim() || undefined })
              }
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
        )}

        <TagListEditor
          label="Tags"
          tags={asset.tags}
          onChange={(tags) => onChange({ ...asset, tags })}
        />
      </SectionCard>

      {unregisteredDiskFiles.length > 0 && (
        <SectionCard
          title={`Unregistered Audio Files On Disk (${unregisteredDiskFiles.length})`}
          subtitle="Files in src/assets/sounds/ not yet registered in assets.ts"
          right={
            <input
              type="text"
              value={diskFilter}
              onChange={(e) => setDiskFilter(e.target.value)}
              placeholder="Filter files..."
              className={`${INPUT_CLASS} w-44`}
            />
          }
        >
          <div className="max-h-56 overflow-y-auto space-y-1">
            {filteredUnregistered.slice(0, 60).map((file) => (
              <div
                key={file.path}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#0c130f] border border-white/8 font-mono text-[11px]"
              >
                <span className="truncate text-[#d5e3d4]" title={file.path}>
                  {file.path}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] text-[#7c927b]">
                    {Math.round(file.sizeBytes / 1024)} KB
                  </span>
                  <button
                    type="button"
                    onClick={() => onPreview(file.path)}
                    className="p-1 rounded bg-[#18261e] hover:bg-[#233a2c] text-[#9ad1a1] cursor-pointer"
                    title="Preview file"
                  >
                    <Play className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onImportDiskFile(file.path)}
                    className="px-2 py-0.5 rounded bg-[#27462f] hover:bg-[#355e40] border border-[#6ca077]/50 text-[#edf6ec] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Register
                  </button>
                </div>
              </div>
            ))}
          </div>
          {filteredUnregistered.length === 0 && (
            <div className="text-xs text-[#7c927b] flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-[#77ab7d]" />
              No matching unregistered files.
            </div>
          )}
        </SectionCard>
      )}
    </div>
  );
};
