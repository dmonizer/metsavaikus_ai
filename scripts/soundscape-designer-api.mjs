import {
  createReadStream,
  existsSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { probeAudioDurationSec } from './sync-soundscape-durations.mjs';

const ALLOWED_CONFIG_FILES = new Set([
  'assets.ts',
  'sounds.ts',
  'biomes.ts',
  'buses.ts',
  'materials.ts',
  'acoustics.ts',
  'disturbances.ts',
  'music.ts',
  'index.ts',
]);

const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.flac', '.m4a', '.webm']);

const CONTENT_TYPES = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.webm': 'audio/webm',
};

function isInsideDir(baseDir, candidatePath) {
  const resolvedBase = resolve(baseDir);
  const resolvedCandidate = resolve(candidatePath);
  return resolvedCandidate === resolvedBase || resolvedCandidate.startsWith(resolvedBase + sep);
}

function writeFileAtomic(targetPath, content) {
  const tmpPath = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
  try {
    writeFileSync(tmpPath, content, 'utf8');
    renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (existsSync(tmpPath)) unlinkSync(tmpPath);
    } catch {
      return;
    }
    throw err;
  }
}

export function listSoundAssetFiles(soundsDir) {
  const entries = [];
  if (!existsSync(soundsDir)) return entries;

  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name === 'RAW') continue;
        walk(join(dir, entry.name));
        continue;
      }
      const ext = extname(entry.name).toLowerCase();
      if (!AUDIO_EXTENSIONS.has(ext)) continue;
      const fullPath = join(dir, entry.name);
      const stat = statSync(fullPath);
      const relPath = relative(soundsDir, fullPath).split(sep).join('/');
      entries.push({
        path: relPath,
        sizeBytes: stat.size,
        ext,
      });
    }
  };

  walk(soundsDir);
  entries.sort((a, b) => a.path.localeCompare(b.path));
  return entries;
}

function readRequestJson(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolveBody(raw ? JSON.parse(raw) : {});
      } catch (err) {
        rejectBody(err);
      }
    });
    req.on('error', rejectBody);
  });
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export function createSoundscapeDesignerMiddleware(repoRoot, options = {}) {
  const configDir = resolve(repoRoot, 'src/config/soundscape');
  const soundsDir = resolve(repoRoot, 'src/assets/sounds');
  const loadConfigFromDisk = options.loadConfigFromDisk;

  return async (req, res, next) => {
    const rawUrl = req.url || '/';
    const urlObj = new URL(rawUrl, 'http://localhost');
    const pathname = urlObj.pathname;

    if (pathname === '/' || pathname === '/index.html') {
      req.url = '/soundscape-designer.html';
      next();
      return;
    }

    if (pathname === '/api/soundscape/health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        mode: 'local-disk',
        canReloadFromDisk: typeof loadConfigFromDisk === 'function',
        configDir,
      });
      return;
    }

    if (pathname === '/api/soundscape/config' && req.method === 'GET') {
      if (typeof loadConfigFromDisk !== 'function') {
        sendJson(res, 501, { ok: false, error: 'Live disk reload handler is not configured' });
        return;
      }
      try {
        const config = await loadConfigFromDisk();
        sendJson(res, 200, { ok: true, config });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/soundscape/audio-files' && req.method === 'GET') {
      try {
        const files = listSoundAssetFiles(soundsDir);
        sendJson(res, 200, { ok: true, files });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/soundscape/probe-duration' && req.method === 'POST') {
      try {
        const body = await readRequestJson(req);
        const rawPaths = Array.isArray(body.files)
          ? body.files
          : typeof body.file === 'string'
            ? [body.file]
            : [];
        const durations = {};
        const errors = {};
        for (const relPath of rawPaths) {
          if (typeof relPath !== 'string' || !relPath.trim()) continue;
          const targetPath = resolve(soundsDir, relPath);
          if (!isInsideDir(soundsDir, targetPath) || !existsSync(targetPath)) {
            errors[relPath] = 'File not found';
            continue;
          }
          try {
            const sec = probeAudioDurationSec(targetPath);
            durations[relPath] = Number(sec.toFixed(6));
          } catch (err) {
            errors[relPath] = err instanceof Error ? err.message : String(err);
          }
        }
        sendJson(res, 200, { ok: true, durations, errors });
      } catch (err) {
        sendJson(res, 400, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname === '/api/soundscape/save' && req.method === 'POST') {
      try {
        const body = await readRequestJson(req);
        const files = body?.files;
        if (!files || typeof files !== 'object') {
          sendJson(res, 400, { ok: false, error: 'Missing files map' });
          return;
        }
        const entries = Object.entries(files);
        for (const [fileName, content] of entries) {
          if (!ALLOWED_CONFIG_FILES.has(fileName) || typeof content !== 'string') {
            sendJson(res, 400, { ok: false, error: `Disallowed config file: ${fileName}` });
            return;
          }
          const targetPath = resolve(configDir, fileName);
          if (!isInsideDir(configDir, targetPath)) {
            sendJson(res, 400, { ok: false, error: `Invalid file path: ${fileName}` });
            return;
          }
        }

        const written = [];
        let bytesWritten = 0;
        for (const [fileName, content] of entries) {
          const targetPath = resolve(configDir, fileName);
          writeFileAtomic(targetPath, content);
          written.push(fileName);
          bytesWritten += Buffer.byteLength(content, 'utf8');
        }
        sendJson(res, 200, {
          ok: true,
          written,
          bytesWritten,
          savedAt: new Date().toISOString(),
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (pathname.startsWith('/api/soundscape/audio/') && req.method === 'GET') {
      const encodedRel = pathname.slice('/api/soundscape/audio/'.length);
      const relPath = decodeURIComponent(encodedRel);
      const targetPath = resolve(soundsDir, relPath);
      if (!isInsideDir(soundsDir, targetPath) || !existsSync(targetPath)) {
        res.statusCode = 404;
        res.end('Audio file not found');
        return;
      }
      const stat = statSync(targetPath);
      const ext = extname(targetPath).toLowerCase();
      res.statusCode = 200;
      res.setHeader('Content-Type', CONTENT_TYPES[ext] ?? 'application/octet-stream');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'no-cache');
      createReadStream(targetPath).pipe(res);
      return;
    }

    next();
  };
}
