import React, { useMemo } from 'react';
import { Trash2 } from 'lucide-react';
import { DebugActions, DebugEventSource, DebugSnapshot } from '../../game/debugTypes';

export type DebugEventSourceFilter = 'all' | DebugEventSource;

interface DebugConsoleEventsTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
  eventSourceFilter: DebugEventSourceFilter;
  onEventSourceFilterChange: (source: DebugEventSourceFilter) => void;
  eventTextFilter: string;
  onEventTextFilterChange: (query: string) => void;
}

export const DebugConsoleEventsTab: React.FC<DebugConsoleEventsTabProps> = ({
  snapshot,
  actions,
  eventSourceFilter,
  onEventSourceFilterChange,
  eventTextFilter,
  onEventTextFilterChange,
}) => {
  const filteredEvents = useMemo(() => {
    const evs = snapshot.events ?? [];
    const q = eventTextFilter.trim().toLowerCase();
    const res = evs.filter((ev) => {
      if (eventSourceFilter !== 'all' && ev.source !== eventSourceFilter) return false;
      if (!q) return true;
      return (
        ev.type.toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q) ||
        ev.source.toLowerCase().includes(q)
      );
    });
    return res.slice().reverse();
  }, [snapshot.events, eventSourceFilter, eventTextFilter]);

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {(['all', 'soundscape', 'survival', 'game', 'debug'] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => onEventSourceFilterChange(src)}
                className={`px-2 py-1 rounded text-[10.5px] uppercase cursor-pointer ${
                  eventSourceFilter === src
                    ? 'bg-[#2d4834] text-white border border-[#7fb382]'
                    : 'bg-white/6 text-[#a7bca6]'
                }`}
              >
                {src}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => actions.clearEvents()}
            className="px-2 py-1 rounded bg-white/6 hover:bg-white/14 text-[10.5px] flex items-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Clear
          </button>
        </div>

        <input
          type="text"
          value={eventTextFilter}
          onChange={(e) => onEventTextFilterChange(e.target.value)}
          placeholder="Filter events by type or payload..."
          className="w-full px-2.5 py-1 rounded bg-black/45 border border-white/14 text-xs"
        />

        <div className="flex flex-wrap gap-1.5 pt-1">
          <button
            type="button"
            onClick={() =>
              actions.emitDebugEvent('player.fall', { distanceM: 0.85, material: 'water', surface: 'water' }, 0.9)
            }
            className="px-2 py-1 rounded bg-[#18241d] hover:bg-[#24362b] border border-white/12 text-[10.5px] cursor-pointer"
          >
            Emit player.fall (water)
          </button>
          <button
            type="button"
            onClick={() =>
              actions.emitDebugEvent('player.fall', { distanceM: 1.25, material: 'stone', surface: 'stone' }, 1.0)
            }
            className="px-2 py-1 rounded bg-[#18241d] hover:bg-[#24362b] border border-white/12 text-[10.5px] cursor-pointer"
          >
            Emit player.fall (stone)
          </button>
          <button
            type="button"
            onClick={() => actions.emitDebugEvent('weather.thunder', { weather: 'storm' }, 1.0)}
            className="px-2 py-1 rounded bg-[#18241d] hover:bg-[#24362b] border border-white/12 text-[10.5px] cursor-pointer"
          >
            Emit thunder
          </button>
          <button
            type="button"
            onClick={() => actions.emitDebugEvent('wildlife.call', { species: 'wolf_howl' }, 0.9)}
            className="px-2 py-1 rounded bg-[#18241d] hover:bg-[#24362b] border border-white/12 text-[10.5px] cursor-pointer"
          >
            Emit wolf_howl
          </button>
        </div>
      </div>

      <div
        data-testid="debug-events-list"
        className="rounded-md bg-[#0b100d] border border-white/10 max-h-[410px] overflow-y-auto divide-y divide-white/6 font-mono text-[10.5px]"
      >
        {filteredEvents.length === 0 ? (
          <div className="p-3 text-[#8ca18b]">No events recorded yet.</div>
        ) : (
          filteredEvents.map((ev) => (
            <div key={ev.id} className="px-2.5 py-1.5 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[#869c85]">{ev.simTimeStr}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9.5px] uppercase ${
                      ev.source === 'soundscape'
                        ? 'bg-sky-500/20 text-sky-200'
                        : ev.source === 'survival'
                          ? 'bg-amber-500/20 text-amber-200'
                          : ev.source === 'debug'
                            ? 'bg-emerald-500/20 text-emerald-200'
                            : 'bg-white/10 text-[#d4e3d2]'
                    }`}
                  >
                    {ev.source}
                  </span>
                  <span className="font-semibold text-[#eef5ec] truncate">{ev.type}</span>
                </div>
              </div>
              {ev.summary && (
                <div className="text-[#9cb19b] truncate">{ev.summary}</div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
