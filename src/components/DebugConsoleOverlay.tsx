import React, { useState } from 'react';
import { DebugActions, DebugSnapshot } from '../game/debugTypes';
import {
  DebugConsoleHeader,
  DebugConsoleLiveControls,
  DebugConsoleTabStrip,
} from './debugConsole/DebugConsoleChrome';
import type { DebugTab } from './debugConsole/DebugConsoleChrome';
import { DebugConsoleEventsTab } from './debugConsole/DebugConsoleEventsTab';
import type { DebugEventSourceFilter } from './debugConsole/DebugConsoleEventsTab';
import { DebugConsoleInspectorTab } from './debugConsole/DebugConsoleInspectorTab';
import { DebugConsoleMapTab } from './debugConsole/DebugConsoleMapTab';
import { DebugConsolePackTab } from './debugConsole/DebugConsolePackTab';
import { DebugConsolePerfTab } from './debugConsole/DebugConsolePerfTab';
import { DebugConsoleSpawnTab } from './debugConsole/DebugConsoleSpawnTab';
import { DebugConsoleTimeTab } from './debugConsole/DebugConsoleTimeTab';
import { DebugConsoleVitalsTab } from './debugConsole/DebugConsoleVitalsTab';
import type { SpawnCategoryFilter, SpawnTargetMode } from './debugConsole/spawnCatalog';

interface DebugConsoleOverlayProps {
  open: boolean;
  snapshot: DebugSnapshot | null;
  actions: DebugActions | null;
  onClose: () => void;
}

export const DebugConsoleOverlay: React.FC<DebugConsoleOverlayProps> = ({
  open,
  snapshot,
  actions,
  onClose,
}) => {
  const [tab, setTab] = useState<DebugTab>('inspector');
  const [spawnFilter, setSpawnFilter] = useState('');
  const [spawnCat, setSpawnCat] = useState<SpawnCategoryFilter>('all');
  const [spawnScale, setSpawnScale] = useState(1.0);
  const [spawnFeedback, setSpawnFeedback] = useState<string | null>(null);
  const [packFilter, setPackFilter] = useState('');
  const [eventSourceFilter, setEventSourceFilter] = useState<DebugEventSourceFilter>('all');
  const [eventTextFilter, setEventTextFilter] = useState('');
  const [tpX, setTpX] = useState('0');
  const [tpZ, setTpZ] = useState('0');
  const [copiedDump, setCopiedDump] = useState(false);
  const [captureCopyResult, setCaptureCopyResult] = useState<'copied' | 'failed' | null>(null);

  if (!open || !snapshot || !actions) return null;

  const handleSpawn = (spawnId: string, mode: SpawnTargetMode): void => {
    actions.setSelectedSpawnId(spawnId);
    const res = actions.spawnEntry(spawnId, mode, { scale: spawnScale });
    setSpawnFeedback(res.message);
  };

  const handleCopyDump = () => {
    const txt = actions.dumpPerfText();
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(txt);
    }
    setCopiedDump(true);
    window.setTimeout(() => setCopiedDump(false), 1800);
  };

  const capture = snapshot.perfCapture;
  const toggleCapture = () => {
    setCaptureCopyResult(null);
    if (capture.recording) actions.stopPerfCapture();
    else actions.startPerfCapture();
  };
  const copyCapture = async () => {
    try {
      await navigator.clipboard.writeText(actions.dumpPerfCaptureText());
      setCaptureCopyResult('copied');
    } catch {
      setCaptureCopyResult('failed');
    }
  };

  return (
    <div
      data-testid="debug-console-overlay"
      className="fixed top-4 left-4 z-40 w-[572px] max-w-[95vw] h-[calc(100vh-2rem)] flex flex-col rounded-lg bg-[#090e0b]/95 border border-[#6e997a]/45 shadow-[0_22px_55px_rgba(0,0,0,0.78)] text-[#e5eee3] select-text"
    >
      <DebugConsoleHeader snapshot={snapshot} onClose={onClose} />
      <DebugConsoleLiveControls snapshot={snapshot} actions={actions} />
      <DebugConsoleTabStrip activeTab={tab} onSelectTab={setTab} />

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {tab === 'inspector' && (
          <DebugConsoleInspectorTab
            snapshot={snapshot}
            actions={actions}
            onSpawnEntry={handleSpawn}
          />
        )}

        {tab === 'vitals' && <DebugConsoleVitalsTab snapshot={snapshot} actions={actions} />}

        {tab === 'pack' && (
          <DebugConsolePackTab
            snapshot={snapshot}
            actions={actions}
            packFilter={packFilter}
            onPackFilterChange={setPackFilter}
          />
        )}

        {tab === 'spawn' && (
          <DebugConsoleSpawnTab
            snapshot={snapshot}
            actions={actions}
            spawnFilter={spawnFilter}
            onSpawnFilterChange={setSpawnFilter}
            spawnCategory={spawnCat}
            onSpawnCategoryChange={setSpawnCat}
            spawnScale={spawnScale}
            onSpawnScaleChange={setSpawnScale}
            spawnFeedback={spawnFeedback}
            onSpawnEntry={handleSpawn}
          />
        )}

        {tab === 'time' && <DebugConsoleTimeTab snapshot={snapshot} actions={actions} />}

        {tab === 'events' && (
          <DebugConsoleEventsTab
            snapshot={snapshot}
            actions={actions}
            eventSourceFilter={eventSourceFilter}
            onEventSourceFilterChange={setEventSourceFilter}
            eventTextFilter={eventTextFilter}
            onEventTextFilterChange={setEventTextFilter}
          />
        )}

        {tab === 'perf' && (
          <DebugConsolePerfTab
            snapshot={snapshot}
            actions={actions}
            copiedDump={copiedDump}
            captureCopyResult={captureCopyResult}
            onToggleCapture={toggleCapture}
            onCopyCapture={copyCapture}
            onCopyDump={handleCopyDump}
          />
        )}

        {tab === 'map' && (
          <DebugConsoleMapTab
            snapshot={snapshot}
            actions={actions}
            teleportX={tpX}
            teleportZ={tpZ}
            onTeleportXChange={setTpX}
            onTeleportZChange={setTpZ}
          />
        )}
      </div>
    </div>
  );
};
