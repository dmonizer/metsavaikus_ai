import React, { useState } from 'react';
import {
  Clock,
  Copy,
  Download,
  Footprints,
  Home,
  Play,
  Plus,
  ShieldAlert,
  Sliders,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AcousticProfile,
  BusDefinition,
  ClockDomain,
  DisturbanceProfile,
  EventReactionDefinition,
  GaitType,
  MaterialActionRef,
  MaterialProfile,
  OverlapPolicy,
  QuotaPeriod,
  QuotaScope,
  SoundscapeConfig,
  StructuralCondition,
} from '../../soundscape/types';
import { ConditionEditor } from './ConditionEditor';
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  FieldRow,
  INPUT_CLASS,
  OptionalNumberInput,
  SectionCard,
  SELECT_CLASS,
  TagListEditor,
  ToggleField,
  UnitInputField,
  UnitPairField,
} from './FieldPrimitives';

const GAITS: GaitType[] = ['walk', 'run', 'sprint', 'crouch', 'wade', 'swim', 'jump', 'land', 'slide'];
const MATERIAL_ACTIONS = [
  'impact',
  'hollowImpact',
  'break',
  'scrape',
  'creak',
  'slide',
  'splash',
  'fall',
  'fallHeavy',
  'doorOpen',
  'doorClose',
] as const;

const STRUCTURAL_CONDITIONS: StructuralCondition[] = [
  'intact',
  'weathered',
  'sagging',
  'decrepit',
  'ruins',
];

const OVERLAP_POLICIES: OverlapPolicy[] = [
  'strongest_and_longest',
  'reset',
  'extend',
  'accumulate',
  'independent',
];

const QUOTA_PERIODS: QuotaPeriod[] = ['day', 'night', 'window', 'rolling', 'all_time'];
const QUOTA_SCOPES: QuotaScope[] = ['global', 'player', 'region', 'biome', 'emitter', 'entity'];

export const BusEditor: React.FC<{
  bus: BusDefinition;
  config: SoundscapeConfig;
  usedBy: string[];
  liveEffectiveGain: number | undefined;
  liveActiveVoices: number;
  onChange: (next: BusDefinition) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}> = ({
  bus,
  config,
  usedBy,
  liveEffectiveGain,
  liveActiveVoices,
  onChange,
  onDuplicate,
  onDelete,
}) => (
  <div className="space-y-4">
    <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Sliders className="w-4 h-4 text-[#88be8f]" />
        <h2 className="text-base font-mono font-semibold text-[#eef6ed]">{bus.id}</h2>
        {liveEffectiveGain !== undefined && (
          <span className="px-2 py-0.5 rounded bg-[#18271e] border border-white/10 font-mono text-[10.5px] text-[#b4d2b5]">
            effective {liveEffectiveGain.toFixed(2)} · {liveActiveVoices} voices
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={onDuplicate} className={BTN_SECONDARY}>
          <Copy className="w-3.5 h-3.5" />
          Duplicate
        </button>
        <button
          type="button"
          disabled={bus.id === 'master'}
          onClick={onDelete}
          className={`${BTN_DANGER} disabled:opacity-40`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete
        </button>
      </div>
    </div>

    <SectionCard title="Bus Settings">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <FieldRow label="Bus ID">
          <input
            type="text"
            value={bus.id}
            disabled={bus.id === 'master'}
            onChange={(e) => onChange({ ...bus, id: e.target.value })}
            className={`${INPUT_CLASS} font-mono`}
          />
        </FieldRow>
        <FieldRow label="Parent Bus">
          <select
            value={bus.parent ?? ''}
            onChange={(e) => onChange({ ...bus, parent: e.target.value || null })}
            className={`${SELECT_CLASS} font-mono`}
          >
            <option value="">null (root)</option>
            {config.buses
              .filter((b) => b.id !== bus.id)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id}
                </option>
              ))}
          </select>
        </FieldRow>
        <FieldRow label="Volume (0..2)">
          <OptionalNumberInput
            value={bus.volume}
            onChange={(volume) => onChange({ ...bus, volume })}
            min={0}
            max={2}
            step={0.05}
            placeholder="1.0"
          />
        </FieldRow>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <FieldRow label="Max Concurrency">
          <OptionalNumberInput
            value={bus.maxConcurrency}
            onChange={(maxConcurrency) => onChange({ ...bus, maxConcurrency })}
            min={1}
            step={1}
            placeholder="unlimited"
          />
        </FieldRow>
        <FieldRow label="Priority">
          <OptionalNumberInput
            value={bus.priority}
            onChange={(priority) => onChange({ ...bus, priority })}
            step={1}
          />
        </FieldRow>
        <ToggleField
          label="Muted By Default"
          checked={Boolean(bus.muted)}
          onChange={(muted) => onChange({ ...bus, muted: muted || undefined })}
        />
      </div>

      <ToggleField
        label="Bypass Environmental Attenuation"
        checked={Boolean(bus.bypassEnvironmentalAttenuation)}
        onChange={(checked) =>
          onChange({ ...bus, bypassEnvironmentalAttenuation: checked || undefined })
        }
        hint="Keep player/music/UI unaffected by indoor shelter muffling"
      />
    </SectionCard>

    <SectionCard
      title={`Ducking Rules (${bus.ducking?.length ?? 0})`}
      subtitle="Attenuate target buses while voices on this bus are active"
    >
      <div className="space-y-2">
        {(bus.ducking ?? []).map((rule, idx) => (
          <div
            key={idx}
            className="grid grid-cols-2 md:grid-cols-5 gap-2 items-center p-2 rounded bg-[#0c130f] border border-white/10"
          >
            <select
              value={rule.targetBus}
              onChange={(e) =>
                onChange({
                  ...bus,
                  ducking: (bus.ducking ?? []).map((r, i) =>
                    i === idx ? { ...r, targetBus: e.target.value } : r
                  ),
                })
              }
              className={`${SELECT_CLASS} col-span-2 font-mono`}
            >
              {config.buses.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.id}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={rule.gain}
              onChange={(e) =>
                onChange({
                  ...bus,
                  ducking: (bus.ducking ?? []).map((r, i) =>
                    i === idx ? { ...r, gain: Number(e.target.value) } : r
                  ),
                })
              }
              className={`${INPUT_CLASS} font-mono`}
              title="Ducking target gain"
            />
            <input
              type="text"
              value={String(rule.releaseMs ?? 1000)}
              onChange={(e) =>
                onChange({
                  ...bus,
                  ducking: (bus.ducking ?? []).map((r, i) =>
                    i === idx ? { ...r, releaseMs: Number(e.target.value) || e.target.value } : r
                  ),
                })
              }
              className={`${INPUT_CLASS} font-mono`}
              placeholder="release ms"
            />
            <button
              type="button"
              onClick={() => {
                const next = (bus.ducking ?? []).filter((_, i) => i !== idx);
                onChange({ ...bus, ducking: next.length > 0 ? next : undefined });
              }}
              className="justify-self-end p-1 text-[#95ab94] hover:text-[#f29b9b] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() =>
          onChange({
            ...bus,
            ducking: [
              ...(bus.ducking ?? []),
              { targetBus: 'environment.ambience', gain: 0.5, attackMs: 60, releaseMs: 1000 },
            ],
          })
        }
        className={BTN_SECONDARY}
      >
        <Plus className="w-3.5 h-3.5" />
        Add Ducking Rule
      </button>

      {usedBy.length > 0 && (
        <div className="text-[11px] font-mono text-[#849b83] pt-2 border-t border-white/8">
          Used by {usedBy.length} items: {usedBy.slice(0, 12).join(', ')}
          {usedBy.length > 12 ? ` (+${usedBy.length - 12} more)` : ''}
        </div>
      )}
    </SectionCard>
  </div>
);

export const MaterialEditor: React.FC<{
  material: MaterialProfile;
  config: SoundscapeConfig;
  onChange: (next: MaterialProfile) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onTestMaterialEvent: (eventType: string, materialId: string) => void;
  onAuditionSound: (soundId: string) => void;
}> = ({
  material,
  config,
  onChange,
  onDuplicate,
  onDelete,
  onTestMaterialEvent,
  onAuditionSound,
}) => {
  const getFootstep = (gait: GaitType): MaterialActionRef | null => {
    const raw = material.footsteps?.[gait];
    if (!raw) return null;
    return typeof raw === 'string' ? { sound: raw } : raw;
  };

  const setFootstep = (gait: GaitType, ref: MaterialActionRef | null) => {
    const next = { ...(material.footsteps ?? {}) };
    if (!ref || !ref.sound) delete next[gait];
    else next[gait] = ref;
    onChange({
      ...material,
      footsteps: Object.keys(next).length > 0 ? next : undefined,
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Footprints className="w-4 h-4 text-[#88be8f]" />
            <h2 className="text-base font-mono font-semibold text-[#eef6ed]">{material.id}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onTestMaterialEvent('player.step', material.id)}
              className={BTN_PRIMARY}
            >
              <Play className="w-3.5 h-3.5" />
              Test Step
            </button>
            <button
              type="button"
              onClick={() => onTestMaterialEvent('object.impact', material.id)}
              className={BTN_SECONDARY}
            >
              Impact
            </button>
            <button
              type="button"
              onClick={() => onTestMaterialEvent('object.break', material.id)}
              className={BTN_SECONDARY}
            >
              Break
            </button>
            <button
              type="button"
              onClick={() => onTestMaterialEvent('object.door.open', material.id)}
              className={BTN_SECONDARY}
            >
              Door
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
      </div>

      <SectionCard title="Material Identity">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <FieldRow label="Material ID">
            <input
              type="text"
              value={material.id}
              onChange={(e) => onChange({ ...material, id: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
          <FieldRow label="Extends (Parent Material)">
            <select
              value={material.extends ?? ''}
              onChange={(e) => onChange({ ...material, extends: e.target.value || undefined })}
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {config.materials
                .filter((m) => m.id !== material.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id}
                  </option>
                ))}
            </select>
          </FieldRow>
        </div>
      </SectionCard>

      <SectionCard title="Footstep Mappings (Per Gait)">
        <div className="space-y-1.5">
          {GAITS.map((gait) => {
            const ref = getFootstep(gait);
            return (
              <div
                key={gait}
                className="grid grid-cols-12 gap-2 items-center p-1.5 rounded bg-[#0c130f] border border-white/8"
              >
                <span className="col-span-2 font-mono text-[11px] text-[#a7bda6]">{gait}</span>
                <select
                  value={ref?.sound ?? ''}
                  onChange={(e) =>
                    setFootstep(
                      gait,
                      e.target.value
                        ? {
                            sound: e.target.value,
                            volumeScale: ref?.volumeScale,
                            pitchScale: ref?.pitchScale,
                          }
                        : null
                    )
                  }
                  className={`${SELECT_CLASS} col-span-5 font-mono`}
                >
                  <option value="">(inherit / none)</option>
                  {config.sounds.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step={0.05}
                  disabled={!ref}
                  value={ref?.volumeScale ?? ''}
                  placeholder="vol"
                  onChange={(e) =>
                    ref &&
                    setFootstep(gait, {
                      ...ref,
                      volumeScale: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  className={`${INPUT_CLASS} col-span-2 font-mono`}
                />
                <input
                  type="number"
                  step={0.05}
                  disabled={!ref}
                  value={ref?.pitchScale ?? ''}
                  placeholder="pitch"
                  onChange={(e) =>
                    ref &&
                    setFootstep(gait, {
                      ...ref,
                      pitchScale: e.target.value === '' ? undefined : Number(e.target.value),
                    })
                  }
                  className={`${INPUT_CLASS} col-span-2 font-mono`}
                />
                <button
                  type="button"
                  disabled={!ref}
                  onClick={() => ref && onAuditionSound(ref.sound)}
                  className="col-span-1 justify-self-end p-1 rounded bg-[#18271e] hover:bg-[#243b2c] text-[#9ad1a1] disabled:opacity-30 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title="Action Sounds">
        <div className="space-y-1.5">
          {MATERIAL_ACTIONS.map((actionKey) => {
            const ref = material[actionKey];
            return (
              <div
                key={actionKey}
                className="grid grid-cols-12 gap-2 items-center p-1.5 rounded bg-[#0c130f] border border-white/8"
              >
                <span className="col-span-3 font-mono text-[11px] text-[#a7bda6]">{actionKey}</span>
                <select
                  value={ref?.sound ?? ''}
                  onChange={(e) => {
                    const next = { ...material };
                    if (!e.target.value) delete next[actionKey];
                    else {
                      next[actionKey] = {
                        sound: e.target.value,
                        volumeScale: ref?.volumeScale,
                        pitchScale: ref?.pitchScale,
                      };
                    }
                    onChange(next);
                  }}
                  className={`${SELECT_CLASS} col-span-5 font-mono`}
                >
                  <option value="">(inherit / none)</option>
                  {config.sounds.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step={0.05}
                  disabled={!ref}
                  value={ref?.volumeScale ?? ''}
                  placeholder="vol"
                  onChange={(e) =>
                    ref &&
                    onChange({
                      ...material,
                      [actionKey]: {
                        ...ref,
                        volumeScale: e.target.value === '' ? undefined : Number(e.target.value),
                      },
                    })
                  }
                  className={`${INPUT_CLASS} col-span-2 font-mono`}
                />
                <input
                  type="number"
                  step={0.05}
                  disabled={!ref}
                  value={ref?.pitchScale ?? ''}
                  placeholder="pitch"
                  onChange={(e) =>
                    ref &&
                    onChange({
                      ...material,
                      [actionKey]: {
                        ...ref,
                        pitchScale: e.target.value === '' ? undefined : Number(e.target.value),
                      },
                    })
                  }
                  className={`${INPUT_CLASS} col-span-1 font-mono`}
                />
                <button
                  type="button"
                  disabled={!ref}
                  onClick={() => ref && onAuditionSound(ref.sound)}
                  className="col-span-1 justify-self-end p-1 rounded bg-[#18271e] hover:bg-[#243b2c] text-[#9ad1a1] disabled:opacity-30 cursor-pointer"
                >
                  <Play className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      </SectionCard>

      <SectionCard title={`Additional Reactions (${material.additionalReactions?.length ?? 0})`}>
        <div className="space-y-1.5">
          {(material.additionalReactions ?? []).map((rx, idx) => (
            <div
              key={idx}
              className="grid grid-cols-12 gap-2 items-center p-2 rounded bg-[#0c130f] border border-white/10"
            >
              <input
                type="text"
                value={rx.event}
                onChange={(e) =>
                  onChange({
                    ...material,
                    additionalReactions: (material.additionalReactions ?? []).map((item, i) =>
                      i === idx ? { ...item, event: e.target.value } : item
                    ),
                  })
                }
                placeholder="player.step"
                className={`${INPUT_CLASS} col-span-4 font-mono`}
              />
              <select
                value={rx.sound}
                onChange={(e) =>
                  onChange({
                    ...material,
                    additionalReactions: (material.additionalReactions ?? []).map((item, i) =>
                      i === idx ? { ...item, sound: e.target.value } : item
                    ),
                  })
                }
                className={`${SELECT_CLASS} col-span-5 font-mono`}
              >
                {config.sounds.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={rx.probability ?? 1}
                onChange={(e) =>
                  onChange({
                    ...material,
                    additionalReactions: (material.additionalReactions ?? []).map((item, i) =>
                      i === idx ? { ...item, probability: Number(e.target.value) } : item
                    ),
                  })
                }
                className={`${INPUT_CLASS} col-span-2 font-mono`}
              />
              <button
                type="button"
                onClick={() => {
                  const next = (material.additionalReactions ?? []).filter((_, i) => i !== idx);
                  onChange({
                    ...material,
                    additionalReactions: next.length > 0 ? next : undefined,
                  });
                }}
                className="col-span-1 justify-self-end p-1 text-[#95ab94] hover:text-[#f29b9b] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            onChange({
              ...material,
              additionalReactions: [
                ...(material.additionalReactions ?? []),
                { event: 'player.step', probability: 0.2, sound: config.sounds[0]?.id ?? '' },
              ],
            })
          }
          className={BTN_SECONDARY}
        >
          <Plus className="w-3.5 h-3.5" />
          Add Material Reaction
        </button>
      </SectionCard>
    </div>
  );
};

export const AcousticEditor: React.FC<{
  profile: AcousticProfile;
  config: SoundscapeConfig;
  isActiveInSim: boolean;
  onChange: (next: AcousticProfile) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onEnterInSimulator: (profileId: string) => void;
}> = ({
  profile,
  config,
  isActiveInSim,
  onChange,
  onDuplicate,
  onDelete,
  onEnterInSimulator,
}) => {
  const [newCatBus, setNewCatBus] = useState('environment.weather.thunder');
  const categoryEntries = Object.entries(profile.categoryTransmission ?? {});

  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Home className="w-4 h-4 text-[#88be8f]" />
          <h2 className="text-base font-mono font-semibold text-[#eef6ed]">{profile.id}</h2>
          {isActiveInSim && (
            <span className="px-2 py-0.5 rounded bg-[#24452c] border border-[#72aa7d]/60 font-mono text-[10.5px] text-[#e7f7e9]">
              ACTIVE IN SIMULATOR
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onEnterInSimulator(profile.id)}
            className={BTN_PRIMARY}
          >
            <Play className="w-3.5 h-3.5" />
            Enter Shelter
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

      <SectionCard title="Structure Acoustics Parameters">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <FieldRow label="Profile ID">
            <input
              type="text"
              value={profile.id}
              onChange={(e) => onChange({ ...profile, id: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
          <FieldRow label="Extends">
            <select
              value={profile.extends ?? ''}
              onChange={(e) => onChange({ ...profile, extends: e.target.value || undefined })}
              className={`${SELECT_CLASS} font-mono`}
            >
              <option value="">(none)</option>
              {config.acoustics
                .filter((a) => a.id !== profile.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.id}
                  </option>
                ))}
            </select>
          </FieldRow>
          <FieldRow label="Structural Condition">
            <select
              value={profile.condition}
              onChange={(e) =>
                onChange({ ...profile, condition: e.target.value as StructuralCondition })
              }
              className={`${SELECT_CLASS} font-mono`}
            >
              {STRUCTURAL_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <FieldRow label="Enclosure (0..1)">
            <OptionalNumberInput
              value={profile.enclosure}
              onChange={(v) => onChange({ ...profile, enclosure: v ?? 0 })}
              min={0}
              max={1}
              step={0.02}
            />
          </FieldRow>
          <FieldRow label="Roof Coverage (0..1)">
            <OptionalNumberInput
              value={profile.roofCoverage}
              onChange={(v) => onChange({ ...profile, roofCoverage: v ?? 0 })}
              min={0}
              max={1}
              step={0.02}
            />
          </FieldRow>
          <FieldRow label="Exterior Gain Default">
            <OptionalNumberInput
              value={profile.exteriorGainDefault}
              onChange={(v) => onChange({ ...profile, exteriorGainDefault: v ?? 1 })}
              min={0}
              max={1}
              step={0.02}
            />
          </FieldRow>
          <FieldRow label="Lowpass Hz">
            <OptionalNumberInput
              value={profile.lowpassHz}
              onChange={(v) => onChange({ ...profile, lowpassHz: v ?? 20000 })}
              min={200}
              max={20000}
              step={100}
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <FieldRow label="Reverb Level">
            <OptionalNumberInput
              value={profile.reverbLevel}
              onChange={(v) => onChange({ ...profile, reverbLevel: v ?? 0 })}
              min={0}
              max={1}
              step={0.02}
            />
          </FieldRow>
          <FieldRow label="Portal Bleed Factor">
            <OptionalNumberInput
              value={profile.portalBleedFactor}
              onChange={(portalBleedFactor) => onChange({ ...profile, portalBleedFactor })}
              min={0}
              max={1}
              step={0.02}
            />
          </FieldRow>
          <FieldRow label="Wall Material">
            <input
              type="text"
              value={profile.wallMaterial ?? ''}
              onChange={(e) =>
                onChange({ ...profile, wallMaterial: e.target.value.trim() || undefined })
              }
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
          <FieldRow label="Roof Material">
            <input
              type="text"
              value={profile.roofMaterial ?? ''}
              onChange={(e) =>
                onChange({ ...profile, roofMaterial: e.target.value.trim() || undefined })
              }
              className={`${INPUT_CLASS} font-mono`}
            />
          </FieldRow>
        </div>

        <FieldRow label="Room Tone Sound">
          <select
            value={profile.roomToneSound ?? ''}
            onChange={(e) =>
              onChange({ ...profile, roomToneSound: e.target.value || undefined })
            }
            className={`${SELECT_CLASS} font-mono`}
          >
            <option value="">(none)</option>
            {config.sounds.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}
              </option>
            ))}
          </select>
        </FieldRow>
      </SectionCard>

      <SectionCard title={`Category Transmission Overrides (${categoryEntries.length})`}>
        <div className="space-y-1.5">
          {categoryEntries.map(([busId, spec]) => (
            <div
              key={busId}
              className="grid grid-cols-12 gap-2 items-center p-2 rounded bg-[#0c130f] border border-white/10"
            >
              <span className="col-span-6 font-mono text-[11px] text-[#d5e4d4] truncate">
                {busId}
              </span>
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={spec.gain}
                onChange={(e) =>
                  onChange({
                    ...profile,
                    categoryTransmission: {
                      ...(profile.categoryTransmission ?? {}),
                      [busId]: { ...spec, gain: Number(e.target.value) },
                    },
                  })
                }
                className={`${INPUT_CLASS} col-span-2 font-mono`}
                title="Gain"
              />
              <input
                type="number"
                min={200}
                max={20000}
                step={50}
                value={spec.lowpassHz}
                onChange={(e) =>
                  onChange({
                    ...profile,
                    categoryTransmission: {
                      ...(profile.categoryTransmission ?? {}),
                      [busId]: { ...spec, lowpassHz: Number(e.target.value) },
                    },
                  })
                }
                className={`${INPUT_CLASS} col-span-3 font-mono`}
                title="Lowpass Hz"
              />
              <button
                type="button"
                onClick={() => {
                  const copy = { ...(profile.categoryTransmission ?? {}) };
                  delete copy[busId];
                  onChange({
                    ...profile,
                    categoryTransmission: Object.keys(copy).length > 0 ? copy : undefined,
                  });
                }}
                className="col-span-1 justify-self-end p-1 text-[#95ab94] hover:text-[#f29b9b] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <select
            value={newCatBus}
            onChange={(e) => setNewCatBus(e.target.value)}
            className={`${SELECT_CLASS} flex-1 font-mono`}
          >
            {config.buses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...profile,
                categoryTransmission: {
                  ...(profile.categoryTransmission ?? {}),
                  [newCatBus]: { gain: 0.4, lowpassHz: 900 },
                },
              })
            }
            className={BTN_SECONDARY}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Bus Override
          </button>
        </div>
      </SectionCard>
    </div>
  );
};

export const DisturbanceEditor: React.FC<{
  profile: DisturbanceProfile;
  config: SoundscapeConfig;
  onChange: (next: DisturbanceProfile) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onTriggerDisturbance: () => void;
}> = ({ profile, config, onChange, onDuplicate, onDelete, onTriggerDisturbance }) => (
  <div className="space-y-4">
    <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-[#e0b86d]" />
        <h2 className="text-base font-mono font-semibold text-[#eef6ed]">{profile.id}</h2>
      </div>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={onTriggerDisturbance} className={BTN_PRIMARY}>
          <Zap className="w-3.5 h-3.5" />
          Fire {profile.trigger.event}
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

    <SectionCard title="Trigger & Spatial Scope">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <FieldRow label="Disturbance ID">
          <input
            type="text"
            value={profile.id}
            onChange={(e) => onChange({ ...profile, id: e.target.value })}
            className={`${INPUT_CLASS} font-mono`}
          />
        </FieldRow>
        <FieldRow label="Trigger Event">
          <input
            type="text"
            value={profile.trigger.event}
            onChange={(e) =>
              onChange({ ...profile, trigger: { ...profile.trigger, event: e.target.value } })
            }
            className={`${INPUT_CLASS} font-mono`}
          />
        </FieldRow>
        <FieldRow label="Min Intensity">
          <OptionalNumberInput
            value={profile.trigger.minIntensity}
            onChange={(minIntensity) =>
              onChange({ ...profile, trigger: { ...profile.trigger, minIntensity } })
            }
            min={0}
            max={2}
            step={0.05}
          />
        </FieldRow>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <FieldRow label="Spatial Origin">
          <select
            value={profile.spatial.origin}
            onChange={(e) =>
              onChange({
                ...profile,
                spatial: {
                  ...profile.spatial,
                  origin: e.target.value as 'event.position' | 'listener',
                },
              })
            }
            className={`${SELECT_CLASS} font-mono`}
          >
            <option value="event.position">event.position</option>
            <option value="listener">listener</option>
          </select>
        </FieldRow>
        <UnitInputField
          label="Radius"
          value={profile.spatial.radiusM}
          onChange={(v) =>
            onChange({ ...profile, spatial: { ...profile.spatial, radiusM: v ?? '200m' } })
          }
          placeholder="300m"
        />
        <FieldRow label="Overlap Policy">
          <select
            value={profile.overlapPolicy}
            onChange={(e) =>
              onChange({ ...profile, overlapPolicy: e.target.value as OverlapPolicy })
            }
            className={`${SELECT_CLASS} font-mono`}
          >
            {OVERLAP_POLICIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </FieldRow>
        <UnitInputField
          label="Activation Delay"
          value={profile.activationDelayMs}
          onChange={(activationDelayMs) => onChange({ ...profile, activationDelayMs })}
          placeholder="200ms"
        />
      </div>
    </SectionCard>

    <SectionCard title={`Suppression Effects (${profile.effects.length})`}>
      <div className="space-y-2.5">
        {profile.effects.map((eff, idx) => (
          <div
            key={idx}
            className="p-2.5 rounded bg-[#0c130f] border border-white/10 space-y-2"
          >
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
              <FieldRow label="Target (bus, sound, or tag:name)">
                <input
                  type="text"
                  list="disturbance-target-options"
                  value={eff.target}
                  onChange={(e) =>
                    onChange({
                      ...profile,
                      effects: profile.effects.map((item, i) =>
                        i === idx ? { ...item, target: e.target.value } : item
                      ),
                    })
                  }
                  className={`${INPUT_CLASS} font-mono`}
                />
              </FieldRow>
              <FieldRow label="Suppressed Gain">
                <OptionalNumberInput
                  value={eff.gain}
                  onChange={(v) =>
                    onChange({
                      ...profile,
                      effects: profile.effects.map((item, i) =>
                        i === idx ? { ...item, gain: v ?? 0 } : item
                      ),
                    })
                  }
                  min={0}
                  max={1}
                  step={0.05}
                />
              </FieldRow>
              <ToggleField
                label="Block New Events"
                checked={eff.blockNewEvents}
                onChange={(checked) =>
                  onChange({
                    ...profile,
                    effects: profile.effects.map((item, i) =>
                      i === idx ? { ...item, blockNewEvents: checked } : item
                    ),
                  })
                }
              />
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...profile,
                    effects: profile.effects.filter((_, i) => i !== idx),
                  })
                }
                className={`${BTN_DANGER} justify-self-end`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              <UnitInputField
                label="Fade Out"
                value={eff.fadeOutMs}
                onChange={(v) =>
                  onChange({
                    ...profile,
                    effects: profile.effects.map((item, i) =>
                      i === idx ? { ...item, fadeOutMs: v ?? '300ms' } : item
                    ),
                  })
                }
              />
              <UnitPairField
                label="Recovery Delay [min, max]"
                value={eff.recoveryDelayMs}
                onChange={(v) =>
                  onChange({
                    ...profile,
                    effects: profile.effects.map((item, i) =>
                      i === idx ? { ...item, recoveryDelayMs: v ?? ['20s', '45s'] } : item
                    ),
                  })
                }
              />
              <UnitInputField
                label="Recovery Fade"
                value={eff.recoveryFadeMs}
                onChange={(v) =>
                  onChange({
                    ...profile,
                    effects: profile.effects.map((item, i) =>
                      i === idx ? { ...item, recoveryFadeMs: v ?? '30s' } : item
                    ),
                  })
                }
              />
            </div>
          </div>
        ))}
      </div>
      <datalist id="disturbance-target-options">
        {config.buses.map((b) => (
          <option key={b.id} value={b.id} />
        ))}
        {config.sounds.map((s) => (
          <option key={s.id} value={s.id} />
        ))}
      </datalist>
      <button
        type="button"
        onClick={() =>
          onChange({
            ...profile,
            effects: [
              ...profile.effects,
              {
                target: 'environment.wildlife.birds',
                gain: 0.1,
                blockNewEvents: true,
                fadeOutMs: '300ms',
                recoveryDelayMs: ['20s', '45s'],
                recoveryFadeMs: '30s',
              },
            ],
          })
        }
        className={BTN_SECONDARY}
      >
        <Plus className="w-3.5 h-3.5" />
        Add Suppression Effect
      </button>
    </SectionCard>

    <SectionCard title="Exceptions & Tags">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <TagListEditor
          label="Exempt Buses"
          tags={profile.exceptions?.buses}
          onChange={(buses) =>
            onChange({
              ...profile,
              exceptions: { ...(profile.exceptions ?? {}), buses },
            })
          }
          placeholder="environment.weather"
        />
        <TagListEditor
          label="Exempt Sounds"
          tags={profile.exceptions?.sounds}
          onChange={(sounds) =>
            onChange({
              ...profile,
              exceptions: { ...(profile.exceptions ?? {}), sounds },
            })
          }
          placeholder="bird_escaping_flight_gunshot"
        />
        <TagListEditor
          label="Exempt Tags"
          tags={profile.exceptions?.tags}
          onChange={(tags) =>
            onChange({
              ...profile,
              exceptions: { ...(profile.exceptions ?? {}), tags },
            })
          }
          placeholder="startled"
        />
      </div>
      <TagListEditor
        label="Profile Tags"
        tags={profile.tags}
        onChange={(tags) => onChange({ ...profile, tags })}
      />
    </SectionCard>
  </div>
);

export const ReactionEditor: React.FC<{
  reaction: EventReactionDefinition;
  config: SoundscapeConfig;
  onChange: (next: EventReactionDefinition) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onTriggerSourceEvent: () => void;
}> = ({ reaction, config, onChange, onDuplicate, onDelete, onTriggerSourceEvent }) => (
  <div className="space-y-4">
    <div className="rounded-lg bg-[#111b15] border border-white/12 p-3.5 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Zap className="w-4 h-4 text-[#e0b86d]" />
        <h2 className="text-base font-mono font-semibold text-[#eef6ed]">{reaction.id}</h2>
      </div>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={onTriggerSourceEvent} className={BTN_PRIMARY}>
          <Zap className="w-3.5 h-3.5" />
          Fire {reaction.event}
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

    <SectionCard title="Trigger & Outcome">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <FieldRow label="Reaction ID">
          <input
            type="text"
            value={reaction.id}
            onChange={(e) => onChange({ ...reaction, id: e.target.value })}
            className={`${INPUT_CLASS} font-mono`}
          />
        </FieldRow>
        <FieldRow label="Source Event">
          <input
            type="text"
            value={reaction.event}
            onChange={(e) => onChange({ ...reaction, event: e.target.value })}
            className={`${INPUT_CLASS} font-mono`}
          />
        </FieldRow>
        <FieldRow label="Probability (0..1)">
          <OptionalNumberInput
            value={reaction.probability}
            onChange={(probability) => onChange({ ...reaction, probability })}
            min={0}
            max={1}
            step={0.05}
            placeholder="1.0"
          />
        </FieldRow>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <FieldRow label="Play Sound">
          <select
            value={reaction.playSound ?? ''}
            onChange={(e) => onChange({ ...reaction, playSound: e.target.value || undefined })}
            className={`${SELECT_CLASS} font-mono`}
          >
            <option value="">(none)</option>
            {config.sounds.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id}
              </option>
            ))}
          </select>
        </FieldRow>
        <FieldRow label="Activate Disturbance">
          <select
            value={reaction.activateDisturbance ?? ''}
            onChange={(e) =>
              onChange({ ...reaction, activateDisturbance: e.target.value || undefined })
            }
            className={`${SELECT_CLASS} font-mono`}
          >
            <option value="">(none)</option>
            {config.disturbances.map((d) => (
              <option key={d.id} value={d.id}>
                {d.id}
              </option>
            ))}
          </select>
        </FieldRow>
        <FieldRow label="Emit Follow-Up Event">
          <input
            type="text"
            value={reaction.emitEvent?.type ?? ''}
            placeholder="e.g. wildlife.bird.escape"
            onChange={(e) => {
              const type = e.target.value.trim();
              onChange({
                ...reaction,
                emitEvent: type
                  ? { ...(reaction.emitEvent ?? { origin: 'environment' }), type }
                  : undefined,
              });
            }}
            className={`${INPUT_CLASS} font-mono`}
          />
        </FieldRow>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <UnitPairField
          label="Delay [min, max]"
          value={reaction.delayMs}
          onChange={(delayMs) => onChange({ ...reaction, delayMs })}
          placeholderMin="150ms"
          placeholderMax="900ms"
        />
        <UnitInputField
          label="Cooldown"
          value={reaction.cooldownMs}
          onChange={(cooldownMs) => onChange({ ...reaction, cooldownMs })}
          placeholder="30s"
        />
        <FieldRow label="Clock">
          <select
            value={reaction.clock ?? ''}
            onChange={(e) =>
              onChange({ ...reaction, clock: (e.target.value || undefined) as ClockDomain | undefined })
            }
            className={`${SELECT_CLASS} font-mono`}
          >
            <option value="">(default)</option>
            <option value="simulation">simulation</option>
            <option value="real">real</option>
          </select>
        </FieldRow>
        <ToggleField
          label="Exempt From Disturbance"
          checked={Boolean(reaction.exemptFromDisturbance)}
          onChange={(checked) =>
            onChange({ ...reaction, exemptFromDisturbance: checked || undefined })
          }
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <FieldRow label="Max Occurrences">
          <OptionalNumberInput
            value={reaction.maxOccurrences}
            onChange={(maxOccurrences) => onChange({ ...reaction, maxOccurrences })}
            min={1}
            step={1}
          />
        </FieldRow>
        <FieldRow label="Quota Period">
          <select
            value={reaction.quotaPeriod ?? ''}
            onChange={(e) =>
              onChange({
                ...reaction,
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
            value={reaction.scope ?? ''}
            onChange={(e) =>
              onChange({
                ...reaction,
                scope: (e.target.value || undefined) as QuotaScope | undefined,
              })
            }
            className={`${SELECT_CLASS} font-mono`}
          >
            <option value="">(none)</option>
            {QUOTA_SCOPES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </FieldRow>
        <FieldRow label="Quota Group">
          <input
            type="text"
            value={reaction.quotaGroup ?? ''}
            onChange={(e) =>
              onChange({ ...reaction, quotaGroup: e.target.value.trim() || undefined })
            }
            className={`${INPUT_CLASS} font-mono`}
          />
        </FieldRow>
      </div>
    </SectionCard>

    <SectionCard title="Schedule & Execution Conditions">
      <ConditionEditor
        title="Schedule Conditions (checked when source event fires)"
        value={reaction.scheduleConditions}
        onChange={(scheduleConditions) => onChange({ ...reaction, scheduleConditions })}
      />
      <ConditionEditor
        title="Execute Conditions (checked after delay)"
        value={reaction.executeConditions}
        onChange={(executeConditions) => onChange({ ...reaction, executeConditions })}
      />
    </SectionCard>
  </div>
);

export const EngineAndToolsEditor: React.FC<{
  config: SoundscapeConfig;
  apiAvailable: boolean;
  missingDurationCount: number;
  onChangeEngine: (next: SoundscapeConfig['engine']) => void;
  onReplaceConfig: (next: SoundscapeConfig) => void;
  onProbeAllMissingDurations: () => Promise<void>;
  onDownloadJson: () => void;
}> = ({
  config,
  apiAvailable,
  missingDurationCount,
  onChangeEngine,
  onReplaceConfig,
  onProbeAllMissingDurations,
  onDownloadJson,
}) => {
  const [jsonText, setJsonText] = useState(() => JSON.stringify(config, null, 2));
  const [jsonErr, setJsonErr] = useState<string | null>(null);
  const [probingAll, setProbingAll] = useState(false);

  const update = (patch: Partial<SoundscapeConfig['engine']>) => {
    onChangeEngine({ ...config.engine, ...patch });
  };

  return (
    <div className="space-y-4">
      <SectionCard
        title="Engine Budgets & Global Behavior"
        right={
          <div className="flex items-center gap-1.5">
            {apiAvailable && (
              <button
                type="button"
                disabled={probingAll || missingDurationCount === 0}
                onClick={() => {
                  setProbingAll(true);
                  void onProbeAllMissingDurations().finally(() => setProbingAll(false));
                }}
                className={`${BTN_SECONDARY} disabled:opacity-40`}
              >
                <Clock className="w-3.5 h-3.5" />
                {probingAll
                  ? 'Probing...'
                  : `Probe Missing Durations (${missingDurationCount})`}
              </button>
            )}
            <button type="button" onClick={onDownloadJson} className={BTN_SECONDARY}>
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <FieldRow label="Max Active Voices">
            <OptionalNumberInput
              value={config.engine.maxActiveVoices}
              onChange={(v) => update({ maxActiveVoices: v ?? 24 })}
              min={4}
              max={128}
              step={1}
            />
          </FieldRow>
          <FieldRow label="Max Virtual Sources">
            <OptionalNumberInput
              value={config.engine.maxVirtualSources}
              onChange={(v) => update({ maxVirtualSources: v ?? 64 })}
              min={8}
              max={256}
              step={1}
            />
          </FieldRow>
          <FieldRow label="Max Pending Events">
            <OptionalNumberInput
              value={config.engine.maxPendingEvents}
              onChange={(v) => update({ maxPendingEvents: v ?? 128 })}
              min={16}
              max={512}
              step={1}
            />
          </FieldRow>
          <FieldRow label="Max Reaction Depth">
            <OptionalNumberInput
              value={config.engine.maxReactionChainDepth}
              onChange={(v) => update({ maxReactionChainDepth: v ?? 4 })}
              min={1}
              max={12}
              step={1}
            />
          </FieldRow>
          <FieldRow label="Max Events / Chain">
            <OptionalNumberInput
              value={config.engine.maxEventsPerChain}
              onChange={(v) => update({ maxEventsPerChain: v ?? 16 })}
              min={1}
              max={64}
              step={1}
            />
          </FieldRow>
          <FieldRow label="Occlusion Rate (Hz)">
            <OptionalNumberInput
              value={config.engine.occlusionQueryRateHz}
              onChange={(v) => update({ occlusionQueryRateHz: v ?? 15 })}
              min={1}
              max={60}
              step={1}
            />
          </FieldRow>
          <FieldRow label="Max Occlusion Dist (m)">
            <OptionalNumberInput
              value={config.engine.maxOcclusionDistanceM}
              onChange={(v) => update({ maxOcclusionDistanceM: v ?? 120 })}
              min={10}
              max={500}
              step={5}
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <ToggleField
            label="Master Limiter"
            checked={config.engine.masterLimiterEnabled}
            onChange={(masterLimiterEnabled) => update({ masterLimiterEnabled })}
          />
          <ToggleField
            label="Use Embedded Thunder"
            checked={config.engine.useEmbeddedThunderAmbience}
            onChange={(useEmbeddedThunderAmbience) => update({ useEmbeddedThunderAmbience })}
          />
          <ToggleField
            label="Suppress Stochastic Thunder"
            checked={config.engine.suppressStochasticThunderWhenEmbedded}
            onChange={(suppressStochasticThunderWhenEmbedded) =>
              update({ suppressStochasticThunderWhenEmbedded })
            }
          />
        </div>
      </SectionCard>

      <SectionCard
        title="Full Configuration JSON Import / Export"
        right={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setJsonText(JSON.stringify(config, null, 2));
                setJsonErr(null);
              }}
              className={BTN_SECONDARY}
            >
              Refresh Snapshot
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  const parsed = JSON.parse(jsonText) as SoundscapeConfig;
                  onReplaceConfig(parsed);
                  setJsonErr(null);
                } catch (err) {
                  setJsonErr(err instanceof Error ? err.message : 'Invalid JSON');
                }
              }}
              className={BTN_PRIMARY}
            >
              Apply JSON
            </button>
          </div>
        }
      >
        {jsonErr && <div className="text-xs font-mono text-[#f29b9b]">{jsonErr}</div>}
        <textarea
          value={jsonText}
          onChange={(e) => setJsonText(e.target.value)}
          rows={18}
          spellCheck={false}
          className={`${INPUT_CLASS} font-mono text-[11px] leading-relaxed`}
        />
      </SectionCard>
    </div>
  );
};
