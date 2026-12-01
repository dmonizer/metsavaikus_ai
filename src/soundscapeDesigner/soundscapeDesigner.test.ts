import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import { hasValidationErrors, normalizeAndValidateConfig } from '../soundscape/configSchema';
import type { SoundscapeConfig } from '../soundscape/types';
import {
  computeConfigUsage,
  createDefaultAsset,
  createDefaultSound,
  renameAssetIdReferences,
  renameSoundIdReferences,
  sanitizeConfigForLivePreview,
} from './configHelpers';
import {
  getChangedConfigFiles,
  serializeAllSoundscapeFiles,
} from './configSerializer';
import {
  buildContextPatchFromSensitivity,
  buildDesignerWorldContext,
  createDefaultSimulationState,
  extractSensitivitiesForBiome,
  extractSensitivitiesForSound,
} from './simulationContext';

function createFixtureConfig(): SoundscapeConfig {
  return {
    version: 1,
    engine: {
      maxActiveVoices: 24,
      maxVirtualSources: 64,
      maxPendingEvents: 128,
      maxReactionChainDepth: 4,
      maxEventsPerChain: 16,
      occlusionQueryRateHz: 15,
      maxOcclusionDistanceM: 120,
      masterLimiterEnabled: true,
      useEmbeddedThunderAmbience: false,
      suppressStochasticThunderWhenEmbedded: true,
    },
    buses: [
      { id: 'master', parent: null, volume: 1 },
      { id: 'environment', parent: 'master', volume: 0.9 },
      { id: 'environment.ambience', parent: 'environment', volume: 0.8 },
      { id: 'music', parent: 'master', volume: 0.25, bypassEnvironmentalAttenuation: true },
    ],
    assets: [
      { id: 'meadow-day', file: 'ambience/meadow-day.mp3', preload: true, loopable: true, durationSec: 42.5 },
      { id: 'meadow-night', file: 'ambience/meadow-night.mp3', preload: true, loopable: true, durationSec: 38.2 },
      { id: 'unused-bird', file: 'wildlife/unused-bird.mp3', durationSec: 4.1 },
      { id: 'missing-clip', file: 'wildlife/does-not-exist.mp3' },
    ],
    materials: [
      {
        id: 'grass',
        footsteps: {
          walk: 'meadow_day_layer',
        },
      },
    ],
    acoustics: [
      {
        id: 'outdoor',
        enclosure: 0,
        roofCoverage: 0,
        condition: 'intact',
        exteriorGainDefault: 1,
        lowpassHz: 20000,
        reverbLevel: 0.04,
      },
      {
        id: 'wooden_house',
        wallMaterial: 'wood',
        roofMaterial: 'shingle',
        enclosure: 0.92,
        roofCoverage: 1,
        condition: 'intact',
        exteriorGainDefault: 0.15,
        lowpassHz: 920,
        reverbLevel: 0.34,
        portalBleedFactor: 0.52,
      },
    ],
    biomes: [
      {
        id: 'meadow',
        layers: [
          { sound: 'meadow_day_layer', weight: 1, tags: ['day'] },
          { sound: 'meadow_night_layer', weight: 0.85, tags: ['night'] },
        ],
      },
    ],
    sounds: [
      {
        id: 'meadow_day_layer',
        bus: 'environment.ambience',
        trigger: { type: 'continuous' },
        assets: [{ assetId: 'meadow-day', weight: 1 }],
        playback: { volume: 0.65, fadeInMs: '1s', fadeOutMs: '1s', loop: { count: 'infinite' } },
        spatial: { mode: 'non_spatial', environmentalAcoustics: true },
        conditions: {
          all: [
            { 'astronomy.is_night': false },
            { 'weather.type': { in: ['clear', 'cloudy'] } },
            { time: { from: '05:00', to: '20:30' } },
          ],
        },
      },
      {
        id: 'meadow_night_layer',
        bus: 'environment.ambience',
        trigger: { type: 'continuous' },
        assets: [{ assetId: 'meadow-night', weight: 1 }],
        playback: { volume: 0.6, loop: { count: 'infinite' } },
        spatial: { mode: 'non_spatial', environmentalAcoustics: true },
        conditions: {
          all: [
            { 'astronomy.is_night': true },
            { 'listener.biome': 'meadow' },
            { 'listener.distance_to_feature': { type: 'water', lte: '30m' } },
          ],
        },
      },
    ],
    reactions: [
      {
        id: 'test_reaction',
        event: 'object.break',
        probability: 0.5,
        playSound: 'meadow_day_layer',
      },
    ],
    disturbances: [
      {
        id: 'test_disturbance',
        trigger: { event: 'player.weapon.fire', minIntensity: 0.5 },
        spatial: { origin: 'event.position', radiusM: '200m', attenuation: 'linear' },
        overlapPolicy: 'strongest_and_longest',
        effects: [
          {
            target: 'environment.ambience',
            gain: 0.3,
            blockNewEvents: false,
            fadeOutMs: '300ms',
            recoveryDelayMs: ['10s', '20s'],
            recoveryFadeMs: '15s',
          },
        ],
      },
    ],
    music: [
      {
        id: 'meadow_day_music',
        bus: 'music',
        conditions: { all: [{ 'settings.music_enabled': true }, { 'astronomy.is_night': false }] },
        assets: [{ assetId: 'meadow-day', weight: 1 }],
        playback: { volume: 0.1, fadeInMs: '4s', fadeOutMs: '4s' },
      },
    ],
  };
}

test('configSerializer generates valid TypeScript modules and tracks minimal file diffs', () => {
  const base = createFixtureConfig();
  const files = serializeAllSoundscapeFiles(base);

  assert.equal(Object.keys(files).length, 9);
  assert.match(files['assets.ts'], /export const SOUNDSCAPE_ASSETS: AssetDefinition\[\] = \[/);
  assert.match(files['sounds.ts'], /'astronomy\.is_night': false/);
  assert.match(files['biomes.ts'], /id: 'meadow'/);
  assert.match(files['index.ts'], /export const DEFAULT_SOUNDSCAPE_CONFIG: SoundscapeConfig = \{/);

  const edited = structuredClone(base);
  edited.biomes[0].layers[0].weight = 0.75;
  const diff = getChangedConfigFiles(base, edited);
  assert.deepEqual(Object.keys(diff), ['biomes.ts']);
  assert.match(diff['biomes.ts']!, /weight: 0\.75/);
});

test('configHelpers tracks usage, renames references across sections, and sanitizes broken preview configs', () => {
  const cfg = createFixtureConfig();
  const diskFiles = [
    { path: 'ambience/meadow-day.mp3', sizeBytes: 1024, ext: '.mp3' },
    { path: 'ambience/meadow-night.mp3', sizeBytes: 1024, ext: '.mp3' },
    { path: 'wildlife/unused-bird.mp3', sizeBytes: 512, ext: '.mp3' },
    { path: 'wildlife/brand-new.mp3', sizeBytes: 768, ext: '.mp3' },
  ];

  const usage = computeConfigUsage(cfg, diskFiles);
  assert.ok(usage.unusedAssetIds.has('unused-bird'));
  assert.ok(!usage.unusedAssetIds.has('meadow-day'));
  assert.ok(usage.missingAssetIds.has('missing-clip'));
  assert.deepEqual(
    usage.unregisteredDiskFiles.map((f) => f.path),
    ['wildlife/brand-new.mp3']
  );

  const renamedAsset = renameAssetIdReferences(cfg, 'meadow-day', 'meadow-day-v2');
  assert.equal(renamedAsset.assets[0].id, 'meadow-day-v2');
  assert.equal(renamedAsset.sounds[0].assets[0].assetId, 'meadow-day-v2');
  assert.equal(renamedAsset.music[0].assets[0].assetId, 'meadow-day-v2');

  const renamedSound = renameSoundIdReferences(renamedAsset, 'meadow_day_layer', 'meadow_day_bed');
  assert.equal(renamedSound.biomes[0].layers[0].sound, 'meadow_day_bed');
  assert.equal(renamedSound.materials[0].footsteps?.walk, 'meadow_day_bed');
  assert.equal(renamedSound.reactions[0].playSound, 'meadow_day_bed');

  const broken = structuredClone(cfg);
  broken.sounds.push({
    ...createDefaultSound(broken.sounds.map((s) => s.id), 'nonexistent-asset'),
    id: 'broken_sound',
  });
  const sanitized = sanitizeConfigForLivePreview(broken);
  assert.equal(sanitized.sanitized, true);
  assert.ok(hasValidationErrors(sanitized.issues));
  assert.equal(hasValidationErrors(normalizeAndValidateConfig(sanitized.previewConfig).issues), false);
  assert.equal(broken.sounds.some((s) => s.id === 'broken_sound'), true);

  const newAsset = createDefaultAsset(cfg.assets.map((a) => a.id), 'wildlife/brand-new.mp3');
  assert.equal(newAsset.id, 'brand-new');
});

test('simulationContext builds accurate WorldContext and extracts time/weather/feature sensitivities', () => {
  const cfg = createFixtureConfig();
  const sim = createDefaultSimulationState();
  sim.biome = 'meadow';
  sim.secondaryBiome = 'forest';
  sim.secondaryBiomeWeight = 0.3;
  sim.timeOfDayHours = 23.0;
  sim.structureProfileId = 'wooden_house';
  sim.recentRainMinutesAgo = 4;
  sim.accumulatedRainMm = 5;

  const world = buildDesignerWorldContext(sim, cfg.acoustics, 23 * 3_600_000, 0);
  assert.equal(world.listener.biome, 'meadow');
  assert.equal(world.geography.biomeComposition.meadow, 0.7);
  assert.equal(world.geography.biomeComposition.forest, 0.3);
  assert.equal(world.astronomy.isNight, true);
  assert.equal(world.structure.profileId, 'wooden_house');
  assert.equal(world.structure.hasRoof, true);
  assert.equal(world.weatherHistory.timeSinceLastRainMs, 240_000);

  const biomeSens = extractSensitivitiesForBiome('meadow', cfg);
  assert.equal(biomeSens.hasTime, true);
  assert.equal(biomeSens.hasWeather, true);
  assert.equal(biomeSens.hasFeature, true);
  assert.ok(biomeSens.weatherTypes.includes('clear'));

  const nightSoundSens = extractSensitivitiesForSound(cfg.sounds[1]);
  assert.equal(nightSoundSens.expectsNight, true);
  assert.deepEqual(nightSoundSens.biomes, ['meadow']);
  assert.equal(nightSoundSens.features[0]?.type, 'water');

  const patch = buildContextPatchFromSensitivity(nightSoundSens, createDefaultSimulationState());
  assert.equal(patch.timeOfDayHours, 23);
  assert.ok((patch.featureDistances?.water ?? 999) <= 15);
});

test('designer API middleware lists audio files, saves allowed config files, and blocks traversal', async () => {
  const { createSoundscapeDesignerMiddleware } = await import(
    '../../scripts/soundscape-designer-api.mjs'
  );
  const sandbox = mkdtempSync(join(tmpdir(), 'soundscape-designer-api-'));
  try {
    mkdirSync(join(sandbox, 'src/config/soundscape'), { recursive: true });
    mkdirSync(join(sandbox, 'src/assets/sounds/ambience'), { recursive: true });
    mkdirSync(join(sandbox, 'src/assets/sounds/RAW'), { recursive: true });
    writeFileSync(join(sandbox, 'src/assets/sounds/ambience/test.mp3'), Buffer.from('ID3mock'));
    writeFileSync(join(sandbox, 'src/assets/sounds/RAW/ignore.mp3'), Buffer.from('RAW'));

    const middleware = createSoundscapeDesignerMiddleware(sandbox, {
      loadConfigFromDisk: async () => createFixtureConfig(),
    });

    const invoke = (method: string, url: string, body?: unknown) =>
      new Promise<{ statusCode: number; body: string }>((resolveRes, rejectRes) => {
        const stream = Readable.from(body ? [JSON.stringify(body)] : []);
        const req = Object.assign(stream, { method, url });
        const headers: Record<string, string> = {};
        let out = '';
        const res = {
          statusCode: 200,
          setHeader(k: string, v: string) {
            headers[k] = v;
          },
          end(chunk?: string | Buffer) {
            if (chunk) out += chunk.toString();
            resolveRes({ statusCode: res.statusCode, body: out });
          },
        };
        void Promise.resolve(middleware(req, res, () => resolveRes({ statusCode: 404, body: 'next' }))).catch(
          rejectRes
        );
      });

    const health = await invoke('GET', '/api/soundscape/health');
    assert.equal(health.statusCode, 200);
    const healthJson = JSON.parse(health.body);
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.canReloadFromDisk, true);

    const cfgRes = await invoke('GET', '/api/soundscape/config');
    assert.equal(cfgRes.statusCode, 200);
    assert.equal(JSON.parse(cfgRes.body).config.biomes[0].id, 'meadow');

    const listRes = await invoke('GET', '/api/soundscape/audio-files');
    assert.equal(listRes.statusCode, 200);
    const listed = JSON.parse(listRes.body).files as Array<{ path: string }>;
    assert.deepEqual(
      listed.map((f) => f.path),
      ['ambience/test.mp3']
    );

    const badSave = await invoke('POST', '/api/soundscape/save', {
      files: { '../evil.ts': 'bad' },
    });
    assert.equal(badSave.statusCode, 400);

    const goodSave = await invoke('POST', '/api/soundscape/save', {
      files: { 'biomes.ts': 'export const SOUNDSCAPE_BIOMES = [];\n' },
    });
    assert.equal(goodSave.statusCode, 200);
    const savePayload = JSON.parse(goodSave.body);
    assert.deepEqual(savePayload.written, ['biomes.ts']);
    assert.ok(savePayload.bytesWritten > 0);
    assert.ok(typeof savePayload.savedAt === 'string');
    assert.equal(
      readFileSync(join(sandbox, 'src/config/soundscape/biomes.ts'), 'utf8'),
      'export const SOUNDSCAPE_BIOMES = [];\n'
    );
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test('full DEFAULT_SOUNDSCAPE_CONFIG serializes and re-imports with exact deep equality', async () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'soundscape-roundtrip-'));
  try {
    writeFileSync(join(sandbox, 'package.json'), JSON.stringify({ type: 'module' }));
    const cfgDir = join(sandbox, 'src/config/soundscape');
    mkdirSync(cfgDir, { recursive: true });
    const serialized = serializeAllSoundscapeFiles(DEFAULT_SOUNDSCAPE_CONFIG);
    for (const [name, content] of Object.entries(serialized)) {
      writeFileSync(join(cfgDir, name), content, 'utf8');
    }
    const reimported = await import(pathToFileURL(join(cfgDir, 'index.ts')).href);
    assert.deepEqual(reimported.DEFAULT_SOUNDSCAPE_CONFIG, DEFAULT_SOUNDSCAPE_CONFIG);
  } finally {
    rmSync(sandbox, { recursive: true, force: true });
  }
});
