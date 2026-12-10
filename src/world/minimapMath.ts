import { getActiveBlueprint } from './terrainMath';
import { WorldBlueprint } from './worldBlueprint';
import { createBaseMapCanvas, createUnexploredMapCanvas } from './minimapMath/baseMapCanvas';
import { createFogMaskedMapCompositor } from './minimapMath/fogMaskCompositor';
import { drawFullMapView } from './minimapMath/fullMapView';
import type { FogOfWarMap } from './minimapMath/fogOfWar';
import { buildMapVectorGeometry } from './minimapMath/mapVectors';
import { drawMinimapView } from './minimapMath/minimapView';
import { createBaseMapRasterCanvas } from './minimapMath/terrainPixels';
import type {
  FullMapDrawOptions,
  MapPin,
  MinimapBoardwalkRect,
  MinimapMode,
  MinimapRenderer,
  NavigationUiStyle,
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
export {
  FULL_MAP_MAX_ZOOM,
  computeFullMapViewport,
  fullMapScreenToWorld,
  fullMapWorldToScreen,
  type FullMapViewportTransform,
} from './minimapMath/fullMapView';
export { buildRoadPolylines } from './minimapMath/mapVectors';
export { DEFAULT_ALWAYS_SHOW_COMPASS, DEFAULT_NAVIGATION_UI_STYLE } from './minimapMath/types';
export type {
  CompassDialParams,
  FullMapCampfireMarker,
  FullMapCourseOverlay,
  FullMapDrawOptions,
  MapPencilState,
  MapPin,
  MinimapBoardwalkRect,
  MinimapMode,
  MinimapRenderer,
  NavigationUiStyle,
  PencilLine,
  PencilMark,
} from './minimapMath/types';
export { drawRealisticTabletopCompass } from './minimapMath/navMapSheet';
export { BASE_MAP_RASTER_PX, buildMinimapTerrainPixels } from './minimapMath/terrainPixels';

export function createMinimapRenderer(
  bp: WorldBlueprint = getActiveBlueprint(),
  boardwalkZones: MinimapBoardwalkRect[] = [],
  fogOfWar?: FogOfWarMap
): MinimapRenderer {
  const vectors = buildMapVectorGeometry(bp, boardwalkZones);
  const rasterCanvas = createBaseMapRasterCanvas(bp);
  const baseCanvas = createBaseMapCanvas(bp, rasterCanvas, vectors);
  const unexploredMap = createUnexploredMapCanvas();
  const fogComposite = createFogMaskedMapCompositor(baseCanvas, unexploredMap.canvas, fogOfWar);
  const vectorLayerCanvas = document.createElement('canvas');
  const cssSize = 148;
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

  return {
    draw(
      targetCanvas: HTMLCanvasElement,
      playerX: number,
      playerZ: number,
      playerYaw: number,
      mode: MinimapMode = 'both',
      activePin: MapPin | null = null,
      pins?: readonly MapPin[],
      uiStyle: NavigationUiStyle = 'arcade',
      alwaysShowCompass = true,
      compassDial?: import('./minimapMath/types').CompassDialParams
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
        uiStyle,
        alwaysShowCompass,
        bezelBearingDeg: compassDial?.bezelBearingDeg,
        needleYawRad: compassDial?.needleYawRad,
        sightingActive: compassDial?.sightingActive,
        activePin,
        pins,
        getMapSource: () => fogComposite.getActiveMonochromeMapCanvas(),
      });
    },

    drawFullMap(targetCanvas: HTMLCanvasElement, opts: FullMapDrawOptions): void {
      drawFullMapView({
        targetCanvas,
        vectorLayerCanvas,
        options: opts,
        bp,
        vectors,
        rasterCanvas,
        unexploredCanvas: unexploredMap.canvas,
        fogOfWar,
        getFogMaskCanvas: () => fogComposite.getFogMaskCanvas(),
      });
    },

    dispose(): void {
      vectorLayerCanvas.width = 0;
      vectorLayerCanvas.height = 0;
      rasterCanvas.width = 0;
      rasterCanvas.height = 0;
      baseCanvas.width = 0;
      baseCanvas.height = 0;
      unexploredMap.dispose();
      fogComposite.dispose();
    },
  };
}
