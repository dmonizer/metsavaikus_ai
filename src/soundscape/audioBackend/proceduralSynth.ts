import { disconnectQuietly, stopQuietly } from './audioNodes';
import type { StartVoiceParams } from './contracts';
import type { NoiseBuffers } from './noiseBuffers';

export function startProceduralSynth(
  ctx: AudioContext,
  params: StartVoiceParams,
  outFilter: BiquadFilterNode,
  noise: NoiseBuffers
): () => void {
  const kind = params.asset.proceduralKind ?? params.soundId;
  const now = ctx.currentTime;
  const nodes: AudioNode[] = [];

  const connectNoise = (pink: boolean, bpFreq: number, q: number, level: number, loop: boolean, durSec?: number) => {
    const buf = pink ? noise.pink : noise.white;
    if (!buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = loop;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(bpFreq, now);
    flt.Q.setValueAtTime(q, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, now);
    if (!loop && durSec) {
      g.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    }
    src.connect(flt).connect(g).connect(outFilter);
    src.start(now);
    if (!loop && durSec) src.stop(now + durSec + 0.02);
    nodes.push(src, flt, g);
  };

  if (kind.includes('wind') || kind.includes('forest_day') || kind.includes('forest_night') || kind.includes('marsh')) {
    connectNoise(true, kind.includes('wind_strong') ? 420 : 280, 0.7, 0.16, true);
  } else if (kind.includes('rain_tent')) {
    connectNoise(false, 940, 0.95, 0.22, true);
  } else if (kind.includes('rain_roof')) {
    connectNoise(false, 780, 1.1, 0.19, true);
  } else if (kind.includes('rain')) {
    connectNoise(false, 1750, 0.55, 0.2, true);
  } else if (kind.includes('swamp_mud_wade')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.5, Math.min(2.0, params.pitch)) : 1.0;
    const pinkBuf = noise.pink;
    if (pinkBuf) {
      const src = ctx.createBufferSource();
      src.buffer = pinkBuf;
      src.loop = false;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(220 * safePitch, now);
      bp.frequency.exponentialRampToValueAtTime(690 * safePitch, now + 0.12);
      bp.frequency.exponentialRampToValueAtTime(270 * safePitch, now + 0.34);
      bp.Q.setValueAtTime(4.2, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      src.connect(bp).connect(g).connect(outFilter);
      src.start(now);
      src.stop(now + 0.38);
      nodes.push(src, bp, g);
    }
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(145 * safePitch, now);
    thud.frequency.exponentialRampToValueAtTime(58, now + 0.16);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.14, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thud.connect(tg).connect(outFilter);
    thud.start(now);
    thud.stop(now + 0.2);
    nodes.push(thud, tg);
  } else if (kind.includes('water_swim_loop')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(2.0, params.pitch)) : 1.0;
    const pinkBuf = noise.pink;
    if (pinkBuf) {
      const strokeSrc = ctx.createBufferSource();
      strokeSrc.buffer = pinkBuf;
      strokeSrc.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(460, now);
      bp.Q.setValueAtTime(1.4, now);
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.82 * Math.max(0.75, safePitch), now);
      const lfoFreqGain = ctx.createGain();
      lfoFreqGain.gain.setValueAtTime(240, now);
      lfo.connect(lfoFreqGain).connect(bp.frequency);
      const strokeGain = ctx.createGain();
      strokeGain.gain.setValueAtTime(0.2, now);
      const lfoAmpGain = ctx.createGain();
      lfoAmpGain.gain.setValueAtTime(0.12, now);
      lfo.connect(lfoAmpGain).connect(strokeGain.gain);
      strokeSrc.connect(bp).connect(strokeGain).connect(outFilter);
      strokeSrc.start(now);
      lfo.start(now);
      nodes.push(strokeSrc, bp, lfo, lfoFreqGain, lfoAmpGain, strokeGain);

      const subSrc = ctx.createBufferSource();
      subSrc.buffer = pinkBuf;
      subSrc.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(170, now);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.18, now);
      subSrc.connect(lp).connect(subGain).connect(outFilter);
      subSrc.start(now);
      nodes.push(subSrc, lp, subGain);
    }
  } else if (kind.includes('water_plunge_splash')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(1.6, params.pitch)) : 1.0;
    const whiteBuf = noise.white;
    const pinkBuf = noise.pink;

    const cav = ctx.createOscillator();
    cav.type = 'sine';
    cav.frequency.setValueAtTime(165 * safePitch, now);
    cav.frequency.exponentialRampToValueAtTime(52 * safePitch, now + 0.19);
    const cavGain = ctx.createGain();
    cavGain.gain.setValueAtTime(0.32, now);
    cavGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    cav.connect(cavGain).connect(outFilter);
    cav.start(now);
    cav.stop(now + 0.26);
    nodes.push(cav, cavGain);

    if (pinkBuf) {
      const surge = ctx.createBufferSource();
      surge.buffer = pinkBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250 * safePitch, now);
      bp.frequency.exponentialRampToValueAtTime(340, now + 0.65);
      bp.Q.value = 0.75;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.01, now);
      sg.gain.linearRampToValueAtTime(0.46, now + 0.035);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      surge.connect(bp).connect(sg).connect(outFilter);
      surge.start(now);
      surge.stop(now + 0.88);
      nodes.push(surge, bp, sg);
    }

    if (whiteBuf) {
      const spray = ctx.createBufferSource();
      spray.buffer = whiteBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2900 * safePitch, now + 0.02);
      hp.frequency.exponentialRampToValueAtTime(1150, now + 0.95);
      hp.Q.value = 1.1;
      const spg = ctx.createGain();
      spg.gain.setValueAtTime(0.001, now);
      spg.gain.linearRampToValueAtTime(0.24, now + 0.06);
      spg.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      spray.connect(hp).connect(spg).connect(outFilter);
      spray.start(now + 0.015);
      spray.stop(now + 1.08);
      nodes.push(spray, hp, spg);
    }
  } else if (kind.includes('fall_land_mud')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(1.6, params.pitch)) : 1.0;
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(125 * safePitch, now);
    thud.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.28, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thud.connect(tg).connect(outFilter);
    thud.start(now);
    thud.stop(now + 0.24);
    nodes.push(thud, tg);
    if (noise.pink) {
      const squelch = ctx.createBufferSource();
      squelch.buffer = noise.pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420 * safePitch, now);
      bp.frequency.exponentialRampToValueAtTime(980 * safePitch, now + 0.11);
      bp.frequency.exponentialRampToValueAtTime(240, now + 0.42);
      bp.Q.value = 2.0;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.34, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      squelch.connect(bp).connect(sg).connect(outFilter);
      squelch.start(now);
      squelch.stop(now + 0.48);
      nodes.push(squelch, bp, sg);
    }
  } else if (kind.includes('fall_land_wood')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(1.6, params.pitch)) : 1.0;
    const plank = ctx.createOscillator();
    plank.type = 'triangle';
    plank.frequency.setValueAtTime(158 * safePitch, now);
    plank.frequency.exponentialRampToValueAtTime(52, now + 0.15);
    const pg = ctx.createGain();
    pg.gain.setValueAtTime(0.36, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    plank.connect(pg).connect(outFilter);
    plank.start(now);
    plank.stop(now + 0.26);
    nodes.push(plank, pg);
    if (noise.pink) {
      const rattle = ctx.createBufferSource();
      rattle.buffer = noise.pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(720 * safePitch, now);
      bp.Q.value = 1.6;
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.18, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      rattle.connect(bp).connect(rg).connect(outFilter);
      rattle.start(now);
      rattle.stop(now + 0.2);
      nodes.push(rattle, bp, rg);
    }
  } else if (kind.includes('fall_land_stone')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(1.6, params.pitch)) : 1.0;
    const clack = ctx.createOscillator();
    clack.type = 'triangle';
    clack.frequency.setValueAtTime(240 * safePitch, now);
    clack.frequency.exponentialRampToValueAtTime(78, now + 0.08);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.28, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    clack.connect(cg).connect(outFilter);
    clack.start(now);
    clack.stop(now + 0.13);
    nodes.push(clack, cg);
    if (noise.white) {
      const grit = ctx.createBufferSource();
      grit.buffer = noise.white;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 * safePitch, now);
      bp.Q.value = 0.9;
      const gg = ctx.createGain();
      gg.gain.setValueAtTime(0.26, now);
      gg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      grit.connect(bp).connect(gg).connect(outFilter);
      grit.start(now);
      grit.stop(now + 0.25);
      nodes.push(grit, bp, gg);
    }
  } else if (kind.includes('fall_land_soft')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(1.6, params.pitch)) : 1.0;
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(112 * safePitch, now);
    thump.frequency.exponentialRampToValueAtTime(44, now + 0.13);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.26, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    thump.connect(tg).connect(outFilter);
    thump.start(now);
    thump.stop(now + 0.19);
    nodes.push(thump, tg);
    if (noise.pink) {
      const brush = ctx.createBufferSource();
      brush.buffer = noise.pink;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150 * safePitch, now);
      bp.Q.value = 0.85;
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.18, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      brush.connect(bp).connect(bg).connect(outFilter);
      brush.start(now);
      brush.stop(now + 0.26);
      nodes.push(brush, bp, bg);
    }
  } else if (kind.includes('campfire')) {
    if (noise.pink) {
      const bed = ctx.createBufferSource();
      bed.buffer = noise.pink;
      bed.loop = params.loop;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(320, now);
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.22, now);
      bed.connect(lp).connect(bg).connect(outFilter);
      bed.start(now);
      if (!params.loop) bed.stop(now + 1.5);
      nodes.push(bed, lp, bg);
    }
    if (noise.white) {
      const crackle = ctx.createBufferSource();
      crackle.buffer = noise.white;
      crackle.loop = params.loop;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2600, now);
      bp.Q.setValueAtTime(1.8, now);
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.14, now);
      const lfo = ctx.createOscillator();
      lfo.type = 'triangle';
      lfo.frequency.setValueAtTime(9.5, now);
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0.11, now);
      lfo.connect(lg).connect(cg.gain);
      crackle.connect(bp).connect(cg).connect(outFilter);
      crackle.start(now);
      lfo.start(now);
      if (!params.loop) {
        crackle.stop(now + 1.5);
        lfo.stop(now + 1.5);
      }
      nodes.push(crackle, bp, cg, lfo, lg);
    }
  } else if (kind.includes('water_trickling') || kind.includes('river')) {
    connectNoise(false, 2400, 1.5, 0.14, params.loop, params.loop ? undefined : 0.9);
  } else if (kind.includes('breathing')) {
    connectNoise(true, kind.includes('exhausted') ? 760 : 540, 1.2, 0.16, true);
  } else if (kind.includes('stone_impact')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(1.6, params.pitch)) : 1.0;
    const clack = ctx.createOscillator();
    clack.type = 'triangle';
    clack.frequency.setValueAtTime(320 * safePitch, now);
    clack.frequency.exponentialRampToValueAtTime(95, now + 0.08);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.28, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    clack.connect(cg).connect(outFilter);
    clack.start(now);
    clack.stop(now + 0.14);
    nodes.push(clack, cg);
    connectNoise(false, 2400 * safePitch, 1.0, 0.24, false, 0.18);
  } else if (kind.includes('metal_impact')) {
    const safePitch = Number.isFinite(params.pitch) ? Math.max(0.6, Math.min(1.6, params.pitch)) : 1.0;
    for (const [freq, amp, decay] of [
      [620, 0.2, 0.36],
      [1290, 0.14, 0.28],
      [2040, 0.09, 0.22],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * safePitch, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + decay);
      osc.connect(g).connect(outFilter);
      osc.start(now);
      osc.stop(now + decay + 0.02);
      nodes.push(osc, g);
    }
  } else if (kind.includes('wooden_floor') || kind.includes('wood_impact') || kind.includes('hollow_crate')) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(kind.includes('hollow') ? 195 : 132, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.3, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(outFilter);
    osc.start(now);
    osc.stop(now + 0.2);
    nodes.push(osc, g);
    if (kind.includes('hollow')) {
      connectNoise(true, 560, 1.6, 0.18, false, 0.16);
    }
  } else if (kind.includes('creak') || kind.includes('door')) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.linearRampToValueAtTime(215, now + 0.22);
    osc.frequency.linearRampToValueAtTime(125, now + 0.45);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 620;
    flt.Q.value = 2.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(flt).connect(g).connect(outFilter);
    osc.start(now);
    osc.stop(now + 0.5);
    nodes.push(osc, flt, g);
  } else if (kind.includes('gunshot') || kind.includes('thunder')) {
    connectNoise(false, kind.includes('thunder') ? 160 : 950, 0.6, 0.55, false, kind.includes('thunder') ? 1.8 : 0.45);
  } else if (kind.includes('cricket')) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(4250, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    for (let p = 0; p < 3; p++) {
      const t0 = now + p * 0.18;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    }
    osc.connect(g).connect(outFilter);
    osc.start(now);
    osc.stop(now + 0.62);
    nodes.push(osc, g);
  } else if (kind.includes('insect')) {
    const carrier = ctx.createOscillator();
    carrier.type = 'sawtooth';
    carrier.frequency.setValueAtTime(510, now);
    carrier.frequency.linearRampToValueAtTime(590, now + 0.45);
    carrier.frequency.linearRampToValueAtTime(475, now + 1.0);
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(24, now);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(32, now);
    lfo.connect(lg).connect(carrier.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, now);
    bp.Q.setValueAtTime(1.4, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.12);
    g.gain.setValueAtTime(0.14, now + 0.85);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    carrier.connect(bp).connect(g).connect(outFilter);
    carrier.start(now);
    lfo.start(now);
    carrier.stop(now + 1.22);
    lfo.stop(now + 1.22);
    nodes.push(carrier, lfo, lg, bp, g);
  } else if (kind.includes('rustle')) {
    connectNoise(true, 1650, 0.85, 0.22, false, 0.26);
  } else if (kind === 'ui' || kind.includes('ui_click')) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.045);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(outFilter);
    osc.start(now);
    osc.stop(now + 0.07);
    nodes.push(osc, g);
  } else if (kind.includes('music')) {
    for (const [freq, amp] of [
      [146.83, 0.11],
      [220.0, 0.08],
      [349.23, 0.05],
    ]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(amp, now);
      osc.connect(lp).connect(g).connect(outFilter);
      osc.start(now);
      nodes.push(osc, lp, g);
    }
  } else {
    connectNoise(false, 980, 1.0, 0.18, false, 0.18);
  }

  return () => {
    for (const node of nodes) {
      if ('stop' in node && typeof (node as AudioBufferSourceNode).stop === 'function') {
        stopQuietly(node as AudioBufferSourceNode);
      }
      disconnectQuietly(node);
    }
    outFilter.disconnect();
  };
}
