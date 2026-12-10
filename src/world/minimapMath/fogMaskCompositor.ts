import { BASE_MAP_PX, createMonochromeMapCanvas } from './baseMapCanvas';
import { FOG_GRID_SIZE, FogOfWarMap } from './fogOfWar';

export interface FogMaskedMapCompositor {
  getActiveMapCanvas(): HTMLCanvasElement;
  getActiveMonochromeMapCanvas(): HTMLCanvasElement;
  getFogMaskCanvas(): HTMLCanvasElement | null;
  dispose(): void;
}

export function createFogMaskedMapCompositor(
  baseCanvas: HTMLCanvasElement,
  unexploredCanvas: HTMLCanvasElement,
  fogOfWar?: FogOfWarMap
): FogMaskedMapCompositor {
  const monoBaseCanvas = createMonochromeMapCanvas(baseCanvas);
  const monoUnexploredCanvas = createMonochromeMapCanvas(unexploredCanvas);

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

  const monoCompositedCanvas = document.createElement('canvas');
  monoCompositedCanvas.width = BASE_MAP_PX;
  monoCompositedCanvas.height = BASE_MAP_PX;
  const monoCompCtx = monoCompositedCanvas.getContext('2d')!;

  let lastSyncedFogVersion = -1;
  let lastMonoFogVersion = -1;

  function syncFogMask(): void {
    if (!fogOfWar || fogOfWar.version === lastSyncedFogVersion) return;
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
  }

  function compositeMasked(
    fgSource: HTMLCanvasElement,
    bgSource: HTMLCanvasElement,
    outCtx: CanvasRenderingContext2D
  ): void {
    mtCtx.globalCompositeOperation = 'source-over';
    mtCtx.clearRect(0, 0, BASE_MAP_PX, BASE_MAP_PX);
    mtCtx.drawImage(fgSource, 0, 0);
    mtCtx.globalCompositeOperation = 'destination-in';
    mtCtx.imageSmoothingEnabled = true;
    mtCtx.drawImage(fogMaskCanvas, 0, 0, BASE_MAP_PX, BASE_MAP_PX);
    mtCtx.globalCompositeOperation = 'source-over';

    outCtx.clearRect(0, 0, BASE_MAP_PX, BASE_MAP_PX);
    outCtx.drawImage(bgSource, 0, 0);
    outCtx.drawImage(maskedTerrainCanvas, 0, 0);
  }

  let lastColorFogVersion = -1;

  function getActiveMapCanvas(): HTMLCanvasElement {
    if (!fogOfWar) return baseCanvas;
    if (fogOfWar.version !== lastColorFogVersion) {
      syncFogMask();
      lastColorFogVersion = fogOfWar.version;
      compositeMasked(baseCanvas, unexploredCanvas, compCtx);
    }
    return compositedCanvas;
  }

  function getActiveMonochromeMapCanvas(): HTMLCanvasElement {
    if (!fogOfWar) return monoBaseCanvas;
    if (fogOfWar.version !== lastMonoFogVersion) {
      syncFogMask();
      lastMonoFogVersion = fogOfWar.version;
      compositeMasked(monoBaseCanvas, monoUnexploredCanvas, monoCompCtx);
    }
    return monoCompositedCanvas;
  }

  function getFogMaskCanvas(): HTMLCanvasElement | null {
    if (!fogOfWar) return null;
    syncFogMask();
    return fogMaskCanvas;
  }

  return {
    getActiveMapCanvas,
    getActiveMonochromeMapCanvas,
    getFogMaskCanvas,
    dispose(): void {
      monoBaseCanvas.width = 0;
      monoBaseCanvas.height = 0;
      monoUnexploredCanvas.width = 0;
      monoUnexploredCanvas.height = 0;
      fogMaskCanvas.width = 0;
      fogMaskCanvas.height = 0;
      maskedTerrainCanvas.width = 0;
      maskedTerrainCanvas.height = 0;
      compositedCanvas.width = 0;
      compositedCanvas.height = 0;
      monoCompositedCanvas.width = 0;
      monoCompositedCanvas.height = 0;
    },
  };
}
