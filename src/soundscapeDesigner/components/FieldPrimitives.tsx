import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { DistanceInput, DurationInput, RangeInput } from '../../soundscape/types';

export const INPUT_CLASS =
  'w-full px-2.5 py-1.5 rounded bg-[#0c130f] border border-white/15 text-xs text-[#e8f1e6] placeholder-[#657964] focus:outline-none focus:border-[#78a882] transition-colors';

export const SELECT_CLASS =
  'w-full px-2 py-1.5 rounded bg-[#0c130f] border border-white/15 text-xs text-[#e8f1e6] focus:outline-none focus:border-[#78a882] transition-colors';

export const BTN_SECONDARY =
  'px-2.5 py-1.5 rounded bg-[#16221b] hover:bg-[#203227] border border-white/15 text-xs text-[#d6e5d4] transition-colors cursor-pointer inline-flex items-center gap-1.5';

export const BTN_PRIMARY =
  'px-3 py-1.5 rounded bg-[#2d4e36] hover:bg-[#396344] border border-[#72a67d]/60 text-xs font-medium text-[#f2f8f1] transition-colors cursor-pointer inline-flex items-center gap-1.5';

export const BTN_DANGER =
  'px-2.5 py-1.5 rounded bg-[#3a1c1b] hover:bg-[#522624] border border-[#b05d56]/55 text-xs text-[#f6cbc7] transition-colors cursor-pointer inline-flex items-center gap-1.5';

export const SectionCard: React.FC<{
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, right, children }) => (
  <section className="rounded-lg bg-[#101813] border border-white/10 overflow-hidden">
    <div className="px-3.5 py-2 border-b border-white/10 bg-[#0d1410] flex items-center justify-between gap-2">
      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9ac29d]">
          {title}
        </h3>
        {subtitle && <p className="text-[11px] text-[#7c927b] mt-0.5">{subtitle}</p>}
      </div>
      {right}
    </div>
    <div className="p-3.5 space-y-3">{children}</div>
  </section>
);

export const FieldRow: React.FC<{
  label: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ label, hint, children }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2">
      <label className="text-[11px] font-medium text-[#b5cab4]">{label}</label>
      {hint && <span className="text-[10px] font-mono text-[#768c75]">{hint}</span>}
    </div>
    {children}
  </div>
);

export const ToggleField: React.FC<{
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}> = ({ label, checked, onChange, hint }) => (
  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#0c130f] border border-white/10 cursor-pointer hover:border-white/20">
    <div>
      <div className="text-xs text-[#dce8da]">{label}</div>
      {hint && <div className="text-[10px] text-[#7a9079]">{hint}</div>}
    </div>
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="w-4 h-4 accent-[#77ab7d] cursor-pointer"
    />
  </label>
);

export const OptionalNumberInput: React.FC<{
  value: number | undefined;
  onChange: (val: number | undefined) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
}> = ({ value, onChange, min, max, step = 0.05, placeholder }) => (
  <input
    type="number"
    value={value === undefined ? '' : value}
    min={min}
    max={max}
    step={step}
    placeholder={placeholder}
    onChange={(e) => {
      const raw = e.target.value.trim();
      if (raw === '') {
        onChange(undefined);
        return;
      }
      const num = Number(raw);
      if (Number.isFinite(num)) onChange(num);
    }}
    className={`${INPUT_CLASS} font-mono tabular-nums`}
  />
);

export const RangeInputField: React.FC<{
  label: string;
  value: RangeInput | undefined;
  onChange: (val: RangeInput | undefined) => void;
  min?: number;
  max?: number;
  step?: number;
  defaultValue?: number;
}> = ({ label, value, onChange, min = 0, max = 4, step = 0.05, defaultValue = 1 }) => {
  const isRange = Array.isArray(value);
  const lo = isRange ? value[0] : value ?? defaultValue;
  const hi = isRange ? value[1] : value ?? defaultValue;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-medium text-[#b5cab4]">{label}</label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange(isRange ? lo : [lo, Math.max(lo, hi)])}
            className="px-1.5 py-0.5 rounded bg-[#16221b] hover:bg-[#223429] border border-white/10 text-[10px] font-mono text-[#a7bda6] cursor-pointer"
          >
            {isRange ? '[min, max]' : 'fixed'}
          </button>
          {value !== undefined && (
            <button
              type="button"
              onClick={() => onChange(undefined)}
              title="Clear"
              className="px-1 py-0.5 rounded bg-[#16221b] hover:bg-[#2c1d1c] border border-white/10 text-[10px] text-[#95ab94] cursor-pointer"
            >
              ×
            </button>
          )}
        </div>
      </div>
      {isRange ? (
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value[0]}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) onChange([n, Math.max(n, value[1])]);
            }}
            className={`${INPUT_CLASS} font-mono tabular-nums`}
          />
          <input
            type="number"
            min={min}
            max={max}
            step={step}
            value={value[1]}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n)) onChange([Math.min(value[0], n), n]);
            }}
            className={`${INPUT_CLASS} font-mono tabular-nums`}
          />
        </div>
      ) : (
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value === undefined ? '' : value}
          placeholder={`Default (${defaultValue})`}
          onChange={(e) => {
            const raw = e.target.value.trim();
            if (!raw) {
              onChange(undefined);
              return;
            }
            const n = Number(raw);
            if (Number.isFinite(n)) onChange(n);
          }}
          className={`${INPUT_CLASS} font-mono tabular-nums`}
        />
      )}
    </div>
  );
};

function parseUnitInput(raw: string): DurationInput | DistanceInput | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

export const UnitInputField: React.FC<{
  label: string;
  value: DurationInput | DistanceInput | undefined;
  onChange: (val: DurationInput | DistanceInput | undefined) => void;
  placeholder?: string;
  hint?: string;
}> = ({ label, value, onChange, placeholder, hint }) => (
  <FieldRow label={label} hint={hint}>
    <input
      type="text"
      value={value === undefined ? '' : String(value)}
      placeholder={placeholder}
      onChange={(e) => onChange(parseUnitInput(e.target.value))}
      className={`${INPUT_CLASS} font-mono`}
    />
  </FieldRow>
);

export const UnitPairField: React.FC<{
  label: string;
  value: [DurationInput, DurationInput] | [DistanceInput, DistanceInput] | undefined;
  onChange: (val: [DurationInput, DurationInput] | undefined) => void;
  placeholderMin?: string;
  placeholderMax?: string;
  hint?: string;
}> = ({ label, value, onChange, placeholderMin = 'min', placeholderMax = 'max', hint }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2">
      <label className="text-[11px] font-medium text-[#b5cab4]">{label}</label>
      <div className="flex items-center gap-1.5">
        {hint && <span className="text-[10px] font-mono text-[#768c75]">{hint}</span>}
        {value !== undefined && (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            className="px-1 py-0.5 rounded bg-[#16221b] hover:bg-[#2c1d1c] border border-white/10 text-[10px] text-[#95ab94] cursor-pointer"
          >
            clear
          </button>
        )}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-1.5">
      <input
        type="text"
        value={value ? String(value[0]) : ''}
        placeholder={placeholderMin}
        onChange={(e) => {
          const parsed = parseUnitInput(e.target.value);
          if (parsed === undefined && (!value || String(value[1]).trim() === '')) {
            onChange(undefined);
            return;
          }
          onChange([parsed ?? 0, value ? value[1] : parsed ?? 0]);
        }}
        className={`${INPUT_CLASS} font-mono`}
      />
      <input
        type="text"
        value={value ? String(value[1]) : ''}
        placeholder={placeholderMax}
        onChange={(e) => {
          const parsed = parseUnitInput(e.target.value);
          if (parsed === undefined && (!value || String(value[0]).trim() === '')) {
            onChange(undefined);
            return;
          }
          onChange([value ? value[0] : parsed ?? 0, parsed ?? 0]);
        }}
        className={`${INPUT_CLASS} font-mono`}
      />
    </div>
  </div>
);

export const TagListEditor: React.FC<{
  label: string;
  tags: readonly string[] | undefined;
  onChange: (next: string[] | undefined) => void;
  placeholder?: string;
}> = ({ label, tags = [], onChange, placeholder = 'Add tag...' }) => {
  const [draft, setDraft] = useState('');

  const addTag = () => {
    const clean = draft.trim();
    if (!clean) return;
    if (!tags.includes(clean)) {
      onChange([...tags, clean]);
    }
    setDraft('');
  };

  return (
    <div className="space-y-1.5">
      <label className="text-[11px] font-medium text-[#b5cab4] block">{label}</label>
      <div className="flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#18281e] border border-[#5f8f69]/40 font-mono text-[11px] text-[#cfe4ce]"
          >
            {tag}
            <button
              type="button"
              onClick={() => {
                const next = tags.filter((t) => t !== tag);
                onChange(next.length > 0 ? next : undefined);
              }}
              className="text-[#8ea78d] hover:text-[#f4a49e] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-1.5">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addTag();
            }
          }}
          placeholder={placeholder}
          className={`${INPUT_CLASS} font-mono flex-1`}
        />
        <button type="button" onClick={addTag} className={BTN_SECONDARY}>
          <Plus className="w-3.5 h-3.5" />
          Add
        </button>
      </div>
    </div>
  );
};
