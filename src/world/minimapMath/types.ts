export interface MinimapBoardwalkRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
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
  mode: 'none' | 'compass' | 'map' | 'both';
  zoom: number;
  panX: number;
  panZ: number;
  campfires?: FullMapCampfireMarker[];
  tents?: Array<{ x: number; z: number }>;
  bogLabel?: string;
}
