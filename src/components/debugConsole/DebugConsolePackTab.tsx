import React, { useMemo } from 'react';
import { Minus, Plus } from 'lucide-react';
import { DebugActions, DebugSnapshot } from '../../game/debugTypes';
import { ITEM_CATALOG, ItemId, WaterQuality } from '../../game/itemCatalog';
import { DEFAULT_WEIGHT_THRESHOLDS } from '../../game/survivalEngine';

interface DebugConsolePackTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
  packFilter: string;
  onPackFilterChange: (query: string) => void;
}

export const DebugConsolePackTab: React.FC<DebugConsolePackTabProps> = ({
  snapshot,
  actions,
  packFilter,
  onPackFilterChange,
}) => {
  const filteredItems = useMemo(() => {
    const q = packFilter.trim().toLowerCase();
    return Object.values(ITEM_CATALOG).filter((def) => {
      if (!q) return true;
      return (
        def.name.toLowerCase().includes(q) ||
        def.id.toLowerCase().includes(q) ||
        def.category.toLowerCase().includes(q)
      );
    });
  }, [packFilter]);

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            Weight & Burden Thresholds
          </span>
          <span
            data-testid="debug-load-tier-badge"
            className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase ${
              snapshot.survival.loadTier === 'overburdened'
                ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                : snapshot.survival.loadTier === 'heavy'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                  : 'bg-[#1b2c22] text-[#b9dfba] border border-white/12'
            }`}
          >
            {snapshot.survival.loadTier} · {snapshot.survival.totalEffectiveWeightKg.toFixed(2)} kg eff
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-[10.5px] bg-black/25 rounded p-2">
          <div>
            <div className="text-[#8ba08a]">Pack Weight</div>
            <div className="text-[#eef5ec]">{snapshot.survival.backpackWeightKg.toFixed(2)} kg</div>
          </div>
          <div>
            <div className="text-[#8ba08a]">Tiring Mult</div>
            <div className="text-[#eef5ec]">{snapshot.survival.tiringMultiplier.toFixed(2)}x</div>
          </div>
          <div>
            <div className="text-[#8ba08a]">Hunger Mult</div>
            <div className="text-[#eef5ec]">{snapshot.survival.stomachDrainMultiplier.toFixed(2)}x</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="block text-[10px] text-[#9eb39d]">Moderate @ kg</span>
            <input
              type="number"
              step={0.5}
              min={0.5}
              data-testid="threshold-moderate-input"
              value={snapshot.weightThresholds.moderateKg}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) actions.setWeightThresholds({ moderateKg: v });
              }}
              className="w-full px-2 py-1 rounded bg-black/45 border border-white/14 font-mono tabular-nums text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[10px] text-[#9eb39d]">Heavy @ kg</span>
            <input
              type="number"
              step={0.5}
              min={1}
              data-testid="threshold-heavy-input"
              value={snapshot.weightThresholds.heavyKg}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) actions.setWeightThresholds({ heavyKg: v });
              }}
              className="w-full px-2 py-1 rounded bg-black/45 border border-white/14 font-mono tabular-nums text-xs"
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[10px] text-[#f0dfb4]">Overburdened @ kg</span>
            <input
              type="number"
              step={0.5}
              min={1.5}
              data-testid="threshold-overburdened-input"
              value={snapshot.weightThresholds.overburdenedKg}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v)) actions.setWeightThresholds({ overburdenedKg: v });
              }}
              className="w-full px-2 py-1 rounded bg-black/45 border border-[#e0b265]/45 font-mono tabular-nums text-xs text-[#f6e7c3]"
            />
          </label>
        </div>
        <button
          type="button"
          onClick={() => actions.setWeightThresholds(DEFAULT_WEIGHT_THRESHOLDS)}
          className="px-2 py-0.5 rounded bg-white/6 hover:bg-white/12 text-[10.5px] text-[#b9cab8] cursor-pointer"
        >
          Reset Weight Thresholds ({DEFAULT_WEIGHT_THRESHOLDS.moderateKg} /{' '}
          {DEFAULT_WEIGHT_THRESHOLDS.heavyKg} / {DEFAULT_WEIGHT_THRESHOLDS.overburdenedKg} kg)
        </button>
      </div>

      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            Visible Debug Ballast (Positive / Negative)
          </span>
          <span
            data-testid="debug-ballast-readout"
            className="font-mono tabular-nums text-xs text-[#f0dfb4]"
          >
            {(snapshot.inventory.debugBallastKg ?? 0) >= 0 ? '+' : ''}
            {(snapshot.inventory.debugBallastKg ?? 0).toFixed(2)} kg
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[-5, -1, -0.5, 0.5, 1, 5].map((delta) => (
            <button
              key={delta}
              type="button"
              data-testid={`ballast-delta-${delta}`}
              onClick={() => actions.adjustDebugBallastKg(delta)}
              className="px-2 py-1 rounded bg-[#18241d] hover:bg-[#25382c] border border-white/12 font-mono tabular-nums text-[11px] cursor-pointer"
            >
              {delta > 0 ? `+${delta}` : delta} kg
            </button>
          ))}
          <button
            type="button"
            onClick={() => actions.setDebugBallastKg(0)}
            className="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-[11px] text-rose-200 cursor-pointer"
          >
            Clear Ballast
          </button>
        </div>
      </div>

      {snapshot.inventory.bottles.length > 0 && (
        <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            Carried Water Bottles ({snapshot.inventory.bottles.length})
          </div>
          {snapshot.inventory.bottles.map((b) => (
            <div
              key={b.uid}
              className="flex flex-wrap items-center justify-between gap-2 bg-black/25 rounded p-2 text-[11px]"
            >
              <span className="font-medium text-[#dce8da]">
                {ITEM_CATALOG[b.itemId].name} ({b.waterLiters.toFixed(2)}/{b.capacityLiters}L)
              </span>
              <div className="flex items-center gap-1">
                <select
                  value={b.waterQuality}
                  onChange={(e) =>
                    actions.setBottleState(b.uid, {
                      waterQuality: e.target.value as WaterQuality,
                    })
                  }
                  className="px-1.5 py-0.5 rounded bg-[#141e18] border border-white/14 text-[10.5px]"
                >
                  <option value="clean">Clean</option>
                  <option value="bog">Bog</option>
                  <option value="stale">Stale</option>
                </select>
                <button
                  type="button"
                  onClick={() => actions.setBottleState(b.uid, { waterLiters: 0 })}
                  className="px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/14 text-[10.5px] cursor-pointer"
                >
                  Empty
                </button>
                <button
                  type="button"
                  onClick={() =>
                    actions.setBottleState(b.uid, { waterLiters: b.capacityLiters })
                  }
                  className="px-1.5 py-0.5 rounded bg-[#1f3428] hover:bg-[#2a4736] text-[10.5px] cursor-pointer"
                >
                  Fill
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            Add / Remove Backpack Items
          </span>
          <input
            type="text"
            value={packFilter}
            onChange={(e) => onPackFilterChange(e.target.value)}
            placeholder="Filter items..."
            className="px-2 py-1 rounded bg-black/45 border border-white/14 text-[11px] w-40"
          />
        </div>
        <div className="max-h-60 overflow-y-auto divide-y divide-white/8">
          {filteredItems.map((def) => {
            const qty = def.waterContainer
              ? snapshot.inventory.bottles.filter((b) => b.itemId === def.id).length
              : snapshot.inventory.stacks[def.id] ?? 0;
            return (
              <div key={def.id} className="py-1.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-[#e4ede2] truncate">
                    {def.name}
                  </div>
                  <div className="text-[10px] text-[#8ba08a]">
                    {def.category} · {def.weightKg.toFixed(2)}kg
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    data-testid={`pack-dec-${def.id}`}
                    onClick={() => actions.adjustInventoryItem(def.id as ItemId, -1)}
                    className="w-6 h-6 flex items-center justify-center rounded bg-white/8 hover:bg-white/16 cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="w-6 text-center font-mono tabular-nums text-[11px]">
                    {qty}
                  </span>
                  <button
                    type="button"
                    data-testid={`pack-inc-${def.id}`}
                    onClick={() => actions.adjustInventoryItem(def.id as ItemId, 1)}
                    className="w-6 h-6 flex items-center justify-center rounded bg-[#233a2b] hover:bg-[#31503c] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
