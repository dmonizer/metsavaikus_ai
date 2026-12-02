import type { AcousticProfile, BiomeProfile, MaterialProfile, SoundDefinition } from '../../types/authoredDefinitions';
import type { ValidationIssue } from '../../types/runtimeState';

export function validateMaterials(
  materials: readonly MaterialProfile[],
  soundMap: ReadonlyMap<string, SoundDefinition>,
  issues: ValidationIssue[]
): void {
  for (const mat of materials) {
    if (mat.footsteps) {
      for (const [gait, ref] of Object.entries(mat.footsteps)) {
        const sId = typeof ref === 'string' ? ref : ref?.sound;
        if (sId && !soundMap.has(sId)) {
          issues.push({
            file: 'materials',
            definition: mat.id,
            property: `footsteps.${gait}`,
            message: `Unknown sound "${sId}"`,
            severity: 'error',
          });
        }
      }
    }
    const actionKeys = ['impact', 'hollowImpact', 'break', 'scrape', 'creak', 'slide', 'splash', 'fall', 'fallHeavy', 'doorOpen', 'doorClose'] as const;
    for (const k of actionKeys) {
      const ref = mat[k];
      if (ref && !soundMap.has(ref.sound)) {
        issues.push({
          file: 'materials',
          definition: mat.id,
          property: `${k}.sound`,
          message: `Unknown sound "${ref.sound}"`,
          severity: 'error',
        });
      }
    }
    if (mat.additionalReactions) {
      mat.additionalReactions.forEach((r, idx) => {
        if (!soundMap.has(r.sound)) {
          issues.push({
            file: 'materials',
            definition: mat.id,
            property: `additionalReactions[${idx}].sound`,
            message: `Unknown sound "${r.sound}"`,
            severity: 'error',
          });
        }
        if (r.probability !== undefined && (r.probability < 0 || r.probability > 1)) {
          issues.push({
            file: 'materials',
            definition: mat.id,
            property: `additionalReactions[${idx}].probability`,
            message: `Probability ${r.probability} must be between 0 and 1`,
            severity: 'error',
          });
        }
      });
    }
  }
}

export function validateAcoustics(
  acoustics: readonly AcousticProfile[],
  soundMap: ReadonlyMap<string, SoundDefinition>,
  issues: ValidationIssue[]
): void {
  for (const ac of acoustics) {
    if (ac.enclosure < 0 || ac.enclosure > 1) {
      issues.push({ file: 'acoustics', definition: ac.id, property: 'enclosure', message: 'Enclosure must be between 0 and 1', severity: 'error' });
    }
    if (ac.roofCoverage < 0 || ac.roofCoverage > 1) {
      issues.push({ file: 'acoustics', definition: ac.id, property: 'roofCoverage', message: 'roofCoverage must be between 0 and 1', severity: 'error' });
    }
    if (ac.roomToneSound && !soundMap.has(ac.roomToneSound)) {
      issues.push({ file: 'acoustics', definition: ac.id, property: 'roomToneSound', message: `Unknown sound "${ac.roomToneSound}"`, severity: 'error' });
    }
  }
}

export function validateBiomes(
  biomes: readonly BiomeProfile[],
  soundMap: ReadonlyMap<string, SoundDefinition>,
  issues: ValidationIssue[]
): void {
  for (const biome of biomes) {
    biome.layers.forEach((layer, idx) => {
      if (!soundMap.has(layer.sound)) {
        issues.push({
          file: 'biomes',
          definition: biome.id,
          property: `layers[${idx}].sound`,
          message: `Unknown sound "${layer.sound}"`,
          severity: 'error',
        });
      }
    });
  }
}
