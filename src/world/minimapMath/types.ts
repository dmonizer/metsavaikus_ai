export type MinimapMode = 'none' | 'compass' | 'map' | 'both';

export interface MinimapBoardwalkRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MapPin {
  id: string;
  x: number;
  z: number;
  label: string;
}

export interface FullMapCampfireMarker {
  x: number;
  z: number;
  lit: boolean;
}

export interface FullMapDrawOptions {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  mode: MinimapMode;
  zoom: number;
  panX: number;
  panZ: number;
  campfires?: FullMapCampfireMarker[];
  tents?: Array<{ x: number; z: number }>;
  pins?: readonly MapPin[];
  activePinId?: string | null;
  bogLabel?: string;
}

export interface MinimapRenderer {
  draw: (
    targetCanvas: HTMLCanvasElement,
    playerX: number,
    playerZ: number,
    playerYaw: number,
    mode?: MinimapMode,
    activePin?: MapPin | null,
    pins?: readonly MapPin[]
  ) => void;
  drawFullMap: (targetCanvas: HTMLCanvasElement, opts: FullMapDrawOptions) => void;
  dispose: () => void;
}
