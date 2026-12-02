import type { ConditionNode } from '../types/conditions';
import type { ValidationIssue } from '../types/runtimeState';
import { isPlainObject, validateDurationPair, validateTimeWindow } from './values';

export function validateConditionNode(
  node: ConditionNode | undefined,
  file: string,
  defId: string,
  prop: string,
  issues: ValidationIssue[]
): void {
  if (!node) return;
  if (!isPlainObject(node)) {
    issues.push({
      file,
      definition: defId,
      property: prop,
      message: 'Condition node must be an object',
      severity: 'error',
    });
    return;
  }
  if (node.all !== undefined) {
    if (!Array.isArray(node.all)) {
      issues.push({ file, definition: defId, property: `${prop}.all`, message: '"all" must be an array', severity: 'error' });
    } else {
      node.all.forEach((child, idx) => validateConditionNode(child, file, defId, `${prop}.all[${idx}]`, issues));
    }
  }
  if (node.any !== undefined) {
    if (!Array.isArray(node.any)) {
      issues.push({ file, definition: defId, property: `${prop}.any`, message: '"any" must be an array', severity: 'error' });
    } else {
      node.any.forEach((child, idx) => validateConditionNode(child, file, defId, `${prop}.any[${idx}]`, issues));
    }
  }
  if (node.not !== undefined) {
    validateConditionNode(node.not, file, defId, `${prop}.not`, issues);
  }
  if (node.time !== undefined) {
    if (node.time.from !== undefined || node.time.to !== undefined) {
      if (!node.time.from || !node.time.to) {
        issues.push({ file, definition: defId, property: `${prop}.time`, message: 'time window requires both "from" and "to"', severity: 'error' });
      } else {
        validateTimeWindow({ from: node.time.from, to: node.time.to }, file, defId, `${prop}.time`, issues);
      }
    }
    if (node.time.windows !== undefined) {
      if (!Array.isArray(node.time.windows) || node.time.windows.length === 0) {
        issues.push({ file, definition: defId, property: `${prop}.time.windows`, message: 'time.windows must be a non-empty array', severity: 'error' });
      } else {
        node.time.windows.forEach((w, idx) => validateTimeWindow(w, file, defId, `${prop}.time.windows[${idx}]`, issues));
      }
    }
  }
  if (node.durationMs !== undefined) {
    validateDurationPair(node.durationMs, file, defId, `${prop}.durationMs`, issues);
  }
  if (node.hysteresisMs !== undefined) {
    validateDurationPair(node.hysteresisMs, file, defId, `${prop}.hysteresisMs`, issues);
  }
}
