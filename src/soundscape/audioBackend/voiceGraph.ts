import type { Vector3 } from '../types';
import { disconnectQuietly } from './audioNodes';
import type { StartVoiceParams } from './contracts';

export interface VoiceGraph {
  filterNode: BiquadFilterNode;
  gainNode: GainNode;
  pannerNode: PannerNode | null;
  disconnect(): void;
}

export function createVoiceGraph(
  ctx: AudioContext,
  destination: AudioNode,
  params: StartVoiceParams,
  now: number
): VoiceGraph {
  const filterNode = ctx.createBiquadFilter();
  filterNode.type = 'lowpass';
  filterNode.frequency.setValueAtTime(Math.max(200, Math.min(20000, params.lowpassHz)), now);

  const gainNode = ctx.createGain();
  const initialSafeGain = Number.isFinite(params.gain) ? Math.max(0.0001, Math.min(8.0, params.gain)) : 0.0001;
  gainNode.gain.setValueAtTime(initialSafeGain, now);

  let pannerNode: PannerNode | null = null;
  if (
    params.spatialMode !== 'non_spatial' &&
    params.spatialMode !== 'player_attached' &&
    params.position &&
    typeof ctx.createPanner === 'function'
  ) {
    pannerNode = ctx.createPanner();
    pannerNode.panningModel = 'HRTF';
    pannerNode.distanceModel = 'inverse';
    pannerNode.refDistance = Math.max(0.5, params.referenceDistanceM);
    pannerNode.maxDistance = Math.max(2, params.maximumDistanceM);
    pannerNode.rolloffFactor = params.rolloffFactor;
    setPannerPosition(pannerNode, params.position, now);
    filterNode.connect(gainNode).connect(pannerNode).connect(destination);
  } else {
    filterNode.connect(gainNode).connect(destination);
  }

  return {
    filterNode,
    gainNode,
    pannerNode,
    disconnect: () => disconnectQuietly(filterNode, gainNode, pannerNode),
  };
}

export function setPannerPosition(panner: PannerNode, position: Vector3, now: number): void {
  if (panner.positionX && typeof panner.positionX.setValueAtTime === 'function') {
    panner.positionX.setValueAtTime(position.x, now);
    panner.positionY.setValueAtTime(position.y, now);
    panner.positionZ.setValueAtTime(position.z, now);
  } else if (typeof panner.setPosition === 'function') {
    panner.setPosition(position.x, position.y, position.z);
  }
}
