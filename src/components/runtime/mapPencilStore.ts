import type { MapPencilState, PencilLine, PencilMark } from '../../world/minimapMath';

const MAP_PENCIL_STORAGE_PREFIX = 'metsavaikus_map_pencil_v1_';

export function emptyMapPencilState(): MapPencilState {
  return { marks: [], lines: [] };
}

export function loadMapPencilState(seed: number): MapPencilState {
  if (typeof window === 'undefined') return emptyMapPencilState();
  try {
    const raw = window.localStorage.getItem(`${MAP_PENCIL_STORAGE_PREFIX}${seed}`);
    if (!raw) return emptyMapPencilState();
    const parsed = JSON.parse(raw) as { marks?: unknown[]; lines?: unknown[] };
    if (!parsed || typeof parsed !== 'object') return emptyMapPencilState();

    const marks: PencilMark[] = [];
    if (Array.isArray(parsed.marks)) {
      for (let i = 0; i < parsed.marks.length; i++) {
        const m = parsed.marks[i] as Partial<PencilMark> | null;
        if (
          m &&
          typeof m.id === 'string' &&
          m.id.length > 0 &&
          typeof m.x === 'number' &&
          Number.isFinite(m.x) &&
          typeof m.z === 'number' &&
          Number.isFinite(m.z)
        ) {
          marks.push({
            id: m.id,
            x: Math.round(m.x * 10) / 10,
            z: Math.round(m.z * 10) / 10,
            label: typeof m.label === 'string' ? m.label.slice(0, 24) : '',
          });
        }
      }
    }

    const lines: PencilLine[] = [];
    if (Array.isArray(parsed.lines)) {
      for (let i = 0; i < parsed.lines.length; i++) {
        const l = parsed.lines[i] as Partial<PencilLine> | null;
        if (
          l &&
          typeof l.id === 'string' &&
          l.id.length > 0 &&
          typeof l.x0 === 'number' &&
          Number.isFinite(l.x0) &&
          typeof l.z0 === 'number' &&
          Number.isFinite(l.z0) &&
          typeof l.x1 === 'number' &&
          Number.isFinite(l.x1) &&
          typeof l.z1 === 'number' &&
          Number.isFinite(l.z1)
        ) {
          lines.push({
            id: l.id,
            x0: Math.round(l.x0 * 10) / 10,
            z0: Math.round(l.z0 * 10) / 10,
            x1: Math.round(l.x1 * 10) / 10,
            z1: Math.round(l.z1 * 10) / 10,
          });
        }
      }
    }

    return { marks, lines };
  } catch {
    return emptyMapPencilState();
  }
}

export function saveMapPencilState(seed: number, state: MapPencilState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${MAP_PENCIL_STORAGE_PREFIX}${seed}`, JSON.stringify(state));
  } catch {
    return;
  }
}

export function addPencilMarkToState(
  state: MapPencilState,
  x: number,
  z: number,
  label?: string
): MapPencilState {
  const index = state.marks.length + 1;
  const trimmed = (label ?? '').trim().slice(0, 24);
  const nextMark: PencilMark = {
    id: `mk_${Date.now().toString(36)}_${index}`,
    x: Math.round(x * 10) / 10,
    z: Math.round(z * 10) / 10,
    label: trimmed.length > 0 ? trimmed : `M${index}`,
  };
  return {
    marks: [...state.marks, nextMark],
    lines: state.lines,
  };
}

export function addPencilLineToState(
  state: MapPencilState,
  x0: number,
  z0: number,
  x1: number,
  z1: number
): MapPencilState {
  if (Math.hypot(x1 - x0, z1 - z0) < 12) return state;
  const nextLine: PencilLine = {
    id: `ln_${Date.now().toString(36)}_${state.lines.length + 1}`,
    x0: Math.round(x0 * 10) / 10,
    z0: Math.round(z0 * 10) / 10,
    x1: Math.round(x1 * 10) / 10,
    z1: Math.round(z1 * 10) / 10,
  };
  return {
    marks: state.marks,
    lines: [...state.lines, nextLine],
  };
}

export function clearPencilAnnotationsFromState(): MapPencilState {
  return emptyMapPencilState();
}
