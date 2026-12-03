import { buildSpawnCatalog, SpawnCatalogEntry, SpawnCategory } from '../../game/debugTypes';

export const SPAWN_CATALOG: SpawnCatalogEntry[] = buildSpawnCatalog();

export type SpawnCategoryFilter = 'all' | SpawnCategory;

export type SpawnTargetMode = 'in_front' | 'picked';

export function filterSpawnCatalog(
  catalog: SpawnCatalogEntry[],
  category: SpawnCategoryFilter,
  query: string
): SpawnCatalogEntry[] {
  const q = query.trim().toLowerCase();
  return catalog.filter((entry) => {
    if (category !== 'all' && entry.category !== category) return false;
    if (!q) return true;
    return (
      entry.label.toLowerCase().includes(q) ||
      entry.sublabel.toLowerCase().includes(q) ||
      entry.id.toLowerCase().includes(q)
    );
  });
}
