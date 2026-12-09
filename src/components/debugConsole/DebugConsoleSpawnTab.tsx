import React, { useMemo } from 'react';
import { DebugActions, DebugSnapshot } from '../../game/debugTypes';
import {
  SPAWN_CATALOG,
  SpawnCategoryFilter,
  SpawnTargetMode,
  filterSpawnCatalog,
} from './spawnCatalog';

interface DebugConsoleSpawnTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
  spawnFilter: string;
  onSpawnFilterChange: (query: string) => void;
  spawnCategory: SpawnCategoryFilter;
  onSpawnCategoryChange: (category: SpawnCategoryFilter) => void;
  spawnScale: number;
  onSpawnScaleChange: (scale: number) => void;
  spawnFeedback: string | null;
  onSpawnEntry: (spawnId: string, mode: SpawnTargetMode) => void;
}

export const DebugConsoleSpawnTab: React.FC<DebugConsoleSpawnTabProps> = ({
  snapshot,
  actions,
  spawnFilter,
  onSpawnFilterChange,
  spawnCategory,
  onSpawnCategoryChange,
  spawnScale,
  onSpawnScaleChange,
  spawnFeedback,
  onSpawnEntry,
}) => {
  const filteredSpawn = useMemo(
    () => filterSpawnCatalog(SPAWN_CATALOG, spawnCategory, spawnFilter),
    [spawnFilter, spawnCategory]
  );

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <input
            type="text"
            value={spawnFilter}
            onChange={(e) => onSpawnFilterChange(e.target.value)}
            placeholder="Search shrooms, trees, huts, crates, gear..."
            className="flex-1 min-w-[160px] px-2.5 py-1 rounded bg-black/45 border border-white/14 text-xs"
          />
          <div className="flex items-center gap-1">
            {(['all', 'mushroom', 'flora', 'structure', 'item'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onSpawnCategoryChange(c)}
                className={`px-2 py-1 rounded text-[10.5px] uppercase cursor-pointer ${
                  spawnCategory === c
                    ? 'bg-[#2d4834] text-white border border-[#7fb382]'
                    : 'bg-white/6 text-[#a7bca6]'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
          <label className="flex items-center gap-2">
            <span className="text-[#9cb19b]">Flora Scale:</span>
            <input
              type="range"
              min={0.5}
              max={2.2}
              step={0.1}
              value={spawnScale}
              onChange={(e) => onSpawnScaleChange(parseFloat(e.target.value))}
              className="w-24 accent-[#7fb382]"
            />
            <span className="font-mono">{spawnScale.toFixed(1)}x</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={snapshot.autoSpawnOnPick}
              onChange={(e) => actions.setAutoSpawnOnPick(e.target.checked)}
              className="accent-[#7fb382]"
            />
            <span>Auto-spawn on Pick Click</span>
          </label>
        </div>

        {spawnFeedback && (
          <div className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-400/35 text-[11px] text-emerald-200">
            {spawnFeedback}
          </div>
        )}
      </div>

      <div className="rounded-md bg-[#0f1712] border border-white/10 divide-y divide-white/8 max-h-[420px] overflow-y-auto">
        {filteredSpawn.map((entry) => {
          const isSelected = snapshot.selectedSpawnId === entry.id;
          return (
            <div
              key={entry.id}
              className={`p-2 flex items-center justify-between gap-2 ${
                isSelected ? 'bg-[#1a2b20]' : ''
              }`}
            >
              <button
                type="button"
                onClick={() => actions.setSelectedSpawnId(entry.id)}
                className="text-left min-w-0 flex-1 cursor-pointer"
              >
                <div className="text-[11.5px] font-medium text-[#ebf3ea] truncate">
                  {entry.label}
                </div>
                <div className="text-[10px] text-[#8ca18b] truncate">
                  [{entry.category}] {entry.sublabel}
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid={`spawn-front-${entry.id}`}
                  onClick={() => onSpawnEntry(entry.id, 'in_front')}
                  className="px-2 py-1 rounded bg-[#243a2c] hover:bg-[#31503c] border border-white/12 text-[10.5px] whitespace-nowrap cursor-pointer"
                >
                  Near Me
                </button>
                <button
                  type="button"
                  data-testid={`spawn-pick-${entry.id}`}
                  disabled={!snapshot.pickedHit && !snapshot.centerHit}
                  onClick={() => onSpawnEntry(entry.id, 'picked')}
                  className="px-2 py-1 rounded bg-[#1a2920] hover:bg-[#273d30] disabled:opacity-45 border border-white/12 text-[10.5px] whitespace-nowrap cursor-pointer"
                >
                  At Cursor
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
