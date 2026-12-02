import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FOG_GRID_SIZE, FogOfWarMap } from './minimapMath';

describe('FogOfWarMap', () => {
  it('starts unexplored and reveals 100% of cells when revealAll() is called', () => {
    const fog = new FogOfWarMap(FOG_GRID_SIZE);
    assert.equal(fog.getExploredPercent(), 0);
    const initialVersion = fog.version;

    fog.revealAt(0, 0);
    assert.ok(fog.version > initialVersion);
    assert.ok(fog.getExploredPercent() > 0 && fog.getExploredPercent() < 100);

    const beforeRevealAll = fog.version;
    fog.revealAll();
    assert.equal(fog.getExploredPercent(), 100);
    assert.equal(fog.isExploredAt(500, -500), true);
    assert.equal(fog.isExploredAt(-500, 500), true);
    assert.ok(fog.version > beforeRevealAll);

    fog.reset();
    assert.equal(fog.getExploredPercent(), 0);
  });

  it('keeps the fog state shape and cell byte layout that consumers read', () => {
    const fog = new FogOfWarMap();
    assert.equal(fog.gridSize, FOG_GRID_SIZE);
    assert.ok(fog.cells instanceof Uint8Array);
    assert.equal(fog.cells.length, FOG_GRID_SIZE * FOG_GRID_SIZE);
    assert.equal(fog.cells.byteLength, FOG_GRID_SIZE * FOG_GRID_SIZE);
    assert.equal(typeof fog.version, 'number');
    assert.equal(typeof fog.getExploredPercent(), 'number');
    assert.equal(Number.isInteger(fog.getExploredPercent()), true);

    const custom = new FogOfWarMap(80);
    assert.equal(custom.gridSize, 80);
    assert.equal(custom.cells.length, 6400);
    assert.equal(custom.isExploredAt(0, 0), false);
  });
});
