import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GAMEPAD_SETTINGS, GamepadReader, parseGamepadSettings, rebindGamepad,
} from './gamepadInput';

function pad(axes = [0, 0, 0, 0], pressed: number[] = [], index = 0): NonNullable<Parameters<GamepadReader['update']>[0]> {
  return {
    axes, index, id: 'test controller',
    buttons: Array.from({ length: 16 }, (_, button) => ({
      pressed: false, touched: false, value: pressed.includes(button) ? 1 : 0,
    })),
  };
}

test('controller buttons distinguish hold, press, release, and a replacement controller', () => {
  const reader = new GamepadReader();
  reader.update(pad(undefined, [7]));
  assert.equal(reader.isHeld(7), false);
  reader.update(pad());
  reader.update(pad(undefined, [7]));
  assert.equal(reader.wasPressed(7), true);
  reader.update(pad(undefined, [7]));
  assert.equal(reader.wasPressed(7), false);
  assert.equal(reader.isHeld(7), true);
  reader.update(pad(undefined, [7], 1));
  assert.equal(reader.isHeld(7), false);
  reader.update(undefined);
  assert.equal(reader.pressed, 0);
});

test('sticks arm from neutral, remove drift, preserve analog travel, and swap roles', () => {
  const reader = new GamepadReader();
  reader.update(pad([0, -1, 0.1, 0.1]), true);
  assert.deepEqual(reader.move, { x: 0, y: 0 });
  assert.deepEqual(reader.look, { x: 0, y: 0 });
  reader.update(pad(), true);
  reader.update(pad([0, -0.59, 1, 1]), true);
  assert.ok(Math.abs(reader.look.y + 0.5) < 1e-9);
  assert.ok(Math.abs(Math.hypot(reader.move.x, reader.move.y) - 1) < 1e-9);
  reader.reset();
  assert.deepEqual(reader.move, { x: 0, y: 0 });
});

test('bindings swap conflicts and round-trip through validated saved settings', () => {
  const initial = DEFAULT_GAMEPAD_SETTINGS;
  const changed = rebindGamepad(initial, 'jump', initial.bindings.sprint);
  assert.equal(changed.bindings.jump, initial.bindings.sprint);
  assert.equal(changed.bindings.sprint, initial.bindings.jump);
  assert.equal(initial.bindings.jump, 2);
  assert.deepEqual(parseGamepadSettings(JSON.stringify(changed)), changed);
  assert.deepEqual(parseGamepadSettings('{"bindings":{"jump":0}}'), initial);
  assert.deepEqual(parseGamepadSettings('{"bindings":{"jump":17}}'), initial);
  assert.deepEqual(parseGamepadSettings('{'), initial);
});
