import type { SoundEngineBuffers } from './audioBuffers';
import type { FootstepSurface } from './types';

export function playFabricRustleVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers,
  rising: boolean
): void {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buffers.waterNoise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(rising ? 950 : 1750, now);
  filter.frequency.exponentialRampToValueAtTime(rising ? 1850 : 880, now + 0.14);
  filter.Q.value = 1.4;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.09, now);
  gain.gain.exponentialRampToValueAtTime(0.003, now + 0.16);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  src.start(now);
}

export function playFootstepVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers,
  surface: FootstepSurface
): void {
  const now = ctx.currentTime;

  if (surface === 'wood') {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(135 + Math.random() * 28, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain).connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.1);
    return;
  }

  const buf =
    surface === 'water' || surface === 'swim'
      ? buffers.waterNoise
      : buffers.stepNoise;
  if (!buf) return;
  const dur = surface === 'swim' ? 0.16 : surface === 'water' ? 0.16 : 0.08;

  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  if (surface === 'swim') {
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340 + Math.random() * 90, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + dur * 0.65);
    filter.Q.value = 1.6;
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.008, now + dur);
  } else if (surface === 'water') {
    filter.type = 'bandpass';
    filter.frequency.value = 980 + Math.random() * 340;
    filter.Q.value = 1.1;
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.008, now + dur);
  } else if (surface === 'swamp') {
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240 + Math.random() * 60, now);
    filter.frequency.exponentialRampToValueAtTime(590 + Math.random() * 120, now + dur * 0.85);
    filter.Q.value = 3.8;
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + dur);
  } else {
    filter.type = 'lowpass';
    filter.frequency.value = surface === 'road' ? 1650 : 640;
    gain.gain.setValueAtTime(surface === 'road' ? 0.1 : 0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + dur);
  }

  src.connect(filter).connect(gain).connect(ctx.destination);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  src.start(now);
}

export function playImpactVoice(
  ctx: AudioContext,
  strength: number
): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(110 + Math.random() * 16, now);
  osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
  gain.gain.setValueAtTime(Math.min(0.26, 0.11 * strength), now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
  osc.connect(gain).connect(ctx.destination);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(now);
  osc.stop(now + 0.16);
}

export function playGatherMushroomVoice(
  ctx: AudioContext
): void {
  const now = ctx.currentTime;
  const osc1 = ctx.createOscillator();
  const gain1 = ctx.createGain();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(360 + Math.random() * 45, now);
  osc1.frequency.exponentialRampToValueAtTime(590, now + 0.11);
  gain1.gain.setValueAtTime(0.14, now);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
  osc1.connect(gain1).connect(ctx.destination);
  osc1.onended = () => {
    osc1.disconnect();
    gain1.disconnect();
  };
  osc1.start(now);
  osc1.stop(now + 0.2);

  const osc2 = ctx.createOscillator();
  const gain2 = ctx.createGain();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(720, now + 0.04);
  osc2.frequency.exponentialRampToValueAtTime(880, now + 0.16);
  gain2.gain.setValueAtTime(0.07, now + 0.04);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
  osc2.connect(gain2).connect(ctx.destination);
  osc2.onended = () => {
    osc2.disconnect();
    gain2.disconnect();
  };
  osc2.start(now + 0.04);
  osc2.stop(now + 0.23);
}

export function playThunderVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers
): void {
  const now = ctx.currentTime;
  const dur = 2.5;
  const src = ctx.createBufferSource();
  src.buffer = buffers.thunderNoise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(190, now);
  filter.frequency.linearRampToValueAtTime(55, now + dur - 0.1);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.42, now);
  gain.gain.exponentialRampToValueAtTime(0.01, now + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  src.start(now);
}

export function playDrinkSipVoice(
  ctx: AudioContext
): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(320, now);
  osc.frequency.exponentialRampToValueAtTime(520, now + 0.08);
  osc.frequency.exponentialRampToValueAtTime(240, now + 0.19);
  gain.gain.setValueAtTime(0.09, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
  osc.connect(gain).connect(ctx.destination);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(now);
  osc.stop(now + 0.22);
}

export function playEatCrunchVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers
): void {
  const now = ctx.currentTime;
  for (let i = 0; i < 2; i++) {
    const start = now + i * 0.12;
    const src = ctx.createBufferSource();
    src.buffer = buffers.stepNoise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1100 + i * 300;
    filter.Q.value = 1.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, start);
    gain.gain.exponentialRampToValueAtTime(0.004, start + 0.08);
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(start);
  }
}

export function playFireIgniteVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers,
  success: boolean
): void {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buffers.waterNoise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(success ? 1900 : 2800, now);
  filter.frequency.exponentialRampToValueAtTime(success ? 420 : 1200, now + 0.15);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(success ? 0.18 : 0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.004, now + 0.16);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  src.start(now);
}

export function playFireSparkBurstVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers
): void {
  const noiseBuf = buffers.stepNoise ?? buffers.waterNoise;
  if (!noiseBuf) return;
  const now = ctx.currentTime;

  const whoosh = ctx.createBufferSource();
  whoosh.buffer = noiseBuf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'bandpass';
  lp.frequency.setValueAtTime(750, now);
  lp.frequency.exponentialRampToValueAtTime(240, now + 0.28);
  lp.Q.value = 0.85;
  const wg = ctx.createGain();
  wg.gain.setValueAtTime(0.18, now);
  wg.gain.exponentialRampToValueAtTime(0.003, now + 0.3);
  whoosh.connect(lp).connect(wg).connect(ctx.destination);
  whoosh.onended = () => {
    whoosh.disconnect();
    lp.disconnect();
    wg.disconnect();
  };
  whoosh.start(now);

  const popOffsets = [0.01, 0.045, 0.09, 0.145, 0.21, 0.29];
  for (let i = 0; i < popOffsets.length; i++) {
    const start = now + popOffsets[i];
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800 + (i % 3) * 950;
    bp.Q.value = 2.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.095 - i * 0.01, start);
    g.gain.exponentialRampToValueAtTime(0.002, start + 0.045);
    src.connect(bp).connect(g).connect(ctx.destination);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    src.start(start);
  }
}

export function playFireLogCatchVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers
): void {
  const noiseBuf = buffers.waterNoise ?? buffers.stepNoise;
  if (!noiseBuf) return;
  const now = ctx.currentTime;

  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(420, now);
  filter.frequency.exponentialRampToValueAtTime(1150, now + 0.22);
  filter.frequency.exponentialRampToValueAtTime(340, now + 0.52);
  filter.Q.value = 0.9;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.004, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.14);
  gain.gain.exponentialRampToValueAtTime(0.003, now + 0.55);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  src.start(now);
}

export function playCookSizzleVoice(
  ctx: AudioContext,
  buffers: SoundEngineBuffers
): void {
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buffers.waterNoise;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 2400;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.004, now + 0.16);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.onended = () => {
    src.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  src.start(now);
}

export function playVomitRetchVoice(
  ctx: AudioContext
): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(165, now);
  osc.frequency.exponentialRampToValueAtTime(74, now + 0.34);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 340;
  gain.gain.setValueAtTime(0.14, now);
  gain.gain.exponentialRampToValueAtTime(0.002, now + 0.38);
  osc.connect(filter).connect(gain).connect(ctx.destination);
  osc.onended = () => {
    osc.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  osc.start(now);
  osc.stop(now + 0.4);
}
