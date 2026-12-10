import { clamp } from '../world/terrainMath';

export interface NavigationCourseConfig {
  presetId: string;
  pointCount: number;
  maxLegDistanceM: number;
  minLegDistanceM: number;
  includeDecoys: boolean;
  includeResectionFinish: boolean;
}

export interface NavigationCoursePresetDefinition extends NavigationCourseConfig {
  labelKey: 'navSetup.presetSprint' | 'navSetup.presetWoodland' | 'navSetup.presetExpedition';
  descKey: 'navSetup.presetSprintDesc' | 'navSetup.presetWoodlandDesc' | 'navSetup.presetExpeditionDesc';
}

export const COURSE_POINT_COUNT_BOUNDS = { min: 2, max: 16 } as const;
export const COURSE_MAX_DISTANCE_BOUNDS = { min: 25, max: 1500, step: 25 } as const;

export const NAVIGATION_COURSE_PRESETS: readonly NavigationCoursePresetDefinition[] = [
  {
    presetId: 'sprint_50',
    pointCount: 4,
    maxLegDistanceM: 50,
    minLegDistanceM: 25,
    includeDecoys: false,
    includeResectionFinish: false,
    labelKey: 'navSetup.presetSprint',
    descKey: 'navSetup.presetSprintDesc',
  },
  {
    presetId: 'woodland_300',
    pointCount: 6,
    maxLegDistanceM: 300,
    minLegDistanceM: 120,
    includeDecoys: true,
    includeResectionFinish: true,
    labelKey: 'navSetup.presetWoodland',
    descKey: 'navSetup.presetWoodlandDesc',
  },
  {
    presetId: 'expedition_1000',
    pointCount: 10,
    maxLegDistanceM: 1000,
    minLegDistanceM: 340,
    includeDecoys: true,
    includeResectionFinish: true,
    labelKey: 'navSetup.presetExpedition',
    descKey: 'navSetup.presetExpeditionDesc',
  },
] as const;

export const DEFAULT_NAVIGATION_COURSE_CONFIG: NavigationCourseConfig = NAVIGATION_COURSE_PRESETS[1];

export function getCoursePresetById(presetId: string): NavigationCoursePresetDefinition | undefined {
  return NAVIGATION_COURSE_PRESETS.find((p) => p.presetId === presetId);
}

export function normalizeCourseConfig(
  input?: Partial<NavigationCourseConfig> | null
): NavigationCourseConfig {
  const base =
    (input?.presetId ? getCoursePresetById(input.presetId) : undefined) ??
    DEFAULT_NAVIGATION_COURSE_CONFIG;
  const pointCount = Math.round(
    clamp(
      input?.pointCount ?? base.pointCount,
      COURSE_POINT_COUNT_BOUNDS.min,
      COURSE_POINT_COUNT_BOUNDS.max
    )
  );
  const maxLegDistanceM = Math.round(
    clamp(
      input?.maxLegDistanceM ?? base.maxLegDistanceM,
      COURSE_MAX_DISTANCE_BOUNDS.min,
      COURSE_MAX_DISTANCE_BOUNDS.max
    )
  );
  const defaultMin = Math.max(15, Math.round(maxLegDistanceM * 0.42));
  const minLegDistanceM = Math.round(
    clamp(input?.minLegDistanceM ?? defaultMin, 15, maxLegDistanceM)
  );
  const includeDecoys = input?.includeDecoys ?? maxLegDistanceM >= 120;
  const includeResectionFinish =
    input?.includeResectionFinish ?? (pointCount >= 5 && maxLegDistanceM >= 250);

  return {
    presetId: input?.presetId ?? base.presetId,
    pointCount,
    maxLegDistanceM,
    minLegDistanceM,
    includeDecoys,
    includeResectionFinish,
  };
}
