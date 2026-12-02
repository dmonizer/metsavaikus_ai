import { BASE_MAP_PX } from './baseMapCanvas';
import { FOG_GRID_SIZE, FogOfWarMap } from './fogOfWar';

export interface FogMaskedMapCompositor {
  getActiveMapCanvas(): HTMLCanvasElement;
  dispose(): void;
}

export function createFogMaskedMapCompositor(
  baseCanvas: HTMLCanvasElement,
  unexploredCanvas: HTMLCanvasElement,
  fogOfWar?: FogOfWarMap
): FogMaskedMapCompositor {
  const fogGrid = fogOfWar ? fogOfWar.gridSize : FOG_GRID_SIZE;
  const fogMaskCanvas = document.createElement('canvas');
  fogMaskCanvas.width = fogGrid;
  fogMaskCanvas.height = fogGrid;
  const fmCtx = fogMaskCanvas.getContext('2d')!;
  const fogMaskImg = fmCtx.createImageData(fogGrid, fogGrid);

  const maskedTerrainCanvas = document.createElement('canvas');
  maskedTerrainCanvas.width = BASE_MAP_PX;
  maskedTerrainCanvas.height = BASE_MAP_PX;
  const mtCtx = maskedTerrainCanvas.getContext('2d')!;

  const compositedCanvas = document.createElement('canvas');
  compositedCanvas.width = BASE_MAP_PX;
  compositedCanvas.height = BASE_MAP_PX;
  const compCtx = compositedCanvas.getContext('2d')!;

  let lastSyncedFogVersion = -1;

  function getActiveMapCanvas(): HTMLCanvasElement {
    if (!fogOfWar) return baseCanvas;
    if (fogOfWar.version !== lastSyncedFogVersion) {
      lastSyncedFogVersion = fogOfWar.version;
      const cells = fogOfWar.cells;
      const d = fogMaskImg.data;
      for (let i = 0; i < cells.length; i++) {
        const o = i * 4;
        d[o] = 255;
        d[o + 1] = 255;
        d[o + 2] = 255;
        d[o + 3] = cells[i];
      }
      fmCtx.putImageData(fogMaskImg, 0, 0);

      mtCtx.globalCompositeOperation = 'source-over';
      mtCtx.clearRect(0, 0, BASE_MAP_PX, BASE_MAP_PX);
      mtCtx.drawImage(baseCanvas, 0, 0);
      mtCtx.globalCompositeOperation = 'destination-in';
      mtCtx.imageSmoothingEnabled = true;
      mtCtx.drawImage(fogMaskCanvas, 0, 0, BASE_MAP_PX, BASE_MAP_PX);
      mtCtx.globalCompositeOperation = 'source-over';

      compCtx.clearRect(0, 0, BASE_MAP_PX, BASE_MAP_PX);
      compCtx.drawImage(unexploredCanvas, 0, 0);
      compCtx.drawImage(maskedTerrainCanvas, 0, 0);
    }
    return compositedCanvas;
  }

  return {
    getActiveMapCanvas,
    dispose(): void {
      fogMaskCanvas.width = 0;
      fogMaskCanvas.height = 0;
      maskedTerrainCanvas.width = 0;
      maskedTerrainCanvas.height = 0;
      compositedCanvas.width = 0;
      compositedCanvas.height = 0;
    },
  };
}
