import type { AssetDefinition } from '../types';

export interface AssetCacheStatus {
  loaded: number;
  pending: number;
  failed: string[];
}

export type AssetUrlResolver = (assetFile: string) => string | null;

export class WebAudioAssetCache {
  private readonly resolveAssetUrl: AssetUrlResolver;
  private readonly downloads = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly downloadAbort = new AbortController();
  private readonly decodedBuffers = new Map<string, AudioBuffer>();
  private readonly loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private readonly failedAssets = new Set<string>();

  constructor(resolveAssetUrl: AssetUrlResolver) {
    this.resolveAssetUrl = resolveAssetUrl;
  }

  get(assetFile: string): AudioBuffer | null {
    return this.decodedBuffers.get(assetFile) ?? null;
  }

  has(assetFile: string): boolean {
    return this.decodedBuffers.has(assetFile);
  }

  clearFailed(assetFile?: string): void {
    if (assetFile) {
      this.failedAssets.delete(assetFile);
      this.decodedBuffers.delete(assetFile);
    } else {
      this.failedAssets.clear();
    }
  }

  status(): AssetCacheStatus {
    return {
      loaded: this.decodedBuffers.size,
      pending: this.loadingPromises.size,
      failed: Array.from(this.failedAssets),
    };
  }

  fetchBytes(assetFile: string): Promise<ArrayBuffer | null> {
    const pending = this.downloads.get(assetFile);
    if (pending) return pending;
    const url = this.resolveAssetUrl(assetFile);
    if (!url || typeof fetch !== 'function') {
      this.failedAssets.add(assetFile);
      return Promise.resolve(null);
    }
    const request = fetch(url, { signal: this.downloadAbort.signal })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.arrayBuffer();
      })
      .catch(() => {
        if (!this.downloadAbort.signal.aborted) this.failedAssets.add(assetFile);
        return null;
      });
    this.downloads.set(assetFile, request);
    return request;
  }

  load(ctx: AudioContext | null, asset: AssetDefinition): Promise<AudioBuffer | null> {
    if (!ctx || asset.procedural || asset.placeholder) return Promise.resolve(null);
    const cached = this.decodedBuffers.get(asset.file);
    if (cached) return Promise.resolve(cached);
    if (this.failedAssets.has(asset.file)) return Promise.resolve(null);

    const inFlight = this.loadingPromises.get(asset.file);
    if (inFlight) return inFlight;

    const p = this.fetchBytes(asset.file)
      .then(bytes => bytes && ctx.decodeAudioData(bytes))
      .then((decoded) => {
        if (!decoded || this.downloadAbort.signal.aborted) return null;
        this.decodedBuffers.set(asset.file, decoded);
        return decoded;
      })
      .catch(() => {
        this.failedAssets.add(asset.file);
        return null;
      })
      .finally(() => {
        this.downloads.delete(asset.file);
        this.loadingPromises.delete(asset.file);
      });

    this.loadingPromises.set(asset.file, p);
    return p;
  }

  dispose(): void {
    this.downloadAbort.abort();
    this.downloads.clear();
    this.decodedBuffers.clear();
  }
}
