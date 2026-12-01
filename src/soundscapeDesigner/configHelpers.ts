import { hasValidationErrors, normalizeAndValidateConfig } from '../soundscape/configSchema';
import type {
  AcousticProfile,
  AssetDefinition,
  BiomeId,
  BiomeProfile,
  BusDefinition,
  DisturbanceProfile,
  EventReactionDefinition,
  MaterialProfile,
  MusicProfile,
  SoundDefinition,
  SoundscapeConfig,
  ValidationIssue,
} from '../soundscape/types';

export type DesignerSection =
  | 'biomes'
  | 'sounds'
  | 'assets'
  | 'music'
  | 'materials'
  | 'acoustics'
  | 'buses'
  | 'disturbances'
  | 'reactions'
  | 'engine';

export interface DiskAudioFile {
  path: string;
  sizeBytes: number;
  ext: string;
}

export interface ConfigUsageIndex {
  assetUsedBy: Map<string, string[]>;
  soundUsedBy: Map<string, string[]>;
  busUsedBy: Map<string, string[]>;
  unusedAssetIds: Set<string>;
  missingAssetIds: Set<string>;
  unregisteredDiskFiles: DiskAudioFile[];
}

export function makeUniqueId(baseId: string, existingIds: readonly string[]): string {
  const taken = new Set(existingIds);
  if (!taken.has(baseId)) return baseId;
  let idx = 2;
  while (taken.has(`${baseId}_${idx}`)) {
    idx++;
  }
  return `${baseId}_${idx}`;
}

export function createDefaultAsset(existingIds: readonly string[], file = ''): AssetDefinition {
  const baseName = file
    ? file
        .replace(/\.[^.]+$/, '')
        .split('/')
        .pop()
        ?.replace(/[^a-zA-Z0-9_-]+/g, '-')
        .toLowerCase() || 'new-asset'
    : 'new-asset';
  return {
    id: makeUniqueId(baseName, existingIds),
    file: file || 'ambience/new-sound.mp3',
    preload: false,
    loopable: false,
    gainScale: 1.0,
    tags: [],
  };
}

export function createDefaultSound(
  existingIds: readonly string[],
  defaultAssetId: string,
  defaultBusId = 'environment.ambience'
): SoundDefinition {
  return {
    id: makeUniqueId('new_sound', existingIds),
    bus: defaultBusId,
    trigger: { type: 'stochastic' },
    assets: defaultAssetId ? [{ assetId: defaultAssetId, weight: 1 }] : [],
    playback: {
      volume: [0.5, 0.75],
      pitch: [0.95, 1.05],
      fadeInMs: 250,
      fadeOutMs: 400,
      onConditionLost: 'fade_out',
      priority: 40,
      maxInstances: 2,
      concurrencyPolicy: 'replace_oldest',
      selection: 'shuffle_bag',
      avoidConsecutiveRepetition: true,
    },
    spatial: {
      mode: 'generated_point',
      attenuation: 'inverse_distance',
      referenceDistanceM: '8m',
      maximumDistanceM: '70m',
      rolloffFactor: 1.0,
      occlusion: true,
      environmentalAcoustics: true,
      spawnDistanceM: ['14m', '45m'],
    },
    schedule: {
      interval: ['20s', '45s'],
      probabilityPerAttempt: 0.45,
      clock: 'simulation',
    },
    tags: [],
  };
}

export function createDefaultBiome(existingIds: readonly string[]): BiomeProfile {
  const available: BiomeId[] = [
    'forest',
    'thicket',
    'meadow',
    'road',
    'village',
    'abandoned',
    'marsh',
    'swamp',
    'island',
  ];
  const unused = available.find((b) => !existingIds.includes(b)) ?? 'meadow';
  return {
    id: unused,
    layers: [],
  };
}

export function createDefaultBus(existingIds: readonly string[]): BusDefinition {
  return {
    id: makeUniqueId('environment.custom', existingIds),
    parent: 'environment',
    volume: 0.9,
  };
}

export function createDefaultMaterial(existingIds: readonly string[]): MaterialProfile {
  return {
    id: makeUniqueId('custom_material', existingIds),
    footsteps: {},
  };
}

export function createDefaultAcoustic(existingIds: readonly string[]): AcousticProfile {
  return {
    id: makeUniqueId('custom_shelter', existingIds),
    wallMaterial: 'wood',
    roofMaterial: 'shingle',
    enclosure: 0.65,
    roofCoverage: 0.85,
    condition: 'intact',
    exteriorGainDefault: 0.45,
    lowpassHz: 2400,
    reverbLevel: 0.24,
    portalBleedFactor: 0.4,
  };
}

export function createDefaultDisturbance(existingIds: readonly string[]): DisturbanceProfile {
  return {
    id: makeUniqueId('custom_disturbance', existingIds),
    trigger: {
      event: 'player.weapon.fire',
      minIntensity: 0.5,
    },
    spatial: {
      origin: 'event.position',
      radiusM: '250m',
      attenuation: 'linear',
    },
    overlapPolicy: 'strongest_and_longest',
    activationDelayMs: '200ms',
    effects: [
      {
        target: 'environment.wildlife.birds',
        gain: 0.1,
        blockNewEvents: true,
        fadeOutMs: '300ms',
        recoveryDelayMs: ['20s', '45s'],
        recoveryFadeMs: '30s',
      },
    ],
    exceptions: {
      buses: ['environment.weather', 'player', 'music', 'ui'],
      sounds: [],
      tags: [],
    },
    tags: [],
  };
}

export function createDefaultReaction(existingIds: readonly string[]): EventReactionDefinition {
  return {
    id: makeUniqueId('new_reaction', existingIds),
    event: 'object.break',
    probability: 0.5,
    delayMs: ['150ms', '600ms'],
    clock: 'simulation',
    cooldownMs: '15s',
  };
}

export function createDefaultMusic(
  existingIds: readonly string[],
  defaultAssetId: string
): MusicProfile {
  return {
    id: makeUniqueId('new_music_profile', existingIds),
    bus: 'music',
    conditions: {
      all: [
        { 'settings.music_enabled': true },
        { 'settings.music_volume': { gt: 0 } },
      ],
    },
    assets: defaultAssetId ? [{ assetId: defaultAssetId, weight: 1 }] : [],
    playback: {
      volume: 0.12,
      loop: { count: 1, pause: ['45s', '90s'] },
      fadeInMs: '4s',
      fadeOutMs: '4s',
      crossfadeMs: '4s',
      onConditionLost: 'fade_out',
      selection: 'shuffle_bag',
      avoidConsecutiveRepetition: true,
      priority: 10,
      maxInstances: 1,
      concurrencyPolicy: 'replace_oldest',
    },
  };
}

export function computeConfigUsage(
  config: SoundscapeConfig,
  diskFiles: readonly DiskAudioFile[]
): ConfigUsageIndex {
  const assetUsedBy = new Map<string, string[]>();
  const soundUsedBy = new Map<string, string[]>();
  const busUsedBy = new Map<string, string[]>();

  const pushRef = (map: Map<string, string[]>, key: string, ref: string) => {
    const arr = map.get(key);
    if (arr) arr.push(ref);
    else map.set(key, [ref]);
  };

  for (const s of config.sounds) {
    pushRef(busUsedBy, s.bus, `sound:${s.id}`);
    for (const a of s.assets) {
      pushRef(assetUsedBy, a.assetId, `sound:${s.id}`);
    }
    if (s.extends) pushRef(soundUsedBy, s.extends, `extends:${s.id}`);
  }

  for (const m of config.music) {
    pushRef(busUsedBy, m.bus, `music:${m.id}`);
    for (const a of m.assets) {
      pushRef(assetUsedBy, a.assetId, `music:${m.id}`);
    }
  }

  for (const b of config.biomes) {
    for (const layer of b.layers) {
      pushRef(soundUsedBy, layer.sound, `biome:${b.id}`);
    }
  }

  for (const mat of config.materials) {
    if (mat.footsteps) {
      for (const [gait, ref] of Object.entries(mat.footsteps)) {
        const sId = typeof ref === 'string' ? ref : ref?.sound;
        if (sId) pushRef(soundUsedBy, sId, `material:${mat.id}.footsteps.${gait}`);
      }
    }
    const actionKeys = [
      'impact',
      'hollowImpact',
      'break',
      'scrape',
      'creak',
      'slide',
      'splash',
      'fall',
      'fallHeavy',
      'doorOpen',
      'doorClose',
    ] as const;
    for (const k of actionKeys) {
      const ref = mat[k];
      if (ref?.sound) pushRef(soundUsedBy, ref.sound, `material:${mat.id}.${k}`);
    }
    for (const rx of mat.additionalReactions ?? []) {
      pushRef(soundUsedBy, rx.sound, `material:${mat.id}.reaction`);
    }
  }

  for (const ac of config.acoustics) {
    if (ac.roomToneSound) {
      pushRef(soundUsedBy, ac.roomToneSound, `acoustic:${ac.id}`);
    }
  }

  for (const rx of config.reactions) {
    if (rx.playSound) pushRef(soundUsedBy, rx.playSound, `reaction:${rx.id}`);
  }

  for (const dist of config.disturbances) {
    for (const eff of dist.effects) {
      if (config.buses.some((b) => b.id === eff.target)) {
        pushRef(busUsedBy, eff.target, `disturbance:${dist.id}`);
      } else if (config.sounds.some((s) => s.id === eff.target)) {
        pushRef(soundUsedBy, eff.target, `disturbance:${dist.id}`);
      }
    }
    for (const sId of dist.exceptions?.sounds ?? []) {
      pushRef(soundUsedBy, sId, `disturbance:${dist.id}.exception`);
    }
    for (const bId of dist.exceptions?.buses ?? []) {
      pushRef(busUsedBy, bId, `disturbance:${dist.id}.exception`);
    }
  }

  for (const b of config.buses) {
    if (b.parent) pushRef(busUsedBy, b.parent, `bus-child:${b.id}`);
    for (const d of b.ducking ?? []) {
      pushRef(busUsedBy, d.targetBus, `bus-duck:${b.id}`);
    }
  }

  const unusedAssetIds = new Set<string>();
  const missingAssetIds = new Set<string>();
  const diskSet = new Set(diskFiles.map((f) => f.path));
  const registeredFiles = new Set<string>();

  for (const asset of config.assets) {
    if (!assetUsedBy.has(asset.id)) {
      unusedAssetIds.add(asset.id);
    }
    const isProc = Boolean(asset.procedural) || !asset.file || asset.file.startsWith('procedural:');
    if (!isProc) {
      registeredFiles.add(asset.file);
      if (diskFiles.length > 0 && !diskSet.has(asset.file)) {
        missingAssetIds.add(asset.id);
      }
    }
  }

  const unregisteredDiskFiles = diskFiles.filter((f) => !registeredFiles.has(f.path));

  return {
    assetUsedBy,
    soundUsedBy,
    busUsedBy,
    unusedAssetIds,
    missingAssetIds,
    unregisteredDiskFiles,
  };
}

export function renameAssetIdReferences(
  config: SoundscapeConfig,
  oldId: string,
  newId: string
): SoundscapeConfig {
  if (!oldId || !newId || oldId === newId) return config;
  const next = structuredClone(config);
  for (const asset of next.assets) {
    if (asset.id === oldId) asset.id = newId;
  }
  for (const sound of next.sounds) {
    for (const ref of sound.assets) {
      if (ref.assetId === oldId) ref.assetId = newId;
    }
  }
  for (const m of next.music) {
    for (const ref of m.assets) {
      if (ref.assetId === oldId) ref.assetId = newId;
    }
  }
  return next;
}

export function renameSoundIdReferences(
  config: SoundscapeConfig,
  oldId: string,
  newId: string
): SoundscapeConfig {
  if (!oldId || !newId || oldId === newId) return config;
  const next = structuredClone(config);
  for (const sound of next.sounds) {
    if (sound.id === oldId) sound.id = newId;
    if (sound.extends === oldId) sound.extends = newId;
  }
  for (const biome of next.biomes) {
    for (const layer of biome.layers) {
      if (layer.sound === oldId) layer.sound = newId;
    }
  }
  for (const mat of next.materials) {
    if (mat.footsteps) {
      for (const [gait, ref] of Object.entries(mat.footsteps)) {
        if (typeof ref === 'string' && ref === oldId) {
          (mat.footsteps as Record<string, unknown>)[gait] = newId;
        } else if (ref && typeof ref === 'object' && ref.sound === oldId) {
          ref.sound = newId;
        }
      }
    }
    const actionKeys = [
      'impact',
      'hollowImpact',
      'break',
      'scrape',
      'creak',
      'slide',
      'splash',
      'fall',
      'fallHeavy',
      'doorOpen',
      'doorClose',
    ] as const;
    for (const k of actionKeys) {
      if (mat[k]?.sound === oldId) mat[k]!.sound = newId;
    }
    for (const rx of mat.additionalReactions ?? []) {
      if (rx.sound === oldId) rx.sound = newId;
    }
  }
  for (const ac of next.acoustics) {
    if (ac.roomToneSound === oldId) ac.roomToneSound = newId;
  }
  for (const rx of next.reactions) {
    if (rx.playSound === oldId) rx.playSound = newId;
  }
  for (const dist of next.disturbances) {
    for (const eff of dist.effects) {
      if (eff.target === oldId) eff.target = newId;
    }
    if (dist.exceptions?.sounds) {
      dist.exceptions.sounds = dist.exceptions.sounds.map((s) => (s === oldId ? newId : s));
    }
  }
  return next;
}

export function sanitizeConfigForLivePreview(config: SoundscapeConfig): {
  previewConfig: SoundscapeConfig;
  issues: ValidationIssue[];
  sanitized: boolean;
} {
  const initial = normalizeAndValidateConfig(config);
  if (!hasValidationErrors(initial.issues)) {
    return { previewConfig: config, issues: initial.issues, sanitized: false };
  }

  const copy = structuredClone(config);
  const busIds = new Set(copy.buses.map((b) => b.id));
  const assetIds = new Set(copy.assets.map((a) => a.id));

  copy.buses = copy.buses.map((b) => ({
    ...b,
    parent: b.parent && busIds.has(b.parent) && b.parent !== b.id ? b.parent : null,
    ducking: b.ducking?.filter((d) => busIds.has(d.targetBus)),
  }));

  copy.sounds = copy.sounds
    .map((s) => ({
      ...s,
      bus: busIds.has(s.bus) ? s.bus : 'master',
      assets: s.assets.filter((a) => assetIds.has(a.assetId)),
    }))
    .filter((s) => s.assets.length > 0);

  const validSoundIds = new Set(copy.sounds.map((s) => s.id));
  copy.sounds = copy.sounds.map((s) =>
    s.extends && !validSoundIds.has(s.extends) ? { ...s, extends: undefined } : s
  );

  copy.biomes = copy.biomes.map((b) => ({
    ...b,
    layers: b.layers.filter((l) => validSoundIds.has(l.sound)),
  }));

  copy.acoustics = copy.acoustics.map((ac) => ({
    ...ac,
    roomToneSound: ac.roomToneSound && validSoundIds.has(ac.roomToneSound) ? ac.roomToneSound : undefined,
  }));

  copy.materials = copy.materials.map((m) => {
    const nextMat = { ...m };
    if (nextMat.footsteps) {
      const nextFootsteps: MaterialProfile['footsteps'] = {};
      for (const [gait, ref] of Object.entries(nextMat.footsteps)) {
        const sId = typeof ref === 'string' ? ref : ref?.sound;
        if (sId && validSoundIds.has(sId)) {
          (nextFootsteps as Record<string, unknown>)[gait] = ref;
        }
      }
      nextMat.footsteps = nextFootsteps;
    }
    const actionKeys = [
      'impact',
      'hollowImpact',
      'break',
      'scrape',
      'creak',
      'slide',
      'splash',
      'fall',
      'fallHeavy',
      'doorOpen',
      'doorClose',
    ] as const;
    for (const k of actionKeys) {
      if (nextMat[k] && !validSoundIds.has(nextMat[k]!.sound)) {
        delete nextMat[k];
      }
    }
    if (nextMat.additionalReactions) {
      nextMat.additionalReactions = nextMat.additionalReactions.filter((r) => validSoundIds.has(r.sound));
    }
    return nextMat;
  });

  const distIds = new Set(copy.disturbances.map((d) => d.id));
  copy.disturbances = copy.disturbances.map((d) => ({
    ...d,
    effects: d.effects.filter(
      (e) => e.target.startsWith('tag:') || busIds.has(e.target) || validSoundIds.has(e.target)
    ),
    exceptions: d.exceptions
      ? {
          buses: d.exceptions.buses?.filter((b) => busIds.has(b)),
          sounds: d.exceptions.sounds?.filter((s) => validSoundIds.has(s)),
          tags: d.exceptions.tags,
        }
      : undefined,
  }));

  copy.reactions = copy.reactions.map((rx) => ({
    ...rx,
    playSound: rx.playSound && validSoundIds.has(rx.playSound) ? rx.playSound : undefined,
    activateDisturbance:
      rx.activateDisturbance && distIds.has(rx.activateDisturbance) ? rx.activateDisturbance : undefined,
  }));

  copy.music = copy.music
    .map((m) => ({
      ...m,
      bus: busIds.has(m.bus) ? m.bus : 'music',
      assets: m.assets.filter((a) => assetIds.has(a.assetId)),
    }))
    .filter((m) => m.assets.length > 0);

  return {
    previewConfig: copy,
    issues: initial.issues,
    sanitized: true,
  };
}
