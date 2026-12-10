import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_MAP_RASTER_PX,
  buildRoadPolylines,
  computeFullMapViewport,
  FOG_GRID_SIZE,
  FogOfWarMap,
  fullMapScreenToWorld,
  fullMapWorldToScreen,
  projectPointOnHeadingMinimap,
} from './minimapMath';
import { clampLabelPosition } from './minimapMath/fullMapLabels';
import { buildMapVectorGeometry } from './minimapMath/mapVectors';
import { drawMinimapView } from './minimapMath/minimapView';
import {
  drawPencilAnnotations,
  drawRealisticGridEdgeLabels,
  drawRealisticPaperGrid,
  drawRealisticTabletopCompass,
} from './minimapMath/navMapSheet';
import { getActiveBlueprint, setActiveWorldSeed } from './terrainMath';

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

describe('Map vectors, labels, resolution, and monochrome minimap', () => {
  it('raises raster resolution and chains road segments into continuous polylines', () => {
    assert.ok(BASE_MAP_RASTER_PX >= 960);

    const bp = setActiveWorldSeed(2026);
    const gravelSegs = bp.roadSegments.filter((s) => s.kind === 'gravel_road');
    const polylines = buildRoadPolylines(bp.roadSegments);
    const gravelPolys = polylines.filter((p) => p.kind === 'gravel_road');
    assert.ok(gravelSegs.length > 20);
    assert.ok(
      gravelPolys.length <= 4,
      `Expected continuous gravel road polylines, got ${gravelPolys.length} from ${gravelSegs.length} segments`
    );

    const vectors = buildMapVectorGeometry(bp, []);
    assert.ok(vectors.boardwalks.length > 0);
    assert.ok(vectors.wetMarkers.some((m) => m.variant === 'flooded'));
    assert.ok(vectors.wetMarkers.some((m) => m.variant === 'bog'));
  });

  it('clamps edge labels strictly within map bounds without clipping', () => {
    const bounds = { x0: 20, y0: 20, x1: 420, y1: 380 };
    const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];

    const leftEdge = clampLabelPosition(18, [120], 90, 16, bounds, placed);
    assert.ok(leftEdge);
    assert.ok(leftEdge.cx - 45 >= bounds.x0);

    const rightEdge = clampLabelPosition(422, [120], 90, 16, bounds, placed);
    assert.ok(rightEdge);
    assert.ok(rightEdge.cx + 45 <= bounds.x1);

    const topEdge = clampLabelPosition(200, [14], 80, 16, bounds, placed);
    assert.ok(topEdge);
    assert.ok(topEdge.bottomY - 16 >= bounds.y0);

    const bottomEdge = clampLabelPosition(200, [390], 80, 16, bounds, placed);
    assert.ok(bottomEdge);
    assert.ok(bottomEdge.bottomY <= bounds.y1);
  });

  it('round-trips full-map viewport world/screen coordinates across zoom and pan', () => {
    const vp = computeFullMapViewport(840, 620, 6.4, 310, -480);
    const screen = fullMapWorldToScreen(vp, 512, -245);
    const world = fullMapScreenToWorld(vp, screen.sx, screen.sy);
    assert.ok(Math.abs(world.x - 512) < 1e-6);
    assert.ok(Math.abs(world.z - -245) < 1e-6);
  });

  it('draws monochrome minimap and renders a rim arrow pointing toward the active pin', () => {
    const fills: string[] = [];
    const strokes: string[] = [];
    const translates: Array<[number, number]> = [];
    const rotates: number[] = [];

    const mockGrad = { addColorStop: () => {} };
    const mockCtx = {
      save: () => {},
      restore: () => {},
      scale: () => {},
      clearRect: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      arc: () => {},
      clip: () => {},
      drawImage: () => {},
      moveTo: () => {},
      lineTo: () => {},
      fill: () => {
        if (typeof mockCtx.fillStyle === 'string') fills.push(mockCtx.fillStyle);
      },
      stroke: () => {
        if (typeof mockCtx.strokeStyle === 'string') strokes.push(mockCtx.strokeStyle);
      },
      fillText: () => {},
      translate: (x: number, y: number) => translates.push([x, y]),
      rotate: (a: number) => rotates.push(a),
      createRadialGradient: () => mockGrad,
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    } as unknown as CanvasRenderingContext2D;

    const fakeMapSource = {} as HTMLCanvasElement;
    const activePin = { id: 'p1', x: 500, z: 0, label: 'Camp' };
    drawMinimapView(mockCtx, {
      cssSize: 148,
      dpr: 1,
      playerX: 0,
      playerZ: 0,
      playerYaw: 0,
      mode: 'both',
      activePin,
      pins: [activePin],
      getMapSource: () => fakeMapSource,
    });

    const isGrayscaleHexOrRgba = (color: string): boolean => {
      if (color.startsWith('#')) {
        const hex = color.slice(1);
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        return Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b)) <= 8;
      }
      const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!m) return true;
      const r = Number(m[1]);
      const g = Number(m[2]);
      const b = Number(m[3]);
      return Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b)) <= 8;
    };

    for (const c of [...fills, ...strokes]) {
      assert.equal(isGrayscaleHexOrRgba(c), true, `Expected monochrome minimap color, got ${c}`);
    }

    const projected = projectPointOnHeadingMinimap(500, 0, 0, 0, 0, 58, 210);
    assert.ok(projected.x > 58);
    assert.ok(
      translates.some(([tx, ty]) => Math.abs(tx - (74 + 56.5)) < 1.5 && Math.abs(ty - 74) < 1.5),
      'Expected rim arrow anchored on the right rim pointing East toward (500, 0)'
    );
    assert.ok(rotates.some((r) => Math.abs(r - Math.PI * 0.5) < 0.01));
  });

  it('drawMinimapView renders realistic handheld compass and folded map without terrain tiles or pin arrows', () => {
    let mapSourceReads = 0;
    let drawImageCalls = 0;
    const fills: string[] = [];
    const texts: string[] = [];
    const mockGrad = { addColorStop: () => {} };
    const ctx = {
      save: () => {},
      restore: () => {},
      scale: () => {},
      clearRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      arc: () => {},
      roundRect: () => {},
      clip: () => {},
      fillRect: () => {},
      translate: () => {},
      rotate: () => {},
      drawImage: () => {
        drawImageCalls++;
      },
      moveTo: () => {},
      lineTo: () => {},
      fill: function (this: { fillStyle: string }) {
        fills.push(this.fillStyle);
      },
      stroke: () => {},
      fillText: (txt: string) => {
        texts.push(txt);
      },
      createRadialGradient: () => mockGrad,
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    } as unknown as CanvasRenderingContext2D;

    const fakeMapSource = {} as HTMLCanvasElement;
    const pin = { id: 'p1', x: 500, z: 0, label: 'Camp' };
    drawMinimapView(ctx, {
      cssSize: 148,
      dpr: 1,
      playerX: 12,
      playerZ: -34,
      playerYaw: 0.4,
      mode: 'both',
      uiStyle: 'realistic',
      activePin: pin,
      pins: [pin],
      getMapSource: () => {
        mapSourceReads++;
        return fakeMapSource;
      },
    });

    assert.equal(mapSourceReads, 0);
    assert.equal(drawImageCalls, 0);
    assert.ok(fills.includes('#d94d3f'), 'expected realistic compass red North needle');
    assert.ok(texts.includes('M'), 'expected subtle paper map cue on realistic compass+map dial');

    texts.length = 0;
    fills.length = 0;
    drawMinimapView(ctx, {
      cssSize: 148,
      dpr: 1,
      playerX: 12,
      playerZ: -34,
      playerYaw: 0.4,
      mode: 'map',
      uiStyle: 'realistic',
      activePin: pin,
      pins: [pin],
      getMapSource: () => {
        mapSourceReads++;
        return fakeMapSource;
      },
    });
    assert.equal(mapSourceReads, 0);
    assert.equal(drawImageCalls, 0);
    assert.ok(texts.includes('[M]'));

    texts.length = 0;
    fills.length = 0;
    drawMinimapView(ctx, {
      cssSize: 148,
      dpr: 1,
      playerX: 12,
      playerZ: -34,
      playerYaw: 0.4,
      mode: 'both',
      uiStyle: 'realistic',
      alwaysShowCompass: false,
      activePin: pin,
      pins: [pin],
      getMapSource: () => {
        mapSourceReads++;
        return fakeMapSource;
      },
    });
    assert.equal(mapSourceReads, 0);
    assert.equal(drawImageCalls, 0);
    assert.ok(!fills.includes('#d94d3f'), 'alwaysShowCompass=false must hide HUD needle in both mode');
    assert.ok(texts.includes('[M]'));

    texts.length = 0;
    fills.length = 0;
    drawMinimapView(ctx, {
      cssSize: 148,
      dpr: 1,
      playerX: 12,
      playerZ: -34,
      playerYaw: 0.4,
      mode: 'compass',
      uiStyle: 'realistic',
      alwaysShowCompass: false,
      activePin: pin,
      pins: [pin],
      getMapSource: () => fakeMapSource,
    });
    assert.equal(fills.length, 0, 'alwaysShowCompass=false in compass-only mode leaves canvas blank for pocket button');
  });

  it('supports rotated full-map coordinate transforms and draws realistic tabletop compass and paper sheet tools', () => {
    const vp = computeFullMapViewport(800, 600, 3.2, 240, -160, (37 * Math.PI) / 180);
    const screen = fullMapWorldToScreen(vp, 512.5, -348.25);
    const roundTrip = fullMapScreenToWorld(vp, screen.sx, screen.sy);
    assert.ok(Math.abs(roundTrip.x - 512.5) < 0.01);
    assert.ok(Math.abs(roundTrip.z - -348.25) < 0.01);

    const fills: string[] = [];
    const texts: string[] = [];
    const textPositions: Array<{ txt: string; x: number; y: number }> = [];
    const mockGrad = { addColorStop: () => {} };
    const ctx = {
      save: () => {},
      restore: () => {},
      scale: () => {},
      setTransform: () => {},
      clearRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      arc: () => {},
      roundRect: () => {},
      clip: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      translate: () => {},
      rotate: () => {},
      setLineDash: () => {},
      measureText: (txt: string) => ({ width: txt.length * 6 }),
      drawImage: () => {},
      moveTo: () => {},
      lineTo: () => {},
      fill: function (this: { fillStyle: string }) {
        fills.push(this.fillStyle);
      },
      stroke: () => {},
      fillText: (txt: string, x: number, y: number) => {
        texts.push(txt);
        textPositions.push({ txt, x, y });
      },
      createRadialGradient: () => mockGrad,
      fillStyle: '#000000',
      strokeStyle: '#000000',
      lineWidth: 1,
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
    } as unknown as CanvasRenderingContext2D;

    drawRealisticTabletopCompass(ctx, 304, 2, 0.5, 8.5, 0, 45);
    assert.ok(fills.includes('#d94d3f'), 'tabletop compass draws red North magnetic needle');
    assert.ok(texts.includes('N'));

    texts.length = 0;
    textPositions.length = 0;
    drawRealisticPaperGrid({
      ctx,
      topLeftX: vp.topLeftX,
      topLeftY: vp.topLeftY,
      worldDrawSize: vp.worldDrawSize,
      pxPerMeter: vp.pxPerMeter,
      zoom: vp.zoom,
      viewBounds: { minX: -2400, maxX: 2400, minZ: -2400, maxZ: 2400 },
      unrotatedToScreen: (wx, wz) => ({
        sx: 400 + (wx - vp.panX) * vp.pxPerMeter,
        sy: 300 + (wz - vp.panZ) * vp.pxPerMeter,
      }),
    });

    const zoomedVp = computeFullMapViewport(800, 600, 4.5, 100, -100, 0);
    drawRealisticGridEdgeLabels({
      ctx,
      cssW: 800,
      cssH: 600,
      roseX: 766,
      roseY: 36,
      sbX: 700,
      sbY: 578,
      barPx: 70,
      worldToScreen: (wx, wz) => fullMapWorldToScreen(zoomedVp, wx, wz),
    });
    const letterPos = textPositions.filter((p) => ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].includes(p.txt));
    const numPos = textPositions.filter((p) => ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].includes(p.txt));
    assert.ok(letterPos.length > 0 && letterPos.every((p) => Math.abs(p.y - 21.5) < 2), 'zoomed grid letters pin strictly to top edge');
    assert.ok(numPos.length > 0 && numPos.every((p) => Math.abs(p.x - 21) < 2), 'zoomed grid numbers pin strictly to left edge');

    texts.length = 0;
    drawPencilAnnotations(
      ctx,
      [{ id: 'm1', x: 0, z: 0, label: 'M1' }],
      [{ id: 'l1', x0: 0, z0: 0, x1: 250, z1: 0 }],
      null,
      (wx, wz) => fullMapWorldToScreen(vp, wx, wz)
    );
    assert.ok(texts.includes('M1'));
    assert.ok(texts.includes('250 m'));
  });
});
