import React, { useState } from 'react';
import { Copy, Play, Plus, Sparkles, Square, Trash2, Volume2, Zap } from 'lucide-react';
import type {
  ActiveVoiceSnapshot,
  ClockDomain,
  ConcurrencyPolicy,
  ConditionLossPolicy,
  FeatureType,
  GaitType,
  QuotaPeriod,
  QuotaScope,
  RuleDiagnosticsRow,
  SelectionMode,
  SoundDefinition,
  SoundscapeConfig,
  SpatialMode,
  SurfaceMaterial,
  TriggerType,
} from '../../soundscape/types';
import {
  ALL_FEATURE_TYPES,
  ALL_SURFACE_MATERIALS,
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
  TagListEditor,
  ToggleField,
  UnitInputField,
  UnitPairField,
} from './FieldPrimitives';

const TRIGGER_TYPES: TriggerType[] = [
  'continuous',
  'stochastic',
  'scheduled',
  'repeating',
  'event',
  'state_driven',
];

const SPATIAL_MODES: SpatialMode[] = [
  'non_spatial',
  'world',
  'listener_relative',
  'player_attached',
  'moving_entity',
  'linear_feature',
  'area',
  'volume',
  'generated_point',
];

const CONCURRENCY_POLICIES: ConcurrencyPolicy[] = [
  'allow',
  'reject_new',
  'restart',
  'replace_oldest',
  'replace_quietest',
  'replace_lowest_priority',
  'queue',
  'virtualise',
];

const CONDITION_LOSS_POLICIES: ConditionLossPolicy[] = [
  'finish',
  'fade_out',
  'crossfade',
  'pause',
  'stop_immediately',
];

const SELECTION_MODES: SelectionMode[] = ['weighted', 'random', 'sequential', 'shuffle_bag'];
const QUOTA_SCOPES: QuotaScope[] = ['global', 'player', 'region', 'biome', 'emitter', 'entity'];
const QUOTA_PERIODS: QuotaPeriod[] = ['day', 'night', 'window', 'rolling', 'all_time'];
const GAIT_TYPES: GaitType[] = ['walk', 'run', 'sprint', 'crouch', 'wade', 'swim', 'jump', 'land', 'slide'];

export const SoundEditor: React.FC<{
  sound: SoundDefinition;
  config: SoundscapeConfig;
  usedBy: string[];
  activeVoices: ActiveVoiceSnapshot[];
  ruleRow: RuleDiagnosticsRow | undefined;
  onChange: (next: SoundDefinition) => void;
  onRenameId: (oldId: string, newId: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAudition: () => void;
  onStopAudition: () => void;
  onMatchContext: () => void;
  onTriggerEvent: (eventType: string) => void;
  onPreviewAsset: (assetId: string) => void;
  onJumpToAsset: (assetId: string) => void;
}> = ({
  sound,
  config,
  usedBy,
  activeVoices,
  ruleRow,
  onChange,
  onRenameId,
  onDuplicate,
  onDelete,
  onAudition,
  onStopAudition,
  onMatchContext,
  onTriggerEvent,
  onPreviewAsset,
  onJumpToAsset,
}) => {
  const [idDraft, setIdDraft] = useState(sound.id);
  const [assetToAdd, setAssetToAdd] = useState(config.assets[0]?.id ?? '');
  const sensitivities = extractSensitivitiesForSound(sound);

  React.useEffect(() => {
    setIdDraft(sound.id);
  }, [sound.id]);

  const commitRename = () => {
    const clean = idDraft.trim();
    if (clean && clean !== sound.id) {
      onRenameId(sound.id, clean);
    } else {
      setIdDraft(sound.id);
    }
  };

  const updatePlayback = (patch: Partial<SoundDefinition['playback']>) => {
    onChange({ ...sound, playback: { ...sound.playback, ...patch } });
  };

  const updateSpatial = (patch: Partial<SoundDefinition['spatial']>) => {
    onChange({ ...sound, spatial: { ...sound.spatial, ...patch } });
  };

  const updateSchedule = (patch: Partial<NonNullable<SoundDefinition['schedule']>>) => {
    const merged = { ...(sound.schedule ?? {}), ...patch };
    const cleaned = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined));
    onChange({
      ...sound,
      schedule: Object.keys(cleaned).length > 0 ? cleaned : undefined,
    });
  };

  const updateLimits = (patch: Partial<NonNullable<SoundDefinition['limits']>>) => {
    const merged = { ...(sound.limits ?? {}), ...patch };
    const cleaned = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined));
    onChange({
      ...sound,
      limits: Object.keys(cleaned).length > 0 ? cleaned : undefined,
    });
  };

  const isPlaying = activeVoices.length > 0;
  const hasMatchingContext =
    sensitivities.hasBiome ||
    sensitivities.hasTime ||
    sensitivities.hasWeather ||
    sensitivities.hasStructure ||
    sensitivities.hasFeature;

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isPlaying
                  ? 'bg-[#7cd489] shadow-[0_0_8px_#7cd489]'
                  : ruleRow?.eligible
                    ? 'bg-[#b5d67c]'
                    : 'bg-[#5a6c59]'
              }`}
            />
            <h2 className="text-base font-mono font-semibold text-[#eef6ed] truncate">{sound.id}</h2>
            <span className="px-2 py-0.5 rounded bg-[#18261e] border border-white/10 font-mono text-[10.5px] text-[#a7c2a6]">
              {sound.trigger.type}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={onAudition} className={BTN_PRIMARY}>
              <Play className="w-3.5 h-3.5" />
              Audition
            </button>
            <button type="button" onClick={onStopAudition} className={BTN_SECONDARY}>
              <Square className="w-3 h-3" />
              Stop
            </button>
            {hasMatchingContext && (
              <button type="button" onClick={onMatchContext} className={BTN_SECONDARY}>
                <Sparkles className="w-3.5 h-3.5 text-[#dfc074]" />
                Match Context
              </button>
            )}
            {sensitivities.triggerEvents.map((ev) => (
              <button
                key={ev}
                type="button"
                onClick={() => onTriggerEvent(ev)}
                className={BTN_SECONDARY}
              >
                <Zap className="w-3 h-3 text-[#e0b86d]" />
                {ev}
              </button>
            ))}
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

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono">
          <span className={isPlaying ? 'text-[#84d48f]' : ruleRow?.eligible ? 'text-[#b9d999]' : 'text-[#e39b8b]'}>
            Live:{' '}
            {isPlaying
              ? `PLAYING (${activeVoices.length} voice${activeVoices.length > 1 ? 's' : ''}, gain ${activeVoices[0].effectiveGain.toFixed(2)})`
              : ruleRow
                ? ruleRow.eligible
                  ? 'ELIGIBLE (waiting for schedule/trigger)'
                  : `BLOCKED: ${ruleRow.reasons.join('; ') || 'conditions false'}`
                : sound.trigger.type === 'event'
                  ? 'EVENT-TRIGGERED'
                  : 'IDLE'}
          </span>
          {usedBy.length > 0 && (
            <span className="text-[#8ba38a]">Used by: {usedBy.join(', ')}</span>
          )}
        </div>
      </div>

      <SectionCard title="Identity & Trigger">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <FieldRow label="Sound ID" hint="renames refs">
            <input
              type="text"
              value={idDraft}
              onChange={(e) => setIdDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
              }}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>

          <FieldRow label="Bus">
            <select
              value={sound.bus}
              onChange={(e) => onChange({ ...sound, bus: e.target.value })}
              className={`${SELECT_CLASS} font-mono`}
            >
              {config.buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id}
                </option>
              ))}
            </select>
          </FieldRow>

          <FieldRow label="Trigger Type">
            <select
              value={sound.trigger.type}
              onChange={(e) =>
                onChange({
                  ...sound,
                  trigger: {
                    ...sound.trigger,
                    type: e.target.value as TriggerType,
                  },
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              {TRIGGER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </FieldRow>
        </div>

        {sound.trigger.type === 'event' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FieldRow label="Primary Event Name" hint="e.g. player.jump">
              <input
                type="text"
                value={sound.trigger.event ?? ''}
                onChange={(e) =>
                  onChange({
                    ...sound,
                    trigger: {
                      ...sound.trigger,
                      event: e.target.value.trim() || undefined,
                    },
                  })
                }
                className={`${INPUT_CLASS} font-mono`}
              />
            </FieldRow>
            <FieldRow label="Additional Events" hint="comma-separated">
              <input
                type="text"
                value={(sound.trigger.events ?? []).join(', ')}
                onChange={(e) => {
                  const arr = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  onChange({
                    ...sound,
                    trigger: {
                      ...sound.trigger,
                      events: arr.length > 0 ? arr : undefined,
                    },
                  });
                }}
                className={`${INPUT_CLASS} font-mono`}
              />
            </FieldRow>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FieldRow label="Extends (Parent Sound)">
            <select
              value={sound.extends ?? ''}
              onChange={(e) =>
                onChange({ ...sound, extends: e.target.value || undefined })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {config.sounds
                .filter((s) => s.id !== sound.id)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id}
                  </option>
                ))}
            </select>
          </FieldRow>
          <ToggleField
            label="Embedded Thunder Suppressed"
            checked={Boolean(sound.embeddedThunderSuppressed)}
            onChange={(checked) =>
              onChange({ ...sound, embeddedThunderSuppressed: checked || undefined })
            }
            hint="Disable when embedded thunder ambience is active"
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Assets"
        subtitle="Clips selected by playback.selection; click speaker to preview clip directly"
      >
        <div className="space-y-1.5">
          {sound.assets.map((ref, idx) => {
            const assetDef = config.assets.find((a) => a.id === ref.assetId);
            const missingDef = !assetDef;
            return (
              <div
                key={`${ref.assetId}-${idx}`}
                className={`flex flex-wrap items-center gap-2 p-2 rounded border ${
                  missingDef
                    ? 'bg-[#2a1414] border-[#c4605a]/60'
                    : 'bg-[#0c130f] border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPreviewAsset(ref.assetId)}
                  disabled={missingDef}
                  title="Preview asset"
                  className="p-1.5 rounded bg-[#18271e] hover:bg-[#243b2c] border border-white/10 text-[#9ad1a1] disabled:opacity-40 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
                <select
                  value={ref.assetId}
                  onChange={(e) => {
                    const nextAssets = sound.assets.map((item, i) =>
                      i === idx ? { ...item, assetId: e.target.value } : item
                    );
                    onChange({ ...sound, assets: nextAssets });
                  }}
                  className={`${SELECT_CLASS} flex-1 min-w-[200px] font-mono`}
                >
                  {missingDef && (
                    <option value={ref.assetId}>[MISSING] {ref.assetId}</option>
                  )}
                  {config.assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.id} ({a.file})
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1">
                  <span className="text-[10.5px] text-[#8da38c]">weight</span>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    value={ref.weight ?? 1}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (!Number.isFinite(n)) return;
                      const nextAssets = sound.assets.map((item, i) =>
                        i === idx ? { ...item, weight: n } : item
                      );
                      onChange({ ...sound, assets: nextAssets });
                    }}
                    className={`${INPUT_CLASS} w-20 font-mono tabular-nums`}
                  />
                </div>
                {assetDef && (
                  <button
                    type="button"
                    onClick={() => onJumpToAsset(assetDef.id)}
                    className="text-[10.5px] font-mono text-[#8ec195] hover:underline cursor-pointer"
                  >
                    edit
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...sound,
                      assets: sound.assets.filter((_, i) => i !== idx),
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
                ...sound,
                assets: [...sound.assets, { assetId: assetToAdd, weight: 1 }],
              });
            }}
            className={BTN_SECONDARY}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Asset
          </button>
        </div>
      </SectionCard>

      <SectionCard title="Playback & Looping">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <RangeInputField
            label="Volume"
            value={sound.playback.volume}
            onChange={(volume) => updatePlayback({ volume })}
            min={0}
            max={4}
            step={0.05}
            defaultValue={0.7}
          />
          <RangeInputField
            label="Pitch"
            value={sound.playback.pitch}
            onChange={(pitch) => updatePlayback({ pitch })}
            min={0.1}
            max={4}
            step={0.02}
            defaultValue={1}
          />
          <RangeInputField
            label="Speed"
            value={sound.playback.speed}
            onChange={(speed) => updatePlayback({ speed })}
            min={0.1}
            max={4}
            step={0.02}
            defaultValue={1}
          />
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <UnitInputField
            label="Fade In"
            value={sound.playback.fadeInMs}
            onChange={(fadeInMs) => updatePlayback({ fadeInMs })}
            placeholder="e.g. 500ms"
          />
          <UnitInputField
            label="Fade Out"
            value={sound.playback.fadeOutMs}
            onChange={(fadeOutMs) => updatePlayback({ fadeOutMs })}
            placeholder="e.g. 1.2s"
          />
          <UnitInputField
            label="Crossfade"
            value={sound.playback.crossfadeMs}
            onChange={(crossfadeMs) => updatePlayback({ crossfadeMs })}
            placeholder="e.g. 2s"
          />
          <FieldRow label="On Condition Lost">
            <select
              value={sound.playback.onConditionLost ?? ''}
              onChange={(e) =>
                updatePlayback({
                  onConditionLost: (e.target.value || undefined) as ConditionLossPolicy | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(default)</option>
              {CONDITION_LOSS_POLICIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <FieldRow label="Selection Mode">
            <select
              value={sound.playback.selection ?? ''}
              onChange={(e) =>
                updatePlayback({
                  selection: (e.target.value || undefined) as SelectionMode | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(default)</option>
              {SELECTION_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Concurrency Policy">
            <select
              value={sound.playback.concurrencyPolicy ?? ''}
              onChange={(e) =>
                updatePlayback({
                  concurrencyPolicy: (e.target.value || undefined) as ConcurrencyPolicy | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(default)</option>
              {CONCURRENCY_POLICIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Priority">
            <OptionalNumberInput
              value={sound.playback.priority}
              onChange={(priority) => updatePlayback({ priority })}
              step={1}
              placeholder="50"
            />
          </FieldRow>
          <FieldRow label="Max Instances">
            <OptionalNumberInput
              value={sound.playback.maxInstances}
              onChange={(maxInstances) => updatePlayback({ maxInstances })}
              min={1}
              step={1}
              placeholder="1"
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 border-t border-white/8">
          <FieldRow label="Loop Count" hint="'infinite' or number">
            <input
              type="text"
              value={sound.playback.loop?.count === undefined ? '' : String(sound.playback.loop.count)}
              placeholder="1 or infinite"
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                  const nextLoop = { ...sound.playback.loop };
                  delete nextLoop.count;
                  updatePlayback({
                    loop: Object.keys(nextLoop).length > 0 ? nextLoop : undefined,
                  });
                  return;
                }
                const count = raw === 'infinite' ? 'infinite' : Number(raw);
                if (count === 'infinite' || (Number.isFinite(count) && count >= 1)) {
                  updatePlayback({ loop: { ...sound.playback.loop, count } });
                }
              }}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
          <UnitPairField
            label="Loop Pause [min, max]"
            value={sound.playback.loop?.pause}
            onChange={(pause) => {
              const nextLoop = { ...sound.playback.loop, pause };
              if (!pause) delete nextLoop.pause;
              updatePlayback({
                loop: Object.keys(nextLoop).length > 0 ? nextLoop : undefined,
              });
            }}
            placeholderMin="2s"
            placeholderMax="6s"
          />
          <ToggleField
            label="Preserve Offset On Resume"
            checked={Boolean(sound.playback.loop?.preserveOffsetOnResume)}
            onChange={(checked) => {
              const nextLoop = { ...sound.playback.loop };
              if (checked) nextLoop.preserveOffsetOnResume = true;
              else delete nextLoop.preserveOffsetOnResume;
              updatePlayback({
                loop: Object.keys(nextLoop).length > 0 ? nextLoop : undefined,
              });
            }}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <ToggleField
            label="Avoid Consecutive Repeat"
            checked={Boolean(sound.playback.avoidConsecutiveRepetition)}
            onChange={(checked) =>
              updatePlayback({ avoidConsecutiveRepetition: checked || undefined })
            }
          />
          <ToggleField
            label="Long Gait Loop"
            checked={Boolean(sound.playback.isLongGaitLoop)}
            onChange={(checked) => updatePlayback({ isLongGaitLoop: checked || undefined })}
          />
          <UnitInputField
            label="Max Queue Age"
            value={sound.playback.maxQueueAgeMs}
            onChange={(maxQueueAgeMs) => updatePlayback({ maxQueueAgeMs })}
            placeholder="200ms"
          />
        </div>
      </SectionCard>

      <SectionCard title="Spatial & Acoustics">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <FieldRow label="Spatial Mode">
            <select
              value={sound.spatial.mode}
              onChange={(e) => updateSpatial({ mode: e.target.value as SpatialMode })}
              className={`${SELECT_CLASS} font-mono`}
            >
              {SPATIAL_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Attenuation">
            <select
              value={sound.spatial.attenuation ?? ''}
              onChange={(e) =>
                updateSpatial({
                  attenuation: (e.target.value || undefined) as
                    | 'none'
                    | 'inverse_distance'
                    | 'linear'
                    | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(default)</option>
              <option value="none">none</option>
              <option value="inverse_distance">inverse_distance</option>
              <option value="linear">linear</option>
            </select>
          </FieldRow>
          <UnitInputField
            label="Ref Distance"
            value={sound.spatial.referenceDistanceM}
            onChange={(referenceDistanceM) => updateSpatial({ referenceDistanceM })}
            placeholder="8m"
          />
          <UnitInputField
            label="Max Distance"
            value={sound.spatial.maximumDistanceM}
            onChange={(maximumDistanceM) => updateSpatial({ maximumDistanceM })}
            placeholder="80m"
          />
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <FieldRow label="Rolloff Factor">
            <OptionalNumberInput
              value={sound.spatial.rolloffFactor}
              onChange={(rolloffFactor) => updateSpatial({ rolloffFactor })}
              min={0}
              step={0.1}
              placeholder="1.0"
            />
          </FieldRow>
          <UnitPairField
            label="Spawn Distance [min, max]"
            value={sound.spatial.spawnDistanceM}
            onChange={(spawnDistanceM) => updateSpatial({ spawnDistanceM })}
            placeholderMin="12m"
            placeholderMax="50m"
          />
          <RangeInputField
            label="Elevation Offset (m)"
            value={sound.spatial.elevationOffsetM}
            onChange={(elevationOffsetM) => updateSpatial({ elevationOffsetM })}
            min={-20}
            max={100}
            step={0.5}
            defaultValue={0}
          />
          <FieldRow label="On Feature">
            <select
              value={sound.spatial.onFeature ?? ''}
              onChange={(e) =>
                updateSpatial({
                  onFeature: (e.target.value || undefined) as FeatureType | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {ALL_FEATURE_TYPES.map((ft) => (
                <option key={ft} value={ft}>
                  {ft}
                </option>
              ))}
            </select>
          </FieldRow>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <FieldRow label="Attach To">
            <input
              type="text"
              value={sound.spatial.attachTo ?? ''}
              placeholder="e.g. campfire"
              onChange={(e) => updateSpatial({ attachTo: e.target.value.trim() || undefined })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
          <ToggleField
            label="Occlusion"
            checked={Boolean(sound.spatial.occlusion)}
            onChange={(checked) => updateSpatial({ occlusion: checked })}
          />
          <ToggleField
            label="Env Acoustics"
            checked={sound.spatial.environmentalAcoustics !== false}
            onChange={(checked) => updateSpatial({ environmentalAcoustics: checked })}
          />
          <ToggleField
            label="Doppler"
            checked={Boolean(sound.spatial.doppler)}
            onChange={(checked) => updateSpatial({ doppler: checked || undefined })}
          />
        </div>
      </SectionCard>

      <SectionCard title="Conditions">
        <ConditionEditor
          title="Eligibility Condition Tree"
          value={sound.conditions}
          onChange={(conditions) => onChange({ ...sound, conditions })}
        />
      </SectionCard>

      <SectionCard title="Schedule & Quotas">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <UnitPairField
            label="Interval [min, max]"
            value={sound.schedule?.interval}
            onChange={(interval) => updateSchedule({ interval })}
            placeholderMin="20s"
            placeholderMax="60s"
          />
          <FieldRow label="Rate Per Minute">
            <OptionalNumberInput
              value={sound.schedule?.ratePerMinute}
              onChange={(ratePerMinute) => updateSchedule({ ratePerMinute })}
              min={0}
              step={0.1}
            />
          </FieldRow>
          <FieldRow label="Probability / Attempt">
            <OptionalNumberInput
              value={sound.schedule?.probabilityPerAttempt}
              onChange={(probabilityPerAttempt) => updateSchedule({ probabilityPerAttempt })}
              min={0}
              max={1}
              step={0.05}
            />
          </FieldRow>
          <FieldRow label="Window Probability">
            <OptionalNumberInput
              value={sound.schedule?.windowProbability}
              onChange={(windowProbability) => updateSchedule({ windowProbability })}
              min={0}
              max={1}
              step={0.05}
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <RangeInputField
            label="Occurrences / Window"
            value={sound.schedule?.occurrencesPerWindow}
            onChange={(val) =>
              updateSchedule({
                occurrencesPerWindow:
                  val === undefined
                    ? undefined
                    : Array.isArray(val)
                      ? val
                      : [val, val],
              })
            }
            min={0}
            max={200}
            step={1}
            defaultValue={2}
          />
          <UnitInputField
            label="Schedule Min Interval"
            value={sound.schedule?.minInterval}
            onChange={(minInterval) => updateSchedule({ minInterval })}
            placeholder="30s"
          />
          <FieldRow label="Schedule Clock">
            <select
              value={sound.schedule?.clock ?? ''}
              onChange={(e) =>
                updateSchedule({ clock: (e.target.value || undefined) as ClockDomain | undefined })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(default)</option>
              <option value="simulation">simulation</option>
              <option value="real">real</option>
            </select>
          </FieldRow>
          <FieldRow label="Missed Occurrence">
            <select
              value={sound.schedule?.missedOccurrence ?? ''}
              onChange={(e) =>
                updateSchedule({
                  missedOccurrence: (e.target.value || undefined) as 'skip' | 'play_latest' | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(default)</option>
              <option value="skip">skip</option>
              <option value="play_latest">play_latest</option>
            </select>
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-white/8">
          <UnitInputField
            label="Limits Cooldown"
            value={sound.limits?.cooldown}
            onChange={(cooldown) => updateLimits({ cooldown })}
            placeholder="15s"
          />
          <UnitInputField
            label="Limits Min Interval"
            value={sound.limits?.minInterval}
            onChange={(minInterval) => updateLimits({ minInterval })}
            placeholder="10s"
          />
          <FieldRow label="Max Occurrences">
            <OptionalNumberInput
              value={sound.limits?.maxOccurrences ?? sound.schedule?.maxOccurrences}
              onChange={(maxOccurrences) => updateLimits({ maxOccurrences })}
              min={0}
              step={1}
            />
          </FieldRow>
          <FieldRow label="Quota Group">
            <input
              type="text"
              value={sound.limits?.quotaGroup ?? sound.schedule?.quotaGroup ?? ''}
              onChange={(e) => updateLimits({ quotaGroup: e.target.value.trim() || undefined })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
          <FieldRow label="Quota Period">
            <select
              value={sound.limits?.quotaPeriod ?? sound.schedule?.quotaPeriod ?? ''}
              onChange={(e) =>
                updateLimits({
                  quotaPeriod: (e.target.value || undefined) as QuotaPeriod | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {QUOTA_PERIODS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Quota Scope">
            <select
              value={sound.limits?.scope ?? sound.schedule?.quotaScope ?? ''}
              onChange={(e) =>
                updateLimits({
                  scope: (e.target.value || undefined) as QuotaScope | undefined,
                })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {QUOTA_SCOPES.map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>
          </FieldRow>
        </div>
      </SectionCard>

      <SectionCard title="Gait Role & Tags">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FieldRow label="Gait Surface">
            <select
              value={sound.gaitRole?.surface ?? ''}
              onChange={(e) => {
                const surface = (e.target.value || undefined) as SurfaceMaterial | undefined;
                const gait = sound.gaitRole?.gait;
                onChange({
                  ...sound,
                  gaitRole: surface || gait ? { surface, gait } : undefined,
                });
              }}
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {ALL_SURFACE_MATERIALS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Gait Type">
            <select
              value={sound.gaitRole?.gait ?? ''}
              onChange={(e) => {
                const gait = (e.target.value || undefined) as GaitType | undefined;
                const surface = sound.gaitRole?.surface;
                onChange({
                  ...sound,
                  gaitRole: surface || gait ? { surface, gait } : undefined,
                });
              }}
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {GAIT_TYPES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </FieldRow>
        </div>
        <TagListEditor
          label="Tags"
          tags={sound.tags}
          onChange={(tags) => onChange({ ...sound, tags })}
        />
      </SectionCard>
    </div>
  );
};
