import React from 'react';
import { DebugPerfSnapshot } from '../../game/debugTypes';

function buildPolylinePoints(
  values: number[],
  width: number,
  height: number,
  maxVal: number
): string {
  if (values.length === 0) return '';
  if (values.length === 1) {
    const y = height - Math.min(1, Math.max(0, values[0] / maxVal)) * (height - 6) - 3;
    return `0,${y.toFixed(1)} ${width},${y.toFixed(1)}`;
  }
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const norm = Math.min(1, Math.max(0, v / maxVal));
      const y = height - norm * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

interface DebugConsolePerfGraphsProps {
  perf: DebugPerfSnapshot;
}

export const DebugConsolePerfGraphs: React.FC<DebugConsolePerfGraphsProps> = ({ perf }) => {
  const history = perf.history;
  const fpsValues = history.map((h) => h.fps);
  const frameMsValues = history.map((h) => h.rawDtMs);
  const maxFrameMs = Math.max(33.3, ...frameMsValues);

  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-2.5 space-y-1.5">
        <div className="flex justify-between font-mono tabular-nums text-[10.5px]">
          <span className="text-[#9eb39d]">FPS History ({history.length})</span>
          <span className="text-emerald-300 font-semibold">
            {perf.fpsEma.toFixed(1)} EMA / {perf.fpsInstant.toFixed(0)} inst
          </span>
        </div>
        <svg viewBox="0 0 240 68" className="w-full h-[68px] bg-black/35 rounded">
          <line x1="0" y1="14" x2="240" y2="14" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
          <line x1="0" y1="39" x2="240" y2="39" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
          <polyline
            fill="none"
            stroke="#6ee7b7"
            strokeWidth="1.6"
            points={buildPolylinePoints(fpsValues, 240, 68, 70)}
          />
        </svg>
      </div>

      <div className="rounded-md bg-[#0f1712] border border-white/10 p-2.5 space-y-1.5">
        <div className="flex justify-between font-mono tabular-nums text-[10.5px]">
          <span className="text-[#9eb39d]">Frame Time (ms)</span>
          <span className="text-amber-300 font-semibold">
            {perf.rawDtMs.toFixed(1)}ms ({perf.tickCpuMs.toFixed(1)}ms CPU)
          </span>
        </div>
        <svg viewBox="0 0 240 68" className="w-full h-[68px] bg-black/35 rounded">
          <line
            x1="0"
            y1={(68 - (16.6 / maxFrameMs) * 62 - 3).toFixed(1)}
            x2="240"
            y2={(68 - (16.6 / maxFrameMs) * 62 - 3).toFixed(1)}
            stroke="rgba(110,231,183,0.3)"
            strokeDasharray="3 3"
          />
          <polyline
            fill="none"
            stroke="#fbbf24"
            strokeWidth="1.6"
            points={buildPolylinePoints(frameMsValues, 240, 68, maxFrameMs)}
          />
        </svg>
      </div>
    </div>
  );
};

export const DebugConsoleSubsystemBreakdown: React.FC<DebugConsolePerfGraphsProps> = ({
  perf,
}) => {
  const subsystems = [
    { label: 'Render / WebGL', ms: perf.renderMs, color: 'bg-emerald-400' },
    { label: 'Terrain Chunks', ms: perf.terrainMs, color: 'bg-amber-400' },
    { label: 'Vegetation / Grass', ms: perf.vegMs, color: 'bg-lime-400' },
    { label: 'Sky & Weather', ms: perf.skyMs, color: 'bg-sky-400' },
    { label: 'Props & Raycast', ms: perf.propsMs, color: 'bg-orange-400' },
    { label: 'Player & Physics', ms: perf.playerMs, color: 'bg-cyan-400' },
    { label: 'Minimap 2D', ms: perf.minimapMs, color: 'bg-violet-400' },
    { label: 'GPU Sync / ExtWait', ms: perf.externalWaitMs, color: 'bg-rose-400' },
  ];
  const totalBudgetRefMs = Math.max(16.6, perf.rawDtMs);

  return (
    <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
      <div className="flex justify-between text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
        <span>Subsystem Cost Breakdown</span>
        <span className="font-mono tabular-nums text-[#b8cbb7]">
          CPU {perf.tickCpuMs.toFixed(2)}ms · Total {perf.rawDtMs.toFixed(1)}ms
        </span>
      </div>
      <div className="space-y-1.5 font-mono tabular-nums text-[10.5px]">
        {subsystems.map((sub) => {
          const pct = Math.min(100, (sub.ms / totalBudgetRefMs) * 100);
          return (
            <div key={sub.label} className="space-y-0.5">
              <div className="flex justify-between">
                <span className="text-[#c9d8c7]">{sub.label}</span>
                <span className="text-[#edf3ea]">
                  {sub.ms.toFixed(2)}ms ({pct.toFixed(0)}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-black/55 rounded overflow-hidden">
                <div
                  className={`h-full ${sub.color}`}
                  style={{ width: `${Math.max(1, pct)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
