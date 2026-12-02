import { parseDistanceM, parseDurationMs, SeededRng } from '../clocks';
import type {
  AssetDefinition,
  RangeInput,
  SoundDefinition,
  SpatialQueryProvider,
  Vector3,
  WorldContext,
} from '../types';

export interface SpawnPlacement {
  ok: boolean;
  pos: Vector3 | null;
}

export interface VoiceLevels {
  baseVolume: number;
  pitch: number;
  fadeInSec: number;
  fadeOutSec: number;
}

export function resolveRange(value: RangeInput | undefined, fallback: number, rng: SeededRng): number {
  if (value === undefined) return fallback;
  if (typeof value === 'number') return value;
  return rng.range(value[0], value[1]);
}

export function resolveSpawnPosition(
  sound: SoundDefinition,
  world: WorldContext,
  rng: SeededRng,
  spatialQuery?: SpatialQueryProvider,
  explicitPos?: Vector3
): SpawnPlacement {
  if (explicitPos) {
    return { ok: true, pos: { ...explicitPos } };
  }
  const mode = sound.spatial.mode;
  if (mode === 'non_spatial' || mode === 'player_attached') {
    return { ok: true, pos: mode === 'player_attached' ? { ...world.listener.position } : null };
  }
  if (sound.spatial.onFeature && spatialQuery) {
    const minD = sound.spatial.spawnDistanceM ? parseDistanceM(sound.spatial.spawnDistanceM[0], 10) : 10;
    const maxD = sound.spatial.spawnDistanceM ? parseDistanceM(sound.spatial.spawnDistanceM[1], 100) : 100;
    const res = spatialQuery.findPointOnFeature(
      sound.spatial.onFeature,
      world.listener.position,
      minD,
      maxD,
      () => rng.next()
    );
    if (!res || !res.featureFound) {
      return { ok: false, pos: null };
    }
    return { ok: true, pos: res.position };
  }

  const [minD, maxD] = sound.spatial.spawnDistanceM
    ? [
        parseDistanceM(sound.spatial.spawnDistanceM[0], 8),
        parseDistanceM(sound.spatial.spawnDistanceM[1], 30),
      ]
    : [0, 0];
  if (maxD > 0) {
    const angle = rng.range(0, Math.PI * 2);
    const dist = rng.range(minD, maxD);
    const elev = resolveRange(sound.spatial.elevationOffsetM, 0, rng);
    return {
      ok: true,
      pos: {
        x: world.listener.position.x + Math.cos(angle) * dist,
        y: world.listener.position.y + elev,
        z: world.listener.position.z + Math.sin(angle) * dist,
      },
    };
  }

  return { ok: true, pos: { ...world.listener.position } };
}

export function resolveVoiceLevels(
  sound: SoundDefinition,
  asset: AssetDefinition,
  rng: SeededRng,
  options: { volumeScale: number; pitchScale: number; audition: boolean }
): VoiceLevels {
  const assetGainScale = asset.gainScale ?? 1;
  const rawBaseVolume = Math.max(
    0,
    resolveRange(sound.playback.volume, 0.7, rng) * options.volumeScale * assetGainScale
  );
  const baseVolume = options.audition ? Math.max(0.58 * assetGainScale, rawBaseVolume) : rawBaseVolume;
  const pitch = Math.max(0.25, resolveRange(sound.playback.pitch, 1.0, rng) * options.pitchScale);
  const fadeInSec = options.audition ? 0 : Math.max(0, parseDurationMs(sound.playback.fadeInMs, 0) / 1000);
  const fadeOutSec = Math.max(0.02, parseDurationMs(sound.playback.fadeOutMs, 200) / 1000);
  return { baseVolume, pitch, fadeInSec, fadeOutSec };
}
