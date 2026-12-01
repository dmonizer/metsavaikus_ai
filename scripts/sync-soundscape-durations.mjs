#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_ASSETS_PATH = join(REPO_ROOT, 'src/config/soundscape/assets.ts');
const DEFAULT_SOUNDS_DIR = join(REPO_ROOT, 'src/assets/sounds');
const DEFAULT_SEARCH_DIR = join(REPO_ROOT, 'src');

export function probeAudioDurationSec(filePath) {
  const output = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ],
    { encoding: 'utf8' }
  ).trim();
  const duration = Number.parseFloat(output);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`Invalid duration from ffprobe for ${filePath}: ${JSON.stringify(output)}`);
  }
  return duration;
}

function skipString(text, start) {
  const quote = text[start];
  let i = start + 1;
  while (i < text.length) {
    if (text[i] === '\\') {
      i += 2;
      continue;
    }
    if (text[i] === quote) return i + 1;
    i++;
  }
  return text.length;
}

function skipComment(text, start) {
  if (text[start + 1] === '/') {
    const nl = text.indexOf('\n', start + 2);
    return nl === -1 ? text.length : nl + 1;
  }
  if (text[start + 1] === '*') {
    const end = text.indexOf('*/', start + 2);
    return end === -1 ? text.length : end + 2;
  }
  return start;
}

function findAssetsArrayRange(sourceText) {
  const declMatch = /\bSOUNDSCAPE_ASSETS\b[\s\S]*?=/.exec(sourceText);
  if (!declMatch) return null;
  let i = declMatch.index + declMatch[0].length;
  while (i < sourceText.length) {
    const ch = sourceText[i];
    if (ch === '/' && (sourceText[i + 1] === '/' || sourceText[i + 1] === '*')) {
      i = skipComment(sourceText, i);
      continue;
    }
    if (ch === '[') {
      const start = i;
      let depth = 0;
      while (i < sourceText.length) {
        const c = sourceText[i];
        if (c === "'" || c === '"' || c === '`') {
          i = skipString(sourceText, i);
          continue;
        }
        if (c === '/' && (sourceText[i + 1] === '/' || sourceText[i + 1] === '*')) {
          i = skipComment(sourceText, i);
          continue;
        }
        if (c === '[') depth++;
        else if (c === ']') {
          depth--;
          if (depth === 0) return { start, end: i + 1 };
        }
        i++;
      }
      return null;
    }
    i++;
  }
  return null;
}

function findTopLevelObjectLiterals(sourceText, arrayStart, arrayEnd) {
  const objects = [];
  let i = arrayStart + 1;
  let objDepth = 0;
  let arrDepth = 0;
  let objStart = -1;

  while (i < arrayEnd - 1) {
    const ch = sourceText[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      i = skipString(sourceText, i);
      continue;
    }
    if (ch === '/' && (sourceText[i + 1] === '/' || sourceText[i + 1] === '*')) {
      i = skipComment(sourceText, i);
      continue;
    }
    if (ch === '[') arrDepth++;
    else if (ch === ']') arrDepth--;
    else if (ch === '{') {
      if (objDepth === 0 && arrDepth === 0) objStart = i;
      objDepth++;
    } else if (ch === '}') {
      objDepth--;
      if (objDepth === 0 && arrDepth === 0 && objStart >= 0) {
        objects.push({ start: objStart, end: i + 1 });
        objStart = -1;
      }
    }
    i++;
  }
  return objects;
}

function stripStringsAndComments(objText) {
  let out = '';
  let i = 0;
  while (i < objText.length) {
    const ch = objText[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = skipString(objText, i);
      out += ' '.repeat(end - i);
      i = end;
      continue;
    }
    if (ch === '/' && (objText[i + 1] === '/' || objText[i + 1] === '*')) {
      const end = skipComment(objText, i);
      out += objText.slice(i, end).replace(/[^\n]/g, ' ');
      i = end;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function parseAssetObjectFields(objText) {
  const masked = stripStringsAndComments(objText);
  const readStringProp = (name) => {
    const re = new RegExp(`\\b${name}\\s*:`, 'g');
    const match = re.exec(masked);
    if (!match) return null;
    let i = match.index + match[0].length;
    while (i < objText.length && /\s/.test(objText[i])) i++;
    const quote = objText[i];
    if (quote !== "'" && quote !== '"') return null;
    const end = skipString(objText, i);
    return objText.slice(i + 1, end - 1);
  };

  return {
    id: readStringProp('id'),
    file: readStringProp('file'),
    procedural: /\bprocedural\s*:\s*true\b/.test(masked),
    hasDuration: /\bdurationSec\s*:/.test(masked),
  };
}

function buildDurationInsertion(sourceText, objStart, objEnd, formattedDuration) {
  const objText = sourceText.slice(objStart, objEnd);
  let lastContentIdx = objEnd - 2;
  while (lastContentIdx > objStart && /\s/.test(sourceText[lastContentIdx])) {
    lastContentIdx--;
  }
  if (lastContentIdx <= objStart) return null;

  const isMultiline = objText.includes('\n');
  const hasTrailingComma = sourceText[lastContentIdx] === ',';

  if (isMultiline) {
    const lastLineStart = sourceText.lastIndexOf('\n', lastContentIdx) + 1;
    const indentMatch = sourceText.slice(lastLineStart, lastContentIdx).match(/^[ \t]*/);
    const indent = indentMatch ? indentMatch[0] : '    ';
    if (hasTrailingComma) {
      return {
        start: lastContentIdx + 1,
        end: lastContentIdx + 1,
        text: `\n${indent}durationSec: ${formattedDuration},`,
      };
    }
    return {
      start: lastContentIdx + 1,
      end: lastContentIdx + 1,
      text: `,\n${indent}durationSec: ${formattedDuration},`,
    };
  }

  if (hasTrailingComma) {
    return {
      start: lastContentIdx,
      end: objEnd - 1,
      text: `, durationSec: ${formattedDuration}, `,
    };
  }
  return {
    start: lastContentIdx + 1,
    end: objEnd - 1,
    text: `, durationSec: ${formattedDuration} `,
  };
}

function extractStringLiteralsFromCode(sourceText) {
  const literals = new Set();
  let i = 0;
  while (i < sourceText.length) {
    const ch = sourceText[i];
    if (ch === '/' && (sourceText[i + 1] === '/' || sourceText[i + 1] === '*')) {
      i = skipComment(sourceText, i);
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = skipString(sourceText, i);
      if (ch !== '`') {
        literals.add(sourceText.slice(i + 1, end - 1));
      }
      i = end;
      continue;
    }
    i++;
  }
  return literals;
}

function collectReferencedStringLiterals(searchDir, excludedFilePath) {
  const refs = new Set();
  if (!searchDir || !existsSync(searchDir)) return refs;
  const resolvedExcluded = resolve(excludedFilePath);
  const codeExtRe = /\.(ts|tsx|js|mjs|cjs)$/;
  const testFileRe = /\.test\.(ts|tsx|js|mjs|cjs)$/;

  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'assets') {
          continue;
        }
        walk(fullPath);
        continue;
      }
      if (!codeExtRe.test(entry.name) || testFileRe.test(entry.name)) continue;
      if (resolve(fullPath) === resolvedExcluded) continue;
      const text = readFileSync(fullPath, 'utf8');
      for (const lit of extractStringLiteralsFromCode(text)) {
        refs.add(lit);
      }
    }
  };

  walk(searchDir);
  return refs;
}

export function syncSoundscapeAssetDurations({
  assetsPath = DEFAULT_ASSETS_PATH,
  soundsDir = DEFAULT_SOUNDS_DIR,
  searchDir = DEFAULT_SEARCH_DIR,
  dryRun = false,
  probeDuration = probeAudioDurationSec,
} = {}) {
  const sourceText = readFileSync(assetsPath, 'utf8');
  const arrayRange = findAssetsArrayRange(sourceText);
  if (!arrayRange) {
    throw new Error(`Could not find SOUNDSCAPE_ASSETS array in ${assetsPath}`);
  }

  const objects = findTopLevelObjectLiterals(sourceText, arrayRange.start, arrayRange.end);
  const referencedStrings = collectReferencedStringLiterals(searchDir, assetsPath);
  const edits = [];
  const updated = [];
  const missing = [];
  const unused = [];
  const probeErrors = [];
  let checkedFileAssets = 0;

  for (const obj of objects) {
    const objText = sourceText.slice(obj.start, obj.end);
    const { id, file, procedural, hasDuration } = parseAssetObjectFields(objText);
    const isProcedural = procedural || !file || file.startsWith('procedural:');

    if (id && !referencedStrings.has(id)) {
      unused.push({ id, file: file ?? '', procedural: isProcedural });
    }

    if (isProcedural) continue;
    checkedFileAssets++;

    const assetLabel = id ?? file;
    const fullPath = join(soundsDir, file);
    if (!existsSync(fullPath)) {
      missing.push({ id: assetLabel, file, fullPath });
      continue;
    }

    if (hasDuration) continue;

    try {
      const durationSec = probeDuration(fullPath);
      const formatted = durationSec.toFixed(6);
      const edit = buildDurationInsertion(sourceText, obj.start, obj.end, formatted);
      if (edit) {
        edits.push(edit);
        updated.push({ id: assetLabel, file, durationSec, formatted });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      probeErrors.push({ id: assetLabel, file, message });
    }
  }

  edits.sort((a, b) => b.start - a.start);
  let nextText = sourceText;
  for (const edit of edits) {
    nextText = nextText.slice(0, edit.start) + edit.text + nextText.slice(edit.end);
  }

  const wroteFile = !dryRun && nextText !== sourceText;
  if (wroteFile) {
    writeFileSync(assetsPath, nextText, 'utf8');
  }

  return {
    checkedFileAssets,
    updated,
    missing,
    unused,
    probeErrors,
    wroteFile,
    nextText,
  };
}

function parseCliArgs(argv) {
  const opts = {
    assetsPath: DEFAULT_ASSETS_PATH,
    soundsDir: DEFAULT_SOUNDS_DIR,
    searchDir: DEFAULT_SEARCH_DIR,
    dryRun: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--assets' && argv[i + 1]) {
      opts.assetsPath = resolve(argv[++i]);
    } else if (arg === '--sounds-dir' && argv[i + 1]) {
      opts.soundsDir = resolve(argv[++i]);
    } else if (arg === '--search-dir' && argv[i + 1]) {
      opts.searchDir = resolve(argv[++i]);
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage: node scripts/sync-soundscape-durations.mjs [--dry-run] [--assets <path>] [--sounds-dir <dir>] [--search-dir <dir>]'
      );
      process.exit(0);
    }
  }
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const opts = parseCliArgs(process.argv.slice(2));
  const result = syncSoundscapeAssetDurations(opts);
  const tag = opts.dryRun ? '[dry-run] ' : '';

  for (const item of result.updated) {
    console.log(`${tag}ADDED ${item.id}: ${item.formatted}s (${item.file})`);
  }
  for (const item of result.missing) {
    console.warn(`MISSING ${item.id}: ${item.file}`);
  }
  for (const item of result.unused) {
    console.warn(`UNUSED ${item.id}: ${item.file}`);
  }
  for (const item of result.probeErrors) {
    console.warn(`PROBE_ERROR ${item.id}: ${item.file} (${item.message})`);
  }

  console.log(
    `${tag}Checked ${result.checkedFileAssets} file assets: ${result.updated.length} updated, ${result.missing.length} missing, ${result.unused.length} unused.`
  );
}
