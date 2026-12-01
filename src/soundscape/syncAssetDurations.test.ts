import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { syncSoundscapeAssetDurations } from '../../scripts/sync-soundscape-durations.mjs';

test('syncSoundscapeAssetDurations fills missing durations for single-line and multi-line assets and reports missing files without failing', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mets-soundscape-durations-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const soundsDir = join(dir, 'sounds');
  const srcDir = join(dir, 'src');
  const assetsPath = join(srcDir, 'assets.ts');
  await mkdir(join(soundsDir, 'ambience'), { recursive: true });
  await mkdir(srcDir, { recursive: true });
  await writeFile(join(soundsDir, 'ambience', 'one.mp3'), 'stub');
  await writeFile(join(soundsDir, 'ambience', 'two.mp3'), 'stub');
  await writeFile(join(soundsDir, 'ambience', 'existing.mp3'), 'stub');
  await writeFile(
    join(srcDir, 'sounds.ts'),
    `export const SOUNDS = [{ assets: [{ assetId: 'multi_missing_dur' }, { assetId: 'already_has_dur' }] }];\n// { assetId: 'single_missing_dur' }\n`,
    'utf8'
  );
  await writeFile(
    join(srcDir, 'sounds.test.ts'),
    `const ignoredInTests = 'proc_item';\n`,
    'utf8'
  );

  const initial = `export const SOUNDSCAPE_ASSETS = [
  {
    id: 'multi_missing_dur',
    file: 'ambience/one.mp3',
    preload: true,
    tags: ['ambience'],
  },
  { id: 'single_missing_dur', file: 'ambience/two.mp3', preload: true, loopable: true},
  { id: 'already_has_dur', file: 'ambience/existing.mp3', durationSec: 12.345000 },
  { id: 'missing_on_disk', file: 'ambience/does-not-exist.mp3', preload: true },
  { id: 'proc_item', file: 'procedural:cricket', procedural: true, durationSec: 1.1 },
];
`;
  await writeFile(assetsPath, initial, 'utf8');

  const probed: string[] = [];
  const res = syncSoundscapeAssetDurations({
    assetsPath,
    soundsDir,
    searchDir: srcDir,
    probeDuration: (fullPath: string) => {
      probed.push(fullPath);
      return fullPath.endsWith('one.mp3') ? 4.5 : 19.8269391;
    },
  });

  assert.equal(res.checkedFileAssets, 4);
  assert.equal(res.wroteFile, true);
  assert.equal(res.updated.length, 2);
  assert.equal(res.missing.length, 1);
  assert.equal(res.missing[0].id, 'missing_on_disk');
  assert.deepEqual(
    res.unused.map((u: { id: string }) => u.id),
    ['single_missing_dur', 'missing_on_disk', 'proc_item']
  );
  assert.equal(probed.length, 2);

  assert.match(res.nextText, /id: 'multi_missing_dur'[\s\S]*?tags: \['ambience'\],\n {4}durationSec: 4\.500000,\n {2}\},/);
  assert.match(
    res.nextText,
    /\{ id: 'single_missing_dur', file: 'ambience\/two\.mp3', preload: true, loopable: true, durationSec: 19\.826939 \},/
  );
  assert.match(res.nextText, /id: 'already_has_dur', file: 'ambience\/existing\.mp3', durationSec: 12\.345000/);

  const secondPass = syncSoundscapeAssetDurations({
    assetsPath,
    soundsDir,
    searchDir: srcDir,
    probeDuration: () => {
      throw new Error('Should not re-probe assets that already have durationSec');
    },
  });
  assert.equal(secondPass.updated.length, 0);
  assert.equal(secondPass.missing.length, 1);
  assert.equal(secondPass.unused.length, 3);
  assert.equal(secondPass.wroteFile, false);
});
