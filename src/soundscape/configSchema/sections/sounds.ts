import type { AssetDefinition, BusDefinition, SoundDefinition } from '../../types/authoredDefinitions';
import type { ValidationIssue } from '../../types/runtimeState';
import { validateConditionNode } from '../conditions';
import { validateDistancePair, validateDurationPair, validateRange } from '../values';

export function validateSounds(
  sounds: readonly SoundDefinition[],
  busMap: ReadonlyMap<string, BusDefinition>,
  assetMap: ReadonlyMap<string, AssetDefinition>,
  issues: ValidationIssue[]
): void {
  for (const sound of sounds) {
    if (!busMap.has(sound.bus)) {
      issues.push({
        file: 'sounds',
        definition: sound.id,
        property: 'bus',
        message: `Unknown bus "${sound.bus}"`,
        severity: 'error',
      });
    }
    if (!Array.isArray(sound.assets) || sound.assets.length === 0) {
      issues.push({
        file: 'sounds',
        definition: sound.id,
        property: 'assets',
        message: 'Sound definition must reference at least one asset',
        severity: 'error',
      });
    } else {
      sound.assets.forEach((aRef, idx) => {
        if (!assetMap.has(aRef.assetId)) {
          issues.push({
            file: 'sounds',
            definition: sound.id,
            property: `assets[${idx}].assetId`,
            message: `Unknown asset "${aRef.assetId}"`,
            severity: 'error',
          });
        }
        if (aRef.weight !== undefined && (aRef.weight < 0 || !Number.isFinite(aRef.weight))) {
          issues.push({
            file: 'sounds',
            definition: sound.id,
            property: `assets[${idx}].weight`,
            message: `Asset weight must be >= 0`,
            severity: 'error',
          });
        }
      });
    }

    validateRange(sound.playback.volume, 'sounds', sound.id, 'playback.volume', issues, 0, 4);
    validateRange(sound.playback.pitch, 'sounds', sound.id, 'playback.pitch', issues, 0.1, 4);
    validateRange(sound.playback.speed, 'sounds', sound.id, 'playback.speed', issues, 0.1, 4);
    validateDurationPair(sound.playback.fadeInMs, 'sounds', sound.id, 'playback.fadeInMs', issues);
    validateDurationPair(sound.playback.fadeOutMs, 'sounds', sound.id, 'playback.fadeOutMs', issues);
    validateDurationPair(sound.playback.crossfadeMs, 'sounds', sound.id, 'playback.crossfadeMs', issues);
    if (sound.playback.loop?.pause) {
      validateDurationPair(sound.playback.loop.pause, 'sounds', sound.id, 'playback.loop.pause', issues);
    }

    validateDistancePair(sound.spatial.referenceDistanceM, 'sounds', sound.id, 'spatial.referenceDistanceM', issues);
    validateDistancePair(sound.spatial.maximumDistanceM, 'sounds', sound.id, 'spatial.maximumDistanceM', issues);
    validateDistancePair(sound.spatial.spawnDistanceM, 'sounds', sound.id, 'spatial.spawnDistanceM', issues);

    if (sound.schedule) {
      if (sound.schedule.occurrencesPerWindow) {
        validateRange(sound.schedule.occurrencesPerWindow, 'sounds', sound.id, 'schedule.occurrencesPerWindow', issues, 0, 1000);
      }
      if (sound.schedule.interval) {
        validateDurationPair(sound.schedule.interval, 'sounds', sound.id, 'schedule.interval', issues);
      }
      if (sound.schedule.minInterval !== undefined) {
        validateDurationPair(sound.schedule.minInterval, 'sounds', sound.id, 'schedule.minInterval', issues);
      }
      if (sound.schedule.probabilityPerAttempt !== undefined) {
        validateRange(sound.schedule.probabilityPerAttempt, 'sounds', sound.id, 'schedule.probabilityPerAttempt', issues, 0, 1);
      }
      if (sound.schedule.windowProbability !== undefined) {
        validateRange(sound.schedule.windowProbability, 'sounds', sound.id, 'schedule.windowProbability', issues, 0, 1);
      }
    }

    if (sound.limits) {
      if (sound.limits.minInterval !== undefined) {
        validateDurationPair(sound.limits.minInterval, 'sounds', sound.id, 'limits.minInterval', issues);
      }
      if (sound.limits.cooldown !== undefined) {
        validateDurationPair(sound.limits.cooldown, 'sounds', sound.id, 'limits.cooldown', issues);
      }
    }

    validateConditionNode(sound.conditions, 'sounds', sound.id, 'conditions', issues);
  }
}
