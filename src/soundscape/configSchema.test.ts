import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SOUNDSCAPE_CONFIG } from '../config/soundscape';
import {
  hasValidationErrors,
  normalizeAndValidateConfig,
  parseAndValidateConfigJson,
} from './configSchema';
import { validateConditionNode } from './configSchema/conditions';
import { resolveInheritanceList } from './configSchema/inheritance';
import type { SoundscapeConfig, ValidationIssue } from './types';

interface MergeSubject {
  id: string;
  extends?: string;
  $remove?: string[];
  config?: Record<string, unknown>;
  tags?: string[];
}

const ENGINE = {
  maxActiveVoices: 8,
  maxVirtualSources: 8,
  maxPendingEvents: 8,
  maxReactionChainDepth: 2,
  maxEventsPerChain: 4,
  occlusionQueryRateHz: 10,
  maxOcclusionDistanceM: 80,
  masterLimiterEnabled: true,
  useEmbeddedThunderAmbience: false,
  suppressStochasticThunderWhenEmbedded: true,
};

function makeConfig(overrides: Partial<SoundscapeConfig>): SoundscapeConfig {
  return {
    version: 1,
    engine: ENGINE,
    buses: [],
    assets: [],
    materials: [],
    acoustics: [],
    biomes: [],
    sounds: [],
    reactions: [],
    disturbances: [],
    music: [],
    ...overrides,
  };
}

function summarize(issues: readonly ValidationIssue[]): string[] {
  return issues.map((issue) => `${issue.file}:${issue.definition}:${issue.property}:${issue.severity}`);
}

test('resolveInheritanceList deep-merges nested objects and replaces arrays', () => {
  const issues: ValidationIssue[] = [];
  const resolved = resolveInheritanceList<MergeSubject>(
    [
      { id: 'base', config: { nested: { a: 1, b: 2 }, list: [1, 2, 3] }, tags: ['base'] },
      { id: 'child', extends: 'base', config: { nested: { b: 20 }, list: [9] }, tags: ['child'] },
    ],
    'sounds',
    issues
  );

  assert.deepEqual(issues, []);
  assert.deepEqual(resolved, [
    { id: 'base', config: { nested: { a: 1, b: 2 }, list: [1, 2, 3] }, tags: ['base'] },
    { id: 'child', config: { nested: { a: 1, b: 20 }, list: [9] }, tags: ['child'] },
  ]);
});

test('resolveInheritanceList applies $remove at top level and dotted paths', () => {
  const issues: ValidationIssue[] = [];
  const resolved = resolveInheritanceList<MergeSubject>(
    [
      { id: 'base', config: { keep: 1, nested: { drop: 2, keep: 3 } }, tags: ['x'] },
      { id: 'child', extends: 'base', $remove: ['tags', 'config.nested.drop', 'config.missing.deep'] },
    ],
    'materials',
    issues
  );

  assert.deepEqual(issues, []);
  assert.deepEqual(resolved[1], { id: 'child', config: { keep: 1, nested: { keep: 3 } } });
  assert.equal('$remove' in resolved[1], false);
  assert.equal('extends' in resolved[1], false);
});

test('resolveInheritanceList reports duplicate IDs, cycles and unknown parents in resolution order', () => {
  const issues: ValidationIssue[] = [];
  const resolved = resolveInheritanceList<MergeSubject>(
    [
      { id: 'a', extends: 'b' },
      { id: 'b', extends: 'a' },
      { id: 'a' },
      { id: 'orphan', extends: 'missing' },
    ],
    'sounds',
    issues
  );

  assert.deepEqual(
    issues.map((issue) => `${issue.file}:${issue.definition}:${issue.property}:${issue.message}`),
    [
      'sounds:a:id:Duplicate definition ID "a"',
      'sounds:a:extends:Cyclic inheritance detected involving "a"',
      'sounds:orphan:extends:Unknown parent definition "missing"',
    ]
  );
  assert.deepEqual(
    resolved.map((item) => item.id),
    ['a', 'b', 'a', 'orphan']
  );
  assert.deepEqual(resolved[3], { id: 'orphan' });
});

test('condition validation reports nested all/any/not paths in document order', () => {
  const issues: ValidationIssue[] = [];

  validateConditionNode(
    {
      all: [
        { any: [{ not: { time: { windows: [{ from: '06:00', to: '07:00' }, { from: 'bad', to: 'worse' }] } } }] },
        { time: { from: '10:00' } },
        { durationMs: ['1s', '-2s'] as never },
        { hysteresisMs: ['250ms', '100ms'] as never },
        { not: 'scalar' as never },
      ],
    },
    'sounds',
    'deep',
    'conditions',
    issues
  );

  assert.deepEqual(summarize(issues), [
    'sounds:deep:conditions.all[0].any[0].not.time.windows[1]:error',
    'sounds:deep:conditions.all[1].time:error',
    'sounds:deep:conditions.all[2].durationMs:error',
    'sounds:deep:conditions.all[3].hysteresisMs:error',
    'sounds:deep:conditions.all[4].not:error',
  ]);
  assert.equal(issues[4].message, 'Condition node must be an object');
});

test('normalization keeps the cross-section diagnostic order and resolved maps', () => {
  const config = makeConfig({
    buses: [
      { id: 'master', volume: 1 },
      { id: 'master', volume: 5 },
      { id: 'child', parent: 'ghost' as never, ducking: [{ targetBus: 'nowhere' as never, gain: 1 }] },
    ],
    assets: [{ id: 'a1', file: 'a1.mp3', placeholder: true }],
    sounds: [
      {
        id: 's1',
        bus: 'ghost' as never,
        trigger: { type: 'event' } as never,
        assets: [{ assetId: 'missing', weight: -1 }],
        playback: { volume: 9 },
        spatial: { mode: 'world', referenceDistanceM: 'far' },
        conditions: { time: { windows: [] } },
      },
    ],
    materials: [{ id: 'm1', impact: { sound: 'ghost' }, additionalReactions: [{ event: 'e', sound: 'ghost', probability: 2 }] }],
    acoustics: [
      { id: 'ac1', enclosure: 2, roofCoverage: 0, condition: 'intact', exteriorGainDefault: 1, lowpassHz: 1, reverbLevel: 0, roomToneSound: 'ghost' },
    ],
    biomes: [{ id: 'forest' as never, layers: [{ sound: 'ghost' }] }],
    disturbances: [
      {
        id: 'd1',
        trigger: { event: 'e' },
        spatial: { origin: 'listener', radiusM: -1, attenuation: 'linear' },
        overlapPolicy: 'reset',
        activationDelayMs: 'bad',
        effects: [{ target: 'ghost', gain: 1, blockNewEvents: true, fadeOutMs: 'bad', recoveryDelayMs: [2, 1], recoveryFadeMs: 'bad' }],
        exceptions: { buses: ['ghost' as never], sounds: ['ghost'] },
      },
    ],
    reactions: [{ id: 'r1', event: '', playSound: 'ghost', activateDisturbance: 'ghost', scheduleConditions: { all: [] } }],
    music: [{ id: 'mu1', bus: 'ghost' as never, assets: [{ assetId: 'ghost' }], playback: {}, conditions: { any: [] } }],
  });

  const normalized = normalizeAndValidateConfig(config);

  assert.equal(hasValidationErrors(normalized.issues), true);
  assert.deepEqual(summarize(normalized.issues), [
    'buses:master:id:error',
    'buses:master:volume:error',
    'buses:child:parent:error',
    'buses:child:ducking.targetBus:error',
    'assets:a1:placeholder:warning',
    'sounds:s1:bus:error',
    'sounds:s1:assets[0].assetId:error',
    'sounds:s1:assets[0].weight:error',
    'sounds:s1:playback.volume:error',
    'sounds:s1:spatial.referenceDistanceM:error',
    'sounds:s1:conditions.time.windows:error',
    'materials:m1:impact.sound:error',
    'materials:m1:additionalReactions[0].sound:error',
    'materials:m1:additionalReactions[0].probability:error',
    'acoustics:ac1:enclosure:error',
    'acoustics:ac1:roomToneSound:error',
    'biomes:forest:layers[0].sound:error',
    'disturbances:d1:spatial.radiusM:error',
    'disturbances:d1:activationDelayMs:error',
    'disturbances:d1:effects[0].fadeOutMs:error',
    'disturbances:d1:effects[0].recoveryDelayMs:error',
    'disturbances:d1:effects[0].recoveryFadeMs:error',
    'disturbances:d1:effects[0].target:error',
    'disturbances:d1:exceptions.buses:error',
    'disturbances:d1:exceptions.sounds:error',
    'reactions:r1:event:error',
    'reactions:r1:playSound:error',
    'reactions:r1:activateDisturbance:error',
    'music:mu1:bus:error',
    'music:mu1:assets[0].assetId:error',
  ]);
  assert.deepEqual([...normalized.busMap.keys()], ['master', 'child']);
  assert.deepEqual([...normalized.soundMap.keys()], ['s1']);
  assert.deepEqual([...normalized.materialMap.keys()], ['m1']);
  assert.deepEqual([...normalized.acousticMap.keys()], ['ac1']);
  assert.deepEqual([...normalized.biomeMap.keys()], ['forest']);
  assert.equal(normalized.raw, config);
});

test('normalizing the default config succeeds and resolves inheritance for every section', () => {
  const normalized = normalizeAndValidateConfig(DEFAULT_SOUNDSCAPE_CONFIG);

  assert.deepEqual(normalized.issues, []);
  assert.equal(hasValidationErrors(normalized.issues), false);
  assert.equal(normalized.soundMap.size, normalized.resolved.sounds.length);
  assert.equal(normalized.materialMap.size, normalized.resolved.materials.length);
  assert.equal(normalized.acousticMap.size, normalized.resolved.acoustics.length);
  assert.equal(normalized.biomeMap.size, normalized.resolved.biomes.length);
  assert.equal(
    normalized.resolved.sounds.some((sound) => 'extends' in sound),
    false
  );
  assert.deepEqual(normalized.resolved.engine, DEFAULT_SOUNDSCAPE_CONFIG.engine);
});

test('parseAndValidateConfigJson rejects malformed roots and accepts the default config', () => {
  const syntax = parseAndValidateConfigJson('{ nope');
  assert.equal(syntax.ok, false);
  assert.deepEqual(syntax.ok === false ? summarize(syntax.issues) : [], ['hot_reload.json:root:syntax:error']);

  const root = parseAndValidateConfigJson('[]');
  assert.deepEqual(root.ok === false ? summarize(root.issues) : [], ['hot_reload.json:root:type:error']);

  const missing = parseAndValidateConfigJson(JSON.stringify({ ...makeConfig({}), sounds: undefined }));
  assert.deepEqual(missing.ok === false ? summarize(missing.issues) : [], ['hot_reload.json:root:sounds:error']);

  const missingEngine = parseAndValidateConfigJson(JSON.stringify({ ...makeConfig({}), engine: undefined }));
  assert.deepEqual(missingEngine.ok === false ? summarize(missingEngine.issues) : [], ['hot_reload.json:root:engine:error']);

  const valid = parseAndValidateConfigJson(JSON.stringify(DEFAULT_SOUNDSCAPE_CONFIG));
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.ok ? valid.normalized.issues : ['unexpected'], []);
});
