import React, { useState } from 'react';
import { Copy, Headphones, Music, Play, Plus, Sparkles, Square, Trash2 } from 'lucide-react';
import type {
  ActiveVoiceSnapshot,
  BiomeId,
  BiomeProfile,
  MusicProfile,
  SoundscapeConfig,
} from '../../soundscape/types';
import {
  ALL_BIOME_IDS,
  extractSensitivitiesForBiome,
  extractSensitivitiesForSound,
} from '../simulationContext';
import { ConditionEditor } from './ConditionEditor';
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  FieldRow,
  INPUT_CLASS,
  OptionalNumberInput,
  RangeInputField,
  SectionCard,
  SELECT_CLASS,
  ToggleField,
  UnitInputField,
  UnitPairField,
} from './FieldPrimitives';

export const BiomeEditor: React.FC<{
  biome: BiomeProfile;
  config: SoundscapeConfig;
  activeBiome: BiomeId;
  activeVoices: ActiveVoiceSnapshot[];
  onChange: (next: BiomeProfile) => void;
  onDelete: () => void;
  onEnterBiome: (biomeId: BiomeId) => void;
  onAuditionSound: (soundId: string) => void;
  onJumpToSound: (soundId: string) => void;
  onApplyTimeHour: (hour: number) => void;
  onApplyWeather: (weather: 'clear' | 'mist' | 'rain' | 'storm') => void;
}> = ({
  biome,
  config,
  activeBiome,
  activeVoices,
  onChange,
  onDelete,
  onEnterBiome,
  onAuditionSound,
  onJumpToSound,
  onApplyTimeHour,
  onApplyWeather,
}) => {
  const [soundToAdd, setSoundToAdd] = useState(
    config.sounds.find((s) => s.trigger.type === 'continuous')?.id ?? config.sounds[0]?.id ?? ''
  );

  const sensitivity = extractSensitivitiesForBiome(biome.id, config);
  const playingIds = new Set(activeVoices.map((v) => v.soundId));
  const isCurrentBiome = activeBiome === biome.id;

  const biomeScopedSounds = config.sounds.filter((s) => {
    const sInfo = extractSensitivitiesForSound(s);
    return sInfo.biomes.includes(biome.id);
  });

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Headphones className="w-4 h-4 text-[#86be8d]" />
            <h2 className="text-base font-mono font-semibold text-[#eef6ed]">{biome.id}</h2>
            {isCurrentBiome && (
              <span className="px-2 py-0.5 rounded bg-[#24452c] border border-[#72aa7d]/60 font-mono text-[10.5px] text-[#e7f7e9]">
                LIVE SIMULATOR HERE
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => onEnterBiome(biome.id)} className={BTN_PRIMARY}>
              <Play className="w-3.5 h-3.5" />
              Listen in {biome.id}
            </button>
            <button type="button" onClick={onDelete} className={BTN_DANGER}>
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
          {sensitivity.hasTime && (
            <>
              <span className="text-[#94b293]">Time-sensitive items:</span>
              <button type="button" onClick={() => onApplyTimeHour(5.5)} className={BTN_SECONDARY}>
                Dawn 05:30
              </button>
              <button type="button" onClick={() => onApplyTimeHour(12.5)} className={BTN_SECONDARY}>
                Day 12:30
              </button>
              <button type="button" onClick={() => onApplyTimeHour(20.5)} className={BTN_SECONDARY}>
                Dusk 20:30
              </button>
              <button type="button" onClick={() => onApplyTimeHour(23.5)} className={BTN_SECONDARY}>
                Night 23:30
              </button>
            </>
          )}
          {sensitivity.hasWeather && (
            <>
              <span className="text-[#94b293] ml-2">Weather:</span>
              {(['clear', 'mist', 'rain', 'storm'] as const).map((w) => (
                <button key={w} type="button" onClick={() => onApplyWeather(w)} className={BTN_SECONDARY}>
                  {w}
                </button>
              ))}
            </>
          )}
        </div>
      </div>

      <SectionCard title="Biome Profile Settings">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FieldRow label="Biome ID">
            <select
              value={biome.id}
              onChange={(e) => onChange({ ...biome, id: e.target.value as BiomeId })}
              className={`${SELECT_CLASS} font-mono`}
            >
              {ALL_BIOME_IDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </FieldRow>

          <FieldRow label="Extends (Parent Biome)">
            <select
              value={biome.extends ?? ''}
              onChange={(e) => onChange({ ...biome, extends: e.target.value || undefined })}
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {config.biomes
                .filter((b) => b.id !== biome.id)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.id}
                  </option>
                ))}
            </select>
          </FieldRow>
        </div>
      </SectionCard>

      <SectionCard
        title={`Continuous Ambience Layers (${biome.layers.length})`}
        subtitle="Blended smoothly when the player enters or approaches this biome"
      >
        <div className="space-y-2">
          {biome.layers.map((layer, idx) => {
            const soundDef = config.sounds.find((s) => s.id === layer.sound);
            const isPlaying = playingIds.has(layer.sound);
            return (
              <div
                key={`${layer.sound}-${idx}`}
                className={`flex flex-wrap items-center gap-2 p-2.5 rounded border ${
                  !soundDef
                    ? 'bg-[#2a1414] border-[#c4605a]/60'
                    : isPlaying
                      ? 'bg-[#122217] border-[#669f71]/55'
                      : 'bg-[#0c130f] border-white/10'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${isPlaying ? 'bg-[#7cd489]' : 'bg-[#4f614e]'}`}
                />
                <select
                  value={layer.sound}
                  onChange={(e) => {
                    const nextLayers = biome.layers.map((item, i) =>
                      i === idx ? { ...item, sound: e.target.value } : item
                    );
                    onChange({ ...biome, layers: nextLayers });
                  }}
                  className={`${SELECT_CLASS} flex-1 min-w-[200px] font-mono`}
                >
                  {!soundDef && <option value={layer.sound}>[MISSING] {layer.sound}</option>}
                  {config.sounds.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} ({s.trigger.type})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] text-[#8da38c]">weight</span>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={layer.weight ?? 1}
                    onChange={(e) => {
                      const nextLayers = biome.layers.map((item, i) =>
                        i === idx ? { ...item, weight: Number(e.target.value) } : item
                      );
                      onChange({ ...biome, layers: nextLayers });
                    }}
                    className="w-20 accent-[#77ab7d] cursor-pointer"
                  />
                  <span className="font-mono text-[11px] tabular-nums w-8 text-right text-[#d4e4d2]">
                    {(layer.weight ?? 1).toFixed(2)}
                  </span>
                </div>
                <input
                  type="text"
                  value={(layer.tags ?? []).join(', ')}
                  placeholder="tags (day, night)"
                  onChange={(e) => {
                    const tags = e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const nextLayers = biome.layers.map((item, i) =>
                      i === idx ? { ...item, tags: tags.length > 0 ? tags : undefined } : item
                    );
                    onChange({ ...biome, layers: nextLayers });
                  }}
                  className={`${INPUT_CLASS} w-32 font-mono`}
                />
                <button
                  type="button"
                  onClick={() => onAuditionSound(layer.sound)}
                  title="Audition layer"
                  className="p-1.5 rounded bg-[#18281e] hover:bg-[#243d2d] text-[#9ad1a1] cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                </button>
                {soundDef && (
                  <button
                    type="button"
                    onClick={() => onJumpToSound(layer.sound)}
                    className="text-[11px] font-mono text-[#8ec195] hover:underline cursor-pointer"
                  >
                    edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...biome,
                      layers: biome.layers.filter((_, i) => i !== idx),
                    })
                  }
                  className="p-1 text-[#95ab94] hover:text-[#f29b9b] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <select
            value={soundToAdd}
            onChange={(e) => setSoundToAdd(e.target.value)}
            className={`${SELECT_CLASS} flex-1 font-mono`}
          >
            {config.sounds.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} ({s.trigger.type} · {s.bus})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!soundToAdd) return;
              onChange({
                ...biome,
                layers: [...biome.layers, { sound: soundToAdd, weight: 1.0 }],
              });
            }}
            className={BTN_SECONDARY}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Layer
          </button>
        </div>
      </SectionCard>

      <SectionCard
        title={`Wildlife & Rules Targeting "${biome.id}" (${biomeScopedSounds.length})`}
        subtitle="Sounds whose conditions explicitly include this biome"
      >
        {biomeScopedSounds.length === 0 ? (
          <div className="text-xs text-[#7c927b]">
            No sounds explicitly filter for this biome in their conditions.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
            {biomeScopedSounds.map((s) => {
              const info = extractSensitivitiesForSound(s);
              const playing = playingIds.has(s.id);
              return (
                <div
                  key={s.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded border ${
                    playing
                      ? 'bg-[#132418] border-[#6ba676]/55'
                      : 'bg-[#0c130f] border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onJumpToSound(s.id)}
                      className="font-mono text-xs text-[#e3eee2] hover:text-[#98d39f] truncate block cursor-pointer text-left"
                    >
                      {s.id}
                    </button>
                    <div className="text-[10px] font-mono text-[#819880] flex flex-wrap gap-1.5 mt-0.5">
                      <span>{s.trigger.type}</span>
                      {info.hasTime && <span className="text-[#c5c27b]">time</span>}
                      {info.hasWeather && <span className="text-[#7eb4cc]">weather</span>}
                      {info.hasFeature && <span className="text-[#8fc295]">feature</span>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAuditionSound(s.id)}
                    className="p-1.5 rounded bg-[#18281e] hover:bg-[#243d2d] text-[#9ad1a1] shrink-0 cursor-pointer"
                    title="Audition sound"
                  >
                    <Play className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
};

export const MusicEditor: React.FC<{
  profile: MusicProfile;
  config: SoundscapeConfig;
  isActiveProfile: boolean;
  activeTrackId: string | null;
  onChange: (next: MusicProfile) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onPreviewTrack: (assetId: string) => void;
  onStopPreview: () => void;
  onMatchContext: () => void;
}> = ({
  profile,
  config,
  isActiveProfile,
  activeTrackId,
  onChange,
  onDuplicate,
  onDelete,
  onPreviewTrack,
  onStopPreview,
  onMatchContext,
}) => {
  const [assetToAdd, setAssetToAdd] = useState(
    config.assets.find((a) => a.id.includes('music'))?.id ?? config.assets[0]?.id ?? ''
  );

  const updatePlayback = (patch: Partial<MusicProfile['playback']>) => {
    onChange({ ...profile, playback: { ...profile.playback, ...patch } });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Music className="w-4 h-4 text-[#8cc693]" />
          <h2 className="text-base font-mono font-semibold text-[#eef6ed]">{profile.id}</h2>
          {isActiveProfile && (
            <span className="px-2 py-0.5 rounded bg-[#24452c] border border-[#72aa7d]/60 font-mono text-[10.5px] text-[#e7f7e9]">
              PLAYING {activeTrackId ? `· ${activeTrackId}` : ''}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={onMatchContext} className={BTN_PRIMARY}>
            <Sparkles className="w-3.5 h-3.5" />
            Play In Matching Context
          </button>
          <button type="button" onClick={onStopPreview} className={BTN_SECONDARY}>
            <Square className="w-3 h-3" />
            Stop Preview
          </button>
          <button type="button" onClick={onDuplicate} className={BTN_SECONDARY}>
            <Copy className="w-3.5 h-3.5" />
            Duplicate
          </button>
          <button type="button" onClick={onDelete} className={BTN_DANGER}>
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>

      <SectionCard title="Profile Identity">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FieldRow label="Music Profile ID">
            <input
              type="text"
              value={profile.id}
              onChange={(e) => onChange({ ...profile, id: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
          <FieldRow label="Bus">
            <select
              value={profile.bus}
              onChange={(e) => onChange({ ...profile, bus: e.target.value })}
              className={`${SELECT_CLASS} font-mono`}
            >
              {config.buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id}
                </option>
              ))}
            </select>
          </FieldRow>
        </div>
      </SectionCard>

      <SectionCard title={`Tracks (${profile.assets.length})`}>
        <div className="space-y-1.5">
          {profile.assets.map((ref, idx) => (
            <div
              key={`${ref.assetId}-${idx}`}
              className="flex flex-wrap items-center gap-2 p-2 rounded bg-[#0c130f] border border-white/10"
            >
              <button
                type="button"
                onClick={() => onPreviewTrack(ref.assetId)}
                className="p-1.5 rounded bg-[#18271e] hover:bg-[#243b2c] text-[#9ad1a1] cursor-pointer"
                title="Preview track"
              >
                <Play className="w-3.5 h-3.5" />
              </button>
              <select
                value={ref.assetId}
                onChange={(e) =>
                  onChange({
                    ...profile,
                    assets: profile.assets.map((item, i) =>
                      i === idx ? { ...item, assetId: e.target.value } : item
                    ),
                  })
                }
                className={`${SELECT_CLASS} flex-1 font-mono`}
              >
                {config.assets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id} ({a.file})
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                step={0.1}
                value={ref.weight ?? 1}
                onChange={(e) =>
                  onChange({
                    ...profile,
                    assets: profile.assets.map((item, i) =>
                      i === idx ? { ...item, weight: Number(e.target.value) } : item
                    ),
                  })
                }
                className={`${INPUT_CLASS} w-20 font-mono`}
              />
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...profile,
                    assets: profile.assets.filter((_, i) => i !== idx),
                  })
                }
                className="p-1 text-[#95ab94] hover:text-[#f29b9b] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={assetToAdd}
            onChange={(e) => setAssetToAdd(e.target.value)}
            className={`${SELECT_CLASS} flex-1 font-mono`}
          >
            {config.assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.id} — {a.file}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (!assetToAdd) return;
              onChange({
                ...profile,
                assets: [...profile.assets, { assetId: assetToAdd, weight: 1 }],
              });
            }}
            className={BTN_SECONDARY}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Track
          </button>
        </div>
      </SectionCard>

      <SectionCard title="Playback">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <RangeInputField
            label="Volume"
            value={profile.playback.volume}
            onChange={(volume) => updatePlayback({ volume })}
            min={0}
            max={2}
            step={0.02}
            defaultValue={0.1}
          />
          <UnitInputField
            label="Fade In"
            value={profile.playback.fadeInMs}
            onChange={(fadeInMs) => updatePlayback({ fadeInMs })}
            placeholder="4s"
          />
          <UnitInputField
            label="Fade Out"
            value={profile.playback.fadeOutMs}
            onChange={(fadeOutMs) => updatePlayback({ fadeOutMs })}
            placeholder="4s"
          />
          <UnitInputField
            label="Crossfade"
            value={profile.playback.crossfadeMs}
            onChange={(crossfadeMs) => updatePlayback({ crossfadeMs })}
            placeholder="4s"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <UnitPairField
            label="Pause Between Tracks"
            value={profile.playback.loop?.pause}
            onChange={(pause) =>
              updatePlayback({
                loop: pause ? { ...(profile.playback.loop ?? { count: 1 }), pause } : undefined,
              })
            }
            placeholderMin="45s"
            placeholderMax="90s"
          />
          <FieldRow label="Priority">
            <OptionalNumberInput
              value={profile.playback.priority}
              onChange={(priority) => updatePlayback({ priority })}
              step={1}
            />
          </FieldRow>
          <ToggleField
            label="Avoid Consecutive Repeat"
            checked={Boolean(profile.playback.avoidConsecutiveRepetition)}
            onChange={(checked) =>
              updatePlayback({ avoidConsecutiveRepetition: checked || undefined })
            }
          />
        </div>
      </SectionCard>

      <SectionCard title="Conditions">
        <ConditionEditor
          title="When This Music Profile Activates"
          value={profile.conditions}
          onChange={(conditions) => onChange({ ...profile, conditions })}
        />
      </SectionCard>
    </div>
  );
};
