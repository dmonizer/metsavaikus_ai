import type { BiomeId, RuleDiagnosticsRow, WorldContext } from '../types';
import type { SoundLayerContext } from './soundLayerContext';

export function syncContinuousAndBiomeLayers(
  ctx: SoundLayerContext,
  world: WorldContext,
  nowSimMs: number,
  nowRealMs: number
): RuleDiagnosticsRow[] {
  const rows: RuleDiagnosticsRow[] = [];

  // Gather blended biome layer weights without duplicating shared definitions
  const biomeLayerWeights = new Map<string, number>();
  const comp = world.geography.biomeComposition;
  const entries = Object.entries(comp) as Array<[BiomeId, number]>;
  const activeBiomes = entries.length > 0 ? entries : [[world.listener.biome, 1] as [BiomeId, number]];

  for (const [bId, weight] of activeBiomes) {
    if (weight <= 0.01) continue;
    const bp = ctx.config().biomeMap.get(bId);
    if (!bp) continue;
    for (const layer of bp.layers) {
      const w = (layer.weight ?? 1) * weight;
      const prev = biomeLayerWeights.get(layer.sound) ?? 0;
      if (w > prev) biomeLayerWeights.set(layer.sound, w);
    }
  }

  for (const sound of ctx.config().resolved.sounds) {
    if (sound.trigger.type !== 'continuous' && sound.trigger.type !== 'state_driven') {
      continue;
    }
    // Gait and breathing loops are driven by dedicated state controllers
    if (sound.gaitRole || sound.id.startsWith('breathing_')) continue;

    const isBiomeLayer = sound.bus.startsWith('environment.ambience') || biomeLayerWeights.has(sound.id);
    const biomeWeight = biomeLayerWeights.get(sound.id);
    let condRes = ctx.evaluator.evaluate(
      sound.conditions,
      {
        world,
        isDisturbedAtListener: ctx.disturbances.isListenerInDisturbance(world.listener.position, nowSimMs),
      },
      `cont:${sound.id}`,
      nowRealMs
    );

    if (sound.embeddedThunderSuppressed && world.settings.useEmbeddedThunderAmbience) {
      condRes = { passed: false, reasons: ['embedded_thunder active'] };
    } else if (sound.id.includes('embedded_thunder') && !world.settings.useEmbeddedThunderAmbience) {
      condRes = { passed: false, reasons: ['embedded_thunder disabled in settings'] };
    }

    if (isBiomeLayer && biomeLayerWeights.size > 0 && biomeWeight === undefined && sound.bus === 'environment.ambience') {
      condRes = { passed: false, reasons: ['not present in nearby biomes'] };
    }

    const active = ctx.instances.findActiveForSound(sound.id);
    if (condRes.passed) {
      // Compute dynamic intensity scaling for wind / rain / biome blend
      let scale = biomeWeight !== undefined ? Math.max(0.2, Math.min(1, biomeWeight)) : 1.0;
      if (sound.bus === 'environment.weather.wind') {
        scale *= Math.max(0.15, Math.min(1.35, 0.3 + world.weather.windSpeed * 0.75));
      } else if (sound.bus === 'environment.weather.rain') {
        scale *= Math.max(0.1, Math.min(1.25, world.weather.intensity));
      }

      if (!active || active.state === 'stopping') {
        const explicitPos =
          sound.spatial.attachTo === 'structure.roof_drainage_point' && world.structure.roofDrainagePoint
            ? world.structure.roofDrainagePoint
            : undefined;
        ctx.play(sound, {
          world,
          explicitPosition: explicitPos,
          reason: `continuous:${sound.id}`,
          volumeScale: scale,
          skipQuotaRecord: true,
        });
      } else if (active.state === 'paused') {
        if (!active.userPaused) {
          ctx.instances.resumePaused(active, ctx.backend, ctx.mixer);
        }
      } else {
        // Modulate live target gain cleanly on active continuous layer
        const nominal = typeof sound.playback.volume === 'number'
          ? sound.playback.volume
          : Array.isArray(sound.playback.volume)
            ? (sound.playback.volume[0] + sound.playback.volume[1]) * 0.5
            : 0.7;
        active.baseVolume = nominal * scale * (active.asset.gainScale ?? 1);
      }
    } else if (active) {
      ctx.instances.requestConditionStop(active, ctx.backend, nowRealMs);
    }

    rows.push({
      soundId: sound.id,
      triggerType: sound.trigger.type,
      bus: sound.bus,
      eligible: condRes.passed,
      reasons: condRes.reasons,
      quotaUsed: active ? 1 : 0,
      quotaTarget: null,
      quotaMax: sound.playback.maxInstances ?? null,
      cooldownRemainingSimSec: 0,
      nextScheduledSimSec: null,
    });
  }

  return rows;
}
