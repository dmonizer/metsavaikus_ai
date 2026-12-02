import type { AudioBackend } from '../audioBackend';
import type { ConditionEvaluator } from '../conditionEvaluator';
import type { NormalizedSoundscapeConfig } from '../configSchema';
import type { DisturbanceManager } from '../disturbanceManager';
import type { InstanceManager } from '../instanceManager';
import type { AudioMixer } from '../mixer';
import type { PlaySound } from './playSoundRequest';

export interface SoundLayerContext {
  config(): NormalizedSoundscapeConfig;
  evaluator: ConditionEvaluator;
  disturbances: DisturbanceManager;
  instances: InstanceManager;
  backend: AudioBackend;
  mixer: AudioMixer;
  play: PlaySound;
}
