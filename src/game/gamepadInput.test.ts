import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BACKPACK_ACTION_HOLD_MS, ButtonHold, DEFAULT_GAMEPAD_SETTINGS, GamepadReader, MAP_HOLD_MS, parseGamepadSettings, rebindGamepad,
  resolveGamepadBindings, TOUCHPAD_BUTTON,
} from './gamepadInput';

function pad(axes = [0, 0, 0, 0], pressed: number[] = [], index = 0): NonNullable<Parameters<GamepadReader['update']>[0]> {
  return {
    axes, index, id: 'test controller',
    buttons: Array.from({ length: 18 }, (_, button) => ({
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
  assert.equal(initial.bindings.jump, 7);
  assert.deepEqual(parseGamepadSettings(JSON.stringify(changed)), changed);
  assert.deepEqual(parseGamepadSettings('{"bindings":{"jump":0}}'), initial);
  assert.deepEqual(parseGamepadSettings('{"bindings":{"jump":16}}'), initial);
  assert.deepEqual(parseGamepadSettings('{'), initial);
});

test('the touchpad opens pause on release or opens the map once after a hold', () => {
  const { bindings } = DEFAULT_GAMEPAD_SETTINGS;
  assert.equal(bindings.interact, 0);
  assert.equal(bindings.sprint, 6);
  assert.equal(bindings.jump, 7);
  assert.equal(bindings.pause, TOUCHPAD_BUTTON);
  assert.equal(bindings.map, TOUCHPAD_BUTTON);

  const reader = new GamepadReader();
  reader.update(pad());
  reader.update(pad(undefined, [TOUCHPAD_BUTTON]));
  assert.equal(reader.menuAction(bindings, 100), null);
  reader.update(pad());
  assert.equal(reader.menuAction(bindings, 200), 'pause');

  reader.update(pad(undefined, [TOUCHPAD_BUTTON]));
  assert.equal(reader.menuAction(bindings, 300), null);
  reader.update(pad(undefined, [TOUCHPAD_BUTTON]));
  assert.equal(reader.menuAction(bindings, 300 + MAP_HOLD_MS - 1), null);
  reader.update(pad(undefined, [TOUCHPAD_BUTTON]));
  assert.equal(reader.menuAction(bindings, 300 + MAP_HOLD_MS), 'map');
  reader.update(pad());
  assert.equal(reader.menuAction(bindings, 900), null);

  reader.update(pad(undefined, [TOUCHPAD_BUTTON]));
  assert.equal(reader.menuAction(bindings, 1000), null);
  reader.update(undefined);
  assert.equal(reader.menuAction(bindings, 1100), null);
});

test('touchpad fallback avoids occupied buttons, and separate remaps trigger immediately', () => {
  const { bindings } = DEFAULT_GAMEPAD_SETTINGS;
  assert.deepEqual(resolveGamepadBindings(bindings, true), bindings);
  const fallback = resolveGamepadBindings(bindings, false);
  assert.equal(fallback.pause, 9);
  assert.equal(fallback.map, 9);
  const changed = rebindGamepad(DEFAULT_GAMEPAD_SETTINGS, 'jump', 9);
  assert.notEqual(resolveGamepadBindings(changed.bindings, false).map, 9);

  const split = rebindGamepad(DEFAULT_GAMEPAD_SETTINGS, 'map', 8);
  assert.equal(split.bindings.pause, TOUCHPAD_BUTTON);
  const reader = new GamepadReader();
  reader.update(pad());
  reader.update(pad(undefined, [8]));
  assert.equal(reader.menuAction(split.bindings, 100), 'map');
});

test('saved old defaults migrate while custom buttons and camera settings are preserved', () => {
  const previous = {
    sprint: 0, jump: 2, interact: 3, push: 7, inspect: 6, crouch: 10,
    backpack: 4, map: 8, flashlight: 12, pause: 9,
  };
  assert.deepEqual(parseGamepadSettings(JSON.stringify({ bindings: previous, invertLook: true })), {
    ...DEFAULT_GAMEPAD_SETTINGS,
    invertLook: true,
  });
  const custom = { ...previous, pause: 5 };
  assert.deepEqual(parseGamepadSettings(JSON.stringify({ bindings: custom })).bindings, custom);
  const shared = rebindGamepad(DEFAULT_GAMEPAD_SETTINGS, 'map', 0);
  assert.equal(shared.bindings.map, 0);
  assert.equal(shared.bindings.pause, 0);
  assert.equal(shared.bindings.interact, TOUCHPAD_BUTTON);
  assert.deepEqual(parseGamepadSettings(JSON.stringify(shared)), shared);
});

test('a hold reports progress, taps without firing, and completes only once per press', () => {
  const hold = new ButtonHold();
  const duration = BACKPACK_ACTION_HOLD_MS;
  assert.equal(hold.update(true, true, 0, duration), null);
  assert.equal(hold.update(true, false, duration / 2, duration), null);
  assert.equal(hold.progress, 0.5);
  assert.equal(hold.update(false, false, duration - 1, duration), 'tap');
  assert.equal(hold.progress, 0);

  assert.equal(hold.update(true, true, duration, duration), null);
  assert.equal(hold.update(true, false, duration * 2, duration), 'complete');
  assert.equal(hold.progress, 1);
  assert.equal(hold.update(true, false, duration * 3, duration), null);
  assert.equal(hold.update(false, false, duration * 3 + 1, duration), null);

  hold.update(true, true, duration * 4, duration);
  hold.reset();
  assert.equal(hold.update(true, false, duration * 5, duration), null);
  assert.equal(hold.progress, 0);
});
