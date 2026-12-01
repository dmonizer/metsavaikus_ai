import React, { useState } from 'react';
import {
  CloudRain,
  Compass,
  Footprints,
  Home,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  AcousticProfile,
  BiomeId,
  DiagnosticsSnapshot,
  FeatureType,
  PlayerActivity,
  SurfaceMaterial,
  WeatherType,
} from '../../soundscape/types';
import {
  ALL_BIOME_IDS,
  ALL_FEATURE_TYPES,
  ALL_PLAYER_ACTIVITIES,
  ALL_SURFACE_MATERIALS,
  ALL_WEATHER_TYPES,
  computeMidpointHour,
  formatHourHHMM,
  getDefaultSurfaceForBiome,
  getWeatherDefaults,
  type ContextSensitivitySummary,
  type DesignerSimulationState,
} from '../simulationContext';
import { BTN_SECONDARY, INPUT_CLASS, SELECT_CLASS } from './FieldPrimitives';

const QUICK_EVENTS = [
  'player.weapon.fire',
  'weather.thunder',
  'player.step',
  'player.land',
  'player.jump',
  'object.impact',
  'object.break',
  'object.door.open',
  'object.door.close',
  'water.impact.stone',
];

type MonitorTab = 'voices' | 'rules' | 'mixer' | 'events';

export const LiveSimulatorPanel: React.FC<{
  simState: DesignerSimulationState;
  acoustics: readonly AcousticProfile[];
  snapshot: DiagnosticsSnapshot | null;
  isRunning: boolean;
  sensitivities: ContextSensitivitySummary;
  onUpdateSim: (patch: Partial<DesignerSimulationState>) => void;
  onTriggerEvent: (eventType: string) => void;
  onPauseVoice: (instanceId: string) => void;
  onResumeVoice: (instanceId: string) => void;
  onStopVoice: (instanceId: string) => void;
  onSetBusVolume: (busId: string, volume: number) => void;
  onSetBusMuted: (busId: string, muted: boolean) => void;
  onClearQuotas: () => void;
  onJumpToSound: (soundId: string) => void;
}> = ({
  simState,
  acoustics,
  snapshot,
  isRunning,
  sensitivities,
  onUpdateSim,
  onTriggerEvent,
  onPauseVoice,
  onResumeVoice,
  onStopVoice,
  onSetBusVolume,
  onSetBusMuted,
  onClearQuotas,
  onJumpToSound,
}) => {
  const [monitorTab, setMonitorTab] = useState<MonitorTab>('voices');
  const [ruleFilter, setRuleFilter] = useState('');
  const [showAdvancedEnv, setShowAdvancedEnv] = useState(false);

  const isNight = simState.timeOfDayHours < 4.8 || simState.timeOfDayHours > 20.8;

  const filteredRules = (snapshot?.rules ?? []).filter((r) => {
    if (!ruleFilter.trim()) return true;
    const q = ruleFilter.trim().toLowerCase();
    return (
      r.soundId.toLowerCase().includes(q) ||
      r.bus.toLowerCase().includes(q) ||
      r.reasons.some((rs) => rs.toLowerCase().includes(q))
    );
  });

  const hasAnyHighlight =
    sensitivities.hasTime ||
    sensitivities.hasWeather ||
    sensitivities.hasBiome ||
    sensitivities.hasStructure ||
    sensitivities.hasFeature ||
    sensitivities.hasPlayer;

  return (
    <aside
      data-testid="live-simulator-panel"
      className="w-[390px] xl:w-[430px] shrink-0 border-l border-white/10 bg-[#0d1410] flex flex-col h-full overflow-hidden"
    >
      <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#0b110d] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              isRunning ? 'bg-[#7cd489] shadow-[0_0_8px_#7cd489]' : 'bg-[#6b7e6a]'
            }`}
          />
          <span className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[#9ec4a0]">
            Live World Simulator
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#9db49c] tabular-nums">
          {formatHourHHMM(simState.timeOfDayHours)} · {simState.biome} · {simState.weather}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {hasAnyHighlight && (
          <div className="rounded-md bg-[#142318] border border-[#679d72]/45 p-2.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#9ed6a5]">
              <Sparkles className="w-3.5 h-3.5" />
              Sensitive Controls For Current Item
            </div>
            <div className="flex flex-wrap gap-1.5 text-[10.5px] font-mono">
              {sensitivities.biomes.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() =>
                    onUpdateSim({
                      biome: b,
                      secondaryBiome: null,
                      secondaryBiomeWeight: 0,
                      surfaceMaterial: getDefaultSurfaceForBiome(b),
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[#1d3423] hover:bg-[#2a4b32] border border-[#6ca378]/50 text-[#e4f5e6] cursor-pointer"
                >
                  biome: {b}
                </button>
              ))}
              {sensitivities.timeWindows.map((w, i) => (
                <button
                  key={`${w.from}-${w.to}-${i}`}
                  type="button"
                  onClick={() => onUpdateSim({ timeOfDayHours: computeMidpointHour(w.from, w.to) })}
                  className="px-2 py-0.5 rounded bg-[#2a2b17] hover:bg-[#3e4020] border border-[#b4a756]/50 text-[#f3ebc1] cursor-pointer"
                >
                  time {w.from}-{w.to}
                </button>
              ))}
              {sensitivities.expectsNight !== null && (
                <button
                  type="button"
                  onClick={() => onUpdateSim({ timeOfDayHours: sensitivities.expectsNight ? 23 : 12 })}
                  className="px-2 py-0.5 rounded bg-[#2a2b17] hover:bg-[#3e4020] border border-[#b4a756]/50 text-[#f3ebc1] cursor-pointer"
                >
                  {sensitivities.expectsNight ? 'Night' : 'Day'}
                </button>
              )}
              {sensitivities.weatherTypes.map((wt) => (
                <button
                  key={wt}
                  type="button"
                  onClick={() => onUpdateSim(getWeatherDefaults(wt))}
                  className="px-2 py-0.5 rounded bg-[#162733] hover:bg-[#1f394a] border border-[#5f9ab8]/50 text-[#d1ecf7] cursor-pointer"
                >
                  weather: {wt}
                </button>
              ))}
              {sensitivities.needsPostRain && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSim({
                      weather: 'clear',
                      weatherIntensity: 0,
                      recentRainMinutesAgo: 3,
                      accumulatedRainMm: 4.5,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[#162733] hover:bg-[#1f394a] border border-[#5f9ab8]/50 text-[#d1ecf7] cursor-pointer"
                >
                  post-rain drip
                </button>
              )}
              {sensitivities.features.map((f, i) => (
                <button
                  key={`${f.type}-${i}`}
                  type="button"
                  onClick={() =>
                    onUpdateSim({
                      featureDistances: {
                        ...simState.featureDistances,
                        [f.type]: f.maxM !== undefined ? Math.max(2, Math.floor(f.maxM * 0.5)) : 8,
                      },
                      nearLitCampfireFactor: f.type === 'campfire' ? 0.9 : simState.nearLitCampfireFactor,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[#1d2e24] hover:bg-[#2a4234] border border-[#6aa081]/50 text-[#d7efe0] cursor-pointer"
                >
                  near {f.type}
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          className={`rounded-md p-2.5 border space-y-2 ${
            sensitivities.hasBiome
              ? 'bg-[#111c15] border-[#6ca378]/45'
              : 'bg-[#101813] border-white/10'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] uppercase tracking-wider text-[#95b596] flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              Biome
            </span>
            <span className="font-mono text-[10px] text-[#7c947b]">click to enter</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {ALL_BIOME_IDS.map((b) => (
              <button
                key={b}
                type="button"
                data-testid={`sim-biome-${b}`}
                onClick={() =>
                  onUpdateSim({
                    biome: b,
                    secondaryBiome: null,
                    secondaryBiomeWeight: 0,
                    surfaceMaterial: getDefaultSurfaceForBiome(b),
                  })
                }
                className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer transition-colors ${
                  simState.biome === b
                    ? 'bg-[#2a4a33] border-[#78ae82] text-[#f2f9f1] font-semibold'
                    : 'bg-[#0c130f] border-white/10 text-[#9db39c] hover:bg-[#17231c] hover:text-white'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-12 gap-1.5 items-center pt-1">
            <select
              value={simState.secondaryBiome ?? ''}
              onChange={(e) =>
                onUpdateSim({
                  secondaryBiome: (e.target.value || null) as BiomeId | null,
                  secondaryBiomeWeight: e.target.value ? Math.max(0.25, simState.secondaryBiomeWeight) : 0,
                })
              }
              className={`${SELECT_CLASS} col-span-6 font-mono text-[11px]`}
            >
              <option value="">Blend neighbor: none</option>
              {ALL_BIOME_IDS.filter((b) => b !== simState.biome).map((b) => (
                <option key={b} value={b}>
                  + {b}
                </option>
              ))}
            </select>
            <input
              type="range"
              min={0}
              max={0.85}
              step={0.05}
              disabled={!simState.secondaryBiome}
              value={simState.secondaryBiomeWeight}
              onChange={(e) => onUpdateSim({ secondaryBiomeWeight: Number(e.target.value) })}
              className="col-span-4 accent-[#77ab7d] cursor-pointer disabled:opacity-35"
            />
            <span className="col-span-2 text-right font-mono text-[10.5px] tabular-nums text-[#a6bca5]">
              {Math.round(simState.secondaryBiomeWeight * 100)}%
            </span>
          </div>
        </div>

        <div
          className={`rounded-md p-2.5 border space-y-2 ${
            sensitivities.hasTime
              ? 'bg-[#141a12] border-[#b7aa59]/45'
              : 'bg-[#101813] border-white/10'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] uppercase tracking-wider text-[#95b596] flex items-center gap-1.5">
              {isNight ? <Moon className="w-3.5 h-3.5 text-[#a9b8df]" /> : <Sun className="w-3.5 h-3.5 text-[#e6c675]" />}
              Time Of Day
            </span>
            <span className="font-mono text-xs text-[#edf5ec] tabular-nums">
              {formatHourHHMM(simState.timeOfDayHours)} ({isNight ? 'Night' : 'Day'})
            </span>
          </div>
          <input
            type="range"
            data-testid="sim-time-slider"
            min={0}
            max={23.95}
            step={0.05}
            value={simState.timeOfDayHours}
            onChange={(e) => onUpdateSim({ timeOfDayHours: Number(e.target.value) })}
            className="w-full accent-[#d6bc72] cursor-pointer"
          />
          <div className="flex flex-wrap items-center justify-between gap-1">
            {[
              ['Dawn', 5.2],
              ['Morn', 8.0],
              ['Noon', 12.5],
              ['Dusk', 20.4],
              ['Night', 23.2],
            ].map(([label, h]) => (
              <button
                key={String(label)}
                type="button"
                onClick={() => onUpdateSim({ timeOfDayHours: Number(h) })}
                className="px-1.5 py-0.5 rounded bg-[#0c130f] hover:bg-[#1a271f] border border-white/10 font-mono text-[10.5px] text-[#bfd3be] cursor-pointer"
              >
                {label}
              </button>
            ))}
            <select
              value={simState.timeScale}
              onChange={(e) => onUpdateSim({ timeScale: Number(e.target.value) })}
              className={`${SELECT_CLASS} w-20 font-mono text-[10.5px] py-0.5`}
              title="Simulation clock speed"
            >
              <option value={0}>0× freeze</option>
              <option value={1}>1× real</option>
              <option value={15}>15×</option>
              <option value={60}>60×</option>
              <option value={300}>300×</option>
            </select>
          </div>
        </div>

        <div
          className={`rounded-md p-2.5 border space-y-2 ${
            sensitivities.hasWeather
              ? 'bg-[#101920] border-[#5f9ab8]/50'
              : 'bg-[#101813] border-white/10'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] uppercase tracking-wider text-[#95b596] flex items-center gap-1.5">
              <CloudRain className="w-3.5 h-3.5" />
              Weather & Wind
            </span>
            <label className="flex items-center gap-1.5 text-[10.5px] font-mono text-[#a7bda6] cursor-pointer">
              <input
                type="checkbox"
                checked={simState.recentRainMinutesAgo !== null}
                onChange={(e) =>
                  onUpdateSim(
                    e.target.checked
                      ? { recentRainMinutesAgo: 3, accumulatedRainMm: 4.5 }
                      : { recentRainMinutesAgo: null, accumulatedRainMm: 0 }
                  )
                }
                className="accent-[#77ab7d]"
              />
              Post-rain
            </label>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {ALL_WEATHER_TYPES.map((w) => (
              <button
                key={w}
                type="button"
                data-testid={`sim-weather-${w}`}
                onClick={() => onUpdateSim(getWeatherDefaults(w))}
                className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                  simState.weather === w
                    ? 'bg-[#214052] border-[#6ea9c7] text-[#eef8fc] font-semibold'
                    : 'bg-[#0c130f] border-white/10 text-[#9db39c] hover:bg-[#17231c]'
                }`}
              >
                {w}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 text-[10.5px] font-mono">
            <label className="space-y-0.5">
              <div className="flex justify-between text-[#9db39c]">
                <span>Wind</span>
                <span className="tabular-nums">{simState.windSpeed.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.6}
                step={0.05}
                value={simState.windSpeed}
                onChange={(e) => onUpdateSim({ windSpeed: Number(e.target.value) })}
                className="w-full accent-[#77ab7d] cursor-pointer"
              />
            </label>
            <label className="space-y-0.5">
              <div className="flex justify-between text-[#9db39c]">
                <span>Precip</span>
                <span className="tabular-nums">{simState.weatherIntensity.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={simState.weatherIntensity}
                onChange={(e) => onUpdateSim({ weatherIntensity: Number(e.target.value) })}
                className="w-full accent-[#77ab7d] cursor-pointer"
              />
            </label>
          </div>
        </div>

        <div
          className={`rounded-md p-2.5 border space-y-2 ${
            sensitivities.hasStructure
              ? 'bg-[#141a15] border-[#78a882]/50'
              : 'bg-[#101813] border-white/10'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] uppercase tracking-wider text-[#95b596] flex items-center gap-1.5">
              <Home className="w-3.5 h-3.5" />
              Shelter & Acoustics
            </span>
            {snapshot && (
              <span className="font-mono text-[10px] text-[#9eb69d] tabular-nums">
                ext×{snapshot.acoustics.exteriorGain.toFixed(2)} · {Math.round(snapshot.acoustics.exteriorLowpassHz)}Hz
              </span>
            )}
          </div>
          <div className="grid grid-cols-12 gap-2 items-center">
            <select
              data-testid="sim-structure-select"
              value={simState.structureProfileId}
              onChange={(e) => onUpdateSim({ structureProfileId: e.target.value })}
              className={`${SELECT_CLASS} col-span-7 font-mono text-[11px]`}
            >
              {acoustics.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.id}
                </option>
              ))}
            </select>
            <div className="col-span-5 flex items-center gap-1.5">
              <span className="text-[10px] font-mono text-[#8fa78e]">door</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={simState.portalOpenness}
                onChange={(e) => onUpdateSim({ portalOpenness: Number(e.target.value) })}
                className="w-full accent-[#77ab7d] cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div
          className={`rounded-md p-2.5 border space-y-2 ${
            sensitivities.hasPlayer
              ? 'bg-[#141a15] border-[#78a882]/50'
              : 'bg-[#101813] border-white/10'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[10.5px] uppercase tracking-wider text-[#95b596] flex items-center gap-1.5">
              <Footprints className="w-3.5 h-3.5" />
              Player & Surface
            </span>
            <button
              type="button"
              onClick={() => setShowAdvancedEnv((v) => !v)}
              className="text-[10.5px] font-mono text-[#90be94] hover:underline cursor-pointer"
            >
              {showAdvancedEnv ? 'hide features/vitals' : 'features & vitals'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={simState.playerActivity}
              onChange={(e) => onUpdateSim({ playerActivity: e.target.value as PlayerActivity })}
              className={`${SELECT_CLASS} font-mono text-[11px]`}
            >
              {ALL_PLAYER_ACTIVITIES.map((a) => (
                <option key={a} value={a}>
                  activity: {a}
                </option>
              ))}
            </select>
            <select
              value={simState.surfaceMaterial}
              onChange={(e) => onUpdateSim({ surfaceMaterial: e.target.value as SurfaceMaterial })}
              className={`${SELECT_CLASS} font-mono text-[11px]`}
            >
              {ALL_SURFACE_MATERIALS.map((m) => (
                <option key={m} value={m}>
                  surface: {m}
                </option>
              ))}
            </select>
          </div>

          {(showAdvancedEnv || sensitivities.hasFeature || sensitivities.hasPlayer) && (
            <div className="space-y-2 pt-2 border-t border-white/8 text-[10.5px] font-mono">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5">
                  <div className="flex justify-between text-[#9db39c]">
                    <span>Exertion</span>
                    <span>{simState.exertion.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={simState.exertion}
                    onChange={(e) => onUpdateSim({ exertion: Number(e.target.value) })}
                    className="w-full accent-[#77ab7d] cursor-pointer"
                  />
                </label>
                <label className="space-y-0.5">
                  <div className="flex justify-between text-[#9db39c]">
                    <span>Stamina</span>
                    <span>{Math.round(simState.stamina)}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={simState.stamina}
                    onChange={(e) => onUpdateSim({ stamina: Number(e.target.value) })}
                    className="w-full accent-[#77ab7d] cursor-pointer"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-3 text-[#bfd3be]">
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simState.underwater}
                    onChange={(e) => onUpdateSim({ underwater: e.target.checked })}
                    className="accent-[#77ab7d]"
                  />
                  Underwater
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simState.nearLitCampfireFactor > 0.5}
                    onChange={(e) =>
                      onUpdateSim({
                        nearLitCampfireFactor: e.target.checked ? 0.9 : 0,
                        featureDistances: {
                          ...simState.featureDistances,
                          campfire: e.target.checked ? 3 : 100,
                        },
                      })
                    }
                    className="accent-[#77ab7d]"
                  />
                  Lit Campfire
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simState.wearingRainJacket}
                    onChange={(e) => onUpdateSim({ wearingRainJacket: e.target.checked })}
                    className="accent-[#77ab7d]"
                  />
                  Rain Jacket
                </label>
              </div>

              <div className="space-y-1 pt-1">
                <div className="text-[10px] uppercase tracking-wider text-[#8ba58a]">
                  Feature Distances (m)
                </div>
                <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
                  {ALL_FEATURE_TYPES.map((ft: FeatureType) => (
                    <label key={ft} className="space-y-0.5">
                      <div className="flex justify-between text-[#9db39c]">
                        <span>{ft}</span>
                        <span className="tabular-nums">{Math.round(simState.featureDistances[ft])}m</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={200}
                        step={2}
                        value={simState.featureDistances[ft]}
                        onChange={(e) =>
                          onUpdateSim({
                            featureDistances: {
                              ...simState.featureDistances,
                              [ft]: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full accent-[#77ab7d] cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-md p-2.5 bg-[#101813] border border-white/10 space-y-1.5">
          <div className="text-[10.5px] uppercase tracking-wider text-[#95b596] flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#e0b86d]" />
            Trigger World Events
          </div>
          <div className="flex flex-wrap gap-1">
            {QUICK_EVENTS.map((ev) => (
              <button
                key={ev}
                type="button"
                onClick={() => onTriggerEvent(ev)}
                className="px-1.5 py-0.5 rounded bg-[#0c130f] hover:bg-[#1d2d22] border border-white/10 font-mono text-[10px] text-[#cfe0cd] cursor-pointer"
              >
                {ev}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-md bg-[#101813] border border-white/10 overflow-hidden">
          <div className="flex border-b border-white/10 bg-[#0b110d]">
            {(
              [
                ['voices', `Voices (${snapshot?.voices.length ?? 0})`],
                ['rules', `Rules (${snapshot?.rules.length ?? 0})`],
                ['mixer', 'Mixer'],
                ['events', 'Events'],
              ] as Array<[MonitorTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMonitorTab(id)}
                className={`flex-1 py-1.5 text-[10.5px] font-mono border-b-2 cursor-pointer transition-colors ${
                  monitorTab === id
                    ? 'border-[#77ab7d] text-[#eef6ed] bg-[#131f17]'
                    : 'border-transparent text-[#8ba28a] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-2.5 max-h-72 overflow-y-auto text-[11px] font-mono">
            {monitorTab === 'voices' && (
              <div className="space-y-1">
                {!snapshot || snapshot.voices.length === 0 ? (
                  <div className="text-[#7c927b] py-2 text-center">
                    {isRunning ? 'No active voices in current state' : 'Click "Start Live Audio" to listen'}
                  </div>
                ) : (
                  snapshot.voices.map((v) => {
                    const isPaused = v.state === 'paused';
                    return (
                      <div
                        key={v.instanceId}
                        className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-[#0c130f] border border-white/8"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onJumpToSound(v.soundId)}
                            className="text-[#e7f1e6] hover:text-[#98d39f] truncate block text-left cursor-pointer"
                            title={`${v.soundId} (${v.assetId})`}
                          >
                            {v.soundId}
                          </button>
                          <div className="text-[9.5px] text-[#7f967e] truncate">
                            {v.state} · g:{v.effectiveGain.toFixed(2)} · {Math.round(v.lowpassHz)}Hz
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              isPaused ? onResumeVoice(v.instanceId) : onPauseVoice(v.instanceId)
                            }
                            className="p-1 rounded bg-[#18251d] hover:bg-[#23372b] text-[#cfe0cd] cursor-pointer"
                          >
                            {isPaused ? <Play className="w-2.5 h-2.5" /> : <Pause className="w-2.5 h-2.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onStopVoice(v.instanceId)}
                            className="p-1 rounded bg-[#2c1918] hover:bg-[#442422] text-[#f0b4ae] cursor-pointer"
                          >
                            <Square className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {monitorTab === 'rules' && (
              <div className="space-y-1.5">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={ruleFilter}
                    onChange={(e) => setRuleFilter(e.target.value)}
                    placeholder="Filter rules..."
                    className={`${INPUT_CLASS} py-1 text-[11px]`}
                  />
                  <button type="button" onClick={onClearQuotas} className={BTN_SECONDARY} title="Clear quotas & cooldowns">
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </div>
                {filteredRules.slice(0, 50).map((r) => (
                  <div
                    key={r.soundId}
                    className="px-2 py-1 rounded bg-[#0c130f] border border-white/8"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onJumpToSound(r.soundId)}
                        className="truncate text-[#e2ede1] hover:text-[#98d39f] text-left cursor-pointer"
                      >
                        {r.soundId}
                      </button>
                      <span className={r.eligible ? 'text-[#84d48f]' : 'text-[#e38c7c]'}>
                        {r.eligible ? 'eligible' : 'blocked'}
                      </span>
                    </div>
                    {r.reasons.length > 0 && (
                      <div className="text-[9.5px] text-[#8ca38b] truncate">{r.reasons.join('; ')}</div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {monitorTab === 'mixer' && (
              <div className="space-y-1.5">
                {(snapshot?.buses ?? []).map((b) => (
                  <div key={b.id} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSetBusMuted(b.id, !b.muted)}
                      className={`p-1 rounded border cursor-pointer ${
                        b.muted
                          ? 'bg-[#3a1c1b] border-[#a85c54] text-[#f0aba4]'
                          : 'bg-[#16221b] border-white/10 text-[#cfe0cd]'
                      }`}
                    >
                      {b.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                    </button>
                    <span className="w-32 truncate text-[10.5px] text-[#d5e4d4]" title={b.id}>
                      {b.id}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={b.volume}
                      onChange={(e) => onSetBusVolume(b.id, Number(e.target.value))}
                      className="flex-1 accent-[#77ab7d] cursor-pointer"
                    />
                    <span className="w-8 text-right tabular-nums text-[10px] text-[#9eb69d]">
                      {b.effectiveGain.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {monitorTab === 'events' && (
              <div className="space-y-2">
                {snapshot && snapshot.disturbances.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[10px] uppercase text-[#e6c675]">Active Disturbances</div>
                    {snapshot.disturbances.map((d) => (
                      <div key={d.instanceId} className="p-1.5 rounded bg-[#251f12] border border-[#a88a45]/40 text-[10px]">
                        {d.profileId} · {d.distanceFromListenerM.toFixed(0)}m
                      </div>
                    ))}
                  </div>
                )}
                <div className="space-y-1">
                  {(!snapshot || snapshot.recentEvents.length === 0) ? (
                    <div className="text-[#7c927b] text-center py-2">No events yet</div>
                  ) : (
                    [...snapshot.recentEvents].reverse().map((ev) => (
                      <div
                        key={ev.id}
                        className="flex justify-between gap-2 py-0.5 border-b border-white/5 text-[10px]"
                      >
                        <span className="text-[#dce9da]">{ev.type}</span>
                        <span className="text-[#879e86]">{ev.origin} · d{ev.chainDepth}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};
