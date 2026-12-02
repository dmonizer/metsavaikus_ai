export interface SoundEngineBuffers {
  ambientNoise: AudioBuffer;
  stepNoise: AudioBuffer;
  waterNoise: AudioBuffer;
  thunderNoise: AudioBuffer;
}

function createDecayingNoiseBuffer(
  ctx: AudioContext,
  durationSec: number,
  exponent: number
): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    samples[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, exponent);
  }
  return buffer;
}

export function createSoundEngineBuffers(ctx: AudioContext): SoundEngineBuffers {
  const ambientLength = ctx.sampleRate * 2;
  const ambientNoise = ctx.createBuffer(1, ambientLength, ctx.sampleRate);
  const ambientSamples = ambientNoise.getChannelData(0);
  for (let i = 0; i < ambientLength; i++) {
    ambientSamples[i] = Math.random() * 2 - 1;
  }

  return {
    ambientNoise,
    stepNoise: createDecayingNoiseBuffer(ctx, 0.08, 1.0),
    waterNoise: createDecayingNoiseBuffer(ctx, 0.16, 1.0),
    thunderNoise: createDecayingNoiseBuffer(ctx, 2.5, 1.45),
  };
}
