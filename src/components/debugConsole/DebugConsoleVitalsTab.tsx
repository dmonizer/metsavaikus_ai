import React from 'react';
import { DebugActions, DebugSnapshot } from '../../game/debugTypes';

interface DebugConsoleVitalsTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
}

export const DebugConsoleVitalsTab: React.FC<DebugConsoleVitalsTabProps> = ({
  snapshot,
  actions,
}) => {
  return (
    <div className="space-y-3">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            Induce Player Conditions
          </span>
          <span className="text-[10px] font-mono text-[#9eb49d]">
            God Mode: {snapshot.godMode ? 'Immortal' : 'Mortal'}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['soaked', 'Soaked (95% Wet)'],
              ['hypothermic', 'Hypothermic (33.5°C)'],
              ['exhausted', 'Exhausted'],
              ['starving', 'Starving (0% Food)'],
              ['dehydrated', 'Dehydrated (0% Water)'],
              ['poisoned', 'Poisoned (Fly Agaric)'],
              ['cleanse', 'Cleanse / Full Restore'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`preset-${id}`}
              onClick={() => actions.applyStatePreset(id)}
              className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                id === 'cleanse'
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/30'
                  : 'bg-[#18241d] border-white/12 text-[#dce8da] hover:bg-[#24362b]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
          Exact Survival Vitals
        </div>
        {(
          [
            { key: 'health', label: 'Health', min: 0, max: 100, step: 1, val: snapshot.survival.health, unit: '%' },
            { key: 'energy', label: 'Energy', min: 0, max: 100, step: 1, val: snapshot.survival.energy, unit: '%' },
            { key: 'hydration', label: 'Hydration', min: 0, max: 100, step: 1, val: snapshot.survival.hydration, unit: '%' },
            { key: 'stomachFullness', label: 'Stomach Fullness', min: 0, max: 100, step: 1, val: snapshot.survival.stomachFullness, unit: '%' },
            { key: 'physicalTiredness', label: 'Physical Tiredness', min: 0, max: 100, step: 1, val: snapshot.survival.physicalTiredness, unit: '%' },
            { key: 'bodyTempC', label: 'Core Body Temp', min: 32.0, max: 37.5, step: 0.1, val: snapshot.survival.bodyTempC, unit: '°C' },
            { key: 'wetness', label: 'Wetness', min: 0, max: 100, step: 1, val: snapshot.survival.wetness, unit: '%' },
            { key: 'nausea', label: 'Nausea', min: 0, max: 100, step: 1, val: snapshot.survival.nausea, unit: '%' },
            { key: 'awakeHours', label: 'Awake Hours', min: 0, max: 36, step: 0.5, val: snapshot.survival.awakeHours, unit: 'h' },
            { key: 'digestionBurnRate', label: 'Digestion Burn Rate', min: 0.4, max: 2.5, step: 0.05, val: snapshot.survival.digestionBurnRate, unit: 'x' },
            { key: 'waterStomachLoadL', label: 'Stomach Water Load', min: 0, max: 2.0, step: 0.05, val: snapshot.survival.waterStomachLoadL, unit: 'L' },
            { key: 'flashlightBattery', label: 'Flashlight Battery', min: 0, max: 100, step: 1, val: snapshot.inventory.flashlightBattery, unit: '%' },
          ] as const
        ).map((row) => (
          <div key={row.key} className="grid grid-cols-[128px_1fr_72px] items-center gap-2">
            <span className="text-[11px] text-[#bfd1be] truncate">{row.label}</span>
            <input
              type="range"
              min={row.min}
              max={row.max}
              step={row.step}
              value={row.val}
              onChange={(e) =>
                actions.setVitalsPatch({ [row.key]: parseFloat(e.target.value) })
              }
              className="accent-[#7fb382]"
            />
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={row.min}
                max={row.max}
                step={row.step}
                data-testid={`vital-input-${row.key}`}
                value={Number(row.val.toFixed(row.step < 1 ? 2 : 0))}
                onChange={(e) => {
                  const n = parseFloat(e.target.value);
                  if (Number.isFinite(n)) actions.setVitalsPatch({ [row.key]: n });
                }}
                className="w-14 px-1.5 py-0.5 rounded bg-black/45 border border-white/14 font-mono tabular-nums text-[11px] text-right text-[#eef5ec]"
              />
              <span className="text-[10px] text-[#8ca18b]">{row.unit}</span>
            </div>
          </div>
        ))}

        {snapshot.survival.poisons.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-1">
            <div className="text-[10.5px] uppercase tracking-wider text-rose-300">
              Active Toxins ({snapshot.survival.poisons.length})
            </div>
            {snapshot.survival.poisons.map((p, idx) => (
              <div
                key={`${p.kind}-${idx}`}
                className="flex justify-between font-mono text-[10.5px] text-rose-200 bg-rose-500/10 rounded px-2 py-1"
              >
                <span>{p.label}</span>
                <span>
                  {p.delayHours > 0
                    ? `onset in ${p.delayHours.toFixed(1)}h`
                    : `${p.remainingHours.toFixed(1)}h left · ${p.damagePerHour.toFixed(0)} dmg/h`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
