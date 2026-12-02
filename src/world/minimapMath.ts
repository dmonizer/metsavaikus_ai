import { getActiveBlueprint } from './terrainMath';
import { WorldBlueprint } from './worldBlueprint';
import { createBaseMapCanvas, createUnexploredMapCanvas } from './minimapMath/baseMapCanvas';
import { createFogMaskedMapCompositor } from './minimapMath/fogMaskCompositor';
import { drawFullMapView } from './minimapMath/fullMapView';
import type { FogOfWarMap } from './minimapMath/fogOfWar';
import { drawMinimapView } from './minimapMath/minimapView';
import { createBaseMapRasterCanvas } from './minimapMath/terrainPixels';
import type {
  FullMapDrawOptions,
  MinimapBoardwalkRect,
  MinimapMode,
  MinimapRenderer,
} from './minimapMath/types';

export {
  DEFAULT_FOG_FEATHER_M,
  DEFAULT_FOG_REVEAL_RADIUS_M,
  FOG_GRID_SIZE,
  FogOfWarMap,
} from './minimapMath/fogOfWar';
export {
  computeCompassHeadingDeg,
  formatCardinalDirection,
  formatCompassLabel,
  projectPointOnHeadingMinimap,
  worldToBaseMapPixel,
} from './minimapMath/headingMath';
export type {
  FullMapCampfireMarker,
  FullMapDrawOptions,
  MinimapBoardwalkRect,
  MinimapMode,
  MinimapRenderer,
} from './minimapMath/types';
export { BASE_MAP_RASTER_PX, buildMinimapTerrainPixels } from './minimapMath/terrainPixels';

export function createMinimapRenderer(
  bp: WorldBlueprint = getActiveBlueprint(),
  boardwalkZones: MinimapBoardwalkRect[] = [],
  fogOfWar?: FogOfWarMap
): MinimapRenderer {
  const rasterCanvas = createBaseMapRasterCanvas(bp);
  const baseCanvas = createBaseMapCanvas(bp, rasterCanvas, boardwalkZones);
  const unexploredMap = createUnexploredMapCanvas();
  const fogComposite = createFogMaskedMapCompositor(baseCanvas, unexploredMap.canvas, fogOfWar);
  const cssSize = 148;
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

  return {
    draw(
      targetCanvas: HTMLCanvasElement,
      playerX: number,
      playerZ: number,
      playerYaw: number,
      mode: MinimapMode = 'both'
    ): void {
      const targetPx = Math.round(cssSize * dpr);
      if (targetCanvas.width !== targetPx || targetCanvas.height !== targetPx) {
        targetCanvas.width = targetPx;
        targetCanvas.height = targetPx;
      }

      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      drawMinimapView(ctx, {
        cssSize,
        dpr,
        playerX,
        playerZ,
        playerYaw,
        mode,
        getMapSource: () => fogComposite.getActiveMapCanvas(),
      });
    },

    drawFullMap(targetCanvas: HTMLCanvasElement, opts: FullMapDrawOptions): void {
      drawFullMapView({
        targetCanvas,
        options: opts,
        bp,
        fogOfWar,
        getMapSource: () => fogComposite.getActiveMapCanvas(),
      });
    },

    dispose(): void {
      rasterCanvas.width = 0;
      rasterCanvas.height = 0;
      baseCanvas.width = 0;
      baseCanvas.height = 0;
      unexploredMap.dispose();
      fogComposite.dispose();
    },
  };
}
