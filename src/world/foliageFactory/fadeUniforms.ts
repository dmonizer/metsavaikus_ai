import type { TreeLodFadeBands } from '../../game/qualityGovernor';
import type { FadeUniformPair } from '../vegetation/foliageShaders';

export interface LayerFadeEnds {
  readonly bog: number;
  readonly bush: number;
  readonly understory: number;
  readonly boulder: number;
}

export interface LayerFadeDistances {
  readonly bog: number;
  readonly bush: number;
  readonly understory: number;
  readonly boulder: number;
}

export class FoliageFadeUniforms {
  readonly lod0In: FadeUniformPair = { start: { value: 50 }, end: { value: 56 } };
  readonly lod0Out: FadeUniformPair = { start: { value: 56 }, end: { value: 62 } };
  readonly lod1In: FadeUniformPair = { start: { value: 124 }, end: { value: 132 } };
  readonly lod1Out: FadeUniformPair = { start: { value: 132 }, end: { value: 140 } };
  readonly tree: FadeUniformPair = { start: { value: 184 }, end: { value: 226 } };
  readonly bog: FadeUniformPair = { start: { value: 114 }, end: { value: 150 } };
  readonly bush: FadeUniformPair = { start: { value: 88 }, end: { value: 124 } };
  readonly understory: FadeUniformPair = { start: { value: 54 }, end: { value: 86 } };
  readonly boulder: FadeUniformPair = { start: { value: 112 }, end: { value: 146 } };
  readonly grass: FadeUniformPair = { start: { value: 18 }, end: { value: 30 } };
  readonly shortGrass: FadeUniformPair = { start: { value: 14 }, end: { value: 26 } };
  readonly mossCarpet: FadeUniformPair = { start: { value: 16 }, end: { value: 28 } };
  readonly tallGrass: FadeUniformPair = { start: { value: 22 }, end: { value: 38 } };

  applyTreeLodBands(bands: TreeLodFadeBands, distances: LayerFadeDistances): LayerFadeEnds {
    this.set(this.lod0In, bands.lod0InStart, bands.lod0InEnd);
    this.set(this.lod0Out, bands.lod0OutStart, bands.lod0OutEnd);
    this.set(this.lod1In, bands.lod1InStart, bands.lod1InEnd);
    this.set(this.lod1Out, bands.lod1OutStart, bands.lod1OutEnd);
    this.set(this.tree, bands.treeFadeStart, bands.treeFadeEnd);
    const bogEnd = Math.min(distances.bog, bands.treeFadeEnd);
    this.set(this.bog, Math.max(24, bogEnd - 36), bogEnd);
    const bushEnd = Math.min(distances.bush, bands.treeFadeEnd);
    this.set(this.bush, Math.max(20, bushEnd - 36), bushEnd);
    const underEnd = Math.min(distances.understory, bands.treeFadeEnd);
    this.set(this.understory, Math.max(16, underEnd - 32), underEnd);
    const boulderEnd = Math.min(distances.boulder, bands.treeFadeEnd);
    this.set(this.boulder, Math.max(22, boulderEnd - 34), boulderEnd);
    return { bog: bogEnd, bush: bushEnd, understory: underEnd, boulder: boulderEnd };
  }

  private set(pair: FadeUniformPair, start: number, end: number): void {
    pair.start.value = start;
    pair.end.value = end;
  }
}
