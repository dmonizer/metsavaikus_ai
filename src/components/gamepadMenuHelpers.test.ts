import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_GAMEPAD_SETTINGS, GAMEPAD_BUTTONS, TENT_SIT_BUTTON } from '../game/gamepadInput';
import {
  findColumnSiblingIndex,
  resolveButtonShortcut,
  resolveGamepadHoldTarget,
  shouldIgnoreHoldButtonClick,
} from './gamepadMenuHelpers';

test('hold button click ignores pointer/keyboard clicks while allowing synthetic gamepad completion clicks', () => {
  assert.equal(shouldIgnoreHoldButtonClick(1, false, false), true);
  assert.equal(shouldIgnoreHoldButtonClick(0, true, false), true);
  assert.equal(shouldIgnoreHoldButtonClick(0, false, true), true);
  assert.equal(shouldIgnoreHoldButtonClick(0, false, false), false);
});

test('resolveGamepadHoldTarget resolves wheel primaries and focused data-hold-action buttons', () => {
  const mkButton = (attrs: string[], disabled = false) => ({
    tagName: 'BUTTON',
    disabled,
    dataset: {},
    textContent: 'Action',
    hasAttribute: (name: string) => attrs.includes(name),
  });

  const primary = mkButton(['data-gamepad-primary', 'data-hold-action']) as unknown as HTMLButtonElement;
  const dropBtn = mkButton(['data-hold-action']) as unknown as HTMLButtonElement;
  const closeBtn = mkButton([]) as unknown as HTMLButtonElement;
  const disabledHoldBtn = mkButton(['data-hold-action'], true) as unknown as HTMLButtonElement;
  const scope = {
    contains: (node: unknown) =>
      node === primary || node === dropBtn || node === closeBtn || node === disabledHoldBtn,
  };

  assert.equal(resolveGamepadHoldTarget(scope, null, true, primary, false), primary);
  assert.equal(resolveGamepadHoldTarget(scope, primary, true, primary, true), null);
  assert.equal(resolveGamepadHoldTarget(scope, dropBtn, false, primary, false), dropBtn);
  assert.equal(resolveGamepadHoldTarget(scope, closeBtn, false, primary, false), null);
  assert.equal(resolveGamepadHoldTarget(scope, disabledHoldBtn, false, primary, false), null);
});

test('findColumnSiblingIndex hops horizontally between two columns preserving clamped row offset', () => {
  const entries = [
    { columnId: '' },
    { columnId: 'container' },
    { columnId: 'container' },
    { columnId: 'container' },
    { columnId: 'pack' },
    { columnId: 'pack' },
    { columnId: '' },
  ];

  assert.equal(findColumnSiblingIndex(entries, 1, true), 4);
  assert.equal(findColumnSiblingIndex(entries, 2, true), 5);
  assert.equal(findColumnSiblingIndex(entries, 3, true), 5);
  assert.equal(findColumnSiblingIndex(entries, 4, false), 1);
  assert.equal(findColumnSiblingIndex(entries, 5, false), 2);
  assert.equal(findColumnSiblingIndex(entries, 0, true), null);
  assert.equal(findColumnSiblingIndex(entries, 6, false), null);
});

test('resolveButtonShortcut displays only keyboard shortcuts when no gamepad is connected', () => {
  assert.equal(
    resolveButtonShortcut({
      controllerConnected: false,
      controller: null,
      actionButtonLabel: null,
      kbShortcut: 'M',
      gamepadAction: 'map',
      gamepadShortcut: GAMEPAD_BUTTONS[TENT_SIT_BUTTON],
    }),
    'M',
  );
  assert.equal(
    resolveButtonShortcut({
      controllerConnected: false,
      controller: null,
      actionButtonLabel: null,
      gamepadAction: 'wheelPrimary',
    }),
    null,
  );
});

test('resolveButtonShortcut displays only gamepad shortcuts when driven by a gamepad', () => {
  const customController = {
    ...DEFAULT_GAMEPAD_SETTINGS,
    bindings: {
      ...DEFAULT_GAMEPAD_SETTINGS.bindings,
      backpack: 5,
    },
  };

  assert.equal(
    resolveButtonShortcut({
      controllerConnected: true,
      controller: customController,
      actionButtonLabel: '✕ / A',
      kbShortcut: 'Tab',
      gamepadAction: 'backpack',
    }),
    'R1 / RB',
  );
  assert.equal(
    resolveButtonShortcut({
      controllerConnected: true,
      controller: customController,
      actionButtonLabel: '□ / X',
      kbShortcut: 'H',
      gamepadAction: 'wheelPrimary',
    }),
    '□ / X',
  );
  assert.equal(
    resolveButtonShortcut({
      controllerConnected: true,
      controller: customController,
      actionButtonLabel: '✕ / A',
      kbShortcut: 'Esc',
      gamepadAction: 'menuBack',
    }),
    '○ / B',
  );
  assert.equal(
    resolveButtonShortcut({
      controllerConnected: true,
      controller: customController,
      actionButtonLabel: '✕ / A',
      kbShortcut: 'G',
    }),
    null,
  );
});
