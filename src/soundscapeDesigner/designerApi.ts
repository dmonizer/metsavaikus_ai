import type { SoundscapeConfig } from '../soundscape/types';
import type { DiskAudioFile } from './configHelpers';
import type { SoundscapeConfigFileName } from './configSerializer';

export interface DesignerApiHealth {
  available: boolean;
  canReloadFromDisk: boolean;
  configDir?: string;
}

export interface ProbeDurationsResult {
  durations: Record<string, number>;
  errors: Record<string, string>;
}

export interface SaveConfigFilesResult {
  ok: boolean;
  written?: string[];
  bytesWritten?: number;
  savedAt?: string;
  error?: string;
}

export function buildDesignerAudioUrl(relativeFile: string): string {
  const encoded = relativeFile
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `/api/soundscape/audio/${encoded}`;
}

export async function checkDesignerApiHealth(): Promise<DesignerApiHealth> {
  try {
    const res = await fetch('/api/soundscape/health');
    if (!res.ok) return { available: false, canReloadFromDisk: false };
    const data = (await res.json()) as {
      ok?: boolean;
      canReloadFromDisk?: boolean;
      configDir?: string;
    };
    return {
      available: Boolean(data.ok),
      canReloadFromDisk: Boolean(data.canReloadFromDisk),
      configDir: data.configDir,
    };
  } catch {
    return { available: false, canReloadFromDisk: false };
  }
}

export async function fetchConfigFromDisk(): Promise<SoundscapeConfig> {
  const res = await fetch('/api/soundscape/config', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to load config from disk (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { ok?: boolean; config?: SoundscapeConfig; error?: string };
  if (!data.ok || !data.config) {
    throw new Error(data.error ?? 'Unexpected config response');
  }
  return data.config;
}

export async function fetchDiskAudioFiles(): Promise<DiskAudioFile[]> {
  const res = await fetch('/api/soundscape/audio-files');
  if (!res.ok) {
    throw new Error(`Failed to scan audio files (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { ok?: boolean; files?: DiskAudioFile[]; error?: string };
  if (!data.ok || !Array.isArray(data.files)) {
    throw new Error(data.error ?? 'Unexpected audio-files response');
  }
  return data.files;
}

export async function probeAudioFileDurations(files: readonly string[]): Promise<ProbeDurationsResult> {
  const res = await fetch('/api/soundscape/probe-duration', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files }),
  });
  if (!res.ok) {
    throw new Error(`Duration probe failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as {
    ok?: boolean;
    durations?: Record<string, number>;
    errors?: Record<string, string>;
    error?: string;
  };
  if (!data.ok) {
    throw new Error(data.error ?? 'Duration probe error');
  }
  return {
    durations: data.durations ?? {},
    errors: data.errors ?? {},
  };
}

export async function saveConfigFilesToDisk(
  files: Partial<Record<SoundscapeConfigFileName, string>>
): Promise<SaveConfigFilesResult> {
  try {
    const res = await fetch('/api/soundscape/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files }),
    });
    const data = (await res.json()) as SaveConfigFilesResult;
    if (!res.ok) {
      return { ok: false, error: data.error ?? `HTTP ${res.status}` };
    }
    return data;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
