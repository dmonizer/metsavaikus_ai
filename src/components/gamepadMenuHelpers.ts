import {
  GAMEPAD_BUTTONS,
  getBackpackActionButton,
  type GamepadAction,
  type GamepadSettings,
} from '../game/gamepadInput';

export type GamepadButtonTarget = GamepadAction | 'wheelPrimary' | 'menuBack' | 'menuConfirm';

export interface ButtonShortcutOptions {
  controllerConnected: boolean;
  controller: GamepadSettings | null;
  actionButtonLabel: string | null;
  kbShortcut?: string | null;
  gamepadShortcut?: string | null;
  gamepadAction?: GamepadButtonTarget;
}

export function resolveButtonShortcut({
  controllerConnected,
  controller,
  actionButtonLabel,
  kbShortcut,
  gamepadShortcut,
  gamepadAction,
}: ButtonShortcutOptions): string | null {
  if (!controllerConnected) return kbShortcut ?? null;
  if (gamepadShortcut) return gamepadShortcut;
  if (!gamepadAction) return null;
  if (gamepadAction === 'wheelPrimary') return actionButtonLabel;
  if (gamepadAction === 'menuBack') return GAMEPAD_BUTTONS[1];
  if (gamepadAction === 'menuConfirm') return GAMEPAD_BUTTONS[0];
  if (!controller) return null;
  const buttonIndex = controller.bindings[gamepadAction];
  return GAMEPAD_BUTTONS[buttonIndex] ?? null;
}

export function shouldIgnoreHoldButtonClick(
  detail: number,
  pointerGuardActive: boolean,
  keyboardGuardActive: boolean,
): boolean {
  return detail > 0 || pointerGuardActive || keyboardGuardActive;
}

export function getGamepadHoldKey(button: HTMLButtonElement): string {
  return button.dataset.gamepadPrimary ?? button.dataset.testid ?? button.textContent ?? '';
}

export function resolveGamepadHoldTarget(
  scope: { contains(node: unknown): boolean },
  focused: unknown,
  usesPrimary: boolean,
  primary: HTMLButtonElement | null,
  navigating: boolean,
): HTMLButtonElement | null {
  if (navigating) return null;
  if (usesPrimary) return primary && !primary.disabled ? primary : null;
  if (
    focused &&
    typeof focused === 'object' &&
    'hasAttribute' in focused &&
    typeof (focused as { hasAttribute?: unknown }).hasAttribute === 'function'
  ) {
    const candidate = focused as HTMLButtonElement;
    if (
      candidate.tagName === 'BUTTON' &&
      !candidate.disabled &&
      scope.contains(candidate) &&
      candidate.hasAttribute('data-hold-action')
    ) {
      return candidate;
    }
  }
  return null;
}

export interface ColumnControlEntry {
  columnId: string;
}

export function findColumnSiblingIndex<T extends ColumnControlEntry>(
  entries: T[],
  activeIndex: number,
  increase: boolean,
): number | null {
  if (activeIndex < 0 || activeIndex >= entries.length) return null;
  const activeColumn = entries[activeIndex].columnId;
  if (!activeColumn) return null;

  const columnOrder: string[] = [];
  for (const entry of entries) {
    if (entry.columnId && !columnOrder.includes(entry.columnId)) {
      columnOrder.push(entry.columnId);
    }
  }
  if (columnOrder.length < 2) return null;

  const currentColPos = columnOrder.indexOf(activeColumn);
  const nextColPos = (currentColPos + (increase ? 1 : -1) + columnOrder.length) % columnOrder.length;
  const targetColumn = columnOrder[nextColPos];

  let localRow = 0;
  for (let i = 0; i < activeIndex; i++) {
    if (entries[i].columnId === activeColumn) localRow++;
  }

  const targetIndices: number[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].columnId === targetColumn) targetIndices.push(i);
  }
  if (targetIndices.length === 0) return null;
  return targetIndices[Math.min(localRow, targetIndices.length - 1)];
}
