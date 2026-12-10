import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInventoryFromPacking } from '../game/itemCatalog';
import { createInitialSurvivalState } from '../game/survivalEngine';
import {
  DEFAULT_ALWAYS_SHOW_COMPASS,
  DEFAULT_NAVIGATION_UI_STYLE,
  FogOfWarMap,
  type MinimapRenderer,
  type NavigationUiStyle,
} from '../world/minimapMath';
import { HudBridge } from './runtime/hudBridge';
import type { WorldHudRefs } from './worldRuntimeContracts';

function createNullHudRefs(): WorldHudRefs {
  return {
    fpsEl: { current: null },
    biomeEl: { current: null },
    timeWeatherEl: { current: null },
    flashEl: { current: null },
    minimapHoldEl: { current: null },
    minimapCanvasEl: { current: {} as HTMLCanvasElement },
    compassHeadingEl: { current: { textContent: '' } as HTMLDivElement },
    healthFillEl: { current: null },
    energyFillEl: { current: null },
    hydrationFillEl: { current: null },
    fullnessFillEl: { current: null },
    tirednessFillEl: { current: null },
    bodyTempEl: { current: null },
    conditionsEl: { current: null },
    frostVignetteEl: { current: null },
    nauseaVignetteEl: { current: null },
    drowsyVignetteEl: { current: null },
  };
}

describe('navigationUiStyle HudBridge switching', () => {
  it('defaults to arcade GPS mode and switches live to realistic mode suppressing GPS redraw triggers', () => {
    const bridge = new HudBridge(createNullHudRefs());
    assert.equal(DEFAULT_NAVIGATION_UI_STYLE, 'arcade');
    assert.equal(bridge.getNavigationUiStyle(), 'arcade');

    const drawCalls: Array<{ uiStyle?: NavigationUiStyle; alwaysShow?: boolean }> = [];
    const mockMinimap: MinimapRenderer = {
      draw: (_canvas, _px, _pz, _yaw, _mode, _activePin, _pins, uiStyle, alwaysShow) => {
        drawCalls.push({ uiStyle, alwaysShow });
      },
      drawFullMap: () => {},
      dispose: () => {},
    };

    const inv = createInventoryFromPacking({ compass: 1, paper_map: 1 });
    const fog = new FogOfWarMap();
    const survival = createInitialSurvivalState();

    const snapArcade = bridge.buildSurvivalSnapshot({
      survival,
      inventory: inv,
      fogOfWar: fog,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
      hourOfDay: 10,
      weather: 'clear',
      windStrength: 0.5,
      shelterLabel: null,
      nearLitCampfireFactor: 0,
      seatedInTent: false,
      isSwimming: false,
      waterDepthM: 0,
      sleepProgress: null,
      collapseProgress: 0,
    });
    assert.equal(snapArcade.navigationUiStyle, 'arcade');
    assert.equal(DEFAULT_ALWAYS_SHOW_COMPASS, true);
    assert.equal(snapArcade.alwaysShowCompass, true);

    bridge.drawMinimapImmediate(mockMinimap, inv, fog, 0, 0, 0, true);
    assert.deepEqual(drawCalls, [{ uiStyle: 'arcade', alwaysShow: true }]);

    bridge.setNavigationUiStyle('realistic');
    const snapRealistic = bridge.buildSurvivalSnapshot({
      survival,
      inventory: inv,
      fogOfWar: fog,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
      hourOfDay: 10,
      weather: 'clear',
      windStrength: 0.5,
      shelterLabel: null,
      nearLitCampfireFactor: 0,
      seatedInTent: false,
      isSwimming: false,
      waterDepthM: 0,
      sleepProgress: null,
      collapseProgress: 0,
    });
    assert.equal(snapRealistic.navigationUiStyle, 'realistic');

    const switchedRedraw = bridge.maybeRedrawMinimap(mockMinimap, inv, fog, 0, 0, 0, 0.01);
    assert.equal(switchedRedraw.redrew, true);
    assert.deepEqual(drawCalls[1], { uiStyle: 'realistic', alwaysShow: true });

    fog.revealAt(100, 100);
    const gpsMoveRedraw = bridge.maybeRedrawMinimap(mockMinimap, inv, fog, 40, 40, 0, 0.2);
    assert.equal(gpsMoveRedraw.redrew, false, 'realistic dial must not redraw purely for GPS movement or fog');

    const yawRedraw = bridge.maybeRedrawMinimap(mockMinimap, inv, fog, 40, 40, 0.5, 0.2);
    assert.equal(yawRedraw.redrew, true, 'realistic compass dial must still track yaw heading when alwaysShowCompass is true');
    assert.equal(drawCalls[drawCalls.length - 1].uiStyle, 'realistic');

    bridge.setAlwaysShowCompass(false);
    const hiddenSwitch = bridge.maybeRedrawMinimap(mockMinimap, inv, fog, 40, 40, 0.5, 0.01);
    assert.equal(hiddenSwitch.redrew, true);
    assert.deepEqual(drawCalls[drawCalls.length - 1], { uiStyle: 'realistic', alwaysShow: false });

    const yawWhileHidden = bridge.maybeRedrawMinimap(mockMinimap, inv, fog, 40, 40, 1.3, 0.2);
    assert.equal(yawWhileHidden.redrew, false, 'HUD dial must not update on yaw when always-visible compass is off');
  });

  it('tracks bezel rotation, Estonian declination needle motion, sighting state, and numeric readout visibility', () => {
    const refs = createNullHudRefs();
    const bridge = new HudBridge(refs);
    const dialCaptures: Array<{
      bezelBearingDeg?: number;
      needleYawRad?: number;
      sightingActive?: boolean;
    } | undefined> = [];
    const mockMinimap: MinimapRenderer = {
      draw: (_c, _x, _z, _yaw, _m, _ap, _pins, _style, _always, compassDial) => {
        dialCaptures.push(compassDial);
      },
      drawFullMap: () => {},
      dispose: () => {},
    };

    const inv = createInventoryFromPacking({ compass: 1, paper_map: 1 });
    const fog = new FogOfWarMap();
    const survival = createInitialSurvivalState();

    bridge.setNavigationUiStyle('realistic');
    bridge.setCompassBezelBearing(90);
    bridge.adjustCompassBezelBearing(-5);
    bridge.setCompassDeclinationEnabled(true);
    assert.equal(bridge.getActiveCompassDeclinationDeg(), 8.5);
    assert.equal(bridge.setCompassSightingActive(true), true);

    for (let i = 0; i < 90; i++) {
      bridge.stepCompassInstrument(1 / 60, i / 60, 0, true, false);
    }

    bridge.drawMinimapImmediate(mockMinimap, inv, fog, 0, 0, 0, true);
    const snap = bridge.buildSurvivalSnapshot({
      survival,
      inventory: inv,
      fogOfWar: fog,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
      hourOfDay: 12,
      weather: 'clear',
      windStrength: 0.4,
      shelterLabel: null,
      nearLitCampfireFactor: 0,
      seatedInTent: false,
      isSwimming: false,
      waterDepthM: 0,
      sleepProgress: null,
      collapseProgress: 0,
    });

    assert.equal(snap.compassBezelDeg, 85);
    assert.equal(snap.compassDeclinationEnabled, true);
    assert.equal(snap.compassSightingActive, true);
    assert.ok(Math.abs(snap.compassNeedleYawRad - (-8.5 * Math.PI) / 180) < 0.01);
    assert.equal(dialCaptures[0]?.bezelBearingDeg, 85);
    assert.equal(dialCaptures[0]?.sightingActive, true);

    refs.compassHeadingEl.current!.textContent = 'LOCKED';
    bridge.setCompassShowNumericBearing(false);
    bridge.drawMinimapImmediate(mockMinimap, inv, fog, 0, 0, 0.4, true);
    assert.equal(refs.compassHeadingEl.current!.textContent, 'LOCKED');
  });
});
