import type { SeededRng } from '../clocks';
import type { NormalizedSoundscapeConfig } from '../configSchema';
import type { GaitType, SimulationEvent, SurfaceMaterial, WorldContext } from '../types';
import type { PlaySound } from './playSoundRequest';

export interface MaterialEventSoundContext {
  config(): NormalizedSoundscapeConfig;
  rng: SeededRng;
  play: PlaySound;
}

export function playMaterialEventSounds(
  ctx: MaterialEventSoundContext,
  event: SimulationEvent,
  world: WorldContext
): void {
  const p = event.payload as Record<string, unknown>;
  const materialId =
    (p.surface as SurfaceMaterial | string) ??
    (p.material as SurfaceMaterial | string) ??
    world.player.surfaceMaterial;
  const mat = ctx.config().materialMap.get(materialId);
  if (!mat) return;

  if (event.type === 'player.fall') {
    const distanceM =
      typeof p.distanceM === 'number' && Number.isFinite(p.distanceM)
        ? Math.max(0, p.distanceM)
        : typeof p.distance === 'number' && Number.isFinite(p.distance)
          ? Math.max(0, p.distance)
          : 0.4;
    const ref = distanceM >= 0.95 && mat.fallHeavy ? mat.fallHeavy : mat.fall;
    if (ref) {
      const sDef = ctx.config().soundMap.get(ref.sound);
      if (sDef) {
        const distVolScale = Math.max(0.45, Math.min(1.4, 0.52 + distanceM * 0.44));
        const distPitchScale = Math.max(0.84, Math.min(1.08, 1.05 - distanceM * 0.08));
        const eventInt = event.intensity !== undefined ? Math.max(0.35, Math.min(1.4, event.intensity)) : 1;
        ctx.play(sDef, {
          world,
          originEvent: event,
          explicitPosition: event.position ?? world.listener.position,
          sourceStructureId: world.structure.id,
          sourceInsideSameStructure: world.structure.quality !== 'outdoor',
          reason: `fall:${materialId}:${distanceM.toFixed(2)}m`,
          volumeScale: (ref.volumeScale ?? 1) * distVolScale * (0.75 + 0.25 * eventInt),
          pitchScale: (ref.pitchScale ?? 1) * distPitchScale,
        });
      }
    }

    if (mat.additionalReactions) {
      for (const r of mat.additionalReactions) {
        if (r.event !== 'player.fall') continue;
        if (r.minIntensity !== undefined && (event.intensity ?? 1) < r.minIntensity) continue;
        if (ctx.rng.next() <= (r.probability ?? 1)) {
          const sDef = ctx.config().soundMap.get(r.sound);
          if (sDef) {
            ctx.play(sDef, {
              world,
              originEvent: event,
              explicitPosition: event.position ?? world.listener.position,
              sourceStructureId: world.structure.id,
              sourceInsideSameStructure: world.structure.quality !== 'outdoor',
              reason: `material_fall_reaction:${mat.id}`,
            });
          }
        }
      }
    }
    return;
  }

  if (event.type === 'player.step') {
    const gait = ((p.gait as GaitType) ?? world.player.gait ?? 'walk') as GaitType;
    const ref = mat.footsteps?.[gait] ?? mat.footsteps?.walk;
    const soundId = typeof ref === 'string' ? ref : ref?.sound;
    const volumeScale = typeof ref === 'string' ? (gait === 'crouch' ? 0.55 : gait === 'run' ? 1.15 : 1.0) : (ref?.volumeScale ?? 1.0);
    const pitchScale = typeof ref === 'string' ? (gait === 'run' ? 1.08 : gait === 'crouch' ? 0.92 : 1.0) : (ref?.pitchScale ?? 1.0);

    if (soundId) {
      const sDef = ctx.config().soundMap.get(soundId);
      // Long gait loops are handled by syncMovementAudio, NOT restarted on every footstep!
      if (sDef && !sDef.playback.isLongGaitLoop) {
        ctx.play(sDef, {
          world,
          originEvent: event,
          explicitPosition: event.position ?? world.listener.position,
          sourceStructureId: world.structure.id,
          sourceInsideSameStructure: world.structure.quality !== 'outdoor',
          reason: `step:${materialId}:${gait}`,
          volumeScale,
          pitchScale,
        });
      }
    }

    // Material additional reactions (e.g. 15% floorboard creak on decrepit_wooden_floor)
    if (mat.additionalReactions) {
      for (const r of mat.additionalReactions) {
        if (r.event !== 'player.step') continue;
        if (ctx.rng.next() <= (r.probability ?? 1)) {
          const sDef = ctx.config().soundMap.get(r.sound);
          if (sDef) {
            ctx.play(sDef, {
              world,
              originEvent: event,
              explicitPosition: event.position ?? world.listener.position,
              sourceStructureId: world.structure.id,
              sourceInsideSameStructure: world.structure.quality !== 'outdoor',
              reason: `material_reaction:${mat.id}`,
            });
          }
        }
      }
    }
    return;
  }

  if (event.type === 'object.impact') {
    const intactBreakable = Boolean(p.breakable) && !Boolean(p.broken);
    const ref = intactBreakable && mat.hollowImpact ? mat.hollowImpact : mat.impact;
    if (ref) {
      const sDef = ctx.config().soundMap.get(ref.sound);
      if (sDef) {
        const intensity = Math.max(0.25, Math.min(1.5, event.intensity ?? 1));
        ctx.play(sDef, {
          world,
          originEvent: event,
          explicitPosition: event.position ?? world.listener.position,
          reason: intactBreakable ? 'object.impact(hollow)' : 'object.impact(solid)',
          volumeScale: (ref.volumeScale ?? 1) * intensity,
          pitchScale: ref.pitchScale ?? 1,
        });
      }
    }
    return;
  }

  if (event.type === 'object.break') {
    const ref = mat.break ?? mat.impact;
    if (ref) {
      const sDef = ctx.config().soundMap.get(ref.sound);
      if (sDef) {
        ctx.play(sDef, {
          world,
          originEvent: event,
          explicitPosition: event.position ?? world.listener.position,
          reason: 'object.break',
          volumeScale: ref.volumeScale ?? 1,
          pitchScale: ref.pitchScale ?? 1,
        });
      }
    }
    return;
  }

  if (event.type === 'object.door.open' || event.type === 'object.door.close') {
    const ref = event.type === 'object.door.open' ? mat.doorOpen : mat.doorClose;
    if (ref) {
      const sDef = ctx.config().soundMap.get(ref.sound);
      if (sDef) {
        ctx.play(sDef, {
          world,
          originEvent: event,
          explicitPosition: event.position ?? world.listener.position,
          sourceStructureId: (p.buildingId as string) ?? world.structure.id,
          sourceInsideSameStructure:
            ((p.buildingId as string) ?? null) === world.structure.id &&
            world.structure.quality !== 'outdoor',
          reason: `${event.type}:${materialId}`,
          volumeScale: ref.volumeScale ?? 1,
          pitchScale: ref.pitchScale ?? 1,
        });
      }
    }
  }
}
