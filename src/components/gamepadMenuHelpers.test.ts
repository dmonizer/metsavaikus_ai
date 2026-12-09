import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findColumnSiblingIndex,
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
