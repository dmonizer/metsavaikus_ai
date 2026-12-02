import type { AcousticEnvironmentManager } from '../acoustics';
import type { AudioBackend } from '../audioBackend';
import type { DisturbanceManager } from '../disturbanceManager';
import type { InstanceManager } from '../instanceManager';
import type { AudioMixer } from '../mixer';
import {
  hasValidationErrors,
  normalizeAndValidateConfig,
  parseAndValidateConfigJson,
  type NormalizedSoundscapeConfig,
} from '../configSchema';
import type { SoundDefinition, SoundscapeConfig, ValidationIssue } from '../types';

export interface ConfigReloadResult {
  ok: boolean;
  issues: ValidationIssue[];
  diffSummary?: string;
}

export type PreparedConfigReload =
  | { ok: true; normalized: NormalizedSoundscapeConfig }
  | { ok: false; issues: ValidationIssue[] };

export interface ConfigApplyContext {
  mixer: AudioMixer;
  acoustics: AcousticEnvironmentManager;
  disturbances: DisturbanceManager;
  backend: AudioBackend;
  instances: InstanceManager;
}

export function prepareConfigReloadFromJson(jsonText: string): PreparedConfigReload {
  const parsed = parseAndValidateConfigJson(jsonText);
  return parsed.ok ? { ok: true, normalized: parsed.normalized } : { ok: false, issues: parsed.issues };
}

export function prepareConfigReload(config: SoundscapeConfig): PreparedConfigReload {
  const normalized = normalizeAndValidateConfig(config);
  if (hasValidationErrors(normalized.issues)) {
    return { ok: false, issues: normalized.issues };
  }
  return { ok: true, normalized };
}

export function applyReloadedConfig(
  ctx: ConfigApplyContext,
  previousSounds: ReadonlyMap<string, SoundDefinition>,
  next: NormalizedSoundscapeConfig
): ConfigReloadResult {
  ctx.mixer.loadDefinitions(next.resolved.buses, false);
  ctx.acoustics.updateProfiles(next.resolved.acoustics);
  ctx.disturbances.updateProfiles(next.resolved.disturbances);
  ctx.backend.preloadAssets(next.resolved.assets);
  ctx.backend.setMasterLimiter(next.resolved.engine.masterLimiterEnabled);

  let updatedCount = 0;
  let removedCount = 0;
  for (const inst of ctx.instances.getInstances()) {
    const nextSound = next.soundMap.get(inst.sound.id);
    if (!nextSound) {
      ctx.instances.disposeInstance(inst, ctx.backend);
      removedCount++;
    } else {
      const old = previousSounds.get(inst.sound.id);
      if (JSON.stringify(old) !== JSON.stringify(nextSound)) {
        inst.sound = nextSound;
        updatedCount++;
      }
    }
  }

  return {
    ok: true,
    issues: next.issues,
    diffSummary: `Reloaded config (${next.resolved.sounds.length} sounds, ${updatedCount} updated, ${removedCount} removed; preserved active voices, quotas & disturbances)`,
  };
}
