import type { SpatialClipKind } from './types';

const DEFAULT_SPATIAL_VARIANTS: Record<SpatialClipKind, string> = {
  bird: 'willow_warbler',
  cricket: 'field_cricket',
  insect: 'bog_mosquito',
};

export function defaultSpatialVariant(kind: SpatialClipKind): string {
  return DEFAULT_SPATIAL_VARIANTS[kind];
}

function createSpatialPanner(
  ctx: AudioContext,
  x: number,
  y: number,
  z: number,
  refDist: number,
  maxDist: number
): PannerNode | null {
  if (typeof ctx.createPanner !== 'function') return null;
  const panner = ctx.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = refDist;
  panner.maxDistance = maxDist;
  panner.rolloffFactor = 1.15;
  const now = ctx.currentTime;
  if (panner.positionX && typeof panner.positionX.setValueAtTime === 'function') {
    panner.positionX.setValueAtTime(x, now);
    panner.positionY.setValueAtTime(y, now);
    panner.positionZ.setValueAtTime(z, now);
  } else if (typeof panner.setPosition === 'function') {
    panner.setPosition(x, y, z);
  }
  return panner;
}

export function synthesizeSpatialBird(
  ctx: AudioContext,
  x: number,
  y: number,
  z: number,
  gainScale: number,
  onVoiceEnded: () => void
): string {
  const now = ctx.currentTime;
  const panner = createSpatialPanner(ctx, x, y, z, 5.5, 42);
  const out: AudioNode = panner ? panner : ctx.destination;
  if (panner) panner.connect(ctx.destination);

  const roll = Math.random();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  let endTime = now + 0.7;
  let variant = 'willow_warbler';


  if (roll < 0.34) {
    variant = 'great_tit';
    osc.type = 'sine';
    const hi = 3450 + Math.random() * 450;
    const lo = hi * 0.78;
    gain.gain.setValueAtTime(0.0001, now);
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.34;
      osc.frequency.setValueAtTime(hi, t0);
      gain.gain.linearRampToValueAtTime(0.07 * gainScale, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
      osc.frequency.setValueAtTime(lo, t0 + 0.15);
      gain.gain.linearRampToValueAtTime(0.062 * gainScale, t0 + 0.17);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.29);
    }
    endTime = now + 0.72;
  } else if (roll < 0.66) {
    variant = 'willow_warbler';
    osc.type = 'sine';
    const notes = 5;
    let baseF = 4150 + Math.random() * 480;
    gain.gain.setValueAtTime(0.0001, now);
    for (let i = 0; i < notes; i++) {
      const t0 = now + i * 0.135;
      osc.frequency.setValueAtTime(baseF, t0);
      osc.frequency.exponentialRampToValueAtTime(baseF * 0.89, t0 + 0.11);
      gain.gain.linearRampToValueAtTime(0.06 * gainScale * (1 - i * 0.08), t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.125);
      baseF *= 0.91;
    }
    endTime = now + notes * 0.14 + 0.08;
  } else if (roll < 0.84) {
    variant = 'cuckoo';
    osc.type = 'triangle';
    const f1 = 700 + Math.random() * 40;
    const f2 = f1 * 0.83;
    gain.gain.setValueAtTime(0.0001, now);
    osc.frequency.setValueAtTime(f1, now);
    gain.gain.linearRampToValueAtTime(0.075 * gainScale, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.frequency.setValueAtTime(f2, now + 0.28);
    gain.gain.linearRampToValueAtTime(0.068 * gainScale, now + 0.31);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
    endTime = now + 0.62;
  } else {
    variant = 'song_thrush';
    osc.type = 'sine';
    const f0 = 2350 + Math.random() * 420;
    gain.gain.setValueAtTime(0.0001, now);
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.21;
      osc.frequency.setValueAtTime(f0 * (1 + i * 0.05), t0);
      osc.frequency.exponentialRampToValueAtTime(f0 * (1.28 + i * 0.04), t0 + 0.12);
      gain.gain.linearRampToValueAtTime(0.065 * gainScale, t0 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
    }
    endTime = now + 0.72;
  }

  osc.connect(gain).connect(out);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
    panner?.disconnect();
    onVoiceEnded();
  };
  osc.start(now);
  osc.stop(endTime);
  return variant;
}

export function synthesizeSpatialCricket(
  ctx: AudioContext,
  x: number,
  y: number,
  z: number,
  gainScale: number,
  onVoiceEnded: () => void
): string {
  const now = ctx.currentTime;
  const panner = createSpatialPanner(ctx, x, y, z, 3.2, 26);
  const out: AudioNode = panner ? panner : ctx.destination;
  if (panner) panner.connect(ctx.destination);


  const carrier = ctx.createOscillator();
  carrier.type = 'sine';
  const baseFreq = 4250 + Math.random() * 620;
  carrier.frequency.setValueAtTime(baseFreq, now);

  const mod = ctx.createOscillator();
  mod.type = 'sine';
  mod.frequency.setValueAtTime(34 + Math.random() * 10, now);
  const modGain = ctx.createGain();
  modGain.gain.setValueAtTime(140, now);
  mod.connect(modGain).connect(carrier.frequency);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = baseFreq;
  filter.Q.value = 4.2;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);

  const chirps = 3 + Math.floor(Math.random() * 3);
  const chirpGap = 0.24 + Math.random() * 0.07;
  const peak = 0.045 * gainScale;
  for (let i = 0; i < chirps; i++) {
    const t0 = now + i * chirpGap;
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.018);
    gain.gain.setValueAtTime(peak * 0.88, t0 + 0.085);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.14);
  }
  const endTime = now + chirps * chirpGap + 0.06;

  carrier.connect(filter).connect(gain).connect(out);
  carrier.onended = () => {
    mod.disconnect();
    modGain.disconnect();
    carrier.disconnect();
    filter.disconnect();
    gain.disconnect();
    panner?.disconnect();
    onVoiceEnded();
  };
  mod.start(now);
  carrier.start(now);
  mod.stop(endTime);
  carrier.stop(endTime);

  return baseFreq > 4600 ? 'bush_cricket' : 'field_cricket';
}

export function synthesizeSpatialInsect(
  ctx: AudioContext,
  x: number,
  y: number,
  z: number,
  gainScale: number,
  onVoiceEnded: () => void
): string {
  const now = ctx.currentTime;
  const dur = 0.85 + Math.random() * 0.75;
  const panner = createSpatialPanner(ctx, x, y, z, 1.4, 14);
  const out: AudioNode = panner ? panner : ctx.destination;
  if (panner) {
    panner.connect(ctx.destination);
    const sweepX = x + (Math.random() - 0.5) * 3.4;
    const sweepY = y + (Math.random() - 0.4) * 0.7;
    const sweepZ = z + (Math.random() - 0.5) * 3.4;
    if (panner.positionX && typeof panner.positionX.linearRampToValueAtTime === 'function') {
      panner.positionX.linearRampToValueAtTime(sweepX, now + dur);
      panner.positionY.linearRampToValueAtTime(sweepY, now + dur);
      panner.positionZ.linearRampToValueAtTime(sweepZ, now + dur);
    }
  }


  const isHorsefly = Math.random() < 0.35;
  const baseHz = isHorsefly ? 240 + Math.random() * 65 : 490 + Math.random() * 145;

  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(baseHz, now);
  osc.frequency.linearRampToValueAtTime(baseHz * (0.93 + Math.random() * 0.18), now + dur * 0.5);
  osc.frequency.linearRampToValueAtTime(baseHz * 0.91, now + dur);

  const flutter = ctx.createOscillator();
  flutter.type = 'sine';
  flutter.frequency.value = isHorsefly ? 24 : 38;
  const flutterDepth = ctx.createGain();
  flutterDepth.gain.value = isHorsefly ? 14 : 26;
  flutter.connect(flutterDepth).connect(osc.frequency);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = baseHz * 2.1;
  filter.Q.value = 3.6;

  const gain = ctx.createGain();
  const peak = (isHorsefly ? 0.038 : 0.028) * gainScale;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(peak, now + dur * 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);

  osc.connect(filter).connect(gain).connect(out);
  osc.onended = () => {
    flutter.disconnect();
    flutterDepth.disconnect();
    osc.disconnect();
    filter.disconnect();
    gain.disconnect();
    panner?.disconnect();
    onVoiceEnded();
  };
  flutter.start(now);
  osc.start(now);
  flutter.stop(now + dur + 0.02);
  osc.stop(now + dur + 0.02);

  return isHorsefly ? 'horsefly' : 'bog_mosquito';
}
