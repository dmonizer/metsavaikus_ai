import * as THREE from 'three';
import { MUSHROOM_SPECIES_INFO } from '../../../game/gameLogic';
import type { MushroomSpecies } from '../../../game/gameLogic';
import { getMushroomCopy, t } from '../../../i18n/i18n';
import type { PointSpatialIndex } from '../../pointSpatialIndex';
import type { InteractiveEntry, PropBuildContext } from '../propTypes';

export function registerMushroomEntry(
  ctx: PropBuildContext,
  group: THREE.Group,
  species: MushroomSpecies,
  mushroomIndex: PointSpatialIndex<InteractiveEntry>,
  x: number,
  z: number
): void {
  const info = MUSHROOM_SPECIES_INFO[species];
  const getMushroomTitle = () => {
    const copy = getMushroomCopy(species);
    const tag =
      info.edibility === 'poisonous'
        ? t('prop.mushroomTagPoison')
        : info.edibility === 'inedible'
          ? t('prop.mushroomTagInedible')
          : '';
    return `${copy.name}${tag}`;
  };
  const entry = ctx.registerInteractive(group, {
    name: getMushroomTitle(),
    desc: getMushroomCopy(species).note,
    getName: getMushroomTitle,
    getDesc: () => getMushroomCopy(species).note,
    gatherable: true,
    species,
    carryable: false,
    kickable: false,
    radius: 0.18,
    onTouch: () => {
      const copy = getMushroomCopy(species);
      ctx.showToast(`${copy.name}: ${copy.note}`);
    },
  });
  group.userData.debugLayer = 'mushroom';
  group.userData.debugName = MUSHROOM_SPECIES_INFO[species].estonian;
  group.userData.debugMeta = { species, edibility: MUSHROOM_SPECIES_INFO[species].edibility };
  group.visible = false;
  mushroomIndex.set(entry, x, z);
}
