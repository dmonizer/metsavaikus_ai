export type MinimapMode = 'none' | 'compass' | 'map' | 'both';
export type NavigationUiStyle = 'arcade' | 'realistic';

export const DEFAULT_NAVIGATION_UI_STYLE: NavigationUiStyle = 'arcade';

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
  uiStyle?: NavigationUiStyle;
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
    pins?: readonly MapPin[],
    uiStyle?: NavigationUiStyle
  ) => void;
  drawFullMap: (targetCanvas: HTMLCanvasElement, opts: FullMapDrawOptions) => void;
  dispose: () => void;
}
