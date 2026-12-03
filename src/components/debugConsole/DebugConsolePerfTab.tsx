import React from 'react';
import { DebugActions, DebugSnapshot, WaterDebugMode } from '../../game/debugTypes';
import { PERF_CAPTURE_SECONDS } from '../../game/perfCapture';
import { useLanguage } from '../../i18n/i18n';
import { DebugConsolePerfGraphs, DebugConsoleSubsystemBreakdown } from './DebugConsolePerfGraphs';

interface DebugConsolePerfTabProps {
  snapshot: DebugSnapshot;
  actions: DebugActions;
  copiedDump: boolean;
  captureCopyResult: 'copied' | 'failed' | null;
  onToggleCapture: () => void;
  onCopyCapture: () => void;
  onCopyDump: () => void;
}

export const DebugConsolePerfTab: React.FC<DebugConsolePerfTabProps> = ({
  snapshot,
  actions,
  copiedDump,
  captureCopyResult,
  onToggleCapture,
  onCopyCapture,
  onCopyDump,
}) => {
  const { t } = useLanguage();
  const capture = snapshot.perfCapture;
  const perf = snapshot.perf;

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#9ec79f]">
            {t('perf.focusedCapture')}
          </span>
          <span role="status" data-testid="perf-capture-status" className="font-mono text-[10.5px] text-[#b8cbb7]">
            {capture.recording
              ? t('perf.recording', { seconds: capture.seconds.toFixed(1), limit: PERF_CAPTURE_SECONDS })
              : capture.frames > 0
                ? t('perf.captured', { frames: capture.frames, seconds: capture.seconds.toFixed(1) })
                : ''}
          </span>
        </div>
        <p className="text-[11px] text-[#9eb39d]">
          {t('perf.captureHelp', { seconds: PERF_CAPTURE_SECONDS })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleCapture}
            data-testid="perf-capture-toggle"
            className="px-2.5 py-1.5 rounded bg-[#1d2e23] border border-emerald-500/35 text-[11px] cursor-pointer"
          >
            {capture.recording ? t('perf.stopCapture') : t('perf.startCapture')}
          </button>
          <button
            type="button"
            onClick={() => void onCopyCapture()}
            disabled={capture.recording || capture.frames === 0}
            data-testid="perf-capture-copy"
            className="px-2.5 py-1.5 rounded bg-[#1d2e23] border border-white/12 text-[11px] cursor-pointer disabled:opacity-50 disabled:cursor-default"
          >
            {captureCopyResult === 'copied' ? t('perf.copiedCapture') : t('perf.copyCapture')}
          </button>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#b8cbb7]">
            <input
              type="checkbox"
              checked={snapshot.perfReflectionsEnabled}
              disabled={capture.recording}
              onChange={event => actions.setPerfReflectionsEnabled(event.currentTarget.checked)}
              data-testid="perf-reflection-toggle"
              className="accent-emerald-500"
            />
            {t('perf.bogReflections')}
          </label>
        </div>
        {captureCopyResult === 'failed' && (
          <p role="status" className="text-[11px] text-amber-300">{t('perf.copyFailed')}</p>
        )}
      </div>

      {snapshot.waterSim && (
        <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[10px] uppercase tracking-wider text-[#9eb39d]">
              Water GPU Simulation
            </div>
            <div className="font-mono text-[10.5px] text-[#b8cbb7] tabular-nums">
              {snapshot.waterSim.enabled
                ? `${snapshot.waterSim.resolution}×${snapshot.waterSim.resolution} / ${snapshot.waterSim.span}m (${(snapshot.waterSim.cellSize * 100).toFixed(2)}cm) · obs=${snapshot.waterSim.activeObstacles} · imp=${snapshot.waterSim.activeImpulses} · ${snapshot.waterSim.waterSimMs.toFixed(2)}ms · spray=${snapshot.waterSim.splashParticles}${snapshot.waterSim.hasStreamFlow ? ' · stream' : ''}`
                : snapshot.waterSim.gpuSupported
                  ? 'Disabled'
                  : 'Unsupported (fallback)'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[#b8cbb7]">
              <input
                type="checkbox"
                checked={snapshot.waterSim.enabled}
                disabled={!snapshot.waterSim.gpuSupported}
                onChange={event => actions.setWaterSimEnabled(event.currentTarget.checked)}
                data-testid="water-sim-toggle"
                className="accent-emerald-500"
              />
              GPU Water Sim
            </label>
            <button
              type="button"
              onClick={() => actions.triggerTestWaterRipple()}
              disabled={!snapshot.waterSim.enabled}
              data-testid="water-sim-test-ripple"
              className="px-2.5 py-1 rounded bg-sky-700/75 hover:bg-sky-600/80 border border-sky-300/20 text-[11px] cursor-pointer disabled:opacity-45 disabled:cursor-default"
            >
              Drop Test Ripple
            </button>
            <button
              type="button"
              onClick={() => actions.toggleTestWaterObstacle()}
              disabled={!snapshot.waterSim.enabled}
              data-testid="water-sim-test-obstacle"
              className={`px-2.5 py-1 rounded border text-[11px] cursor-pointer disabled:opacity-45 disabled:cursor-default ${
                snapshot.waterSim.testObstacleActive
                  ? 'bg-amber-600/80 hover:bg-amber-500/80 border-amber-300/30 text-white'
                  : 'bg-[#1d2e23] hover:bg-[#2a4233] border-white/12 text-[#d8e6d7]'
              }`}
            >
              {snapshot.waterSim.testObstacleActive ? 'Remove Test Obstacle' : 'Place Test Obstacle'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] uppercase tracking-wider text-[#9eb39d] mr-1">
              PIP View:
            </span>
            {(['off', 'height', 'normals', 'obstacles', 'foam', 'velocity'] as WaterDebugMode[]).map(mode => (
              <button
                key={mode}
                type="button"
                onClick={() => actions.setWaterDebugMode(mode)}
                data-testid={`water-debug-mode-${mode}`}
                className={`px-2 py-0.5 rounded text-[10.5px] font-mono cursor-pointer border ${
                  snapshot.waterDebugMode === mode
                    ? 'bg-emerald-600/80 border-emerald-300/35 text-white'
                    : 'bg-[#16221b] hover:bg-[#1f3126] border-white/10 text-[#b8cbb7]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      )}

      {perf ? (
        <>
          <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#9eb39d]">
                Active Bottleneck Classification
              </div>
              <div
                data-testid="debug-perf-bottleneck"
                className="font-mono text-xs font-semibold text-[#f3d488] mt-0.5"
              >
                {perf.bottleneck}
              </div>
            </div>
            <button
              type="button"
              onClick={onCopyDump}
              className="px-2.5 py-1.5 rounded bg-[#1d2e23] hover:bg-[#2a4233] border border-white/12 text-[11px] cursor-pointer whitespace-nowrap"
            >
              {copiedDump ? 'Copied!' : 'Copy Perf Dump'}
            </button>
          </div>

          <DebugConsolePerfGraphs perf={perf} />

          <DebugConsoleSubsystemBreakdown perf={perf} />

          <div className="rounded-md bg-[#0f1712] border border-white/10 p-3 grid grid-cols-3 gap-2 font-mono tabular-nums text-[10.5px]">
            <div>
              <div className="text-[#8ba08a]">Draw Calls</div>
              <div>{perf.calls}</div>
            </div>
            <div>
              <div className="text-[#8ba08a]">Triangles</div>
              <div>{perf.triangles.toLocaleString()}</div>
            </div>
            <div>
              <div className="text-[#8ba08a]">Chunks (L0/L1/L2)</div>
              <div>
                {perf.visibleChunks} ({perf.lodCounts.join('/')})
              </div>
            </div>
            <div>
              <div className="text-[#8ba08a]">Trees / Foliage</div>
              <div>
                {perf.treesRendered} / {perf.foliageRendered}
              </div>
            </div>
            <div>
              <div className="text-[#8ba08a]">Grass / CullDist</div>
              <div>
                {perf.grassCount} / {perf.fogCullDist.toFixed(0)}m
              </div>
            </div>
            <div>
              <div className="text-[#8ba08a]">Res / Heap</div>
              <div>
                {perf.pixelRatio.toFixed(2)}x ·{' '}
                {perf.jsHeapMB !== null ? `${perf.jsHeapMB.toFixed(0)}MB` : 'n/a'}
              </div>
            </div>
          </div>
        </>
      ) : (
        <div className="text-[#9bb09a]">Collecting performance telemetry...</div>
      )}
    </div>
  );
};
