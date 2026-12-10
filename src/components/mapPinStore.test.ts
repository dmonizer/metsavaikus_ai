import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMapPinToState,
  deleteMapPinFromState,
  emptyMapPinsState,
  renameMapPinInState,
  selectActiveMapPinInState,
} from './runtime/mapPinStore';

describe('mapPinStore', () => {
  it('creates, renames, selects, and deletes pins while maintaining activePinId consistency', () => {
    let state = emptyMapPinsState();
    state = addMapPinToState(state, 125.44, -310.76, '  Camp  ', true);
    assert.equal(state.pins.length, 1);
    assert.equal(state.pins[0].label, 'Camp');
    assert.equal(state.pins[0].x, 125.4);
    assert.equal(state.pins[0].z, -310.8);
    assert.equal(state.activePinId, state.pins[0].id);

    state = addMapPinToState(state, -40, 80, '   ', false);
    assert.equal(state.pins.length, 2);
    assert.equal(state.pins[1].label, 'Pin 2');
    assert.equal(state.activePinId, state.pins[0].id);

    state = selectActiveMapPinInState(state, state.pins[1].id);
    assert.equal(state.activePinId, state.pins[1].id);

    state = renameMapPinInState(state, state.pins[1].id, 'North Lake');
    assert.equal(state.pins[1].label, 'North Lake');

    state = deleteMapPinFromState(state, state.pins[1].id);
    assert.equal(state.pins.length, 1);
    assert.equal(state.activePinId, null);
  });
});
