import React from 'react';
import { DebugActions, DebugSnapshot } from '../../game/debugTypes';
import { SpawnTargetMode } from './spawnCatalog';

interface DebugConsoleInspectorTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
  onSpawnEntry: (spawnId: string, mode: SpawnTargetMode) => void;
}

export const DebugConsoleInspectorTab: React.FC<DebugConsoleInspectorTabProps> = ({
  snapshot,
  actions,
  onSpawnEntry,
}) => {
  const activeHit =
    snapshot.pickTargetActive && snapshot.pickedHit
      ? snapshot.pickedHit
      : snapshot.centerHit ?? snapshot.pickedHit;

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            Cursor / Aim Target Inspector
          </span>
          <span className="text-[10.5px] font-mono text-[#9bb09a]">
            {snapshot.pickTargetActive
              ? 'Click viewport to inspect point'
              : 'Tracking center reticle'}
          </span>
        </div>

        {activeHit ? (
          <div className="space-y-2 font-mono tabular-nums text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="px-1.5 py-0.5 rounded bg-[#1a2b20] border border-[#5d8767]/40 text-[#b7e2ba] uppercase text-[10px]">
                {activeHit.layer}
              </span>
              <span className="text-xs font-sans font-semibold text-[#f3f8f1] truncate flex-1">
                {activeHit.name}
              </span>
              <span className="text-[#9bb09a]">{activeHit.distanceM.toFixed(2)}m</span>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-1 bg-black/25 rounded p-2">
              <div className="text-[#8ea38d]">Hit Point (X, Y, Z)</div>
              <div className="text-right">
                {activeHit.point.x.toFixed(2)}, {activeHit.point.y.toFixed(2)},{' '}
                {activeHit.point.z.toFixed(2)}
              </div>
              <div className="text-[#8ea38d]">Terrain Y / Slope</div>
              <div className="text-right">
                {activeHit.terrainY.toFixed(2)}m / {activeHit.slopeDeg.toFixed(1)}°
              </div>
              <div className="text-[#8ea38d]">Surface Material</div>
              <div className="text-right">{activeHit.surfaceMaterial}</div>
              <div className="text-[#8ea38d]">Water Depth / Basin</div>
              <div className="text-right">
                {activeHit.waterDepthM.toFixed(2)}m ({activeHit.inWaterBasin ? 'Bog' : 'Dry'})
              </div>
              <div className="text-[#8ea38d]">Road Distance</div>
              <div className="text-right">{activeHit.roadDistanceM.toFixed(1)}m</div>
              <div className="text-[#8ea38d]">Shelter / Campfire</div>
              <div className="text-right">
                {activeHit.shelterLabel ?? activeHit.shelterQuality} ·{' '}
                {Math.round(activeHit.nearCampfireFactor * 100)}%
              </div>
            </div>

            {activeHit.biomeWeights.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {activeHit.biomeWeights.map((bw) => (
                  <span
                    key={bw.id}
                    className="px-1.5 py-0.5 rounded bg-white/6 text-[10px] text-[#cfe0ce]"
                  >
                    {bw.label}: {Math.round(bw.weight * 100)}%
                  </span>
                ))}
              </div>
            )}

            {Object.keys(activeHit.meta).length > 0 && (
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 border-t border-white/10 pt-1.5 text-[10.5px]">
                {Object.entries(activeHit.meta).map(([k, v]) => (
                  <React.Fragment key={k}>
                    <span className="text-[#879b86]">{k}</span>
                    <span className="text-right text-[#dce8da] truncate">{String(v)}</span>
                  </React.Fragment>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  actions.teleportTo(
                    activeHit.point.x,
                    activeHit.point.z,
                    `Hit (${activeHit.point.x.toFixed(0)}, ${activeHit.point.z.toFixed(0)})`
                  )
                }
                className="px-2.5 py-1 rounded bg-[#1d2e23] hover:bg-[#2a4233] border border-white/12 text-[#e6efe5] cursor-pointer whitespace-nowrap"
              >
                Teleport to Hit
              </button>
              <button
                type="button"
                onClick={() => onSpawnEntry(snapshot.selectedSpawnId, 'picked')}
                className="px-2.5 py-1 rounded bg-[#1d2e23] hover:bg-[#2a4233] border border-white/12 text-[#e6efe5] cursor-pointer whitespace-nowrap"
              >
                Spawn Selected Here
              </button>
            </div>
          </div>
        ) : (
          <div className="text-[#8fa38e]">
            No raycast target in range. Enable Pick Target and click ground, water, trees, or structures.
          </div>
        )}
      </div>

      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2.5">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
          Player State & Traversal Cheats
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => actions.setGodMode(!snapshot.godMode)}
            className={`px-3 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap ${
              snapshot.godMode
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-[#17231c] border-white/12 text-[#d5e3d4]'
            }`}
          >
            God Mode: {snapshot.godMode ? 'ACTIVE' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => actions.setNoClip(!snapshot.noClip)}
            className={`px-3 py-1.5 rounded border text-xs font-medium cursor-pointer whitespace-nowrap ${
              snapshot.noClip
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                : 'bg-[#17231c] border-white/12 text-[#d5e3d4]'
            }`}
          >
            No-Clip / Fly: {snapshot.noClip ? 'ACTIVE (Space/C)' : 'OFF'}
          </button>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#17231c] border border-white/12 cursor-pointer">
            <input
              type="checkbox"
              checked={snapshot.autoSpawnOnPick}
              onChange={(e) => actions.setAutoSpawnOnPick(e.target.checked)}
              className="accent-[#7fb382]"
            />
            <span>Auto-spawn on Pick Click</span>
          </label>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#a9bca8]">Walk Speed Multiplier</span>
            <span className="font-mono tabular-nums text-[#eef5ec]">
              {snapshot.moveSpeedMultiplier.toFixed(2)}x
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0.25}
              max={6}
              step={0.25}
              value={snapshot.moveSpeedMultiplier}
              onChange={(e) => actions.setMoveSpeedMultiplier(parseFloat(e.target.value))}
              className="flex-1 accent-[#7fb382]"
            />
            {[0.5, 1, 2, 4].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => actions.setMoveSpeedMultiplier(m)}
                className={`px-2 py-0.5 rounded border font-mono text-[10.5px] cursor-pointer ${
                  Math.abs(snapshot.moveSpeedMultiplier - m) < 0.05
                    ? 'bg-[#2d4834] border-[#7fb382] text-white'
                    : 'bg-[#16221b] border-white/12 text-[#b9cab8]'
                }`}
              >
                {m}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
