export const GAMEPAD_BUTTONS = [
  '✕ / A', '○ / B', '□ / X', '△ / Y', 'L1 / LB', 'R1 / RB', 'L2 / LT', 'R2 / RT',
  'Share / View', 'Options / Menu', 'L3 / LS', 'R3 / RS', '↑', '↓', '←', '→',
] as const;

export const DEFAULT_GAMEPAD_BINDINGS = {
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

export type GamepadAction = keyof typeof DEFAULT_GAMEPAD_BINDINGS;
export type GamepadBindings = Record<GamepadAction, number>;

export const GAMEPAD_ACTIONS = Object.keys(DEFAULT_GAMEPAD_BINDINGS) as GamepadAction[];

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

export function rebindGamepad(settings: GamepadSettings, action: GamepadAction, button: number): GamepadSettings {
  const bindings = { ...settings.bindings };
  const previous = GAMEPAD_ACTIONS.find((other) => bindings[other] === button);
  if (previous) bindings[previous] = bindings[action];
  bindings[action] = button;
  return { ...settings, bindings };
}

export function parseGamepadSettings(raw: string | null): GamepadSettings {
  try {
    const saved: Partial<GamepadSettings> | null = JSON.parse(raw ?? 'null');
    if (!saved) return DEFAULT_GAMEPAD_SETTINGS;
    const bindings = { ...DEFAULT_GAMEPAD_BINDINGS, ...saved.bindings };
    const buttons = GAMEPAD_ACTIONS.map((action) => bindings[action]);
    return {
      bindings: buttons.every((button) => Number.isInteger(button) && button >= 0 && button < GAMEPAD_BUTTONS.length) &&
        new Set(buttons).size === buttons.length ? bindings : DEFAULT_GAMEPAD_BINDINGS,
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

export class GamepadReader {
  private padKey = '';
  private held = 0;
  private blocked = 0;
  private moveArmed = false;
  private lookArmed = false;
  pressed = 0;
  move = neutralStick;
  look = neutralStick;

  reset() {
    this.padKey = '';
    this.held = this.blocked = this.pressed = 0;
    this.moveArmed = this.lookArmed = false;
    this.move = this.look = neutralStick;
  }

  update(pad: GamepadState | undefined, swapSticks = false) {
    if (!pad) {
      this.reset();
      return;
    }

    let buttons = 0;
    for (let index = 0; index < GAMEPAD_BUTTONS.length; index++) {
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
    this.pressed = buttons & ~this.held;
    this.held = buttons;
    const move = readStick(pad, swapSticks ? 2 : 0);
    const look = readStick(pad, swapSticks ? 0 : 2);
    this.moveArmed ||= move === neutralStick;
    this.lookArmed ||= look === neutralStick;
    this.move = this.moveArmed ? move : neutralStick;
    this.look = this.lookArmed ? look : neutralStick;
  }

  isHeld(button: number): boolean {
    return !!(this.held & (1 << button));
  }

  wasPressed(button: number): boolean {
    return !!(this.pressed & (1 << button));
  }
}
