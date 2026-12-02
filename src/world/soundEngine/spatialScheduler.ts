import { computeAmbientSoundscapeProfile } from './ambientProfiles';
import {
  defaultSpatialVariant,
  synthesizeSpatialBird,
  synthesizeSpatialCricket,
  synthesizeSpatialInsect,
} from './spatialVoices';
import type {
  AmbientSoundscapeProfile,
  SpatialAmbienceInput,
  SpatialAmbienceStats,
  SpatialAudioEvent,
  SpatialClipKind,
} from './types';

const MAX_CONCURRENT_SPATIAL_VOICES = 6;
const MAX_FRAME_STEP_SEC = 0.25;
const MIN_TRIGGER_RATE_PER_MIN = 0.1;

interface VoiceGraphOptions {
  context: AudioContext | null;
  muted: boolean;
}

export interface SpatialScheduleOptions extends VoiceGraphOptions {
  delegatedToSoundscape: boolean;
}

export class SpatialVoiceScheduler {
  private activeVoices = 0;
  private birdCooldownSec = 2.4;
  private cricketCooldownSec = 3.2;
  private insectCooldownSec = 4.8;
  private counts: Record<SpatialClipKind, number> = {
    bird: 0,
    cricket: 0,
    insect: 0,
  };
  private lastEvent: SpatialAudioEvent | null = null;
  private lastProfile: AmbientSoundscapeProfile = computeAmbientSoundscapeProfile(
    'forest',
    'clear',
    10,
    'outdoor'
  );
  private listenerX = 0;
  private listenerY = 1.65;
  private listenerZ = 0;

  updateListenerPosition(x: number, y: number, z: number): void {
    this.listenerX = x;
    this.listenerY = y;
    this.listenerZ = z;
  }

  update(dtSec: number, input: SpatialAmbienceInput, options: SpatialScheduleOptions): void {
    const clampedDt = Math.max(0, Math.min(MAX_FRAME_STEP_SEC, dtSec));
    const profile = computeAmbientSoundscapeProfile(
      input.biome,
      input.weather,
      input.hourOfDay,
      input.shelter
    );
    this.lastProfile = profile;

    if (options.delegatedToSoundscape) return;
    if (options.muted || clampedDt <= 0) return;

    this.birdCooldownSec -= clampedDt;
    this.cricketCooldownSec -= clampedDt;
    this.insectCooldownSec -= clampedDt;

    if (profile.birdRatePerMin > MIN_TRIGGER_RATE_PER_MIN && this.birdCooldownSec <= 0) {
      const meanInterval = 60 / profile.birdRatePerMin;
      this.birdCooldownSec = Math.max(1.8, meanInterval * (0.55 + Math.random() * 0.9));
      const angle = Math.random() * Math.PI * 2;
      const dist = 7 + Math.random() * 19;
      const x = input.listenerX + Math.cos(angle) * dist;
      const z = input.listenerZ + Math.sin(angle) * dist;
      const y = input.listenerY + 3.5 + Math.random() * 8.5;
      this.trigger('bird', x, y, z, profile.birdGain, input, options);
    }

    if (profile.cricketRatePerMin > MIN_TRIGGER_RATE_PER_MIN && this.cricketCooldownSec <= 0) {
      const meanInterval = 60 / profile.cricketRatePerMin;
      this.cricketCooldownSec = Math.max(1.4, meanInterval * (0.5 + Math.random() * 0.95));
      const angle = Math.random() * Math.PI * 2;
      const dist = 4 + Math.random() * 12;
      const x = input.listenerX + Math.cos(angle) * dist;
      const z = input.listenerZ + Math.sin(angle) * dist;
      const y = input.listenerY - 1.15;
      this.trigger('cricket', x, y, z, profile.cricketGain, input, options);
    }

    if (profile.insectRatePerMin > MIN_TRIGGER_RATE_PER_MIN && this.insectCooldownSec <= 0) {
      const meanInterval = 60 / profile.insectRatePerMin;
      this.insectCooldownSec = Math.max(2.6, meanInterval * (0.6 + Math.random() * 0.95));
      const angle = Math.random() * Math.PI * 2;
      const dist = 1.4 + Math.random() * 3.1;
      const x = input.listenerX + Math.cos(angle) * dist;
      const z = input.listenerZ + Math.sin(angle) * dist;
      const y = input.listenerY + (Math.random() - 0.35) * 0.9;
      this.trigger('insect', x, y, z, profile.insectGain, input, options);
    }
  }

  trigger(
    kind: SpatialClipKind,
    x: number,
    y: number,
    z: number,
    gainScale: number,
    contextInfo: Partial<Pick<SpatialAmbienceInput, 'biome' | 'weather' | 'hourOfDay'>> | undefined,
    options: VoiceGraphOptions
  ): SpatialAudioEvent | null {
    if (options.muted || gainScale <= 0.01) return null;
    if (this.activeVoices >= MAX_CONCURRENT_SPATIAL_VOICES) return null;

    const dist = Math.hypot(x - this.listenerX, y - this.listenerY, z - this.listenerZ);
    const ctx = options.context;
    let variant = 'default';

    if (ctx) {
      this.activeVoices++;
      const onVoiceEnded = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
      };
      if (kind === 'bird') {
        variant = synthesizeSpatialBird(ctx, x, y, z, gainScale, onVoiceEnded);
      } else if (kind === 'cricket') {
        variant = synthesizeSpatialCricket(ctx, x, y, z, gainScale, onVoiceEnded);
      } else {
        variant = synthesizeSpatialInsect(ctx, x, y, z, gainScale, onVoiceEnded);
      }
    } else {
      variant = defaultSpatialVariant(kind);
    }

    const event: SpatialAudioEvent = {
      kind,
      variant,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      z: Math.round(z * 10) / 10,
      distance: Math.round(dist * 10) / 10,
      biome: contextInfo?.biome ?? 'forest',
      weather: contextInfo?.weather ?? 'clear',
      hourOfDay: contextInfo?.hourOfDay ?? 12,
      timestampMs: Date.now(),
    };

    this.counts[kind]++;
    this.lastEvent = event;
    return event;
  }

  getStats(): SpatialAmbienceStats {
    return {
      totalTriggered: this.counts.bird + this.counts.cricket + this.counts.insect,
      byKind: { ...this.counts },
      lastEvent: this.lastEvent ? { ...this.lastEvent } : null,
      lastProfile: { ...this.lastProfile },
      activeVoices: this.activeVoices,
    };
  }

  releaseActiveVoices(): void {
    this.activeVoices = 0;
  }
}
