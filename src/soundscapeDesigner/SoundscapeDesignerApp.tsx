import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Cpu,
  FileAudio,
  FileCode2,
  Footprints,
  Headphones,
  Home,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  Sliders,
  Undo2,
  Volume2,
  VolumeX,
  Waves,
  Zap,
} from 'lucide-react';
import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import { normalizeAndValidateConfig } from '../soundscape/configSchema';
import type {
  BiomeId,
  DiagnosticsSnapshot,
  SoundscapeConfig,
  ValidationIssue,
} from '../soundscape/types';
import { AssetEditor } from './components/AssetEditor';
import { BiomeEditor, MusicEditor } from './components/BiomeAndMusicEditors';
import { BTN_PRIMARY, BTN_SECONDARY, INPUT_CLASS } from './components/FieldPrimitives';
import { LiveSimulatorPanel } from './components/LiveSimulatorPanel';
import { SaveConfigModal } from './components/SaveConfigModal';
import { SoundEditor } from './components/SoundEditor';
import {
  AcousticEditor,
  BusEditor,
  DisturbanceEditor,
  EngineAndToolsEditor,
  MaterialEditor,
  ReactionEditor,
} from './components/WorldRuleEditors';
import {
  computeConfigUsage,
  createDefaultAcoustic,
  createDefaultAsset,
  createDefaultBiome,
  createDefaultBus,
  createDefaultDisturbance,
  createDefaultMaterial,
  createDefaultMusic,
  createDefaultReaction,
  createDefaultSound,
  renameAssetIdReferences,
  renameSoundIdReferences,
  type DesignerSection,
  type DiskAudioFile,
} from './configHelpers';
import {
  getChangedConfigFiles,
  serializeAllSoundscapeFiles,
} from './configSerializer';
import {
  checkDesignerApiHealth,
  fetchConfigFromDisk,
  fetchDiskAudioFiles,
  probeAudioFileDurations,
  saveConfigFilesToDisk,
} from './designerApi';
import { DesignerLiveEngineController } from './liveEngineController';
import {
  buildContextPatchFromSensitivity,
  createDefaultSimulationState,
  createEmptySensitivitySummary,
  extractSensitivitiesForBiome,
  extractSensitivitiesForCondition,
  extractSensitivitiesForSound,
  getDefaultSurfaceForBiome,
  getWeatherDefaults,
  type ContextSensitivitySummary,
  type DesignerSimulationState,
} from './simulationContext';

const SECTIONS: Array<{
  id: DesignerSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'biomes', label: 'Biomes', icon: Compass },
  { id: 'sounds', label: 'Sounds', icon: Waves },
  { id: 'assets', label: 'Assets', icon: FileAudio },
  { id: 'music', label: 'Music', icon: Music },
  { id: 'materials', label: 'Materials', icon: Footprints },
  { id: 'acoustics', label: 'Acoustics', icon: Home },
  { id: 'buses', label: 'Buses', icon: Sliders },
  { id: 'disturbances', label: 'Disturbances', icon: ShieldAlert },
  { id: 'reactions', label: 'Reactions', icon: Zap },
  { id: 'engine', label: 'Engine & JSON', icon: Cpu },
];

export const SoundscapeDesignerApp: React.FC = () => {
  const [baselineConfig, setBaselineConfig] = useState<SoundscapeConfig>(() =>
    structuredClone(DEFAULT_SOUNDSCAPE_CONFIG)
  );
  const [config, setConfig] = useState<SoundscapeConfig>(() =>
    structuredClone(DEFAULT_SOUNDSCAPE_CONFIG)
  );
  const [undoStack, setUndoStack] = useState<SoundscapeConfig[]>([]);
  const [redoStack, setRedoStack] = useState<SoundscapeConfig[]>([]);

  const [section, setSection] = useState<DesignerSection>('biomes');
  const [selectedIds, setSelectedIds] = useState<Record<DesignerSection, string>>({
    biomes: DEFAULT_SOUNDSCAPE_CONFIG.biomes.find((b) => b.id === 'meadow')?.id ?? DEFAULT_SOUNDSCAPE_CONFIG.biomes[0]?.id ?? '',
    sounds: DEFAULT_SOUNDSCAPE_CONFIG.sounds[0]?.id ?? '',
    assets: DEFAULT_SOUNDSCAPE_CONFIG.assets[0]?.id ?? '',
    music: DEFAULT_SOUNDSCAPE_CONFIG.music[0]?.id ?? '',
    materials: DEFAULT_SOUNDSCAPE_CONFIG.materials[0]?.id ?? '',
    acoustics: DEFAULT_SOUNDSCAPE_CONFIG.acoustics[0]?.id ?? '',
    buses: DEFAULT_SOUNDSCAPE_CONFIG.buses[0]?.id ?? '',
    disturbances: DEFAULT_SOUNDSCAPE_CONFIG.disturbances[0]?.id ?? '',
    reactions: DEFAULT_SOUNDSCAPE_CONFIG.reactions[0]?.id ?? '',
    engine: 'engine',
  });
  const [listFilter, setListFilter] = useState('');
  const [assetQuickFilter, setAssetQuickFilter] = useState<'all' | 'missing' | 'unused' | 'no-duration'>('all');

  const [simState, setSimState] = useState<DesignerSimulationState>(() => {
    const defaults = createDefaultSimulationState();
    try {
      const saved = window.localStorage.getItem('metsavaikus_soundscape_designer_sim_v1');
      if (!saved) return defaults;
      const parsed = JSON.parse(saved) as Partial<DesignerSimulationState>;
      return {
        ...defaults,
        ...parsed,
        featureDistances: {
          ...defaults.featureDistances,
          ...(parsed.featureDistances ?? {}),
        },
      };
    } catch {
      return defaults;
    }
  });
  const [isAudioRunning, setIsAudioRunning] = useState(false);
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [apiAvailable, setApiAvailable] = useState(false);
  const [canReloadFromDisk, setCanReloadFromDisk] = useState(false);
  const [configDir, setConfigDir] = useState<string | undefined>(undefined);
  const [diskFiles, setDiskFiles] = useState<DiskAudioFile[]>([]);
  const [showIssuesDrawer, setShowIssuesDrawer] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloadingFromDisk, setReloadingFromDisk] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  const controllerRef = useRef<DesignerLiveEngineController | null>(null);

  const pushToast = useCallback((kind: 'ok' | 'warn' | 'err', text: string) => {
    setToast({ kind, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    try {
      window.localStorage.setItem('metsavaikus_soundscape_designer_sim_v1', JSON.stringify(simState));
    } catch {
      return;
    }
  }, [simState]);

  useEffect(() => {
    let active = true;
    void checkDesignerApiHealth().then(async (health) => {
      if (!active) return;
      setApiAvailable(health.available);
      setCanReloadFromDisk(health.canReloadFromDisk);
      setConfigDir(health.configDir);
      if (health.available) {
        try {
          const files = await fetchDiskAudioFiles();
          if (active) setDiskFiles(files);
        } catch {
          if (active) setDiskFiles([]);
        }
        if (health.canReloadFromDisk) {
          try {
            const freshConfig = await fetchConfigFromDisk();
            if (active) {
              setBaselineConfig(structuredClone(freshConfig));
              setConfig(structuredClone(freshConfig));
            }
          } catch {
            return;
          }
        }
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const controller = new DesignerLiveEngineController(
      DEFAULT_SOUNDSCAPE_CONFIG,
      simState,
      (diag, liveHour) => {
        setSnapshot(diag);
        setSimState((prev) =>
          Math.abs(prev.timeOfDayHours - liveHour) > 0.015
            ? { ...prev, timeOfDayHours: liveHour }
            : prev
        );
      },
      true
    );
    controllerRef.current = controller;
    setSnapshot(controller.getDiagnosticsSnapshot());
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  const validation = useMemo(() => normalizeAndValidateConfig(config), [config]);
  const errorIssues = useMemo(
    () => validation.issues.filter((i) => i.severity === 'error'),
    [validation.issues]
  );
  const warningIssues = useMemo(
    () => validation.issues.filter((i) => i.severity === 'warning'),
    [validation.issues]
  );

  const usage = useMemo(() => computeConfigUsage(config, diskFiles), [config, diskFiles]);
  const allSerializedFiles = useMemo(() => serializeAllSoundscapeFiles(config), [config]);
  const changedFiles = useMemo(
    () => getChangedConfigFiles(baselineConfig, config),
    [baselineConfig, config]
  );
  const dirtyFileCount = Object.keys(changedFiles).length;

  useEffect(() => {
    if (dirtyFileCount === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirtyFileCount]);

  useEffect(() => {
    controllerRef.current?.reloadConfig(config);
  }, [config]);

  const applyConfigEdit = useCallback(
    (updater: (prev: SoundscapeConfig) => SoundscapeConfig) => {
      setConfig((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setUndoStack((stack) => [...stack.slice(-39), prev]);
        setRedoStack([]);
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setConfig((cur) => {
        setRedoStack((r) => [...r, cur]);
        return previous;
      });
      return stack.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1];
      setConfig((cur) => {
        setUndoStack((u) => [...u, cur]);
        return next;
      });
      return stack.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (
          document.activeElement?.tagName === 'INPUT' ||
          document.activeElement?.tagName === 'TEXTAREA'
        ) {
          return;
        }
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const updateSim = useCallback((patch: Partial<DesignerSimulationState>) => {
    setSimState((prev) => {
      const next = { ...prev, ...patch };
      controllerRef.current?.updateSimulationState(next);
      return next;
    });
  }, []);

  const toggleLiveAudio = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (ctrl.isRunning()) {
      ctrl.pause();
      setIsAudioRunning(false);
    } else {
      ctrl.start();
      setIsAudioRunning(true);
    }
  }, []);

  const ensureAudioStarted = useCallback(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (!ctrl.isRunning()) {
      ctrl.start();
      setIsAudioRunning(true);
    }
  }, []);

  const selectItem = useCallback(
    (targetSection: DesignerSection, id: string) => {
      setSection(targetSection);
      setSelectedIds((prev) => ({ ...prev, [targetSection]: id }));
      if (targetSection === 'biomes' && id) {
        updateSim({
          biome: id as BiomeId,
          secondaryBiome: null,
          secondaryBiomeWeight: 0,
          surfaceMaterial: getDefaultSurfaceForBiome(id as BiomeId),
        });
      }
    },
    [updateSim]
  );

  const selectedId = selectedIds[section];

  const activeSensitivities: ContextSensitivitySummary = useMemo(() => {
    if (section === 'biomes' && selectedId) {
      return extractSensitivitiesForBiome(selectedId as BiomeId, config);
    }
    if (section === 'sounds') {
      const s = config.sounds.find((item) => item.id === selectedId);
      if (s) return extractSensitivitiesForSound(s);
    }
    if (section === 'music') {
      const m = config.music.find((item) => item.id === selectedId);
      if (m) return extractSensitivitiesForCondition(m.conditions);
    }
    if (section === 'reactions') {
      const rx = config.reactions.find((item) => item.id === selectedId);
      if (rx) {
        const s = extractSensitivitiesForCondition(rx.scheduleConditions, [rx.event]);
        const e = extractSensitivitiesForCondition(rx.executeConditions);
        return {
          ...s,
          hasTime: s.hasTime || e.hasTime,
          timeWindows: [...s.timeWindows, ...e.timeWindows],
          expectsNight: s.expectsNight ?? e.expectsNight,
          hasWeather: s.hasWeather || e.hasWeather,
          weatherTypes: Array.from(new Set([...s.weatherTypes, ...e.weatherTypes])),
          hasBiome: s.hasBiome || e.hasBiome,
          biomes: Array.from(new Set([...s.biomes, ...e.biomes])),
        };
      }
    }
    return createEmptySensitivitySummary();
  }, [section, selectedId, config]);

  const handleAddItem = () => {
    const firstAssetId = config.assets[0]?.id ?? '';
    switch (section) {
      case 'biomes': {
        const nextBiome = createDefaultBiome(config.biomes.map((b) => b.id));
        applyConfigEdit((prev) => ({ ...prev, biomes: [...prev.biomes, nextBiome] }));
        selectItem('biomes', nextBiome.id);
        break;
      }
      case 'sounds': {
        const nextSound = createDefaultSound(
          config.sounds.map((s) => s.id),
          firstAssetId
        );
        applyConfigEdit((prev) => ({ ...prev, sounds: [...prev.sounds, nextSound] }));
        selectItem('sounds', nextSound.id);
        break;
      }
      case 'assets': {
        const nextAsset = createDefaultAsset(config.assets.map((a) => a.id));
        applyConfigEdit((prev) => ({ ...prev, assets: [...prev.assets, nextAsset] }));
        selectItem('assets', nextAsset.id);
        break;
      }
      case 'music': {
        const nextMusic = createDefaultMusic(
          config.music.map((m) => m.id),
          firstAssetId
        );
        applyConfigEdit((prev) => ({ ...prev, music: [...prev.music, nextMusic] }));
        selectItem('music', nextMusic.id);
        break;
      }
      case 'materials': {
        const nextMat = createDefaultMaterial(config.materials.map((m) => m.id));
        applyConfigEdit((prev) => ({ ...prev, materials: [...prev.materials, nextMat] }));
        selectItem('materials', nextMat.id);
        break;
      }
      case 'acoustics': {
        const nextAc = createDefaultAcoustic(config.acoustics.map((a) => a.id));
        applyConfigEdit((prev) => ({ ...prev, acoustics: [...prev.acoustics, nextAc] }));
        selectItem('acoustics', nextAc.id);
        break;
      }
      case 'buses': {
        const nextBus = createDefaultBus(config.buses.map((b) => b.id));
        applyConfigEdit((prev) => ({ ...prev, buses: [...prev.buses, nextBus] }));
        selectItem('buses', nextBus.id);
        break;
      }
      case 'disturbances': {
        const nextDist = createDefaultDisturbance(config.disturbances.map((d) => d.id));
        applyConfigEdit((prev) => ({ ...prev, disturbances: [...prev.disturbances, nextDist] }));
        selectItem('disturbances', nextDist.id);
        break;
      }
      case 'reactions': {
        const nextRx = createDefaultReaction(config.reactions.map((r) => r.id));
        applyConfigEdit((prev) => ({ ...prev, reactions: [...prev.reactions, nextRx] }));
        selectItem('reactions', nextRx.id);
        break;
      }
      case 'engine':
        break;
    }
  };

  const writeFilesToDisk = useCallback(
    async (filesToWrite: Partial<Record<keyof typeof allSerializedFiles, string>>) => {
      const names = Object.keys(filesToWrite);
      if (names.length === 0) {
        pushToast('ok', 'All config files are already up to date on disk.');
        return;
      }
      setSaving(true);
      const res = await saveConfigFilesToDisk(filesToWrite);
      setSaving(false);
      if (res.ok) {
        setBaselineConfig(structuredClone(config));
        setLastSavedAt(res.savedAt ?? new Date().toISOString());
        setShowSaveModal(false);
        pushToast(
          'ok',
          `Saved ${res.written?.join(', ') ?? names.join(', ')} to src/config/soundscape/`
        );
      } else {
        pushToast('err', `Save failed: ${res.error ?? 'Unknown error'}`);
      }
    },
    [config, pushToast]
  );

  const handleSaveToDisk = useCallback(async () => {
    if (!apiAvailable) {
      setShowSaveModal(true);
      return;
    }
    if (dirtyFileCount === 0) {
      pushToast('ok', 'All config files are already up to date on disk.');
      return;
    }
    if (errorIssues.length > 0) {
      setShowSaveModal(true);
      return;
    }
    await writeFilesToDisk(changedFiles);
  }, [apiAvailable, dirtyFileCount, errorIssues.length, changedFiles, writeFilesToDisk, pushToast]);

  const handleSaveAllFiles = useCallback(async () => {
    await writeFilesToDisk(allSerializedFiles);
  }, [allSerializedFiles, writeFilesToDisk]);

  const handleReloadFromDisk = useCallback(async () => {
    if (!canReloadFromDisk) return;
    setReloadingFromDisk(true);
    try {
      const [freshConfig, freshFiles] = await Promise.all([
        fetchConfigFromDisk(),
        fetchDiskAudioFiles().catch(() => diskFiles),
      ]);
      setBaselineConfig(structuredClone(freshConfig));
      setConfig(structuredClone(freshConfig));
      setUndoStack([]);
      setRedoStack([]);
      setDiskFiles(freshFiles);
      setShowSaveModal(false);
      pushToast('ok', 'Reloaded latest soundscape config from src/config/soundscape/');
    } catch (err) {
      pushToast('err', err instanceof Error ? err.message : 'Failed to reload from disk');
    } finally {
      setReloadingFromDisk(false);
    }
  }, [canReloadFromDisk, diskFiles, pushToast]);

  const handleDiscardChanges = useCallback(() => {
    setConfig(structuredClone(baselineConfig));
    setUndoStack([]);
    setRedoStack([]);
    setShowSaveModal(false);
    pushToast('warn', 'Discarded unsaved edits');
  }, [baselineConfig, pushToast]);

  useEffect(() => {
    const onSaveKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveToDisk();
      }
    };
    window.addEventListener('keydown', onSaveKeyDown);
    return () => window.removeEventListener('keydown', onSaveKeyDown);
  }, [handleSaveToDisk]);

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'soundscape-config.json';
    a.click();
    URL.revokeObjectURL(url);
    pushToast('ok', 'Exported soundscape-config.json');
  };

  const handleProbeSingleDuration = async (file: string): Promise<number | null> => {
    try {
      const res = await probeAudioFileDurations([file]);
      return res.durations[file] ?? null;
    } catch {
      return null;
    }
  };

  const handleProbeAllMissingDurations = async () => {
    const missingDurationAssets = config.assets.filter(
      (a) => !a.procedural && a.file && !a.file.startsWith('procedural:') && a.durationSec === undefined
    );
    if (missingDurationAssets.length === 0) return;
    try {
      const files = Array.from(new Set(missingDurationAssets.map((a) => a.file)));
      const res = await probeAudioFileDurations(files);
      const count = Object.keys(res.durations).length;
      if (count > 0) {
        applyConfigEdit((prev) => ({
          ...prev,
          assets: prev.assets.map((a) =>
            a.durationSec === undefined && res.durations[a.file] !== undefined
              ? { ...a, durationSec: res.durations[a.file] }
              : a
          ),
        }));
        pushToast('ok', `Filled durationSec for ${count} audio files.`);
      } else {
        pushToast('warn', 'No missing durations could be probed.');
      }
    } catch (err) {
      pushToast('err', err instanceof Error ? err.message : 'Probe failed');
    }
  };

  const handleImportDiskFile = async (relPath: string) => {
    const newAsset = createDefaultAsset(
      config.assets.map((a) => a.id),
      relPath
    );
    if (apiAvailable) {
      const sec = await handleProbeSingleDuration(relPath);
      if (sec !== null) newAsset.durationSec = sec;
    }
    applyConfigEdit((prev) => ({ ...prev, assets: [...prev.assets, newAsset] }));
    selectItem('assets', newAsset.id);
    pushToast('ok', `Registered asset "${newAsset.id}"`);
  };

  const playingSoundIds = useMemo(
    () => new Set((snapshot?.voices ?? []).map((v) => v.soundId)),
    [snapshot]
  );

  const errorByDef = useMemo(() => {
    const map = new Map<string, ValidationIssue[]>();
    for (const iss of errorIssues) {
      const key = `${iss.file}:${iss.definition}`;
      const arr = map.get(key);
      if (arr) arr.push(iss);
      else map.set(key, [iss]);
    }
    return map;
  }, [errorIssues]);

  const missingDurationCount = useMemo(
    () =>
      config.assets.filter(
        (a) => !a.procedural && a.file && !a.file.startsWith('procedural:') && a.durationSec === undefined
      ).length,
    [config.assets]
  );

  const sectionItems: Array<{
    id: string;
    subtitle: string;
    isPlaying?: boolean;
    hasError?: boolean;
    badges?: Array<{ text: string; tone: 'warn' | 'err' | 'ok' }>;
  }> = useMemo(() => {
    const q = listFilter.trim().toLowerCase();
    const matches = (id: string, extra = '') =>
      !q || id.toLowerCase().includes(q) || extra.toLowerCase().includes(q);

    switch (section) {
      case 'biomes':
        return config.biomes
          .filter((b) => matches(b.id, b.layers.map((l) => l.sound).join(' ')))
          .map((b) => ({
            id: b.id,
            subtitle: `${b.layers.length} layers${b.extends ? ` · extends ${b.extends}` : ''}`,
            isPlaying: simState.biome === b.id && isAudioRunning,
            hasError: errorByDef.has(`biomes:${b.id}`),
          }));
      case 'sounds':
        return config.sounds
          .filter((s) => matches(s.id, `${s.bus} ${s.trigger.type} ${(s.tags ?? []).join(' ')}`))
          .map((s) => ({
            id: s.id,
            subtitle: `${s.trigger.type} · ${s.bus}`,
            isPlaying: playingSoundIds.has(s.id),
            hasError: errorByDef.has(`sounds:${s.id}`),
          }));
      case 'assets':
        return config.assets
          .filter((a) => {
            if (!matches(a.id, `${a.file} ${(a.tags ?? []).join(' ')}`)) return false;
            if (assetQuickFilter === 'missing') return usage.missingAssetIds.has(a.id);
            if (assetQuickFilter === 'unused') return usage.unusedAssetIds.has(a.id);
            if (assetQuickFilter === 'no-duration') {
              return !a.procedural && a.durationSec === undefined;
            }
            return true;
          })
          .map((a) => {
            const badges: Array<{ text: string; tone: 'warn' | 'err' | 'ok' }> = [];
            if (usage.missingAssetIds.has(a.id)) badges.push({ text: 'missing', tone: 'err' });
            if (usage.unusedAssetIds.has(a.id)) badges.push({ text: 'unused', tone: 'warn' });
            if (!a.procedural && a.durationSec === undefined) {
              badges.push({ text: 'no dur', tone: 'warn' });
            }
            return {
              id: a.id,
              subtitle: a.file,
              hasError: errorByDef.has(`assets:${a.id}`) || usage.missingAssetIds.has(a.id),
              badges,
            };
          });
      case 'music':
        return config.music
          .filter((m) => matches(m.id, m.bus))
          .map((m) => ({
            id: m.id,
            subtitle: `${m.assets.length} tracks`,
            isPlaying: snapshot?.music.activeProfileId === m.id,
            hasError: errorByDef.has(`music:${m.id}`),
          }));
      case 'materials':
        return config.materials
          .filter((m) => matches(m.id, m.extends ?? ''))
          .map((m) => ({
            id: m.id,
            subtitle: m.extends ? `extends ${m.extends}` : 'base material',
            hasError: errorByDef.has(`materials:${m.id}`),
          }));
      case 'acoustics':
        return config.acoustics
          .filter((a) => matches(a.id, a.condition))
          .map((a) => ({
            id: a.id,
            subtitle: `enc ${a.enclosure.toFixed(2)} · ${a.lowpassHz}Hz`,
            isPlaying: simState.structureProfileId === a.id && isAudioRunning,
            hasError: errorByDef.has(`acoustics:${a.id}`),
          }));
      case 'buses':
        return config.buses
          .filter((b) => matches(b.id, b.parent ?? ''))
          .map((b) => ({
            id: b.id,
            subtitle: `parent: ${b.parent ?? 'root'} · vol ${b.volume ?? 1}`,
            hasError: errorByDef.has(`buses:${b.id}`),
          }));
      case 'disturbances':
        return config.disturbances
          .filter((d) => matches(d.id, d.trigger.event))
          .map((d) => ({
            id: d.id,
            subtitle: `${d.trigger.event} · ${String(d.spatial.radiusM)}`,
            hasError: errorByDef.has(`disturbances:${d.id}`),
          }));
      case 'reactions':
        return config.reactions
          .filter((r) => matches(r.id, r.event))
          .map((r) => ({
            id: r.id,
            subtitle: `on ${r.event}`,
            hasError: errorByDef.has(`reactions:${r.id}`),
          }));
      case 'engine':
        return [{ id: 'engine', subtitle: 'Budgets, batch tools & raw JSON' }];
    }
  }, [
    section,
    listFilter,
    assetQuickFilter,
    config,
    simState.biome,
    simState.structureProfileId,
    isAudioRunning,
    playingSoundIds,
    errorByDef,
    usage,
    snapshot,
  ]);

  const selectedBiome = config.biomes.find((b) => b.id === selectedIds.biomes);
  const selectedSound = config.sounds.find((s) => s.id === selectedIds.sounds);
  const selectedAsset = config.assets.find((a) => a.id === selectedIds.assets);
  const selectedMusic = config.music.find((m) => m.id === selectedIds.music);
  const selectedMaterial = config.materials.find((m) => m.id === selectedIds.materials);
  const selectedAcoustic = config.acoustics.find((a) => a.id === selectedIds.acoustics);
  const selectedBus = config.buses.find((b) => b.id === selectedIds.buses);
  const selectedDisturbance = config.disturbances.find((d) => d.id === selectedIds.disturbances);
  const selectedReaction = config.reactions.find((r) => r.id === selectedIds.reactions);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#090e0b] text-[#eaf2e9] overflow-hidden">
      <header className="h-13 shrink-0 px-4 border-b border-white/10 bg-[#0c130f] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <Headphones className="w-5 h-5 text-[#7cb883]" />
            <span className="font-semibold tracking-wide text-sm text-[#f0f7ef] whitespace-nowrap">
              Metsavaikus Soundscape Designer
            </span>
          </div>
          <span
            className={`hidden md:inline-flex px-2 py-0.5 rounded font-mono text-[10px] border ${
              apiAvailable
                ? 'bg-[#15261b] border-[#5f966a]/45 text-[#a5d6ac]'
                : 'bg-[#262115] border-[#a88a45]/45 text-[#e6cf8b]'
            }`}
          >
            {apiAvailable ? 'Local Disk Sync Ready' : 'Export-Only Mode'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="live-audio-toggle-btn"
            onClick={toggleLiveAudio}
            className={`px-3 py-1.5 rounded text-xs font-semibold border cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
              isAudioRunning
                ? 'bg-[#264b30] hover:bg-[#31603d] border-[#77b884] text-[#f3faf2]'
                : 'bg-[#1a291f] hover:bg-[#24392b] border-[#5f8d68]/60 text-[#d9ead8]'
            }`}
          >
            {isAudioRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {isAudioRunning ? 'Pause Live Audio' : 'Start Live Audio'}
          </button>

          <button
            type="button"
            onClick={() => updateSim({ muted: !simState.muted })}
            title={simState.muted ? 'Unmute' : 'Mute'}
            className={`p-1.5 rounded border cursor-pointer ${
              simState.muted
                ? 'bg-[#3c1e1d] border-[#b5625b] text-[#f4b6b1]'
                : 'bg-[#152019] border-white/12 text-[#cfe0cd]'
            }`}
          >
            {simState.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <input
            type="range"
            min={0}
            max={1.2}
            step={0.05}
            value={simState.masterVolume}
            onChange={(e) => updateSim({ masterVolume: Number(e.target.value) })}
            aria-label="Master Volume"
            className="w-20 accent-[#77ab7d] cursor-pointer hidden sm:block"
          />

          <label className="hidden lg:flex items-center gap-1.5 px-2 py-1 rounded bg-[#121c16] border border-white/10 text-[11px] font-mono text-[#c5d9c3] cursor-pointer">
            <input
              type="checkbox"
              checked={simState.musicEnabled}
              onChange={(e) => updateSim({ musicEnabled: e.target.checked })}
              className="accent-[#77ab7d]"
            />
            Music
          </label>

          <div className="h-5 w-px bg-white/12 mx-0.5" />

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
            className={`${BTN_SECONDARY} px-2 disabled:opacity-35`}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo (Ctrl+Shift+Z)"
            className={`${BTN_SECONDARY} px-2 disabled:opacity-35`}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            data-testid="validation-status-btn"
            onClick={() => setShowIssuesDrawer((v) => !v)}
            className={`px-2.5 py-1.5 rounded text-xs font-mono border cursor-pointer inline-flex items-center gap-1.5 ${
              errorIssues.length > 0
                ? 'bg-[#3c1b1a] border-[#c4605a] text-[#f8c1bc]'
                : warningIssues.length > 0
                  ? 'bg-[#2f2714] border-[#b5944d] text-[#eed593]'
                  : 'bg-[#142318] border-[#5f966a]/55 text-[#a7d6ae]'
            }`}
          >
            {errorIssues.length > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {errorIssues.length} err · {warningIssues.length} warn
          </button>

          {canReloadFromDisk && (
            <button
              type="button"
              data-testid="reload-from-disk-btn"
              disabled={reloadingFromDisk}
              onClick={() => void handleReloadFromDisk()}
              title="Reload latest files from src/config/soundscape/"
              className={`${BTN_SECONDARY} px-2`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reloadingFromDisk ? 'animate-spin' : ''}`} />
            </button>
          )}

          <button
            type="button"
            data-testid="review-files-btn"
            onClick={() => setShowSaveModal(true)}
            title="Inspect generated TypeScript files, diff, export, or force save"
            className={`${BTN_SECONDARY} px-2.5`}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Files
          </button>

          <button
            type="button"
            data-testid="save-to-disk-btn"
            disabled={saving}
            onClick={() => void handleSaveToDisk()}
            title="Save changed config files to disk (Ctrl+S)"
            className={dirtyFileCount > 0 ? BTN_PRIMARY : BTN_SECONDARY}
          >
            <Save className="w-3.5 h-3.5" />
            {saving
              ? 'Saving...'
              : apiAvailable
                ? dirtyFileCount > 0
                  ? `Save (${dirtyFileCount})`
                  : 'Saved'
                : 'Export Files'}
          </button>
        </div>
      </header>

      {toast && (
        <div
          className={`px-4 py-1.5 text-xs font-mono border-b flex items-center justify-between ${
            toast.kind === 'err'
              ? 'bg-[#381818] border-[#c4605a]/50 text-[#f8c4bf]'
              : toast.kind === 'warn'
                ? 'bg-[#2d2513] border-[#b5944d]/50 text-[#f1da9a]'
                : 'bg-[#162b1c] border-[#649e70]/50 text-[#c8eccd]'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
          >
            dismiss
          </button>
        </div>
      )}

      {showIssuesDrawer && (
        <div className="max-h-44 overflow-y-auto px-4 py-2.5 bg-[#121614] border-b border-white/12 space-y-1 font-mono text-[11px]">
          <div className="flex items-center justify-between text-[#a7bda6] mb-1">
            <span>
              Validation Issues ({errorIssues.length} errors, {warningIssues.length} warnings)
            </span>
            <button
              type="button"
              onClick={() => setShowIssuesDrawer(false)}
              className="text-xs hover:text-white cursor-pointer"
            >
              close
            </button>
          </div>
          {validation.issues.length === 0 ? (
            <div className="text-[#8ad194]">Configuration is valid with zero warnings.</div>
          ) : (
            validation.issues.map((iss, idx) => (
              <div
                key={idx}
                className={`flex items-center justify-between gap-2 px-2 py-1 rounded ${
                  iss.severity === 'error'
                    ? 'bg-[#2b1414] text-[#f5b4ae]'
                    : 'bg-[#262113] text-[#ead08f]'
                }`}
              >
                <span>
                  [{iss.file}] {iss.definition}.{iss.property}: {iss.message}
                </span>
                {SECTIONS.some((s) => s.id === iss.file) && (
                  <button
                    type="button"
                    onClick={() => {
                      selectItem(iss.file as DesignerSection, iss.definition);
                      setShowIssuesDrawer(false);
                    }}
                    className="underline shrink-0 cursor-pointer"
                  >
                    jump
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <nav className="w-40 shrink-0 border-r border-white/10 bg-[#0b110d] p-2 flex flex-col gap-1 overflow-y-auto">
          {SECTIONS.map(({ id, label, icon: Icon }) => {
            const count =
              id === 'engine'
                ? null
                : id === 'biomes'
                  ? config.biomes.length
                  : id === 'sounds'
                    ? config.sounds.length
                    : id === 'assets'
                      ? config.assets.length
                      : id === 'music'
                        ? config.music.length
                        : id === 'materials'
                          ? config.materials.length
                          : id === 'acoustics'
                            ? config.acoustics.length
                            : id === 'buses'
                              ? config.buses.length
                              : id === 'disturbances'
                                ? config.disturbances.length
                                : config.reactions.length;
            const active = section === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`nav-section-${id}`}
                onClick={() => {
                  setSection(id);
                  setListFilter('');
                }}
                className={`w-full px-2.5 py-2 rounded text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#213a28] text-[#f3faf2] border border-[#6ca077]/55'
                    : 'text-[#a3b8a2] hover:bg-[#141f18] hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {count !== null && (
                  <span className="font-mono text-[10px] text-[#849d83] tabular-nums">{count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="w-64 shrink-0 border-r border-white/10 bg-[#0d1410] flex flex-col min-h-0">
          <div className="p-2.5 border-b border-white/10 space-y-2">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#6e856d] absolute left-2.5 top-2" />
                <input
                  type="text"
                  data-testid="item-search-input"
                  value={listFilter}
                  onChange={(e) => setListFilter(e.target.value)}
                  placeholder={`Filter ${section}...`}
                  className={`${INPUT_CLASS} pl-7 py-1.5`}
                />
              </div>
              {section !== 'engine' && (
                <button
                  type="button"
                  data-testid="add-item-btn"
                  onClick={handleAddItem}
                  title={`Add new ${section.slice(0, -1)}`}
                  className="p-1.5 rounded bg-[#274830] hover:bg-[#345e3f] border border-[#6ea279]/60 text-[#eef6ed] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>

            {section === 'assets' && (
              <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                {(
                  [
                    ['all', `all (${config.assets.length})`],
                    ['missing', `missing (${usage.missingAssetIds.size})`],
                    ['unused', `unused (${usage.unusedAssetIds.size})`],
                    ['no-duration', `no dur (${missingDurationCount})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAssetQuickFilter(key)}
                    className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                      assetQuickFilter === key
                        ? 'bg-[#26422d] border-[#6ca077] text-[#eef6ed]'
                        : 'bg-[#111914] border-white/10 text-[#8fa78e]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
            {sectionItems.map((item) => {
              const active = selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`list-item-${item.id}`}
                  onClick={() => selectItem(section, item.id)}
                  className={`w-full text-left px-2.5 py-2 rounded border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1a2e20] border-[#6da378]/60 text-[#f3faf2]'
                      : 'bg-[#101813]/70 border-transparent hover:bg-[#15211a] text-[#cfe0cd]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-mono text-xs truncate">{item.id}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.isPlaying && (
                        <span className="w-2 h-2 rounded-full bg-[#7cd489] shadow-[0_0_6px_#7cd489]" />
                      )}
                      {item.hasError && (
                        <span className="w-2 h-2 rounded-full bg-[#e66f67]" />
                      )}
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-[#7c947b] truncate mt-0.5">
                    {item.subtitle}
                  </div>
                  {item.badges && item.badges.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {item.badges.map((b) => (
                        <span
                          key={b.text}
                          className={`px-1 py-0.2 rounded text-[9.5px] font-mono ${
                            b.tone === 'err'
                              ? 'bg-[#3b1c1b] text-[#f5b4ae]'
                              : 'bg-[#312814] text-[#ebd08c]'
                          }`}
                        >
                          {b.text}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <main className="flex-1 min-w-0 overflow-y-auto p-4 bg-[#0a100c]">
          {section === 'biomes' && selectedBiome && (
            <BiomeEditor
              biome={selectedBiome}
              config={config}
              activeBiome={simState.biome}
              activeVoices={snapshot?.voices ?? []}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  biomes: prev.biomes.map((b) => (b.id === selectedBiome.id ? next : b)),
                }))
              }
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  biomes: prev.biomes.filter((b) => b.id !== selectedBiome.id),
                }));
                const fallback = config.biomes.find((b) => b.id !== selectedBiome.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, biomes: fallback }));
              }}
              onEnterBiome={(biomeId) => {
                ensureAudioStarted();
                updateSim({
                  biome: biomeId,
                  secondaryBiome: null,
                  secondaryBiomeWeight: 0,
                  surfaceMaterial: getDefaultSurfaceForBiome(biomeId),
                });
              }}
              onAuditionSound={(soundId) => {
                ensureAudioStarted();
                controllerRef.current?.auditionSound(soundId);
              }}
              onJumpToSound={(soundId) => selectItem('sounds', soundId)}
              onApplyTimeHour={(hour) => {
                ensureAudioStarted();
                updateSim({ timeOfDayHours: hour });
              }}
              onApplyWeather={(weather) => {
                ensureAudioStarted();
                updateSim(getWeatherDefaults(weather));
              }}
            />
          )}

          {section === 'sounds' && selectedSound && (
            <SoundEditor
              sound={selectedSound}
              config={config}
              usedBy={usage.soundUsedBy.get(selectedSound.id) ?? []}
              activeVoices={(snapshot?.voices ?? []).filter((v) => v.soundId === selectedSound.id)}
              ruleRow={snapshot?.rules.find((r) => r.soundId === selectedSound.id)}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  sounds: prev.sounds.map((s) => (s.id === selectedSound.id ? next : s)),
                }))
              }
              onRenameId={(oldId, newId) => {
                applyConfigEdit((prev) => renameSoundIdReferences(prev, oldId, newId));
                setSelectedIds((prev) => ({ ...prev, sounds: newId }));
              }}
              onDuplicate={() => {
                const copy = structuredClone(selectedSound);
                copy.id = `${selectedSound.id}_copy`;
                applyConfigEdit((prev) => ({ ...prev, sounds: [...prev.sounds, copy] }));
                selectItem('sounds', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  sounds: prev.sounds.filter((s) => s.id !== selectedSound.id),
                }));
                const fallback = config.sounds.find((s) => s.id !== selectedSound.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, sounds: fallback }));
              }}
              onAudition={() => {
                ensureAudioStarted();
                controllerRef.current?.auditionSound(selectedSound.id);
              }}
              onStopAudition={() => controllerRef.current?.stopAudition()}
              onMatchContext={() => {
                ensureAudioStarted();
                const patch = buildContextPatchFromSensitivity(
                  extractSensitivitiesForSound(selectedSound),
                  simState
                );
                updateSim(patch);
              }}
              onTriggerEvent={(ev) => {
                ensureAudioStarted();
                controllerRef.current?.triggerEvent(ev);
              }}
              onPreviewAsset={(assetId) => {
                const a = config.assets.find((item) => item.id === assetId);
                if (a) void controllerRef.current?.previewAssetFile(a);
              }}
              onJumpToAsset={(assetId) => selectItem('assets', assetId)}
            />
          )}

          {section === 'assets' && selectedAsset && (
            <AssetEditor
              asset={selectedAsset}
              diskFiles={diskFiles}
              unregisteredDiskFiles={usage.unregisteredDiskFiles}
              usedBy={usage.assetUsedBy.get(selectedAsset.id) ?? []}
              isMissingFile={usage.missingAssetIds.has(selectedAsset.id)}
              isUnused={usage.unusedAssetIds.has(selectedAsset.id)}
              apiAvailable={apiAvailable}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  assets: prev.assets.map((a) => (a.id === selectedAsset.id ? next : a)),
                }))
              }
              onRenameId={(oldId, newId) => {
                applyConfigEdit((prev) => renameAssetIdReferences(prev, oldId, newId));
                setSelectedIds((prev) => ({ ...prev, assets: newId }));
              }}
              onDuplicate={() => {
                const copy = structuredClone(selectedAsset);
                copy.id = `${selectedAsset.id}-copy`;
                applyConfigEdit((prev) => ({ ...prev, assets: [...prev.assets, copy] }));
                selectItem('assets', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  assets: prev.assets.filter((a) => a.id !== selectedAsset.id),
                }));
                const fallback = config.assets.find((a) => a.id !== selectedAsset.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, assets: fallback }));
              }}
              onPreview={(target) => {
                void controllerRef.current?.previewAssetFile(target);
              }}
              onStopPreview={() => controllerRef.current?.stopDirectAssetPreview()}
              onProbeDuration={handleProbeSingleDuration}
              onImportDiskFile={(file) => void handleImportDiskFile(file)}
              onJumpToUsage={(ref) => {
                if (ref.startsWith('sound:')) selectItem('sounds', ref.slice('sound:'.length));
                else if (ref.startsWith('music:')) selectItem('music', ref.slice('music:'.length));
              }}
            />
          )}

          {section === 'music' && selectedMusic && (
            <MusicEditor
              profile={selectedMusic}
              config={config}
              isActiveProfile={snapshot?.music.activeProfileId === selectedMusic.id}
              activeTrackId={snapshot?.music.activeTrackId ?? null}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  music: prev.music.map((m) => (m.id === selectedMusic.id ? next : m)),
                }))
              }
              onDuplicate={() => {
                const copy = structuredClone(selectedMusic);
                copy.id = `${selectedMusic.id}_copy`;
                applyConfigEdit((prev) => ({ ...prev, music: [...prev.music, copy] }));
                selectItem('music', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  music: prev.music.filter((m) => m.id !== selectedMusic.id),
                }));
                const fallback = config.music.find((m) => m.id !== selectedMusic.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, music: fallback }));
              }}
              onPreviewTrack={(assetId) => {
                const a = config.assets.find((item) => item.id === assetId);
                if (a) void controllerRef.current?.previewAssetFile(a);
              }}
              onStopPreview={() => controllerRef.current?.stopDirectAssetPreview()}
              onMatchContext={() => {
                ensureAudioStarted();
                const patch = buildContextPatchFromSensitivity(
                  extractSensitivitiesForCondition(selectedMusic.conditions),
                  simState
                );
                updateSim({ ...patch, musicEnabled: true, musicVolume: Math.max(simState.musicVolume, 0.4) });
              }}
            />
          )}

          {section === 'materials' && selectedMaterial && (
            <MaterialEditor
              material={selectedMaterial}
              config={config}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  materials: prev.materials.map((m) => (m.id === selectedMaterial.id ? next : m)),
                }))
              }
              onDuplicate={() => {
                const copy = structuredClone(selectedMaterial);
                copy.id = `${selectedMaterial.id}_copy`;
                applyConfigEdit((prev) => ({ ...prev, materials: [...prev.materials, copy] }));
                selectItem('materials', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  materials: prev.materials.filter((m) => m.id !== selectedMaterial.id),
                }));
                const fallback = config.materials.find((m) => m.id !== selectedMaterial.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, materials: fallback }));
              }}
              onTestMaterialEvent={(ev, matId) => {
                ensureAudioStarted();
                controllerRef.current?.triggerEvent(ev, {
                  intensity: 1,
                  payload: { material: matId, gait: 'walk' },
                  distanceM: 2,
                });
              }}
              onAuditionSound={(soundId) => {
                ensureAudioStarted();
                controllerRef.current?.auditionSound(soundId);
              }}
            />
          )}

          {section === 'acoustics' && selectedAcoustic && (
            <AcousticEditor
              profile={selectedAcoustic}
              config={config}
              isActiveInSim={simState.structureProfileId === selectedAcoustic.id}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  acoustics: prev.acoustics.map((a) => (a.id === selectedAcoustic.id ? next : a)),
                }))
              }
              onDuplicate={() => {
                const copy = structuredClone(selectedAcoustic);
                copy.id = `${selectedAcoustic.id}_copy`;
                applyConfigEdit((prev) => ({ ...prev, acoustics: [...prev.acoustics, copy] }));
                selectItem('acoustics', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  acoustics: prev.acoustics.filter((a) => a.id !== selectedAcoustic.id),
                }));
                const fallback = config.acoustics.find((a) => a.id !== selectedAcoustic.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, acoustics: fallback }));
              }}
              onEnterInSimulator={(profileId) => {
                ensureAudioStarted();
                updateSim({ structureProfileId: profileId });
              }}
            />
          )}

          {section === 'buses' && selectedBus && (
            <BusEditor
              bus={selectedBus}
              config={config}
              usedBy={usage.busUsedBy.get(selectedBus.id) ?? []}
              liveEffectiveGain={snapshot?.buses.find((b) => b.id === selectedBus.id)?.effectiveGain}
              liveActiveVoices={snapshot?.buses.find((b) => b.id === selectedBus.id)?.activeVoices ?? 0}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  buses: prev.buses.map((b) => (b.id === selectedBus.id ? next : b)),
                }))
              }
              onDuplicate={() => {
                const copy = structuredClone(selectedBus);
                copy.id = `${selectedBus.id}_copy`;
                applyConfigEdit((prev) => ({ ...prev, buses: [...prev.buses, copy] }));
                selectItem('buses', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  buses: prev.buses.filter((b) => b.id !== selectedBus.id),
                }));
                const fallback = config.buses.find((b) => b.id !== selectedBus.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, buses: fallback }));
              }}
            />
          )}

          {section === 'disturbances' && selectedDisturbance && (
            <DisturbanceEditor
              profile={selectedDisturbance}
              config={config}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  disturbances: prev.disturbances.map((d) =>
                    d.id === selectedDisturbance.id ? next : d
                  ),
                }))
              }
              onDuplicate={() => {
                const copy = structuredClone(selectedDisturbance);
                copy.id = `${selectedDisturbance.id}_copy`;
                applyConfigEdit((prev) => ({
                  ...prev,
                  disturbances: [...prev.disturbances, copy],
                }));
                selectItem('disturbances', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  disturbances: prev.disturbances.filter((d) => d.id !== selectedDisturbance.id),
                }));
                const fallback =
                  config.disturbances.find((d) => d.id !== selectedDisturbance.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, disturbances: fallback }));
              }}
              onTriggerDisturbance={() => {
                ensureAudioStarted();
                controllerRef.current?.triggerEvent(selectedDisturbance.trigger.event, {
                  intensity: Math.max(1, selectedDisturbance.trigger.minIntensity ?? 1),
                  distanceM: 12,
                });
              }}
            />
          )}

          {section === 'reactions' && selectedReaction && (
            <ReactionEditor
              reaction={selectedReaction}
              config={config}
              onChange={(next) =>
                applyConfigEdit((prev) => ({
                  ...prev,
                  reactions: prev.reactions.map((r) => (r.id === selectedReaction.id ? next : r)),
                }))
              }
              onDuplicate={() => {
                const copy = structuredClone(selectedReaction);
                copy.id = `${selectedReaction.id}_copy`;
                applyConfigEdit((prev) => ({ ...prev, reactions: [...prev.reactions, copy] }));
                selectItem('reactions', copy.id);
              }}
              onDelete={() => {
                applyConfigEdit((prev) => ({
                  ...prev,
                  reactions: prev.reactions.filter((r) => r.id !== selectedReaction.id),
                }));
                const fallback =
                  config.reactions.find((r) => r.id !== selectedReaction.id)?.id ?? '';
                setSelectedIds((prev) => ({ ...prev, reactions: fallback }));
              }}
              onTriggerSourceEvent={() => {
                ensureAudioStarted();
                controllerRef.current?.triggerEvent(selectedReaction.event, {
                  intensity: 1,
                  distanceM: 6,
                });
              }}
            />
          )}

          {section === 'engine' && (
            <EngineAndToolsEditor
              config={config}
              apiAvailable={apiAvailable}
              missingDurationCount={missingDurationCount}
              onChangeEngine={(engine) => applyConfigEdit((prev) => ({ ...prev, engine }))}
              onReplaceConfig={(next) => {
                applyConfigEdit(() => next);
                pushToast('ok', 'Applied imported JSON configuration');
              }}
              onProbeAllMissingDurations={handleProbeAllMissingDurations}
              onDownloadJson={handleDownloadJson}
            />
          )}
        </main>

        <LiveSimulatorPanel
          simState={simState}
          acoustics={config.acoustics}
          snapshot={snapshot}
          isRunning={isAudioRunning}
          sensitivities={activeSensitivities}
          onUpdateSim={updateSim}
          onTriggerEvent={(ev) => {
            ensureAudioStarted();
            controllerRef.current?.triggerEvent(ev);
          }}
          onPauseVoice={(id) => controllerRef.current?.pauseVoice(id)}
          onResumeVoice={(id) => controllerRef.current?.resumeVoice(id)}
          onStopVoice={(id) => controllerRef.current?.stopVoice(id)}
          onSetBusVolume={(busId, vol) => controllerRef.current?.setBusVolume(busId, vol)}
          onSetBusMuted={(busId, muted) => controllerRef.current?.setBusMuted(busId, muted)}
          onClearQuotas={() => controllerRef.current?.clearQuotas()}
          onJumpToSound={(soundId) => selectItem('sounds', soundId)}
        />
      </div>

      <SaveConfigModal
        open={showSaveModal}
        apiAvailable={apiAvailable}
        canReloadFromDisk={canReloadFromDisk}
        configDir={configDir}
        allFiles={allSerializedFiles}
        changedFiles={changedFiles}
        errorIssues={errorIssues}
        saving={saving}
        reloading={reloadingFromDisk}
        lastSavedAt={lastSavedAt}
        onClose={() => setShowSaveModal(false)}
        onSaveChanged={() => writeFilesToDisk(changedFiles)}
        onSaveAll={handleSaveAllFiles}
        onDiscardChanges={handleDiscardChanges}
        onReloadFromDisk={handleReloadFromDisk}
        onDownloadJson={handleDownloadJson}
      />
    </div>
  );
};
