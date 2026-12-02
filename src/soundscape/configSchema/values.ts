import { parseDistanceM, parseDurationMs, parseTimeToMinutes } from '../clocks';
import type { TimeWindowDef } from '../types/primitives';
import type { ValidationIssue } from '../types/runtimeState';

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function validateRange(
  val: unknown,
  file: string,
  defId: string,
  prop: string,
  issues: ValidationIssue[],
  minAllowed = -Infinity,
  maxAllowed = Infinity
): void {
  if (val === undefined) return;
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val < minAllowed || val > maxAllowed) {
      issues.push({
        file,
        definition: defId,
        property: prop,
        message: `Value ${val} out of allowed bounds [${minAllowed}, ${maxAllowed}]`,
        severity: 'error',
      });
    }
    return;
  }
  if (Array.isArray(val) && val.length === 2) {
    const [a, b] = val;
    if (
      typeof a !== 'number' ||
      typeof b !== 'number' ||
      !Number.isFinite(a) ||
      !Number.isFinite(b) ||
      a > b ||
      a < minAllowed ||
      b > maxAllowed
    ) {
      issues.push({
        file,
        definition: defId,
        property: prop,
        message: `Invalid range [${String(a)}, ${String(b)}] (expected ordered finite numbers within [${minAllowed}, ${maxAllowed}])`,
        severity: 'error',
      });
    }
    return;
  }
  issues.push({
    file,
    definition: defId,
    property: prop,
    message: `Expected number or [min, max] tuple`,
    severity: 'error',
  });
}

export function validateDurationPair(
  val: unknown,
  file: string,
  defId: string,
  prop: string,
  issues: ValidationIssue[]
): void {
  if (val === undefined) return;
  if (Array.isArray(val) && val.length === 2) {
    const a = parseDurationMs(val[0] as number | string);
    const b = parseDurationMs(val[1] as number | string);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0 || a > b) {
      issues.push({
        file,
        definition: defId,
        property: prop,
        message: `Invalid duration range [${String(val[0])}, ${String(val[1])}]`,
        severity: 'error',
      });
    }
    return;
  }
  const ms = parseDurationMs(val as number | string);
  if (!Number.isFinite(ms) || ms < 0) {
    issues.push({
      file,
      definition: defId,
      property: prop,
      message: `Invalid duration "${String(val)}"`,
      severity: 'error',
    });
  }
}

export function validateDistancePair(
  val: unknown,
  file: string,
  defId: string,
  prop: string,
  issues: ValidationIssue[]
): void {
  if (val === undefined) return;
  if (Array.isArray(val) && val.length === 2) {
    const a = parseDistanceM(val[0] as number | string);
    const b = parseDistanceM(val[1] as number | string);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b < 0 || a > b) {
      issues.push({
        file,
        definition: defId,
        property: prop,
        message: `Invalid distance range [${String(val[0])}, ${String(val[1])}]`,
        severity: 'error',
      });
    }
    return;
  }
  const m = parseDistanceM(val as number | string);
  if (!Number.isFinite(m) || m < 0) {
    issues.push({
      file,
      definition: defId,
      property: prop,
      message: `Invalid distance "${String(val)}"`,
      severity: 'error',
    });
  }
}

export function validateTimeWindow(
  win: TimeWindowDef | [string, string],
  file: string,
  defId: string,
  prop: string,
  issues: ValidationIssue[]
): void {
  const from = Array.isArray(win) ? win[0] : win.from;
  const to = Array.isArray(win) ? win[1] : win.to;
  if (!Number.isFinite(parseTimeToMinutes(from)) || !Number.isFinite(parseTimeToMinutes(to))) {
    issues.push({
      file,
      definition: defId,
      property: prop,
      message: `Invalid time window "${String(from)}" -> "${String(to)}" (expected HH:MM)`,
      severity: 'error',
    });
  }
}
