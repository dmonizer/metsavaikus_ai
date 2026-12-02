import type { AssetDefinition, BusDefinition } from '../../types/authoredDefinitions';
import type { ValidationIssue } from '../../types/runtimeState';

export function validateBuses(
  buses: readonly BusDefinition[],
  issues: ValidationIssue[]
): Map<string, BusDefinition> {
  const busMap = new Map<string, BusDefinition>();
  for (const bus of buses) {
    if (busMap.has(bus.id)) {
      issues.push({
        file: 'buses',
        definition: bus.id,
        property: 'id',
        message: `Duplicate bus ID "${bus.id}"`,
        severity: 'error',
      });
    } else {
      busMap.set(bus.id, bus);
    }
    if (bus.volume !== undefined && (bus.volume < 0 || bus.volume > 2 || !Number.isFinite(bus.volume))) {
      issues.push({
        file: 'buses',
        definition: bus.id,
        property: 'volume',
        message: `Invalid bus volume ${bus.volume}`,
        severity: 'error',
      });
    }
  }
  for (const bus of buses) {
    if (bus.parent && !busMap.has(bus.parent)) {
      issues.push({
        file: 'buses',
        definition: bus.id,
        property: 'parent',
        message: `Unknown parent bus "${bus.parent}"`,
        severity: 'error',
      });
    }
    const seen = new Set<string>([bus.id]);
    let cur = bus.parent ?? null;
    while (cur) {
      if (seen.has(cur)) {
        issues.push({
          file: 'buses',
          definition: bus.id,
          property: 'parent',
          message: `Cyclic bus hierarchy detected at "${cur}"`,
          severity: 'error',
        });
        break;
      }
      seen.add(cur);
      cur = busMap.get(cur)?.parent ?? null;
    }
    if (bus.ducking) {
      for (const d of bus.ducking) {
        if (!busMap.has(d.targetBus)) {
          issues.push({
            file: 'buses',
            definition: bus.id,
            property: 'ducking.targetBus',
            message: `Unknown ducking target bus "${d.targetBus}"`,
            severity: 'error',
          });
        }
      }
    }
  }
  return busMap;
}

export function validateAssets(
  assets: readonly AssetDefinition[],
  issues: ValidationIssue[]
): Map<string, AssetDefinition> {
  const assetMap = new Map<string, AssetDefinition>();
  for (const asset of assets) {
    if (assetMap.has(asset.id)) {
      issues.push({
        file: 'assets',
        definition: asset.id,
        property: 'id',
        message: `Duplicate asset ID "${asset.id}"`,
        severity: 'error',
      });
    } else {
      assetMap.set(asset.id, asset);
    }
    if (asset.placeholder) {
      issues.push({
        file: 'assets',
        definition: asset.id,
        property: 'placeholder',
        message: `Asset "${asset.id}" (${asset.file}) is an explicit placeholder and will use procedural fallback or silent warning`,
        severity: 'warning',
      });
    }
  }
  return assetMap;
}
