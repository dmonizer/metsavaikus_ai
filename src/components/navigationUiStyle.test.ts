import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createInventoryFromPacking } from '../game/itemCatalog';
import { createInitialSurvivalState } from '../game/survivalEngine';
import {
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

    const drawStyles: Array<NavigationUiStyle | undefined> = [];
    const mockMinimap: MinimapRenderer = {
      draw: (_canvas, _px, _pz, _yaw, _mode, _activePin, _pins, uiStyle) => {
        drawStyles.push(uiStyle);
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

    bridge.drawMinimapImmediate(mockMinimap, inv, fog, 0, 0, 0, true);
    assert.deepEqual(drawStyles, ['arcade']);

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
    assert.deepEqual(drawStyles, ['arcade', 'realistic']);

    fog.revealAt(100, 100);
    const gpsMoveRedraw = bridge.maybeRedrawMinimap(mockMinimap, inv, fog, 40, 40, 0, 0.2);
    assert.equal(gpsMoveRedraw.redrew, false, 'realistic dial must not redraw purely for GPS movement or fog');

    const yawRedraw = bridge.maybeRedrawMinimap(mockMinimap, inv, fog, 40, 40, 0.5, 0.2);
    assert.equal(yawRedraw.redrew, true, 'realistic compass dial must still track yaw heading');
    assert.equal(drawStyles[drawStyles.length - 1], 'realistic');
  });
});
