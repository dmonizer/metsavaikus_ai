import type {
  LegDebriefSummary,
  NavigationDifficulty,
  OrienteeringLeg,
} from '../../game/navigationCourse';

export type MinimapMode = 'none' | 'compass' | 'map' | 'both';
export type NavigationUiStyle = 'arcade' | 'realistic';

export interface FullMapCourseOverlay {
  difficulty: NavigationDifficulty;
  activeLegIndex: number;
  legs: readonly OrienteeringLeg[];
  debrief: LegDebriefSummary | null;
}

export const DEFAULT_NAVIGATION_UI_STYLE: NavigationUiStyle = 'arcade';
export const DEFAULT_ALWAYS_SHOW_COMPASS = true;

export interface PencilMark {
  id: string;
  x: number;
  z: number;
  label: string;
}

export interface PencilLine {
  id: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface MapPencilState {
  marks: PencilMark[];
  lines: PencilLine[];
}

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
  rotationRad?: number;
  declinationDeg?: number;
  campfires?: FullMapCampfireMarker[];
  tents?: Array<{ x: number; z: number }>;
  pins?: readonly MapPin[];
  activePinId?: string | null;
  pencilMarks?: readonly PencilMark[];
  pencilLines?: readonly PencilLine[];
  pencilDraftLine?: { x0: number; z0: number; x1: number; z1: number } | null;
  courseOverlay?: FullMapCourseOverlay | null;
  bogLabel?: string;
}

export interface CompassDialParams {
  bezelBearingDeg?: number;
  needleYawRad?: number;
  sightingActive?: boolean;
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
    uiStyle?: NavigationUiStyle,
    alwaysShowCompass?: boolean,
    compassDial?: CompassDialParams
  ) => void;
  drawFullMap: (targetCanvas: HTMLCanvasElement, opts: FullMapDrawOptions) => void;
  dispose: () => void;
}
