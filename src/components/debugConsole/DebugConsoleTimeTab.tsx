import React from 'react';
import { Wind } from 'lucide-react';
import { DebugActions, DebugSnapshot } from '../../game/debugTypes';
import type { WeatherId } from '../../world/weatherAndSky';

interface DebugConsoleTimeTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
}

export const DebugConsoleTimeTab: React.FC<DebugConsoleTimeTabProps> = ({ snapshot, actions }) => {
  return (
    <div className="space-y-3">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            In-Game Clock & Time Scale
          </span>
          <span className="font-mono tabular-nums text-sm font-semibold text-[#f3e4c3]">
            Day {snapshot.simDay} · {snapshot.simTimeStr}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[0, 1, 5, 20, 60, 240].map((mult) => (
            <button
              key={mult}
              type="button"
              data-testid={`clock-speed-${mult}`}
              onClick={() => actions.setClockSpeedMultiplier(mult)}
              className={`px-2.5 py-1 rounded border font-mono text-[11px] cursor-pointer whitespace-nowrap ${
                Math.abs(snapshot.clockSpeedMultiplier - mult) < 0.05
                  ? 'bg-[#2e4936] border-[#7fb382] text-white'
                  : 'bg-[#17231c] border-white/12 text-[#c8d8c6]'
              }`}
            >
              {mult}x
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-[#9eb39d] w-24">Custom Speed</span>
          <input
            type="range"
            min={0}
            max={300}
            step={1}
            value={snapshot.clockSpeedMultiplier}
            onChange={(e) => actions.setClockSpeedMultiplier(parseFloat(e.target.value))}
            className="flex-1 accent-[#7fb382]"
          />
          <span className="font-mono tabular-nums text-[11px] w-12 text-right">
            {snapshot.clockSpeedMultiplier}x
          </span>
        </div>

        <div className="pt-1 border-t border-white/10">
          <div className="text-[10.5px] text-[#9eb39d] mb-1.5">Jump to Hour</div>
          <div className="flex flex-wrap gap-1.5">
            {[
              [0, '00:00 Midnight'],
              [5.25, '05:15 Dawn'],
              [9.25, '09:15 Morning'],
              [12.5, '12:30 Noon'],
              [19.5, '19:30 Dusk'],
              [22.5, '22:30 Night'],
            ].map(([hr, label]) => (
              <button
                key={String(hr)}
                type="button"
                onClick={() => actions.setTimeOfDayHour(Number(hr))}
                className="px-2 py-1 rounded bg-[#18241d] hover:bg-[#25382c] border border-white/12 font-mono text-[10.5px] cursor-pointer whitespace-nowrap"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f] flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5" />
            Weather & Wind Override
          </span>
          <span className="font-mono text-[11px] text-[#c8d8c6]">
            Live: {snapshot.weather} · wind {snapshot.windStrength.toFixed(2)}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => actions.setWeatherOverride(null)}
            className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer ${
              snapshot.weatherOverride === null
                ? 'bg-[#2e4936] border-[#7fb382] text-white'
                : 'bg-[#17231c] border-white/12 text-[#c8d8c6]'
            }`}
          >
            Auto Weather
          </button>
          {(['clear', 'mist', 'rain', 'storm'] as WeatherId[]).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => actions.setWeatherOverride(w)}
              className={`px-2.5 py-1 rounded border text-[11px] uppercase cursor-pointer ${
                snapshot.weatherOverride === w
                  ? 'bg-[#2e4936] border-[#7fb382] text-white'
                  : 'bg-[#17231c] border-white/12 text-[#c8d8c6]'
              }`}
            >
              {w}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              actions.setWindOverride(snapshot.windOverride === null ? 1.0 : null)
            }
            className={`px-2 py-1 rounded border text-[10.5px] cursor-pointer whitespace-nowrap ${
              snapshot.windOverride !== null
                ? 'bg-[#2e4936] border-[#7fb382] text-white'
                : 'bg-[#17231c] border-white/12 text-[#c8d8c6]'
            }`}
          >
            {snapshot.windOverride !== null ? 'Manual Wind' : 'Auto Wind'}
          </button>
          <input
            type="range"
            min={0}
            max={2}
            step={0.05}
            value={snapshot.windOverride ?? snapshot.windStrength}
            onChange={(e) => actions.setWindOverride(parseFloat(e.target.value))}
            className="flex-1 accent-[#7fb382]"
          />
          <span className="font-mono tabular-nums text-[11px] w-10 text-right">
            {(snapshot.windOverride ?? snapshot.windStrength).toFixed(2)}
          </span>
        </div>
      </div>
    </div>
  );
};
