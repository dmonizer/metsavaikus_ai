import type { MushroomSpecies } from '../game/gameLogic';

export interface LocalizedMushroomCopy {
  name: string;
  displayLabel: string;
  note: string;
}

export const MUSHROOM_COPY_EN: Record<MushroomSpecies, LocalizedMushroomCopy> = {
  kukeseen: {
    name: 'Golden Chanterelle',
    displayLabel: 'Golden Chanterelle (Harilik kukeseen)',
    note: 'Edible choice: funnel-shaped apricot-gold ridges under mossy spruce & birch.',
  },
  kivipuravik: {
    name: 'Penny Bun (Porcini)',
    displayLabel: 'Penny Bun (Harilik kivipuravik)',
    note: 'Edible choice: chestnut bun cap with plump cream net-veined stem.',
  },
  kasepuravik: {
    name: 'Birch Bolete',
    displayLabel: 'Birch Bolete (Kasepuravik)',
    note: 'Edible: charcoal-flecked slender stem growing beside silver birches.',
  },
  kuuseriisikas: {
    name: 'Saffron Milk Cap',
    displayLabel: 'Saffron Milk Cap (Kuuseriisikas)',
    note: 'Edible choice: concentric zoned carrot-orange cap thriving in spruce shade.',
  },
  sapipuravik: {
    name: 'Bitter Bolete',
    displayLabel: 'Bitter Bolete (Sapipuravik)',
    note: 'Inedible! Porcini lookalike with pale rosy-pink pores and fiercely bitter flesh.',
  },
  punakarbseseen: {
    name: 'Fly Agaric',
    displayLabel: 'Fly Agaric (Punane kärbseseen)',
    note: 'POISONOUS! Iconic scarlet cap dotted with white warts, skirt ring, and volva.',
  },
  valgekarbseseen: {
    name: 'Destroying Angel',
    displayLabel: 'Destroying Angel (Valge kärbseseen)',
    note: 'DEADLY POISONOUS! Pure snowy-white cap, white gills, hanging ring, and basal cup.',
  },
};

export const MUSHROOM_COPY_ET: Record<MushroomSpecies, LocalizedMushroomCopy> = {
  kukeseen: {
    name: 'Harilik kukeseen',
    displayLabel: 'Harilik kukeseen',
    note: 'Hea söögiseen: lehtrikujuline kuldkollane kübar samblases kuusikus ja kaasikus.',
  },
  kivipuravik: {
    name: 'Harilik kivipuravik',
    displayLabel: 'Harilik kivipuravik',
    note: 'Väärt söögiseen: kastanpruun kübar ja jässakas võrguline hele jalg.',
  },
  kasepuravik: {
    name: 'Kasepuravik',
    displayLabel: 'Kasepuravik',
    note: 'Söödav: tumedate soomustega sale jalg kaskede läheduses.',
  },
  kuuseriisikas: {
    name: 'Kuuseriisikas',
    displayLabel: 'Kuuseriisikas',
    note: 'Hea söögiseen: kontsentriliste ringidega porgandioranž kübar kuuskede all.',
  },
  sapipuravik: {
    name: 'Sapipuravik',
    displayLabel: 'Sapipuravik',
    note: 'Mittesöödav! Kivipuraviku teisik kahvaturoosade torukeste ja kibeda viljalihaga.',
  },
  punakarbseseen: {
    name: 'Punane kärbseseen',
    displayLabel: 'Punane kärbseseen',
    note: 'MÜRGINE! Ere sarlakpunane kübar valgete täppide, rõnga ja tupega.',
  },
  valgekarbseseen: {
    name: 'Valge kärbseseen',
    displayLabel: 'Valge kärbseseen',
    note: 'ELUOHTLIKULT MÜRGINE! Lumivalge kübar, valged eoslehed, rõngas ja tupp.',
  },
};
