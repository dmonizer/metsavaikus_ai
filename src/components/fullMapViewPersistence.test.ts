import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearSavedFullMapViews,
  FULL_MAP_MIN_ZOOM,
  getSavedFullMapView,
  saveFullMapView,
} from './fullMap/useFullMapInteraction';

test('full map view store preserves zoom and clamped pan per seed across openings', () => {
  clearSavedFullMapViews();
  assert.deepEqual(getSavedFullMapView(2026), { zoom: FULL_MAP_MIN_ZOOM, x: 0, z: 0 });

  saveFullMapView(2026, { zoom: 4.5, x: 320, z: -410 });
  assert.deepEqual(getSavedFullMapView(2026), { zoom: 4.5, x: 320, z: -410 });
  assert.deepEqual(getSavedFullMapView(9999), { zoom: FULL_MAP_MIN_ZOOM, x: 0, z: 0 });

  saveFullMapView(2026, { zoom: 99, x: 99999, z: -99999 });
  const clamped = getSavedFullMapView(2026);
  assert.ok(clamped.zoom <= 14.4);
  assert.ok(Math.abs(clamped.x) < 2400);
  assert.ok(Math.abs(clamped.z) < 2400);
});
