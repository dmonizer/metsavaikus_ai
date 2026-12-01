import type {
  AcousticProfile,
  AssetDefinition,
  BiomeProfile,
  BusDefinition,
  DisturbanceProfile,
  EventReactionDefinition,
  MaterialProfile,
  MusicProfile,
  SoundDefinition,
  SoundscapeConfig,
} from '../soundscape/types';

export type SoundscapeConfigFileName =
  | 'assets.ts'
  | 'buses.ts'
  | 'biomes.ts'
  | 'materials.ts'
  | 'acoustics.ts'
  | 'disturbances.ts'
  | 'music.ts'
  | 'sounds.ts'
  | 'index.ts';

const IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function quoteString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r')}'`;
}

function formatKey(key: string): string {
  return IDENTIFIER_RE.test(key) ? key : quoteString(key);
}

function isSimplePrimitive(value: unknown): boolean {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

function formatInline(value: unknown): string | null {
  if (value === null) return 'null';
  if (typeof value === 'string') return quoteString(value);
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (value.length <= 6 && value.every(isSimplePrimitive)) {
      const parts = value.map((item) => formatInline(item)!);
      const joined = `[${parts.join(', ')}]`;
      if (joined.length <= 92) return joined;
    }
    return null;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}';
    if (entries.length <= 5 && entries.every(([, v]) => formatInline(v) !== null)) {
      const parts = entries.map(([k, v]) => `${formatKey(k)}: ${formatInline(v)!}`);
      const joined = `{ ${parts.join(', ')} }`;
      if (joined.length <= 96) return joined;
    }
    return null;
  }
  return null;
}

export function formatTsValue(value: unknown, indentLevel = 0): string {
  const inline = formatInline(value);
  if (inline !== null) return inline;

  const indent = '  '.repeat(indentLevel);
  const childIndent = '  '.repeat(indentLevel + 1);

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const lines = value.map((item) => `${childIndent}${formatTsValue(item, indentLevel + 1)},`);
    return `[\n${lines.join('\n')}\n${indent}]`;
  }

  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).filter(([, v]) => v !== undefined);
    if (entries.length === 0) return '{}';
    const lines = entries.map(
      ([k, v]) => `${childIndent}${formatKey(k)}: ${formatTsValue(v, indentLevel + 1)},`
    );
    return `{\n${lines.join('\n')}\n${indent}}`;
  }

  return 'undefined';
}

function serializeTopLevelArray<T>(
  typeName: string,
  constName: string,
  items: readonly T[],
  compactItem = false
): string {
  const lines: string[] = [
    `import type { ${typeName} } from '../../soundscape/types';`,
    '',
    `export const ${constName}: ${typeName}[] = [`,
  ];

  for (const item of items) {
    if (compactItem) {
      const inline = formatInline(item);
      if (inline !== null) {
        lines.push(`  ${inline},`);
        continue;
      }
    }
    lines.push(`  ${formatTsValue(item, 1)},`);
  }

  lines.push('];', '');
  return lines.join('\n');
}

export function serializeAssetsFile(assets: readonly AssetDefinition[]): string {
  return serializeTopLevelArray('AssetDefinition', 'SOUNDSCAPE_ASSETS', assets, false);
}

export function serializeBusesFile(buses: readonly BusDefinition[]): string {
  return serializeTopLevelArray('BusDefinition', 'SOUNDSCAPE_BUSES', buses, true);
}

export function serializeBiomesFile(biomes: readonly BiomeProfile[]): string {
  return serializeTopLevelArray('BiomeProfile', 'SOUNDSCAPE_BIOMES', biomes, false);
}

export function serializeMaterialsFile(materials: readonly MaterialProfile[]): string {
  return serializeTopLevelArray('MaterialProfile', 'SOUNDSCAPE_MATERIALS', materials, false);
}

export function serializeAcousticsFile(acoustics: readonly AcousticProfile[]): string {
  return serializeTopLevelArray('AcousticProfile', 'SOUNDSCAPE_ACOUSTICS', acoustics, false);
}

export function serializeDisturbancesFile(disturbances: readonly DisturbanceProfile[]): string {
  return serializeTopLevelArray('DisturbanceProfile', 'SOUNDSCAPE_DISTURBANCES', disturbances, false);
}

export function serializeMusicFile(music: readonly MusicProfile[]): string {
  return serializeTopLevelArray('MusicProfile', 'SOUNDSCAPE_MUSIC', music, false);
}

export function serializeSoundsFile(sounds: readonly SoundDefinition[]): string {
  return serializeTopLevelArray('SoundDefinition', 'SOUNDSCAPE_SOUNDS', sounds, false);
}

export function serializeIndexFile(
  version: number,
  engine: SoundscapeConfig['engine'],
  reactions: readonly EventReactionDefinition[]
): string {
  const reactionsBody = reactions.map((rx) => `  ${formatTsValue(rx, 1)},`).join('\n');
  const reactionsDecl =
    reactions.length === 0
      ? 'export const SOUNDSCAPE_REACTIONS: EventReactionDefinition[] = [];'
      : `export const SOUNDSCAPE_REACTIONS: EventReactionDefinition[] = [\n${reactionsBody}\n];`;

  return [
    `import type { EventReactionDefinition, SoundscapeConfig } from '../../soundscape/types';`,
    `import { SOUNDSCAPE_ACOUSTICS } from './acoustics';`,
    `import { SOUNDSCAPE_ASSETS } from './assets';`,
    `import { SOUNDSCAPE_BIOMES } from './biomes';`,
    `import { SOUNDSCAPE_BUSES } from './buses';`,
    `import { SOUNDSCAPE_DISTURBANCES } from './disturbances';`,
    `import { SOUNDSCAPE_MATERIALS } from './materials';`,
    `import { SOUNDSCAPE_MUSIC } from './music';`,
    `import { SOUNDSCAPE_SOUNDS } from './sounds';`,
    '',
    reactionsDecl,
    '',
    'export const DEFAULT_SOUNDSCAPE_CONFIG: SoundscapeConfig = {',
    `  version: ${version},`,
    `  engine: ${formatTsValue(engine, 1)},`,
    '  buses: SOUNDSCAPE_BUSES,',
    '  assets: SOUNDSCAPE_ASSETS,',
    '  materials: SOUNDSCAPE_MATERIALS,',
    '  acoustics: SOUNDSCAPE_ACOUSTICS,',
    '  biomes: SOUNDSCAPE_BIOMES,',
    '  sounds: SOUNDSCAPE_SOUNDS,',
    '  reactions: SOUNDSCAPE_REACTIONS,',
    '  disturbances: SOUNDSCAPE_DISTURBANCES,',
    '  music: SOUNDSCAPE_MUSIC,',
    '};',
    '',
    'export {',
    '  SOUNDSCAPE_ACOUSTICS,',
    '  SOUNDSCAPE_ASSETS,',
    '  SOUNDSCAPE_BIOMES,',
    '  SOUNDSCAPE_BUSES,',
    '  SOUNDSCAPE_DISTURBANCES,',
    '  SOUNDSCAPE_MATERIALS,',
    '  SOUNDSCAPE_MUSIC,',
    '  SOUNDSCAPE_SOUNDS,',
    '};',
    '',
  ].join('\n');
}

export function serializeAllSoundscapeFiles(
  config: SoundscapeConfig
): Record<SoundscapeConfigFileName, string> {
  return {
    'assets.ts': serializeAssetsFile(config.assets),
    'buses.ts': serializeBusesFile(config.buses),
    'biomes.ts': serializeBiomesFile(config.biomes),
    'materials.ts': serializeMaterialsFile(config.materials),
    'acoustics.ts': serializeAcousticsFile(config.acoustics),
    'disturbances.ts': serializeDisturbancesFile(config.disturbances),
    'music.ts': serializeMusicFile(config.music),
    'sounds.ts': serializeSoundsFile(config.sounds),
    'index.ts': serializeIndexFile(config.version, config.engine, config.reactions),
  };
}

export function getChangedConfigFiles(
  baseline: SoundscapeConfig,
  current: SoundscapeConfig
): Partial<Record<SoundscapeConfigFileName, string>> {
  const baseFiles = serializeAllSoundscapeFiles(baseline);
  const nextFiles = serializeAllSoundscapeFiles(current);
  const changed: Partial<Record<SoundscapeConfigFileName, string>> = {};
  (Object.keys(nextFiles) as SoundscapeConfigFileName[]).forEach((fileName) => {
    if (baseFiles[fileName] !== nextFiles[fileName]) {
      changed[fileName] = nextFiles[fileName];
    }
  });
  return changed;
}
