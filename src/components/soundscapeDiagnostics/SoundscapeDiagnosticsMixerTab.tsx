import React from 'react';
import { Play, Square, Volume2, VolumeX } from 'lucide-react';
import type { DiagnosticsSnapshot } from '../../soundscape/types';
import { SoundscapeDiagnosticsTestEventControls } from './SoundscapeDiagnosticsTestEventControls';

export interface SoundscapeDiagnosticsMixerTabProps {
  snapshot: DiagnosticsSnapshot;
  availableSoundIds: string[];
  selectedSoundId: string;
  onSelectSound: (soundId: string) => void;
  auditionFeedback: string | null;
  onAudition: () => void;
  onStopAudition: () => void;
  onTriggerEvent: (type: string, intensity?: number) => void;
  onSetBusVolume: (busId: string, volume: number) => void;
  onSetBusMuted: (busId: string, muted: boolean) => void;
  onSetMusicEnabled: (enabled: boolean) => void;
  onSetMusicVolume: (volume: number) => void;
}

export const SoundscapeDiagnosticsMixerTab: React.FC<SoundscapeDiagnosticsMixerTabProps> = ({
  snapshot,
  availableSoundIds,
  selectedSoundId,
  onSelectSound,
  auditionFeedback,
  onAudition,
  onStopAudition,
  onTriggerEvent,
  onSetBusVolume,
  onSetBusMuted,
  onSetMusicEnabled,
  onSetMusicVolume,
}) => {
  const activeAuditionVoices = snapshot.voices.filter(
    (v) => v.isAudition && v.state !== 'completed'
  );

  return (
    <>
      <div className="rounded bg-[#111914] border border-white/10 p-3 space-y-2.5">
        <div className="text-[10px] uppercase tracking-wider text-[#95ab94]">
          Sound Audition & Test Events
        </div>
        <div className="flex items-center gap-2">
          <select
            data-testid="diag-audition-select"
            value={selectedSoundId}
            onChange={(e) => onSelectSound(e.target.value)}
            className="flex-1 px-2.5 py-1.5 rounded bg-[#0f1712] border border-white/15 font-mono text-[11px] text-[#e6efe4]"
          >
            {availableSoundIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="diag-audition-btn"
            onClick={onAudition}
            className="px-3 py-1.5 rounded bg-[#2d4a34] hover:bg-[#3a6043] border border-[#729e7a]/60 text-xs font-medium text-[#eef5ec] flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Audition
          </button>
          <button
            type="button"
            data-testid="diag-audition-stop-btn"
            onClick={onStopAudition}
            className={`px-3 py-1.5 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
              activeAuditionVoices.length > 0
                ? 'bg-[#4d2624] hover:bg-[#66312e] border-[#c26e68]/70 text-[#fdeeed]'
                : 'bg-[#1b241f] hover:bg-[#243129] border-white/15 text-[#9fb29e]'
            }`}
          >
            <Square className="w-3 h-3" />
            Stop
          </button>
        </div>
        {(activeAuditionVoices.length > 0 || auditionFeedback) && (
          <div
            data-testid="diag-audition-status"
            className="font-mono text-[11px] text-[#a7d4aa]"
          >
            {activeAuditionVoices.length > 0
              ? `Playing preview: ${activeAuditionVoices.map((v) => v.soundId).join(', ')}`
              : auditionFeedback}
          </div>
        )}

        <SoundscapeDiagnosticsTestEventControls onTriggerEvent={onTriggerEvent} />
      </div>

      <div className="rounded bg-[#111914] border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#95ab94]">
            Adaptive Music Bus
          </span>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={snapshot.music.enabled}
              onChange={(e) => onSetMusicEnabled(e.target.checked)}
              className="accent-[#7fb382]"
            />
            <span>Enabled</span>
          </label>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={snapshot.music.volume}
            onChange={(e) => onSetMusicVolume(parseFloat(e.target.value))}
            aria-label="Music volume"
            className="flex-1 h-1.5 rounded bg-[#233328] accent-[#7fb382] cursor-pointer"
          />
          <span className="w-12 text-right font-mono tabular-nums text-[11px] text-[#d6e4d4]">
            {Math.round(snapshot.music.volume * 100)}%
          </span>
        </div>
      </div>

      <div className="rounded bg-[#111914] border border-white/10 p-3 space-y-2">
        <div className="text-[10px] uppercase tracking-wider text-[#95ab94]">
          Bus Mixer ({snapshot.buses.length})
        </div>
        <div className="space-y-2">
          {snapshot.buses.map((b) => (
            <div key={b.id} className="flex items-center gap-2 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => onSetBusMuted(b.id, !b.muted)}
                aria-label={`Toggle mute for ${b.id}`}
                className={`w-6 h-6 flex items-center justify-center rounded border cursor-pointer ${
                  b.muted
                    ? 'bg-[#3d201e] border-[#a85c54] text-[#f0aba4]'
                    : 'bg-[#17231c] border-white/12 text-[#cfe0cd]'
                }`}
              >
                {b.muted ? (
                  <VolumeX className="w-3 h-3" />
                ) : (
                  <Volume2 className="w-3 h-3" />
                )}
              </button>
              <div className="w-44 truncate text-[#d7e5d5]" title={b.id}>
                {b.id}
                <span className="text-[10px] text-[#7c907b]"> ({b.activeVoices})</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={b.volume}
                onChange={(e) => onSetBusVolume(b.id, parseFloat(e.target.value))}
                aria-label={`Volume for ${b.id}`}
                className="flex-1 h-1.5 rounded bg-[#233328] accent-[#7fb382] cursor-pointer"
              />
              <span className="w-10 text-right tabular-nums text-[#a6baa5]">
                {b.effectiveGain.toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
};
