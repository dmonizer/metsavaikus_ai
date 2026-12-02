import type {
  AssetDefinition,
  BusDefinition,
  DisturbanceProfile,
  EventReactionDefinition,
  MusicProfile,
  SoundDefinition,
} from '../../types/authoredDefinitions';
import type { ValidationIssue } from '../../types/runtimeState';
import { validateConditionNode } from '../conditions';
import { validateDistancePair, validateDurationPair } from '../values';

export function validateDisturbances(
  disturbances: readonly DisturbanceProfile[],
  busMap: ReadonlyMap<string, BusDefinition>,
  soundMap: ReadonlyMap<string, SoundDefinition>,
  issues: ValidationIssue[]
): Set<string> {
  const disturbanceIds = new Set<string>();
  for (const dist of disturbances) {
    if (disturbanceIds.has(dist.id)) {
      issues.push({ file: 'disturbances', definition: dist.id, property: 'id', message: `Duplicate disturbance ID "${dist.id}"`, severity: 'error' });
    }
    disturbanceIds.add(dist.id);
    validateDistancePair(dist.spatial.radiusM, 'disturbances', dist.id, 'spatial.radiusM', issues);
    if (dist.activationDelayMs !== undefined) {
      validateDurationPair(dist.activationDelayMs, 'disturbances', dist.id, 'activationDelayMs', issues);
    }
    dist.effects.forEach((eff, idx) => {
      validateDurationPair(eff.fadeOutMs, 'disturbances', dist.id, `effects[${idx}].fadeOutMs`, issues);
      validateDurationPair(eff.recoveryDelayMs, 'disturbances', dist.id, `effects[${idx}].recoveryDelayMs`, issues);
      validateDurationPair(eff.recoveryFadeMs, 'disturbances', dist.id, `effects[${idx}].recoveryFadeMs`, issues);
      if (!eff.target.startsWith('tag:') && !busMap.has(eff.target) && !soundMap.has(eff.target)) {
        issues.push({
          file: 'disturbances',
          definition: dist.id,
          property: `effects[${idx}].target`,
          message: `Unknown disturbance target "${eff.target}"`,
          severity: 'error',
        });
      }
    });
    if (dist.exceptions?.buses) {
      for (const b of dist.exceptions.buses) {
        if (!busMap.has(b)) {
          issues.push({ file: 'disturbances', definition: dist.id, property: 'exceptions.buses', message: `Unknown exception bus "${b}"`, severity: 'error' });
        }
      }
    }
    if (dist.exceptions?.sounds) {
      for (const s of dist.exceptions.sounds) {
        if (!soundMap.has(s)) {
          issues.push({ file: 'disturbances', definition: dist.id, property: 'exceptions.sounds', message: `Unknown exception sound "${s}"`, severity: 'error' });
        }
      }
    }
  }
  return disturbanceIds;
}

export function validateReactions(
  reactions: readonly EventReactionDefinition[],
  soundMap: ReadonlyMap<string, SoundDefinition>,
  disturbanceIds: ReadonlySet<string>,
  issues: ValidationIssue[]
): void {
  const reactionIds = new Set<string>();
  for (const rx of reactions) {
    if (reactionIds.has(rx.id)) {
      issues.push({ file: 'reactions', definition: rx.id, property: 'id', message: `Duplicate reaction ID "${rx.id}"`, severity: 'error' });
    }
    reactionIds.add(rx.id);
    if (!rx.event || typeof rx.event !== 'string') {
      issues.push({ file: 'reactions', definition: rx.id, property: 'event', message: 'Reaction requires an event name', severity: 'error' });
    }
    if (rx.probability !== undefined && (rx.probability < 0 || rx.probability > 1 || !Number.isFinite(rx.probability))) {
      issues.push({ file: 'reactions', definition: rx.id, property: 'probability', message: `Invalid probability ${rx.probability}`, severity: 'error' });
    }
    if (rx.delayMs !== undefined) {
      validateDurationPair(rx.delayMs, 'reactions', rx.id, 'delayMs', issues);
    }
    if (rx.cooldownMs !== undefined) {
      validateDurationPair(rx.cooldownMs, 'reactions', rx.id, 'cooldownMs', issues);
    }
    if (rx.playSound && !soundMap.has(rx.playSound)) {
      issues.push({ file: 'reactions', definition: rx.id, property: 'playSound', message: `Unknown sound "${rx.playSound}"`, severity: 'error' });
    }
    if (rx.activateDisturbance && !disturbanceIds.has(rx.activateDisturbance)) {
      issues.push({ file: 'reactions', definition: rx.id, property: 'activateDisturbance', message: `Unknown disturbance "${rx.activateDisturbance}"`, severity: 'error' });
    }
    validateConditionNode(rx.scheduleConditions, 'reactions', rx.id, 'scheduleConditions', issues);
    validateConditionNode(rx.executeConditions, 'reactions', rx.id, 'executeConditions', issues);
  }
}

export function validateMusic(
  music: readonly MusicProfile[],
  busMap: ReadonlyMap<string, BusDefinition>,
  assetMap: ReadonlyMap<string, AssetDefinition>,
  issues: ValidationIssue[]
): void {
  const musicIds = new Set<string>();
  for (const m of music) {
    if (musicIds.has(m.id)) {
      issues.push({ file: 'music', definition: m.id, property: 'id', message: `Duplicate music profile ID "${m.id}"`, severity: 'error' });
    }
    musicIds.add(m.id);
    if (!busMap.has(m.bus)) {
      issues.push({ file: 'music', definition: m.id, property: 'bus', message: `Unknown bus "${m.bus}"`, severity: 'error' });
    }
    m.assets.forEach((aRef, idx) => {
      if (!assetMap.has(aRef.assetId)) {
        issues.push({ file: 'music', definition: m.id, property: `assets[${idx}].assetId`, message: `Unknown asset "${aRef.assetId}"`, severity: 'error' });
      }
    });
    validateConditionNode(m.conditions, 'music', m.id, 'conditions', issues);
  }
}
