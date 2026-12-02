import type { AssetDefinition, BusId, SpatialMode, Vector3 } from '../types';
import type {
  AssetLoadStatus,
  AudioBackend,
  BackendVoiceHandle,
  StartVoiceParams,
  UpdateVoiceParams,
} from './contracts';

export interface MockVoiceRecord {
  instanceId: string;
  soundId: string;
  assetId: string;
  busId: BusId;
  spatialMode: SpatialMode;
  initialPosition: Vector3 | null;
  lastPosition: Vector3 | null;
  gainHistory: number[];
  lowpassHistory: number[];
  pitchHistory: number[];
  stopped: boolean;
  paused?: boolean;
  pauseHistory?: boolean[];
  stopFadeSec: number | null;
  loop: boolean;
  offsetSec: number;
}

export class MockAudioBackend implements AudioBackend {
  readonly kind = 'mock';
  readonly unsupportedFeatures: readonly string[] = ['hardware_reverb_convolver'];
  records: MockVoiceRecord[] = [];
  listenerPositions: Vector3[] = [];
  listenerForwards: Vector3[] = [];
  missingAssets = new Set<string>();
  loadedAssets = new Set<string>();
  failedAssets = new Set<string>();
  limiterEnabled = true;
  disposed = false;

  preloadAssets(assets: readonly AssetDefinition[]): void {
    for (const a of assets) {
      if (this.missingAssets.has(a.id) || a.placeholder) {
        this.failedAssets.add(a.file);
      } else if (!a.procedural) {
        this.loadedAssets.add(a.file);
      }
    }
  }

  markAssetMissing(assetId: string): void {
    this.missingAssets.add(assetId);
  }

  setListenerPose(position: Vector3, forward: Vector3): void {
    this.listenerPositions.push({ ...position });
    this.listenerForwards.push({ ...forward });
  }

  startVoice(params: StartVoiceParams): BackendVoiceHandle {
    if (this.missingAssets.has(params.asset.id) || params.asset.placeholder) {
      this.failedAssets.add(params.asset.file);
    } else if (!params.asset.procedural) {
      this.loadedAssets.add(params.asset.file);
    }

    const rec: MockVoiceRecord = {
      instanceId: params.instanceId,
      soundId: params.soundId,
      assetId: params.asset.id,
      busId: params.busId,
      spatialMode: params.spatialMode,
      initialPosition: params.position ? { ...params.position } : null,
      lastPosition: params.position ? { ...params.position } : null,
      gainHistory: [params.gain],
      lowpassHistory: [params.lowpassHz],
      pitchHistory: [params.pitch],
      stopped: false,
      paused: false,
      pauseHistory: [false],
      stopFadeSec: null,
      loop: params.loop,
      offsetSec: params.offsetSec,
    };
    this.records.push(rec);

    return {
      instanceId: params.instanceId,
      durationSec: params.asset.durationSec ?? 2.0,
      isPendingLoad: false,
      setPaused: (paused: boolean) => {
        rec.paused = paused;
        rec.pauseHistory?.push(paused);
      },
      stop: (fadeSec: number) => {
        rec.stopped = true;
        rec.stopFadeSec = fadeSec;
      },
    };
  }

  updateVoice(handle: BackendVoiceHandle, params: UpdateVoiceParams): void {
    const rec = this.records.find((r) => r.instanceId === handle.instanceId);
    if (!rec || rec.stopped) return;
    rec.gainHistory.push(params.gain);
    rec.lowpassHistory.push(params.lowpassHz);
    rec.pitchHistory.push(params.pitch);
    if (params.position) rec.lastPosition = { ...params.position };
  }

  stopVoice(handle: BackendVoiceHandle, fadeSec: number): void {
    handle.stop(fadeSec);
  }

  setMasterLimiter(enabled: boolean): void {
    this.limiterEnabled = enabled;
  }

  getAssetStatus(): AssetLoadStatus {
    return {
      loaded: this.loadedAssets.size,
      pending: 0,
      failed: Array.from(this.failedAssets),
      procedural: 0,
    };
  }

  dispose(): void {
    for (const r of this.records) {
      r.stopped = true;
    }
    this.disposed = true;
  }
}
