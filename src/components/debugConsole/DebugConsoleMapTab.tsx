import React from 'react';
import { MapPin } from 'lucide-react';
import { DebugActions, DebugSnapshot } from '../../game/debugTypes';

interface DebugConsoleMapTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
  teleportX: string;
  teleportZ: string;
  onTeleportXChange: (value: string) => void;
  onTeleportZChange: (value: string) => void;
}

export const DebugConsoleMapTab: React.FC<DebugConsoleMapTabProps> = ({
  snapshot,
  actions,
  teleportX,
  teleportZ,
  onTeleportXChange,
  onTeleportZChange,
}) => {
  const locations = [...snapshot.teleportLocations].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="shrink-0 rounded-md bg-[#0f1712] border border-white/10 p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
              Fog-of-War & Cartography
            </div>
            <div className="text-[11px] font-mono tabular-nums text-[#b9cab8] mt-0.5">
              Explored: {snapshot.discoveredPercent}%
            </div>
          </div>
          <button
            type="button"
            data-testid="reveal-whole-map-btn"
            onClick={() => actions.revealFullMap()}
            className="px-3 py-1.5 rounded bg-[#2d4a34] hover:bg-[#3a6043] border border-[#729e7a]/55 text-xs font-medium text-[#eef5ec] cursor-pointer whitespace-nowrap"
          >
            Reveal Whole Map (100%)
          </button>
        </div>

        <div className="pt-2 border-t border-white/8 flex items-center justify-between gap-3">
          <div className="text-[11px] text-[#b9cab8]">
            Navigation UI Style
          </div>
          <div
            data-testid="nav-ui-style-toggle"
            className="inline-flex rounded bg-black/45 border border-white/12 p-0.5 gap-0.5"
          >
            <button
              type="button"
              data-testid="nav-ui-style-arcade"
              onClick={() => actions.setNavigationUiStyle('arcade')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                snapshot.navigationUiStyle === 'arcade'
                  ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                  : 'text-[#9bb09a] hover:text-[#dce7da]'
              }`}
            >
              Arcade (GPS)
            </button>
            <button
              type="button"
              data-testid="nav-ui-style-realistic"
              onClick={() => actions.setNavigationUiStyle('realistic')}
              className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                snapshot.navigationUiStyle === 'realistic'
                  ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                  : 'text-[#9bb09a] hover:text-[#dce7da]'
              }`}
            >
              Realistic (Map & Compass)
            </button>
          </div>
        </div>

        {snapshot.navigationUiStyle === 'realistic' && (
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#b9cab8]">
                Always-Visible HUD Compass
              </div>
              <div className="text-[10px] text-[#8ca18b]">
                Off requires opening [M] map table to read your compass
              </div>
            </div>
            <div
              data-testid="always-show-compass-toggle"
              className="inline-flex rounded bg-black/45 border border-white/12 p-0.5 gap-0.5 shrink-0"
            >
              <button
                type="button"
                data-testid="always-show-compass-on"
                onClick={() => actions.setAlwaysShowCompass(true)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  snapshot.alwaysShowCompass
                    ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                    : 'text-[#9bb09a] hover:text-[#dce7da]'
                }`}
              >
                On
              </button>
              <button
                type="button"
                data-testid="always-show-compass-off"
                onClick={() => actions.setAlwaysShowCompass(false)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  !snapshot.alwaysShowCompass
                    ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                    : 'text-[#9bb09a] hover:text-[#dce7da]'
                }`}
              >
                Off (Map Table)
              </button>
            </div>
          </div>
        )}

        {snapshot.navigationUiStyle === 'realistic' && (
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#b9cab8]">
                Estonian Declination (+8.5° E)
              </div>
              <div className="text-[10px] text-[#8ca18b]">
                Shifts Magnetic North east of True/Grid North
              </div>
            </div>
            <div className="inline-flex rounded bg-black/45 border border-white/12 p-0.5 gap-0.5 shrink-0">
              <button
                type="button"
                data-testid="compass-declination-off"
                onClick={() => actions.setCompassDeclinationEnabled(false)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  !snapshot.compassDeclinationEnabled
                    ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                    : 'text-[#9bb09a] hover:text-[#dce7da]'
                }`}
              >
                0°
              </button>
              <button
                type="button"
                data-testid="compass-declination-on"
                onClick={() => actions.setCompassDeclinationEnabled(true)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  snapshot.compassDeclinationEnabled
                    ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                    : 'text-[#9bb09a] hover:text-[#dce7da]'
                }`}
              >
                +8.5° E
              </button>
            </div>
          </div>
        )}

        {snapshot.navigationUiStyle === 'realistic' && (
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#b9cab8]">
                Numeric Bearing Readout
              </div>
              <div className="text-[10px] text-[#8ca18b]">
                Hide digits to practice visual Red-in-the-Shed alignment
              </div>
            </div>
            <div className="inline-flex rounded bg-black/45 border border-white/12 p-0.5 gap-0.5 shrink-0">
              <button
                type="button"
                data-testid="compass-numeric-on"
                onClick={() => actions.setCompassShowNumericBearing(true)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  snapshot.compassShowNumericBearing
                    ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                    : 'text-[#9bb09a] hover:text-[#dce7da]'
                }`}
              >
                Shown
              </button>
              <button
                type="button"
                data-testid="compass-numeric-off"
                onClick={() => actions.setCompassShowNumericBearing(false)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer transition-colors ${
                  !snapshot.compassShowNumericBearing
                    ? 'bg-[#2d4a34] text-[#eef5ec] border border-[#729e7a]/55'
                    : 'text-[#9bb09a] hover:text-[#dce7da]'
                }`}
              >
                Hidden
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
          Custom Teleport Coordinates
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 flex-1">
            <span className="font-mono text-[#9bb09a]">X</span>
            <input
              type="number"
              data-testid="tp-x-input"
              value={teleportX}
              onChange={(e) => onTeleportXChange(e.target.value)}
              className="w-full px-2 py-1 rounded bg-black/45 border border-white/14 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5 flex-1">
            <span className="font-mono text-[#9bb09a]">Z</span>
            <input
              type="number"
              data-testid="tp-z-input"
              value={teleportZ}
              onChange={(e) => onTeleportZChange(e.target.value)}
              className="w-full px-2 py-1 rounded bg-black/45 border border-white/14 font-mono text-xs"
            />
          </label>
          <button
            type="button"
            data-testid="tp-custom-btn"
            onClick={() => {
              const nx = parseFloat(teleportX);
              const nz = parseFloat(teleportZ);
              if (Number.isFinite(nx) && Number.isFinite(nz)) {
                actions.teleportTo(nx, nz, `Custom (${nx.toFixed(0)}, ${nz.toFixed(0)})`);
              }
            }}
            className="px-3 py-1.5 rounded bg-[#243a2c] hover:bg-[#31503c] border border-white/12 text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            Teleport
          </button>
        </div>
      </div>

      <div className="min-h-24 flex-1 overflow-y-auto rounded-md bg-[#0f1712] border border-white/10 divide-y divide-white/8">
        {locations.map((loc) => (
          <div key={loc.id} className="p-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#9ec79f] shrink-0" />
              <div className="min-w-0">
                <div className="text-[11.5px] font-medium text-[#eef5ec] truncate">
                  {loc.label}
                </div>
                <div className="text-[10px] font-mono tabular-nums text-[#8ca18b]">
                  [{loc.kind}] X {loc.x.toFixed(1)}, Z {loc.z.toFixed(1)}
                </div>
              </div>
            </div>
            <button
              type="button"
              data-testid={`tp-loc-${loc.id}`}
              onClick={() => actions.teleportTo(loc.x, loc.z, loc.label)}
              className="px-2.5 py-1 rounded bg-[#1d2e23] hover:bg-[#2b4434] border border-white/12 text-[11px] font-medium cursor-pointer shrink-0 whitespace-nowrap"
            >
              Teleport
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
