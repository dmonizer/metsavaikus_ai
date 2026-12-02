import type { ValidationIssue } from '../types/runtimeState';
import { isPlainObject } from './values';

export function resolveInheritanceList<
  T extends { id: string; extends?: string; $remove?: string[] },
>(
  items: readonly T[],
  fileLabel: string,
  issues: ValidationIssue[]
): T[] {
  const byId = new Map<string, T>();
  for (const item of items) {
    if (byId.has(item.id)) {
      issues.push({
        file: fileLabel,
        definition: item.id,
        property: 'id',
        message: `Duplicate definition ID "${item.id}"`,
        severity: 'error',
      });
    } else {
      byId.set(item.id, item);
    }
  }

  const resolved = new Map<string, T>();
  const visiting = new Set<string>();

  const resolveOne = (id: string): T | null => {
    const existing = resolved.get(id);
    if (existing) return existing;

    const raw = byId.get(id);
    if (!raw) return null;

    if (visiting.has(id)) {
      issues.push({
        file: fileLabel,
        definition: id,
        property: 'extends',
        message: `Cyclic inheritance detected involving "${id}"`,
        severity: 'error',
      });
      return structuredClone(raw);
    }

    visiting.add(id);
    let merged: Record<string, unknown>;
    if (raw.extends) {
      if (!byId.has(raw.extends)) {
        issues.push({
          file: fileLabel,
          definition: id,
          property: 'extends',
          message: `Unknown parent definition "${raw.extends}"`,
          severity: 'error',
        });
        merged = structuredClone(raw) as unknown as Record<string, unknown>;
      } else {
        const parentResolved = resolveOne(raw.extends);
        merged = deepMergeWithArraysReplaced(
          (parentResolved ?? {}) as Record<string, unknown>,
          raw as unknown as Record<string, unknown>
        );
      }
    } else {
      merged = structuredClone(raw) as unknown as Record<string, unknown>;
    }

    if (Array.isArray(raw.$remove)) {
      for (const path of raw.$remove) {
        deleteAtPath(merged, path);
      }
    }
    delete merged.$remove;
    delete merged.extends;
    visiting.delete(id);

    const typed = merged as unknown as T;
    resolved.set(id, typed);
    return typed;
  };

  const out: T[] = [];
  for (const item of items) {
    const r = resolveOne(item.id);
    if (r) out.push(r);
  }
  return out;
}

function deepMergeWithArraysReplaced(
  base: Record<string, unknown>,
  override: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = structuredClone(base);
  for (const [key, val] of Object.entries(override)) {
    if (val === undefined) continue;
    if (Array.isArray(val)) {
      result[key] = structuredClone(val);
    } else if (isPlainObject(val) && isPlainObject(result[key])) {
      result[key] = deepMergeWithArraysReplaced(
        result[key] as Record<string, unknown>,
        val
      );
    } else {
      result[key] = structuredClone(val);
    }
  }
  return result;
}

function deleteAtPath(obj: Record<string, unknown>, path: string): void {
  const parts = path.split('.');
  let cur: Record<string, unknown> = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const next = cur[parts[i]];
    if (!isPlainObject(next)) return;
    cur = next;
  }
  delete cur[parts[parts.length - 1]];
}
