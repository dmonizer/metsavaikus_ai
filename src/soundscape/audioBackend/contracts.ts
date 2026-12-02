import type { AssetDefinition, BusId, SpatialMode, Vector3 } from '../types';

export interface StartVoiceParams {
  instanceId: string;
  soundId: string;
  asset: AssetDefinition;
  busId: BusId;
  spatialMode: SpatialMode;
  position: Vector3 | null;
  referenceDistanceM: number;
  maximumDistanceM: number;
  rolloffFactor: number;
  gain: number;
  pitch: number;
  lowpassHz: number;
  loop: boolean;
  offsetSec: number;
}

export interface UpdateVoiceParams {
  gain: number;
  pitch: number;
  lowpassHz: number;
  position: Vector3 | null;
}

export interface BackendVoiceHandle {
  instanceId: string;
  durationSec: number;
  readonly isPendingLoad?: boolean;
  setPaused?(paused: boolean): void;
  stop(fadeSec: number): void;
}

export interface AssetLoadStatus {
  loaded: number;
  pending: number;
  failed: string[];
  procedural: number;
}

export interface AudioBackend {
  readonly kind: string;
  readonly unsupportedFeatures: readonly string[];
  preloadAssets(assets: readonly AssetDefinition[]): void;
  setListenerPose(position: Vector3, forward: Vector3): void;
  startVoice(params: StartVoiceParams): BackendVoiceHandle;
  updateVoice(handle: BackendVoiceHandle, params: UpdateVoiceParams): void;
  stopVoice(handle: BackendVoiceHandle, fadeSec: number): void;
  setMasterLimiter(enabled: boolean): void;
  getAssetStatus(): AssetLoadStatus;
  dispose(): void;
}
