import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { DiagnosticsSnapshot, ValidationIssue } from '../soundscape/types';
import { SOUNDSCAPE_SOUNDS } from '../config/soundscape/sounds';
import { formatGameHour } from '../game/survivalEngine';
import { SoundscapeDiagnosticsAcousticsTab } from './soundscapeDiagnostics/SoundscapeDiagnosticsAcousticsTab';
import type { SoundscapeDiagnosticsConfigReloadStatus } from './soundscapeDiagnostics/SoundscapeDiagnosticsConfigTab';
import { SoundscapeDiagnosticsConfigTab } from './soundscapeDiagnostics/SoundscapeDiagnosticsConfigTab';
import { SoundscapeDiagnosticsMixerTab } from './soundscapeDiagnostics/SoundscapeDiagnosticsMixerTab';
import { SoundscapeDiagnosticsRulesTab } from './soundscapeDiagnostics/SoundscapeDiagnosticsRulesTab';
import { SoundscapeDiagnosticsVoicesTab } from './soundscapeDiagnostics/SoundscapeDiagnosticsVoicesTab';

export interface SoundscapeDiagnosticsOverlayProps {
  open: boolean;
  snapshot: DiagnosticsSnapshot | null;
  availableSoundIds?: string[];
  onClose: () => void;
  onTriggerEvent: (type: string, intensity?: number) => void;
  onAuditionSound: (soundId: string) => boolean;
  onStopAudition: () => number;
  onPauseVoice?: (instanceId: string) => boolean;
  onResumeVoice?: (instanceId: string) => boolean;
  onStopVoice?: (instanceId: string) => boolean;
  onClearQuotas: () => void;
  onSetBusVolume: (busId: string, volume: number) => void;
  onSetBusMuted: (busId: string, muted: boolean) => void;
  onSetMusicEnabled: (enabled: boolean) => void;
  onSetMusicVolume: (volume: number) => void;
  onGetConfigJson: () => string;
  onReloadConfigJson: (json: string) => {
    ok: boolean;
    issues: ValidationIssue[];
    diffSummary?: string;
  };
}

type DiagTab = 'voices' | 'rules' | 'acoustics' | 'mixer' | 'config';

const DEFAULT_SOUND_IDS = SOUNDSCAPE_SOUNDS.map((s) => s.id);

export const SoundscapeDiagnosticsOverlay: React.FC<SoundscapeDiagnosticsOverlayProps> = ({
  open,
  snapshot,
  availableSoundIds = DEFAULT_SOUND_IDS,
  onClose,
  onTriggerEvent,
  onAuditionSound,
  onStopAudition,
  onPauseVoice,
  onResumeVoice,
  onStopVoice,
  onClearQuotas,
  onSetBusVolume,
  onSetBusMuted,
  onSetMusicEnabled,
  onSetMusicVolume,
  onGetConfigJson,
  onReloadConfigJson,
}) => {
  const [tab, setTab] = useState<DiagTab>('voices');
  const [ruleFilter, setRuleFilter] = useState('');
  const [selectedSoundId, setSelectedSoundId] = useState<string>(
    availableSoundIds[0] ?? 'forest_wind_loop'
  );
  const [auditionFeedback, setAuditionFeedback] = useState<string | null>(null);
  const [quotaFeedback, setQuotaFeedback] = useState<string | null>(null);
  const [configText, setConfigText] = useState<string>('');
  const [reloadStatus, setReloadStatus] =
    useState<SoundscapeDiagnosticsConfigReloadStatus | null>(null);

  useEffect(() => {
    if (open && tab === 'config' && !configText) {
      setConfigText(onGetConfigJson());
    }
  }, [open, tab, configText, onGetConfigJson]);

  if (!open) return null;

  const handleLoadCurrentJson = () => {
    setConfigText(onGetConfigJson());
    setReloadStatus(null);
  };

  const handleApplyReload = () => {
    const res = onReloadConfigJson(configText);
    if (res.ok) {
      setReloadStatus({
        ok: true,
        message: res.diffSummary ?? 'Config hot-reloaded successfully.',
        issues: res.issues,
      });
    } else {
      setReloadStatus({
        ok: false,
        message: 'Validation failed — previous valid configuration preserved.',
        issues: res.issues,
      });
    }
  };

  const handleAudition = () => {
    onStopAudition();
    const ok = onAuditionSound(selectedSoundId);
    setAuditionFeedback(
      ok
        ? `Auditioning "${selectedSoundId}"`
        : `Unable to audition "${selectedSoundId}"`
    );
  };

  const handleStopAudition = () => {
    const count = onStopAudition();
    setAuditionFeedback(
      count > 0 ? 'Audition stopped' : 'No active audition voice'
    );
  };

  const handleClearQuotas = () => {
    onClearQuotas();
    setQuotaFeedback('Saved quotas & cooldowns cleared');
    window.setTimeout(() => setQuotaFeedback(null), 2500);
  };

  return (
    <aside
      data-testid="soundscape-diagnostics"
      aria-label="Soundscape Diagnostics"
      className="fixed top-4 right-4 z-40 w-[610px] max-w-[94vw] h-[calc(100vh-2rem)] flex flex-col rounded-lg bg-[#0b110d]/95 border border-white/15 text-[#e6efe4] shadow-[0_20px_50px_rgba(0,0,0,0.75)] pointer-events-auto select-text"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/12">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9ec4a0]">
              Soundscape Diagnostics
            </span>
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#18241d] border border-white/12 text-[#bfd2bd]">
              F9
            </span>
          </div>
          {snapshot && (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono tabular-nums text-[11px] text-[#9eb29d]">
              <span>Time {formatGameHour(snapshot.timeOfDayHours)}</span>
              <span>×{snapshot.timeAcceleration.toFixed(1)}</span>
              <span>{snapshot.backendKind}</span>
              <span>
                Voices {snapshot.activeCount} active / {snapshot.virtualCount} virtual /{' '}
                {snapshot.queuedCount} queued
              </span>
            </div>
          )}
        </div>
        <button
          type="button"
          data-testid="diag-close-btn"
          onClick={onClose}
          aria-label="Close Soundscape Diagnostics"
          className="w-8 h-8 flex items-center justify-center rounded bg-[#16211a] hover:bg-[#223227] border border-white/12 text-[#cfe0cd] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex flex-wrap gap-1 px-3 py-2 border-b border-white/10 bg-[#0e1611]">
        {(
          [
            ['voices', 'Voices'],
            ['rules', 'Scheduler & Rules'],
            ['acoustics', 'Acoustics & Disturbances'],
            ['mixer', 'Mixer & Audition'],
            ['config', 'Config Reload'],
          ] as Array<[DiagTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            data-testid={`diag-tab-${id}`}
            onClick={() => setTab(id)}
            className={`px-2 py-1 rounded text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              tab === id
                ? 'bg-[#2c4733] text-[#f2f8f1] border border-[#6e997a]'
                : 'bg-[#131d17] text-[#a7bba6] border border-white/10 hover:bg-[#1b2920] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {!snapshot && (
          <div className="p-4 rounded bg-[#121b15] border border-white/10 text-[#9db19c]">
            Waiting for simulation audio tick...
          </div>
        )}

        {snapshot && tab === 'voices' && (
          <SoundscapeDiagnosticsVoicesTab
            snapshot={snapshot}
            onPauseVoice={onPauseVoice}
            onResumeVoice={onResumeVoice}
            onStopVoice={onStopVoice}
          />
        )}

        {snapshot && tab === 'rules' && (
          <SoundscapeDiagnosticsRulesTab
            snapshot={snapshot}
            ruleFilter={ruleFilter}
            onRuleFilterChange={setRuleFilter}
            quotaFeedback={quotaFeedback}
            onClearQuotas={handleClearQuotas}
          />
        )}

        {snapshot && tab === 'acoustics' && (
          <SoundscapeDiagnosticsAcousticsTab snapshot={snapshot} />
        )}

        {snapshot && tab === 'mixer' && (
          <SoundscapeDiagnosticsMixerTab
            snapshot={snapshot}
            availableSoundIds={availableSoundIds}
            selectedSoundId={selectedSoundId}
            onSelectSound={setSelectedSoundId}
            auditionFeedback={auditionFeedback}
            onAudition={handleAudition}
            onStopAudition={handleStopAudition}
            onTriggerEvent={onTriggerEvent}
            onSetBusVolume={onSetBusVolume}
            onSetBusMuted={onSetBusMuted}
            onSetMusicEnabled={onSetMusicEnabled}
            onSetMusicVolume={onSetMusicVolume}
          />
        )}

        {tab === 'config' && (
          <SoundscapeDiagnosticsConfigTab
            configText={configText}
            onConfigTextChange={setConfigText}
            reloadStatus={reloadStatus}
            onLoadCurrentJson={handleLoadCurrentJson}
            onApplyReload={handleApplyReload}
          />
        )}
      </div>
    </aside>
  );
};
