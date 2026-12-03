import React from 'react';
import {
  Activity,
  Backpack,
  Clock,
  Compass,
  Crosshair,
  Eye,
  HeartPulse,
  Pause,
  Play,
  Radio,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { DebugActions, DebugSnapshot } from '../../game/debugTypes';

export type DebugTab =
  | 'inspector'
  | 'vitals'
  | 'pack'
  | 'spawn'
  | 'time'
  | 'events'
  | 'perf'
  | 'map';

const TAB_DEFS: Array<{ id: DebugTab; label: string; icon: React.ReactNode }> = [
  { id: 'inspector', label: 'Inspect', icon: <Crosshair className="w-3.5 h-3.5" /> },
  { id: 'vitals', label: 'Vitals', icon: <HeartPulse className="w-3.5 h-3.5" /> },
  { id: 'pack', label: 'Pack', icon: <Backpack className="w-3.5 h-3.5" /> },
  { id: 'spawn', label: 'Spawn', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'time', label: 'Time', icon: <Clock className="w-3.5 h-3.5" /> },
  { id: 'events', label: 'Events', icon: <Radio className="w-3.5 h-3.5" /> },
  { id: 'perf', label: 'Perf', icon: <Activity className="w-3.5 h-3.5" /> },
  { id: 'map', label: 'Map/TP', icon: <Compass className="w-3.5 h-3.5" /> },
];

interface DebugConsoleHeaderProps {
  snapshot: DebugSnapshot;
  onClose: () => void;
}

export const DebugConsoleHeader: React.FC<DebugConsoleHeaderProps> = ({ snapshot, onClose }) => {
  return (
    <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between gap-2">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-[0.15em] text-[#9ec79f]">
            Developer Console
          </span>
          <span className="px-1.5 py-0.5 rounded bg-white/8 text-[10px] font-mono text-[#c4d8c3]">
            F8
          </span>
          <span
            data-testid="debug-clock-readout"
            className="text-[11px] font-mono tabular-nums text-[#f0dfb4]"
          >
            Day {snapshot.simDay} · {snapshot.simTimeStr}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close developer console"
        className="w-7 h-7 flex items-center justify-center rounded bg-white/6 hover:bg-white/12 text-[#c9d7c7] cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};

interface DebugConsoleLiveControlsProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
}

export const DebugConsoleLiveControls: React.FC<DebugConsoleLiveControlsProps> = ({
  snapshot,
  actions,
}) => {
  const perf = snapshot.perf;
  return (
    <div className="px-3.5 py-2 border-b border-white/10 bg-[#0d1410] flex flex-wrap items-center gap-1.5 text-[11px]">
      <button
        type="button"
        data-testid="debug-pause-toggle-btn"
        onClick={() => actions.setSimPaused(!snapshot.simPaused)}
        className={`px-2.5 py-1 rounded border font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer ${
          snapshot.simPaused
            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
            : 'bg-[#17231c] border-white/12 text-[#d5e3d4] hover:bg-[#213328]'
        }`}
      >
        {snapshot.simPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
        {snapshot.simPaused ? 'Resume Sim' : 'Pause Sim'}
      </button>

      <button
        type="button"
        data-testid="debug-overlay-toggle-btn"
        onClick={() => actions.setOverlayEnabled(!snapshot.overlayEnabled)}
        className={`px-2.5 py-1 rounded border font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer ${
          snapshot.overlayEnabled
            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            : 'bg-[#17231c] border-white/12 text-[#d5e3d4] hover:bg-[#213328]'
        }`}
      >
        <Eye className="w-3 h-3" />
        Overlay {snapshot.overlayEnabled ? 'ON' : 'OFF'}
      </button>

      <button
        type="button"
        data-testid="debug-pick-target-btn"
        onClick={() => actions.setPickTargetActive(!snapshot.pickTargetActive)}
        className={`px-2.5 py-1 rounded border font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer ${
          snapshot.pickTargetActive
            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
            : 'bg-[#17231c] border-white/12 text-[#d5e3d4] hover:bg-[#213328]'
        }`}
      >
        <Crosshair className="w-3 h-3" />
        Pick Target {snapshot.pickTargetActive ? 'ON' : 'OFF'}
      </button>

      <button
        type="button"
        data-testid="debug-godmode-toggle-btn"
        onClick={() => actions.setGodMode(!snapshot.godMode)}
        className={`px-2.5 py-1 rounded border font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer ${
          snapshot.godMode
            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            : 'bg-[#17231c] border-white/12 text-[#d5e3d4] hover:bg-[#213328]'
        }`}
      >
        <Shield className="w-3 h-3" />
        God {snapshot.godMode ? 'ON' : 'OFF'}
      </button>

      <span className="ml-auto font-mono tabular-nums text-[10.5px] text-[#9eb49d]">
        {perf ? `${Math.round(perf.fpsEma)} FPS` : '—'} · {snapshot.clockSpeedMultiplier}x
      </span>
    </div>
  );
};

interface DebugConsoleTabStripProps {
  activeTab: DebugTab;
  onSelectTab: (tab: DebugTab) => void;
}

export const DebugConsoleTabStrip: React.FC<DebugConsoleTabStripProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <div className="px-2.5 pt-2 border-b border-white/10 flex items-center gap-1 overflow-x-auto">
      {TAB_DEFS.map((tdef) => (
        <button
          key={tdef.id}
          type="button"
          data-testid={`debug-tab-${tdef.id}`}
          onClick={() => onSelectTab(tdef.id)}
          className={`px-2.5 py-1.5 rounded-t text-[11px] font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer border-b-2 transition-colors ${
            activeTab === tdef.id
              ? 'bg-[#16231b] border-[#83bc89] text-[#eff6ed]'
              : 'border-transparent text-[#96ab95] hover:text-[#dbe8d9] hover:bg-white/5'
          }`}
        >
          {tdef.icon}
          {tdef.label}
        </button>
      ))}
    </div>
  );
};
