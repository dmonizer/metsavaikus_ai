import type { MapPin, MapPinsState } from '../worldRuntimeContracts';

const MAP_PINS_STORAGE_PREFIX = 'metsavaikus_map_pins_v1_';

export function emptyMapPinsState(): MapPinsState {
  return { pins: [], activePinId: null };
}

function normalizePinLabel(label: string, fallbackIndex: number): string {
  const trimmed = label.trim().slice(0, 32);
  return trimmed.length > 0 ? trimmed : `Pin ${fallbackIndex}`;
}

export function loadMapPinsState(seed: number): MapPinsState {
  if (typeof window === 'undefined') return emptyMapPinsState();
  try {
    const raw = window.localStorage.getItem(`${MAP_PINS_STORAGE_PREFIX}${seed}`);
    if (!raw) return emptyMapPinsState();
    const parsed = JSON.parse(raw) as {
      pins?: unknown[];
      activePinId?: unknown;
    };
    if (!parsed || !Array.isArray(parsed.pins)) return emptyMapPinsState();
    const pins: MapPin[] = [];
    for (let i = 0; i < parsed.pins.length; i++) {
      const p = parsed.pins[i] as Partial<MapPin> | null;
      if (
        p &&
        typeof p.id === 'string' &&
        p.id.length > 0 &&
        typeof p.x === 'number' &&
        Number.isFinite(p.x) &&
        typeof p.z === 'number' &&
        Number.isFinite(p.z) &&
        typeof p.label === 'string'
      ) {
        pins.push({
          id: p.id,
          x: p.x,
          z: p.z,
          label: normalizePinLabel(p.label, pins.length + 1),
        });
      }
    }
    const rawActive = typeof parsed.activePinId === 'string' ? parsed.activePinId : null;
    const activePinId = rawActive && pins.some((p) => p.id === rawActive) ? rawActive : null;
    return { pins, activePinId };
  } catch {
    return emptyMapPinsState();
  }
}

export function saveMapPinsState(seed: number, state: MapPinsState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${MAP_PINS_STORAGE_PREFIX}${seed}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota/access errors
  }
}

export function createMapPinId(): string {
  return `pin_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function addMapPinToState(
  state: MapPinsState,
  x: number,
  z: number,
  label: string,
  selectForNav = true
): MapPinsState {
  const id = createMapPinId();
  const nextPin: MapPin = {
    id,
    x: Math.round(x * 10) / 10,
    z: Math.round(z * 10) / 10,
    label: normalizePinLabel(label, state.pins.length + 1),
  };
  return {
    pins: [...state.pins, nextPin],
    activePinId: selectForNav ? id : state.activePinId,
  };
}

export function renameMapPinInState(
  state: MapPinsState,
  id: string,
  label: string
): MapPinsState {
  let changed = false;
  const pins = state.pins.map((p, idx) => {
    if (p.id !== id) return p;
    changed = true;
    return { ...p, label: normalizePinLabel(label, idx + 1) };
  });
  return changed ? { ...state, pins } : state;
}

export function deleteMapPinFromState(state: MapPinsState, id: string): MapPinsState {
  const pins = state.pins.filter((p) => p.id !== id);
  if (pins.length === state.pins.length) return state;
  return {
    pins,
    activePinId: state.activePinId === id ? null : state.activePinId,
  };
}

export function selectActiveMapPinInState(
  state: MapPinsState,
  id: string | null
): MapPinsState {
  if (id === null) {
    return state.activePinId === null ? state : { ...state, activePinId: null };
  }
  if (!state.pins.some((p) => p.id === id)) return state;
  return state.activePinId === id ? state : { ...state, activePinId: id };
}

export function getActiveMapPin(state: MapPinsState): MapPin | null {
  if (!state.activePinId) return null;
  return state.pins.find((p) => p.id === state.activePinId) ?? null;
}
