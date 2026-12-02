import { SeededRng } from '../clocks';
import type { AssetDefinition, SoundDefinition } from '../types';

export class AssetSelector {
  private lastAssetBySound = new Map<string, string>();
  private shuffleBags = new Map<string, number[]>();
  private sequentialIdx = new Map<string, number>();

  select(
    sound: SoundDefinition,
    assetsMap: ReadonlyMap<string, AssetDefinition>,
    rng: SeededRng
  ): AssetDefinition | null {
    const valid = sound.assets
      .map((ref) => ({ asset: assetsMap.get(ref.assetId), weight: ref.weight ?? 1 }))
      .filter((x): x is { asset: AssetDefinition; weight: number } => Boolean(x.asset));
    if (valid.length === 0) return null;
    if (valid.length === 1) {
      this.lastAssetBySound.set(sound.id, valid[0].asset.id);
      return valid[0].asset;
    }

    const mode = sound.playback.selection ?? 'weighted';
    const avoidRepeat = sound.playback.avoidConsecutiveRepetition ?? true;
    const prevId = this.lastAssetBySound.get(sound.id);

    let chosen: AssetDefinition;
    if (mode === 'sequential') {
      const idx = (this.sequentialIdx.get(sound.id) ?? 0) % valid.length;
      this.sequentialIdx.set(sound.id, idx + 1);
      chosen = valid[idx].asset;
    } else if (mode === 'shuffle_bag') {
      let bag = this.shuffleBags.get(sound.id);
      if (!bag || bag.length === 0) {
        bag = valid.map((_, i) => i);
        for (let i = bag.length - 1; i > 0; i--) {
          const j = rng.int(0, i);
          const tmp = bag[i];
          bag[i] = bag[j];
          bag[j] = tmp;
        }
        if (avoidRepeat && valid[bag[bag.length - 1]].asset.id === prevId && bag.length > 1) {
          const tmp = bag[bag.length - 1];
          bag[bag.length - 1] = bag[0];
          bag[0] = tmp;
        }
        this.shuffleBags.set(sound.id, bag);
      }
      const nextIdx = bag.pop()!;
      chosen = valid[nextIdx].asset;
    } else {
      const pool = avoidRepeat ? valid.filter((v) => v.asset.id !== prevId) : valid;
      const picked = rng.pickWeighted(pool.length > 0 ? pool : valid);
      chosen = picked!.asset;
    }

    this.lastAssetBySound.set(sound.id, chosen.id);
    return chosen;
  }
}
