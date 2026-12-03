import React from 'react';
import { Pause, Play, Square } from 'lucide-react';
import type { DiagnosticsSnapshot } from '../../soundscape/types';

export interface SoundscapeDiagnosticsVoicesTabProps {
  snapshot: DiagnosticsSnapshot;
  onPauseVoice?: (instanceId: string) => boolean;
  onResumeVoice?: (instanceId: string) => boolean;
  onStopVoice?: (instanceId: string) => boolean;
}

export const SoundscapeDiagnosticsVoicesTab: React.FC<SoundscapeDiagnosticsVoicesTabProps> = ({
  snapshot,
  onPauseVoice,
  onResumeVoice,
  onStopVoice,
}) => (
  <>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div className="rounded bg-[#111914] border border-white/10 p-2.5">
        <div className="text-[10px] uppercase tracking-wider text-[#95ab94] mb-1.5">
          Biome Mix
        </div>
        <div className="space-y-1 font-mono text-[11px]">
          {snapshot.biomeMix.length === 0 ? (
            <div className="text-[#7c907b]">No biome composition</div>
          ) : (
            snapshot.biomeMix.map((b) => (
              <div key={b.biome} className="flex items-center justify-between gap-2">
                <span className="text-[#d4e2d2]">{b.biome}</span>
                <div className="flex-1 h-1.5 bg-black/50 rounded overflow-hidden">
                  <div
                    className="h-full bg-[#77ab7d]"
                    style={{ width: `${Math.round(b.weight * 100)}%` }}
                  />
                </div>
                <span className="tabular-nums text-[#a6baa5]">
                  {Math.round(b.weight * 100)}%
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="rounded bg-[#111914] border border-white/10 p-2.5">
        <div className="text-[10px] uppercase tracking-wider text-[#95ab94] mb-1.5">
          Adaptive Music
        </div>
        <div className="space-y-0.5 font-mono text-[11px]">
          <div className="flex justify-between">
            <span className="text-[#9cb19b]">Profile</span>
            <span className="text-[#e6efe4]">
              {snapshot.music.activeProfileId ?? 'none'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9cb19b]">Track</span>
            <span className="text-[#d6e4d4] truncate max-w-[160px]">
              {snapshot.music.activeTrackId ?? '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#9cb19b]">State / Gain</span>
            <span className="text-[#bcd6bc] tabular-nums">
              {snapshot.music.state} · {Math.round(snapshot.music.volume * 100)}%
            </span>
          </div>
        </div>
      </div>
    </div>

    <div className="rounded bg-[#111914] border border-white/10 overflow-hidden">
      <div className="px-3 py-2 border-b border-white/10 flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-[#95ab94]">
          Voices ({snapshot.voices.length}
          {(snapshot.stoppedVoices?.length ?? 0) > 0
            ? ` + ${snapshot.stoppedVoices!.length} stopped`
            : ''}
          )
        </span>
        <span className="font-mono text-[10px] text-[#9eb29d]">
          Loaded {snapshot.assetStatus.loaded}
          {snapshot.assetStatus.pending > 0 ? ` · Pending ${snapshot.assetStatus.pending}` : ''}
          {' · '}Procedural {snapshot.assetStatus.procedural}
          {snapshot.assetStatus.failed.length > 0 ? ` · Failed ${snapshot.assetStatus.failed.length}` : ''}
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full table-fixed text-left border-collapse font-mono text-[10.5px]">
          <thead>
            <tr className="border-b border-white/10 text-[#8fa58e] bg-[#0e1510]">
              <th className="py-1.5 px-1.5 w-[29%]">Sound</th>
              <th className="py-1.5 px-1.5 w-[22%]">Bus</th>
              <th className="py-1.5 px-1.5 w-[13%]">State</th>
              <th className="py-1.5 px-1.5 w-[8%] text-right">Dist</th>
              <th className="py-1.5 px-1.5 w-[7%] text-right">Gain</th>
              <th className="py-1.5 px-1.5 w-[9%] text-right">LPF</th>
              <th className="py-1.5 px-1.5 w-[12%] text-right">Ctrl</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.voices.length === 0 && (snapshot.stoppedVoices?.length ?? 0) === 0 ? (
              <tr>
                <td colSpan={7} className="py-3 px-2 text-center text-[#7c907b]">
                  No active sound instances
                </td>
              </tr>
            ) : (
              [...snapshot.voices, ...(snapshot.stoppedVoices ?? [])].map((v) => {
                const isStopped = v.state === 'stopped';
                const isPaused = v.state === 'paused';
                const canPauseOrResume =
                  !isStopped &&
                  (v.state === 'playing' || v.state === 'starting' || v.state === 'stopping' || isPaused);
                const stoppedRemainSec =
                  isStopped && v.stoppedAtRealMs !== undefined
                    ? Math.max(0, 5 - (snapshot.realTimeMs - v.stoppedAtRealMs) / 1000)
                    : 0;
                return (
                  <tr
                    key={`${v.instanceId}-${isStopped ? 'stopped' : 'live'}`}
                    data-testid={`voice-row-${v.instanceId}`}
                    data-voice-state={v.state}
                    className={`border-b border-white/5 ${
                      isStopped ? 'bg-[#2a1212]/55' : 'hover:bg-white/3'
                    }`}
                  >
                    <td className="py-1.5 px-1.5 truncate">
                      <div
                        className={`truncate ${isStopped ? 'text-[#f29b9b]' : 'text-[#e7f0e5]'}`}
                        title={v.soundId}
                      >
                        {v.soundId}
                      </div>
                      <div className="text-[9.5px] text-[#839782] truncate" title={v.reason}>
                        {v.reason}
                      </div>
                    </td>
                    <td className="py-1.5 px-1.5 text-[#a8bca7] truncate" title={v.bus}>
                      {v.bus}
                    </td>
                    <td className="py-1.5 px-1.5 truncate">
                      <span
                        className={
                          isStopped
                            ? 'text-[#f26b6b] font-semibold'
                            : v.state === 'virtualised'
                              ? 'text-[#dfb86c]'
                              : isPaused
                                ? 'text-[#e3b568] font-medium'
                                : v.state === 'playing'
                                  ? 'text-[#89cb91]'
                                  : 'text-[#a5b9a4]'
                        }
                      >
                        {v.state}
                      </span>
                    </td>
                    <td className="py-1.5 px-1.5 text-right tabular-nums text-[#bfd2bd]">
                      {v.distanceM !== null ? `${v.distanceM.toFixed(1)}m` : '2D'}
                    </td>
                    <td className="py-1.5 px-1.5 text-right tabular-nums text-[#d6e4d4]">
                      {v.effectiveGain.toFixed(2)}
                    </td>
                    <td className="py-1.5 px-1.5 text-right tabular-nums text-[#a6baa5]">
                      {Math.round(v.lowpassHz)}Hz
                    </td>
                    <td className="py-1.5 px-1.5 text-right">
                      {isStopped ? (
                        <span
                          data-testid={`voice-stopped-ttl-${v.instanceId}`}
                          className="tabular-nums text-[10px] text-[#f27b7b]"
                        >
                          {stoppedRemainSec.toFixed(1)}s
                        </span>
                      ) : (
                        <div className="inline-flex items-center justify-end gap-1">
                          {canPauseOrResume && (
                            <button
                              type="button"
                              data-testid={`voice-pause-btn-${v.instanceId}`}
                              onClick={() =>
                                isPaused
                                  ? onResumeVoice?.(v.instanceId)
                                  : onPauseVoice?.(v.instanceId)
                              }
                              aria-label={isPaused ? `Resume ${v.soundId}` : `Pause ${v.soundId}`}
                              title={isPaused ? 'Resume voice' : 'Pause voice'}
                              className={`w-5 h-5 inline-flex items-center justify-center rounded border cursor-pointer ${
                                isPaused
                                  ? 'bg-[#2a4530] border-[#6d9a77]/65 text-[#eaf5eb] hover:bg-[#36593e]'
                                  : 'bg-[#17231c] border-white/15 text-[#cfe0cd] hover:bg-[#24342a]'
                              }`}
                            >
                              {isPaused ? (
                                <Play className="w-2.5 h-2.5" />
                              ) : (
                                <Pause className="w-2.5 h-2.5" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid={`voice-stop-btn-${v.instanceId}`}
                            onClick={() => onStopVoice?.(v.instanceId)}
                            aria-label={`Stop ${v.soundId}`}
                            title="Stop voice"
                            className="w-5 h-5 inline-flex items-center justify-center rounded bg-[#2c1918] hover:bg-[#442422] border border-[#8e534d]/50 text-[#f0b4ae] cursor-pointer"
                          >
                            <Square className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  </>
);
