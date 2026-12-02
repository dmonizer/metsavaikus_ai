import { validateAssets, validateBuses } from './configSchema/sections/audioGraph';
import {
  validateAcoustics,
  validateBiomes,
  validateMaterials,
} from './configSchema/sections/profiles';
import { validateDisturbances, validateMusic, validateReactions } from './configSchema/sections/rules';
import { validateSounds } from './configSchema/sections/sounds';
import { resolveInheritanceList } from './configSchema/inheritance';
import { isPlainObject } from './configSchema/values';
import type {
  AcousticProfile,
  BiomeProfile,
  BusDefinition,
  DisturbanceProfile,
  MaterialProfile,
  SoundDefinition,
  SoundscapeConfig,
  ValidationIssue,
} from './types';

export { resolveInheritanceList };

export interface NormalizedSoundscapeConfig {
  raw: SoundscapeConfig;
  resolved: SoundscapeConfig;
  busMap: Map<string, BusDefinition>;
  assetMap: Map<string, SoundscapeConfig['assets'][number]>;
  soundMap: Map<string, SoundDefinition>;
  materialMap: Map<string, MaterialProfile>;
  acousticMap: Map<string, AcousticProfile>;
  biomeMap: Map<string, BiomeProfile>;
  issues: ValidationIssue[];
}

export function normalizeAndValidateConfig(config: SoundscapeConfig): NormalizedSoundscapeConfig {
  const issues: ValidationIssue[] = [];

  const busMap = validateBuses(config.buses, issues);
  const assetMap = validateAssets(config.assets, issues);

  const resolvedMaterials = resolveInheritanceList<MaterialProfile>(config.materials, 'materials', issues);
  const resolvedAcoustics = resolveInheritanceList<AcousticProfile>(config.acoustics, 'acoustics', issues);
  const resolvedBiomes = resolveInheritanceList<BiomeProfile>(config.biomes, 'biomes', issues);
  const resolvedSounds = resolveInheritanceList<SoundDefinition>(config.sounds, 'sounds', issues);

  const soundMap = new Map<string, SoundDefinition>();
  for (const s of resolvedSounds) soundMap.set(s.id, s);

  const materialMap = new Map<string, MaterialProfile>();
  for (const m of resolvedMaterials) materialMap.set(m.id, m);

  const acousticMap = new Map<string, AcousticProfile>();
  for (const a of resolvedAcoustics) acousticMap.set(a.id, a);

  const biomeMap = new Map<string, BiomeProfile>();
  for (const b of resolvedBiomes) biomeMap.set(b.id, b);

  validateSounds(resolvedSounds, busMap, assetMap, issues);
  validateMaterials(resolvedMaterials, soundMap, issues);
  validateAcoustics(resolvedAcoustics, soundMap, issues);
  validateBiomes(resolvedBiomes, soundMap, issues);
  const disturbanceIds = validateDisturbances(config.disturbances, busMap, soundMap, issues);
  validateReactions(config.reactions, soundMap, disturbanceIds, issues);
  validateMusic(config.music, busMap, assetMap, issues);

  const resolved: SoundscapeConfig = {
    version: config.version,
    engine: structuredClone(config.engine),
    buses: structuredClone(config.buses),
    assets: structuredClone(config.assets),
    materials: resolvedMaterials,
    acoustics: resolvedAcoustics,
    biomes: resolvedBiomes,
    sounds: resolvedSounds,
    reactions: structuredClone(config.reactions),
    disturbances: structuredClone(config.disturbances),
    music: structuredClone(config.music),
  };

  return {
    raw: config,
    resolved,
    busMap,
    assetMap,
    soundMap,
    materialMap,
    acousticMap,
    biomeMap,
    issues,
  };
}

export function hasValidationErrors(issues: readonly ValidationIssue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}

export function parseAndValidateConfigJson(
  jsonText: string
): { ok: true; normalized: NormalizedSoundscapeConfig } | { ok: false; issues: ValidationIssue[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      issues: [
        {
          file: 'hot_reload.json',
          definition: 'root',
          property: 'syntax',
          message: err instanceof Error ? err.message : 'Invalid JSON syntax',
          severity: 'error',
        },
      ],
    };
  }
  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      issues: [
        {
          file: 'hot_reload.json',
          definition: 'root',
          property: 'type',
          message: 'Root JSON must be a SoundscapeConfig object',
          severity: 'error',
        },
      ],
    };
  }
  const requiredArrays = ['buses', 'assets', 'materials', 'acoustics', 'biomes', 'sounds', 'reactions', 'disturbances', 'music'];
  for (const key of requiredArrays) {
    if (!Array.isArray(parsed[key])) {
      return {
        ok: false,
        issues: [
          {
            file: 'hot_reload.json',
            definition: 'root',
            property: key,
            message: `Missing or non-array required config section "${key}"`,
            severity: 'error',
          },
        ],
      };
    }
  }
  if (!isPlainObject(parsed.engine)) {
    return {
      ok: false,
      issues: [
        {
          file: 'hot_reload.json',
          definition: 'root',
          property: 'engine',
          message: 'Missing required "engine" config section',
          severity: 'error',
        },
      ],
    };
  }
  const normalized = normalizeAndValidateConfig(parsed as unknown as SoundscapeConfig);
  if (hasValidationErrors(normalized.issues)) {
    return { ok: false, issues: normalized.issues };
  }
  return { ok: true, normalized };
}
