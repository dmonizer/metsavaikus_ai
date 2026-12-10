import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addPencilLineToState,
  addPencilMarkToState,
  clearPencilAnnotationsFromState,
  emptyMapPencilState,
} from './runtime/mapPencilStore';

describe('mapPencilStore', () => {
  it('adds pencil marks and lines with minimum distance filtering and clears cleanly', () => {
    let state = emptyMapPencilState();
    state = addPencilMarkToState(state, 123.44, -456.78);
    assert.equal(state.marks.length, 1);
    assert.equal(state.marks[0].x, 123.4);
    assert.equal(state.marks[0].z, -456.8);
    assert.equal(state.marks[0].label, 'M1');

    state = addPencilLineToState(state, 0, 0, 5, 5);
    assert.equal(state.lines.length, 0, 'ignore accidental sub-12m pencil line clicks');

    state = addPencilLineToState(state, 0, 0, 300.24, -120.16);
    assert.equal(state.lines.length, 1);
    assert.equal(state.lines[0].x1, 300.2);
    assert.equal(state.lines[0].z1, -120.2);

    state = clearPencilAnnotationsFromState();
    assert.equal(state.marks.length, 0);
    assert.equal(state.lines.length, 0);
  });
});
