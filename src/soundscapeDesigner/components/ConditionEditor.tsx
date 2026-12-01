import React, { useEffect, useState } from 'react';
import { Code2, Plus, Trash2, Layers } from 'lucide-react';
import type { ConditionNode, FeatureType, TimeWindowDef } from '../../soundscape/types';
import {
  ALL_BIOME_IDS,
  ALL_FEATURE_TYPES,
  ALL_PLAYER_ACTIVITIES,
  ALL_SURFACE_MATERIALS,
  ALL_WEATHER_TYPES,
} from '../simulationContext';
import { BTN_SECONDARY, INPUT_CLASS, SELECT_CLASS } from './FieldPrimitives';

const COMMON_CONDITION_FIELDS: Array<{
  path: string;
  label: string;
  kind: 'enum' | 'boolean' | 'number' | 'duration' | 'feature';
  options?: readonly string[];
}> = [
  { path: 'listener.biome', label: 'Listener Biome', kind: 'enum', options: ALL_BIOME_IDS },
  { path: 'weather.type', label: 'Weather Type', kind: 'enum', options: ALL_WEATHER_TYPES },
  { path: 'weather.windSpeed', label: 'Wind Speed (0..1.5)', kind: 'number' },
  { path: 'weather.intensity', label: 'Weather Intensity (0..1)', kind: 'number' },
  { path: 'weather.fogDensity', label: 'Fog Density (0..1)', kind: 'number' },
  { path: 'astronomy.is_night', label: 'Is Night', kind: 'boolean' },
  { path: 'astronomy.moon_above_horizon', label: 'Moon Above Horizon', kind: 'boolean' },
  { path: 'listener.distance_to_feature', label: 'Distance To Feature', kind: 'feature' },
  { path: 'structure.has_roof', label: 'Structure Has Roof', kind: 'boolean' },
  { path: 'structure.enclosure', label: 'Structure Enclosure (0..1)', kind: 'number' },
  { path: 'structure.roof_coverage', label: 'Roof Coverage (0..1)', kind: 'number' },
  { path: 'structure.condition', label: 'Structure Condition', kind: 'enum', options: ['intact', 'weathered', 'sagging', 'decrepit', 'ruins'] },
  { path: 'structure.abandoned', label: 'Structure Abandoned', kind: 'boolean' },
  { path: 'player.activity', label: 'Player Activity', kind: 'enum', options: ALL_PLAYER_ACTIVITIES },
  { path: 'player.surface_material', label: 'Surface Material', kind: 'enum', options: ALL_SURFACE_MATERIALS },
  { path: 'player.is_moving', label: 'Player Is Moving', kind: 'boolean' },
  { path: 'player.exertion', label: 'Player Exertion (0..1)', kind: 'number' },
  { path: 'player.stamina', label: 'Player Stamina (0..100)', kind: 'number' },
  { path: 'player.wetness', label: 'Player Wetness (0..100)', kind: 'number' },
  { path: 'player.near_campfire', label: 'Near Campfire', kind: 'boolean' },
  { path: 'player.seated_in_tent', label: 'Seated In Tent', kind: 'boolean' },
  { path: 'player.wearing_rain_jacket', label: 'Wearing Rain Jacket', kind: 'boolean' },
  { path: 'listener.underwater', label: 'Underwater', kind: 'boolean' },
  { path: 'weather_history.last_rain', label: 'Time Since Last Rain', kind: 'duration' },
  { path: 'weather_history.accumulated_rain_mm', label: 'Accumulated Rain (mm)', kind: 'number' },
  { path: 'settings.music_enabled', label: 'Music Enabled', kind: 'boolean' },
  { path: 'settings.music_volume', label: 'Music Volume', kind: 'number' },
  { path: 'disturbance.active', label: 'Disturbance Active', kind: 'boolean' },
];

const RESERVED_KEYS = new Set(['all', 'any', 'not', 'time', 'custom', 'durationMs', 'hysteresisMs']);

function normalizeTimeWindows(node: ConditionNode): TimeWindowDef[] {
  const out: TimeWindowDef[] = [];
  if (node.time?.from && node.time?.to) {
    out.push({ from: node.time.from, to: node.time.to });
  }
  if (Array.isArray(node.time?.windows)) {
    for (const w of node.time.windows) {
      if (Array.isArray(w)) out.push({ from: w[0], to: w[1] });
      else if (w.from && w.to) out.push({ from: w.from, to: w.to });
    }
  }
  return out;
}

function writeTimeWindows(windows: TimeWindowDef[]): ConditionNode['time'] | undefined {
  if (windows.length === 0) return undefined;
  if (windows.length === 1) {
    return { from: windows[0].from, to: windows[0].to };
  }
  return { windows };
}

function cleanEmptyCondition(node: ConditionNode): ConditionNode | undefined {
  const next: ConditionNode = {};
  for (const [k, v] of Object.entries(node)) {
    if (v === undefined) continue;
    if ((k === 'all' || k === 'any') && Array.isArray(v) && v.length === 0) continue;
    next[k] = v;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

const PredicateRow: React.FC<{
  fieldKey: string;
  value: unknown;
  onChangeKey: (nextKey: string) => void;
  onChangeValue: (nextVal: unknown) => void;
  onDelete: () => void;
}> = ({ fieldKey, value, onChangeKey, onChangeValue, onDelete }) => {
  const fieldMeta = COMMON_CONDITION_FIELDS.find((f) => f.path === fieldKey);

  if (fieldKey === 'listener.distance_to_feature' || fieldKey === 'source.distance_to_feature') {
    const spec = (typeof value === 'object' && value !== null ? value : { type: 'water', lte: '25m' }) as {
      type: FeatureType;
      lt?: string | number;
      lte?: string | number;
      gt?: string | number;
      gte?: string | number;
    };
    const opKey =
      spec.lte !== undefined
        ? 'lte'
        : spec.lt !== undefined
          ? 'lt'
          : spec.gte !== undefined
            ? 'gte'
            : 'gt';
    const opVal = spec[opKey] ?? '25m';

    return (
      <div className="flex flex-wrap items-center gap-1.5 p-2 rounded bg-[#0c130f] border border-white/10">
        <span className="font-mono text-[11px] text-[#9ac29d]">{fieldKey}</span>
        <select
          value={spec.type ?? 'water'}
          onChange={(e) => onChangeValue({ type: e.target.value as FeatureType, [opKey]: opVal })}
          className={`${SELECT_CLASS} w-28 font-mono`}
        >
          {ALL_FEATURE_TYPES.map((ft) => (
            <option key={ft} value={ft}>
              {ft}
            </option>
          ))}
        </select>
        <select
          value={opKey}
          onChange={(e) => onChangeValue({ type: spec.type ?? 'water', [e.target.value]: opVal })}
          className={`${SELECT_CLASS} w-20 font-mono`}
        >
          <option value="lte">&lt;=</option>
          <option value="lt">&lt;</option>
          <option value="gte">&gt;=</option>
          <option value="gt">&gt;</option>
        </select>
        <input
          type="text"
          value={String(opVal)}
          onChange={(e) => onChangeValue({ type: spec.type ?? 'water', [opKey]: e.target.value })}
          className={`${INPUT_CLASS} w-24 font-mono`}
          placeholder="25m"
        />
        <button
          type="button"
          onClick={onDelete}
          className="ml-auto p-1 rounded text-[#9ab099] hover:text-[#f29b9b] cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  const isObj = typeof value === 'object' && value !== null && !Array.isArray(value);
  const opEntries = isObj ? Object.entries(value as Record<string, unknown>) : [];
  const currentOp = isObj && opEntries.length === 1 ? opEntries[0][0] : isObj ? 'json' : 'eq';
  const currentOpVal = isObj && opEntries.length === 1 ? opEntries[0][1] : value;

  const setOperator = (op: string) => {
    if (op === 'eq') {
      if (fieldMeta?.kind === 'boolean') onChangeValue(true);
      else if (fieldMeta?.options?.length) onChangeValue(fieldMeta.options[0]);
      else if (fieldMeta?.kind === 'number') onChangeValue(0.5);
      else onChangeValue('');
    } else if (op === 'in' || op === 'not_in') {
      const init = Array.isArray(currentOpVal)
        ? currentOpVal
        : typeof currentOpVal === 'string' && currentOpVal
          ? [currentOpVal]
          : fieldMeta?.options?.[0]
            ? [fieldMeta.options[0]]
            : [];
      onChangeValue({ [op]: init });
    } else if (op === 'between') {
      onChangeValue({ between: [0, 1] });
    } else if (op === 'within') {
      onChangeValue({ within: '20m' });
    } else {
      const num = typeof currentOpVal === 'number' ? currentOpVal : 0.5;
      onChangeValue({ [op]: num });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 p-2 rounded bg-[#0c130f] border border-white/10">
      <input
        type="text"
        list="soundscape-condition-fields"
        value={fieldKey}
        onChange={(e) => onChangeKey(e.target.value)}
        className={`${INPUT_CLASS} w-48 font-mono`}
      />
      <select
        value={currentOp}
        onChange={(e) => setOperator(e.target.value)}
        className={`${SELECT_CLASS} w-24 font-mono`}
      >
        <option value="eq">=</option>
        <option value="ne">!=</option>
        <option value="in">in</option>
        <option value="not_in">not_in</option>
        <option value="gt">&gt;</option>
        <option value="gte">&gt;=</option>
        <option value="lt">&lt;</option>
        <option value="lte">&lt;=</option>
        <option value="between">between</option>
        <option value="within">within</option>
      </select>

      {currentOp === 'in' || currentOp === 'not_in' ? (
        fieldMeta?.options ? (
          <div className="flex flex-wrap gap-1 flex-1">
            {fieldMeta.options.map((opt) => {
              const arr = Array.isArray(currentOpVal) ? (currentOpVal as string[]) : [];
              const active = arr.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    const nextArr = active ? arr.filter((x) => x !== opt) : [...arr, opt];
                    onChangeValue({ [currentOp]: nextArr });
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10.5px] font-mono border cursor-pointer ${
                    active
                      ? 'bg-[#2a4a33] border-[#76ab80] text-[#eff7ee]'
                      : 'bg-[#121c16] border-white/10 text-[#8da38c] hover:text-white'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        ) : (
          <input
            type="text"
            value={Array.isArray(currentOpVal) ? currentOpVal.join(', ') : ''}
            onChange={(e) =>
              onChangeValue({
                [currentOp]: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
            placeholder="a, b, c"
            className={`${INPUT_CLASS} flex-1 min-w-[140px] font-mono`}
          />
        )
      ) : currentOp === 'between' ? (
        <div className="flex items-center gap-1">
          <input
            type="number"
            step={0.05}
            value={Array.isArray(currentOpVal) ? Number(currentOpVal[0] ?? 0) : 0}
            onChange={(e) => {
              const arr = Array.isArray(currentOpVal) ? currentOpVal : [0, 1];
              onChangeValue({ between: [Number(e.target.value), Number(arr[1] ?? 1)] });
            }}
            className={`${INPUT_CLASS} w-20 font-mono`}
          />
          <span className="text-[11px] text-[#7c927b]">..</span>
          <input
            type="number"
            step={0.05}
            value={Array.isArray(currentOpVal) ? Number(currentOpVal[1] ?? 1) : 1}
            onChange={(e) => {
              const arr = Array.isArray(currentOpVal) ? currentOpVal : [0, 1];
              onChangeValue({ between: [Number(arr[0] ?? 0), Number(e.target.value)] });
            }}
            className={`${INPUT_CLASS} w-20 font-mono`}
          />
        </div>
      ) : currentOp === 'within' ? (
        <input
          type="text"
          value={String(currentOpVal ?? '20m')}
          onChange={(e) => onChangeValue({ within: e.target.value })}
          placeholder="20m"
          className={`${INPUT_CLASS} w-28 font-mono`}
        />
      ) : currentOp === 'eq' && fieldMeta?.kind === 'boolean' ? (
        <select
          value={String(Boolean(currentOpVal))}
          onChange={(e) => onChangeValue(e.target.value === 'true')}
          className={`${SELECT_CLASS} w-24 font-mono`}
        >
          <option value="true">true</option>
          <option value="false">false</option>
        </select>
      ) : currentOp === 'eq' && fieldMeta?.options ? (
        <select
          value={String(currentOpVal ?? fieldMeta.options[0])}
          onChange={(e) => onChangeValue(e.target.value)}
          className={`${SELECT_CLASS} w-36 font-mono`}
        >
          {fieldMeta.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      ) : currentOp === 'gt' || currentOp === 'gte' || currentOp === 'lt' || currentOp === 'lte' ? (
        <input
          type="number"
          step={0.05}
          value={typeof currentOpVal === 'number' ? currentOpVal : 0}
          onChange={(e) => onChangeValue({ [currentOp]: Number(e.target.value) })}
          className={`${INPUT_CLASS} w-24 font-mono`}
        />
      ) : (
        <input
          type="text"
          value={typeof currentOpVal === 'object' ? JSON.stringify(currentOpVal) : String(currentOpVal ?? '')}
          onChange={(e) => {
            const raw = e.target.value;
            const parsedVal =
              raw === 'true'
                ? true
                : raw === 'false'
                  ? false
                  : /^-?\d+(\.\d+)?$/.test(raw)
                    ? Number(raw)
                    : raw;
            onChangeValue(currentOp === 'eq' ? parsedVal : { [currentOp]: parsedVal });
          }}
          className={`${INPUT_CLASS} flex-1 min-w-[110px] font-mono`}
        />
      )}

      <button
        type="button"
        onClick={onDelete}
        className="ml-auto p-1 rounded text-[#9ab099] hover:text-[#f29b9b] cursor-pointer"
        title="Remove predicate"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

const ConditionNodeBlock: React.FC<{
  node: ConditionNode;
  depth: number;
  onChange: (next: ConditionNode | undefined) => void;
}> = ({ node, depth, onChange }) => {
  const [newField, setNewField] = useState('weather.type');
  const timeWindows = normalizeTimeWindows(node);
  const directEntries = Object.entries(node).filter(([k]) => !RESERVED_KEYS.has(k));

  const updateNode = (patch: Partial<ConditionNode>) => {
    onChange(cleanEmptyCondition({ ...node, ...patch }));
  };

  const addPredicate = () => {
    const meta = COMMON_CONDITION_FIELDS.find((f) => f.path === newField);
    let defaultVal: unknown = true;
    if (meta?.kind === 'feature') defaultVal = { type: 'water', lte: '25m' };
    else if (meta?.kind === 'enum' && meta.options?.length) defaultVal = { in: [meta.options[0]] };
    else if (meta?.kind === 'number') defaultVal = { gte: 0.3 };
    else if (meta?.kind === 'duration') defaultVal = { within: '20m' };
    else if (meta?.kind === 'boolean') defaultVal = true;

    const next = { ...node, [newField]: defaultVal };
    onChange(next);
  };

  return (
    <div
      className={`space-y-2 rounded-md p-2.5 border ${
        depth === 0 ? 'bg-[#0b110d] border-white/10' : 'bg-[#0f1712] border-[#5f8d68]/30'
      }`}
    >
      {timeWindows.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] uppercase tracking-wider text-[#90b894]">Time Windows (HH:MM)</div>
          {timeWindows.map((win, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <input
                type="text"
                value={win.from}
                onChange={(e) => {
                  const next = timeWindows.map((w, i) => (i === idx ? { ...w, from: e.target.value } : w));
                  updateNode({ time: writeTimeWindows(next) });
                }}
                placeholder="05:00"
                className={`${INPUT_CLASS} w-24 font-mono`}
              />
              <span className="text-xs text-[#7c927b]">to</span>
              <input
                type="text"
                value={win.to}
                onChange={(e) => {
                  const next = timeWindows.map((w, i) => (i === idx ? { ...w, to: e.target.value } : w));
                  updateNode({ time: writeTimeWindows(next) });
                }}
                placeholder="21:00"
                className={`${INPUT_CLASS} w-24 font-mono`}
              />
              <button
                type="button"
                onClick={() => {
                  const next = timeWindows.filter((_, i) => i !== idx);
                  updateNode({ time: writeTimeWindows(next) });
                }}
                className="p-1 text-[#95ab94] hover:text-[#f29b9b] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {directEntries.map(([key, val]) => (
        <PredicateRow
          key={key}
          fieldKey={key}
          value={val}
          onChangeKey={(nextKey) => {
            const cleanKey = nextKey.trim();
            if (!cleanKey || cleanKey === key) return;
            const copy = { ...node };
            delete copy[key];
            copy[cleanKey] = val;
            onChange(cleanEmptyCondition(copy));
          }}
          onChangeValue={(nextVal) => {
            onChange(cleanEmptyCondition({ ...node, [key]: nextVal }));
          }}
          onDelete={() => {
            const copy = { ...node };
            delete copy[key];
            onChange(cleanEmptyCondition(copy));
          }}
        />
      ))}

      {Array.isArray(node.all) && (
        <div className="space-y-1.5 pl-2 border-l-2 border-[#5b8e64]/50">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#8fc295]">ALL (AND)</span>
            <button
              type="button"
              onClick={() => updateNode({ all: [...node.all!, { 'weather.type': { in: ['clear'] } }] })}
              className="text-[10.5px] text-[#9cc6a0] hover:text-white cursor-pointer"
            >
              + clause
            </button>
          </div>
          {node.all.map((child, idx) => (
            <div key={idx} className="relative">
              <ConditionNodeBlock
                node={child}
                depth={depth + 1}
                onChange={(nextChild) => {
                  const nextAll = nextChild
                    ? node.all!.map((c, i) => (i === idx ? nextChild : c))
                    : node.all!.filter((_, i) => i !== idx);
                  updateNode({ all: nextAll.length > 0 ? nextAll : undefined });
                }}
              />
            </div>
          ))}
        </div>
      )}

      {Array.isArray(node.any) && (
        <div className="space-y-1.5 pl-2 border-l-2 border-[#b59c5b]/50">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#dec078]">ANY (OR)</span>
            <button
              type="button"
              onClick={() => updateNode({ any: [...node.any!, { 'weather.type': { in: ['rain'] } }] })}
              className="text-[10.5px] text-[#dec078] hover:text-white cursor-pointer"
            >
              + branch
            </button>
          </div>
          {node.any.map((child, idx) => (
            <ConditionNodeBlock
              key={idx}
              node={child}
              depth={depth + 1}
              onChange={(nextChild) => {
                const nextAny = nextChild
                  ? node.any!.map((c, i) => (i === idx ? nextChild : c))
                  : node.any!.filter((_, i) => i !== idx);
                updateNode({ any: nextAny.length > 0 ? nextAny : undefined });
              }}
            />
          ))}
        </div>
      )}

      {node.not && (
        <div className="space-y-1.5 pl-2 border-l-2 border-[#b86762]/55">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#e8958f]">NOT</span>
            <button
              type="button"
              onClick={() => updateNode({ not: undefined })}
              className="text-[10.5px] text-[#e8958f] hover:text-white cursor-pointer"
            >
              remove NOT
            </button>
          </div>
          <ConditionNodeBlock
            node={node.not}
            depth={depth + 1}
            onChange={(nextNot) => updateNode({ not: nextNot })}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/8">
        <select
          value={newField}
          onChange={(e) => setNewField(e.target.value)}
          className={`${SELECT_CLASS} w-48 font-mono`}
        >
          {COMMON_CONDITION_FIELDS.map((f) => (
            <option key={f.path} value={f.path}>
              {f.label}
            </option>
          ))}
        </select>
        <button type="button" onClick={addPredicate} className={BTN_SECONDARY}>
          <Plus className="w-3 h-3" />
          Field
        </button>
        <button
          type="button"
          onClick={() => updateNode({ time: writeTimeWindows([...timeWindows, { from: '05:00', to: '20:00' }]) })}
          className={BTN_SECONDARY}
        >
          <Plus className="w-3 h-3" />
          Time
        </button>
        {depth < 2 && (
          <>
            <button
              type="button"
              onClick={() =>
                updateNode({
                  all: [...(node.all ?? []), { 'astronomy.is_night': false }],
                })
              }
              className={BTN_SECONDARY}
            >
              <Layers className="w-3 h-3" />
              ALL
            </button>
            <button
              type="button"
              onClick={() =>
                updateNode({
                  any: [...(node.any ?? []), { 'weather.type': { in: ['rain', 'storm'] } }],
                })
              }
              className={BTN_SECONDARY}
            >
              <Layers className="w-3 h-3" />
              ANY
            </button>
            {!node.not && (
              <button
                type="button"
                onClick={() => updateNode({ not: { 'weather.type': 'storm' } })}
                className={BTN_SECONDARY}
              >
                + NOT
              </button>
            )}
          </>
        )}
      </div>

      {depth === 0 && (
        <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-white/8">
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] text-[#8fa78e] whitespace-nowrap">durationMs</span>
            <input
              type="text"
              value={node.durationMs !== undefined ? String(node.durationMs) : ''}
              placeholder="e.g. 500ms"
              onChange={(e) => updateNode({ durationMs: e.target.value.trim() || undefined })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] text-[#8fa78e] whitespace-nowrap">hysteresisMs</span>
            <input
              type="text"
              value={node.hysteresisMs !== undefined ? String(node.hysteresisMs) : ''}
              placeholder="e.g. 1.5s"
              onChange={(e) => updateNode({ hysteresisMs: e.target.value.trim() || undefined })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export const ConditionEditor: React.FC<{
  title?: string;
  value: ConditionNode | undefined;
  onChange: (next: ConditionNode | undefined) => void;
}> = ({ title = 'Conditions', value, onChange }) => {
  const [jsonMode, setJsonMode] = useState(false);
  const [jsonDraft, setJsonDraft] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  useEffect(() => {
    if (jsonMode) {
      setJsonDraft(value ? JSON.stringify(value, null, 2) : '{}');
      setJsonError(null);
    }
  }, [jsonMode, value]);

  const applyJson = () => {
    const trimmed = jsonDraft.trim();
    if (!trimmed || trimmed === '{}') {
      onChange(undefined);
      setJsonError(null);
      return;
    }
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setJsonError('Condition must be a JSON object.');
        return;
      }
      onChange(cleanEmptyCondition(parsed as ConditionNode));
      setJsonError(null);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  return (
    <div className="space-y-2">
      <datalist id="soundscape-condition-fields">
        {COMMON_CONDITION_FIELDS.map((f) => (
          <option key={f.path} value={f.path} />
        ))}
      </datalist>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[#b5cab4]">{title}</span>
        <div className="flex items-center gap-1.5">
          {value && (
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="px-2 py-0.5 rounded bg-[#281818] hover:bg-[#3e2221] border border-[#96534d]/45 text-[10.5px] text-[#f0b4ae] cursor-pointer"
            >
              Clear All
            </button>
          )}
          <button
            type="button"
            onClick={() => setJsonMode((prev) => !prev)}
            className="px-2 py-0.5 rounded bg-[#16221b] hover:bg-[#213328] border border-white/15 text-[10.5px] font-mono text-[#c5d9c3] inline-flex items-center gap-1 cursor-pointer"
          >
            <Code2 className="w-3 h-3" />
            {jsonMode ? 'Visual' : 'JSON'}
          </button>
        </div>
      </div>

      {jsonMode ? (
        <div className="space-y-1.5">
          <textarea
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            rows={8}
            spellCheck={false}
            className={`${INPUT_CLASS} font-mono text-[11px] leading-relaxed`}
          />
          {jsonError && <div className="text-[11px] text-[#f08c84] font-mono">{jsonError}</div>}
          <button type="button" onClick={applyJson} className={BTN_SECONDARY}>
            Apply Condition JSON
          </button>
        </div>
      ) : (
        <ConditionNodeBlock
          node={value ?? {}}
          depth={0}
          onChange={onChange}
        />
      )}
    </div>
  );
};
