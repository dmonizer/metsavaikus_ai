export const GAMEPAD_BUTTONS = [
  '✕ / A', '○ / B', '□ / X', '△ / Y', 'L1 / LB', 'R1 / RB', 'L2 / LT', 'R2 / RT',
  'Share / View', 'Options / Menu', 'L3 / LS', 'R3 / RS', '↑', '↓', '←', '→', null, 'Touchpad', 'Touchpad (hold)', 'Options (hold)',
] as const;

const LEGACY_GAMEPAD_BINDINGS = {
  sprint: 0,
  jump: 2,
  interact: 3,
  push: 7,
  inspect: 6,
  crouch: 10,
  backpack: 4,
  map: 8,
  flashlight: 12,
  pause: 9,
} as const;

export const TENT_SIT_BUTTON = 0;
export const TENT_SLEEP_BUTTON = 3;

export const OPTIONS_BUTTON = 9;
export const TOUCHPAD_BUTTON = 17;
export const TOUCHPAD_HOLD_BUTTON = 18;
export const OPTIONS_HOLD_BUTTON = 19;
export const MAP_HOLD_MS = 450;
export const BACKPACK_ACTION_HOLD_MS = 2000;

export const DEFAULT_GAMEPAD_BINDINGS = {
  ...LEGACY_GAMEPAD_BINDINGS,
  sprint: 6,
  jump: 7,
  interact: 0,
  push: 3,
  inspect: 2,
  map: TOUCHPAD_HOLD_BUTTON,
  pause: TOUCHPAD_BUTTON,
} as const;

export type GamepadAction = keyof typeof DEFAULT_GAMEPAD_BINDINGS;
export type GamepadBindings = Record<GamepadAction, number>;

export const GAMEPAD_ACTIONS = Object.keys(DEFAULT_GAMEPAD_BINDINGS) as GamepadAction[];

const HOLD_BUTTONS = [
  { button: TOUCHPAD_BUTTON, hold: TOUCHPAD_HOLD_BUTTON },
  { button: OPTIONS_BUTTON, hold: OPTIONS_HOLD_BUTTON },
];

export interface GamepadSettings {
  bindings: GamepadBindings;
  swapSticks: boolean;
  invertLook: boolean;
  sensitivity: number;
}

export const DEFAULT_GAMEPAD_SETTINGS: GamepadSettings = {
  bindings: DEFAULT_GAMEPAD_BINDINGS,
  swapSticks: false,
  invertLook: false,
  sensitivity: 1,
};

const storageKey = 'metsavaikus_gamepad';
const bindingsWithoutTouchpad = new WeakMap<GamepadBindings, GamepadBindings>();

export function rebindGamepad(settings: GamepadSettings, action: GamepadAction, button: number): GamepadSettings {
  const bindings = { ...settings.bindings };
  const original = bindings[action];
  if (original === button) return settings;
  const occupants = GAMEPAD_ACTIONS.filter((other) => bindings[other] === button);
  if (!occupants.every((other) => canShareButton(action, other, button))) {
    const partner = GAMEPAD_ACTIONS.find((other) =>
      canShareButton(action, other, original) && bindings[other] === original);
    if (partner && !canShareButton(action, partner, button)) {
      const used = new Set(GAMEPAD_ACTIONS.map((other) => bindings[other]));
      for (const other of occupants) {
        const free = GAMEPAD_BUTTONS.findIndex((label, index) => label && !used.has(index));
        used.add(free);
        bindings[other] = free;
      }
    } else {
      for (const other of occupants) bindings[other] = original;
      if (partner) bindings[partner] = button;
    }
  }
  bindings[action] = button;
  return { ...settings, bindings };
}

function canShareButton(action: GamepadAction, other: GamepadAction, button: number): boolean {
  return !HOLD_BUTTONS.some((entry) => entry.button === button || entry.hold === button) &&
    ((action === 'map' && other === 'pause') || (action === 'pause' && other === 'map'));
}

export function resolveGamepadBindings(bindings: GamepadBindings, hasTouchpad: boolean): GamepadBindings {
  if (hasTouchpad) return bindings;
  const cached = bindingsWithoutTouchpad.get(bindings);
  if (cached) return cached;
  if (!GAMEPAD_ACTIONS.some((action) =>
    bindings[action] === TOUCHPAD_BUTTON || bindings[action] === TOUCHPAD_HOLD_BUTTON)) {
    bindingsWithoutTouchpad.set(bindings, bindings);
    return bindings;
  }
  const occupied = new Set(GAMEPAD_ACTIONS.map((action) => bindings[action]));
  const fallback = !occupied.has(OPTIONS_BUTTON) ? OPTIONS_BUTTON : GAMEPAD_BUTTONS.findIndex(
    (label, index) => index < TOUCHPAD_BUTTON && label && !occupied.has(index),
  );
  const resolved = { ...bindings };
  for (const action of GAMEPAD_ACTIONS) {
    if (resolved[action] === TOUCHPAD_BUTTON) resolved[action] = fallback;
    if (resolved[action] === TOUCHPAD_HOLD_BUTTON && !occupied.has(OPTIONS_HOLD_BUTTON)) {
      resolved[action] = OPTIONS_HOLD_BUTTON;
    }
  }
  bindingsWithoutTouchpad.set(bindings, resolved);
  return resolved;
}

export function getBackpackActionButton(bindings: GamepadBindings): number {
  const button = bindings.interact;
  const tapOnly = HOLD_BUTTONS.some((entry) => entry.button === button &&
    GAMEPAD_ACTIONS.some((action) => bindings[action] === entry.hold));
  return tapOnly || button === 1 || button === 4 || button === 5 || (button >= 12 && button <= 15) ||
    button === bindings.pause ? 0 : button;
}

export function parseGamepadSettings(raw: string | null): GamepadSettings {
  try {
    const saved: Partial<GamepadSettings> | null = JSON.parse(raw ?? 'null');
    if (!saved) return DEFAULT_GAMEPAD_SETTINGS;
    const bindings = { ...DEFAULT_GAMEPAD_BINDINGS, ...saved.bindings };
    const shared = HOLD_BUTTONS.find(({ button }) => bindings.map === button && bindings.pause === button);
    if (shared) bindings.map = shared.hold;
    const oldDefaults = GAMEPAD_ACTIONS.every((action) => saved.bindings?.[action] === LEGACY_GAMEPAD_BINDINGS[action]);
    const valid = GAMEPAD_ACTIONS.every((action) => {
      const button = bindings[action];
      return Number.isInteger(button) && !!GAMEPAD_BUTTONS[button] &&
        GAMEPAD_ACTIONS.every((other) => other === action || bindings[other] !== button || canShareButton(action, other, button));
    });
    return {
      bindings: valid && !oldDefaults ? bindings : DEFAULT_GAMEPAD_BINDINGS,
      swapSticks: saved.swapSticks === true,
      invertLook: saved.invertLook === true,
      sensitivity: typeof saved.sensitivity === 'number' && Number.isFinite(saved.sensitivity)
        ? Math.min(2, Math.max(0.5, saved.sensitivity)) : 1,
    };
  } catch {
    return DEFAULT_GAMEPAD_SETTINGS;
  }
}

export function loadGamepadSettings(): GamepadSettings {
  try {
    return parseGamepadSettings(window.localStorage.getItem(storageKey));
  } catch {
    return DEFAULT_GAMEPAD_SETTINGS;
  }
}

export function saveGamepadSettings(settings: GamepadSettings): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(settings));
  } catch {
    return;
  }
}

export function getStandardGamepad(): Gamepad | undefined {
  try {
    return Array.from(navigator.getGamepads?.() ?? [])
      .find((pad): pad is Gamepad => !!pad?.connected && pad.mapping === 'standard');
  } catch {
    return undefined;
  }
}

type GamepadState = Pick<Gamepad, 'axes' | 'buttons' | 'id' | 'index'>;

const neutralStick = { x: 0, y: 0 };
const DEAD_ZONE = 0.18;

function readStick(pad: GamepadState, offset: number) {
  const x = pad.axes[offset] || 0;
  const y = pad.axes[offset + 1] || 0;
  const length = Math.hypot(x, y);
  if (length <= DEAD_ZONE) return neutralStick;
  const scale = (Math.min(1, length) - DEAD_ZONE) / ((1 - DEAD_ZONE) * length);
  return { x: x * scale, y: y * scale };
}

export const NEUTRAL_GAMEPAD_INPUT = {
  move: neutralStick,
  look: neutralStick,
  sprint: false,
  crouch: false,
  jump: false,
  jumpPressed: false,
};

export class ButtonHold {
  private startedAt: number | null = null;
  progress = 0;

  reset(): void {
    this.startedAt = null;
    this.progress = 0;
  }

  update(held: boolean, pressed: boolean, now: number, duration: number): 'tap' | 'complete' | null {
    if (pressed) this.startedAt = now;
    if (this.startedAt === null) {
      this.progress = 0;
      return null;
    }
    if (!held) {
      this.reset();
      return 'tap';
    }
    this.progress = Math.min(1, (now - this.startedAt) / duration);
    if (this.progress < 1) return null;
    this.startedAt = null;
    return 'complete';
  }
}

export class GamepadReader {
  private padKey = '';
  private held = 0;
  private physicalHeld = 0;
  private blocked = 0;
  private moveArmed = false;
  private lookArmed = false;
  private readonly mapHold = new ButtonHold();
  private readonly holdButtons = HOLD_BUTTONS.map((binding) => ({ ...binding, gesture: new ButtonHold() }));
  mapHoldProgress = 0;
  pressed = 0;
  move = neutralStick;
  look = neutralStick;

  reset() {
    this.padKey = '';
    this.held = this.physicalHeld = this.blocked = this.pressed = 0;
    this.moveArmed = this.lookArmed = false;
    this.mapHold.reset();
    this.mapHoldProgress = 0;
    for (const { gesture } of this.holdButtons) gesture.reset();
    this.move = this.look = neutralStick;
  }

  update(
    pad: GamepadState | undefined,
    swapSticks = false,
    holdInput?: { bindings: GamepadBindings; now: number; capture?: boolean },
  ) {
    if (!pad) {
      this.reset();
      return;
    }

    let buttons = 0;
    for (let index = 0; index <= TOUCHPAD_BUTTON; index++) {
      const button = pad.buttons[index];
      if (button && (button.pressed || button.value >= 0.5)) buttons |= 1 << index;
    }
    const key = `${pad.index}:${pad.id}`;
    if (key !== this.padKey) {
      this.reset();
      this.padKey = key;
      this.blocked = buttons;
    }
    this.blocked &= buttons;
    buttons &= ~this.blocked;
    const physicalPressed = buttons & ~this.physicalHeld;
    this.physicalHeld = buttons;
    for (const { button, hold, gesture } of this.holdButtons) {
      if (!holdInput || (!holdInput.capture &&
          !GAMEPAD_ACTIONS.some((action) => holdInput.bindings[action] === hold))) {
        gesture.reset();
        continue;
      }
      const tapMask = 1 << button;
      const holdMask = 1 << hold;
      const held = !!(this.physicalHeld & tapMask);
      const outcome = gesture.update(held, !!(physicalPressed & tapMask), holdInput.now, MAP_HOLD_MS);
      buttons &= ~tapMask;
      if (outcome === 'tap') buttons |= tapMask;
      if (held && (outcome === 'complete' || (this.held & holdMask))) buttons |= holdMask;
    }
    this.pressed = buttons & ~this.held;
    this.held = buttons;
    const move = readStick(pad, swapSticks ? 2 : 0);
    const look = readStick(pad, swapSticks ? 0 : 2);
    this.moveArmed ||= move === neutralStick;
    this.lookArmed ||= look === neutralStick;
    this.move = this.moveArmed ? move : neutralStick;
    this.look = this.lookArmed ? look : neutralStick;
  }

  menuAction(bindings: GamepadBindings, now: number): 'map' | 'pause' | null {
    if (bindings.map !== bindings.pause) {
      this.mapHold.reset();
      this.mapHoldProgress = this.holdButtons.find(({ hold }) => hold === bindings.map)?.gesture.progress ?? 0;
      if (this.wasPressed(bindings.pause)) return 'pause';
      return this.wasPressed(bindings.map) ? 'map' : null;
    }

    const button = bindings.pause;
    const gesture = this.mapHold.update(this.isHeld(button), this.wasPressed(button), now, MAP_HOLD_MS);
    this.mapHoldProgress = this.mapHold.progress;
    if (gesture === 'complete') return 'map';
    return gesture === 'tap' ? 'pause' : null;
  }

  isHeld(button: number): boolean {
    return !!(this.held & (1 << button));
  }

  wasPressed(button: number): boolean {
    return !!(this.pressed & (1 << button));
  }
}
