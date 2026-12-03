import type { ItemId } from '../game/itemCatalog';

export interface LocalizedItemCopy {
  name: string;
  secondary?: string;
  description: string;
}

export const ITEM_COPY_EN: Record<ItemId, LocalizedItemCopy> = {
  compass: {
    name: 'Magnetic Compass',
    secondary: 'Kompass',
    description: 'Shows magnetic North and live bearing. No terrain map.',
  },
  paper_map: {
    name: 'Paper Topographic Map',
    secondary: 'Kaart',
    description: 'Fixed North-up countryside map. Combine with Compass for live positioning.',
  },
  bottle_05l: {
    name: '0.5 L Trail Flask',
    description: 'Compact 0.5 L flask (0.09 kg empty, 0.59 kg full).',
  },
  bottle_1l: {
    name: '1.0 L Field Canteen',
    description: 'Balanced 1.0 L canteen (0.15 kg empty, 1.15 kg full).',
  },
  bottle_2l: {
    name: '2.0 L Expedition Bottle',
    description: 'Large 2.0 L water jug (0.24 kg empty, 2.24 kg full). Heavy when filled.',
  },
  raw_steak: {
    name: 'Raw Venison Steak',
    secondary: 'Toores liha',
    description: 'Cook over a lit campfire for a hearty, slow-burning meal.',
  },
  seared_steak: {
    name: 'Seared Venison Steak',
    secondary: 'Praetud liha',
    description: 'Rich campfire-seared steak. High calories that keep you full for hours.',
  },
  smoked_sausage: {
    name: 'Smoked Country Sausage',
    secondary: 'Suitsuvorst',
    description: 'Ready-to-eat cured Baltic sausage. Dense calories, long staying power.',
  },
  toasted_rye_bread: {
    name: 'Toasted Rye Bread',
    description: 'Dark rye bread toasted over a campfire. Gives a little warmth when eaten.',
  },
  rye_bread: {
    name: 'Dark Rye Bread',
    secondary: 'Must leib',
    description: 'Dense Estonian sourdough rye loaf. Steady, dependable energy.',
  },
  chocolate_bar: {
    name: 'Dark Chocolate Bar',
    secondary: 'Šokolaad',
    description: 'Light & calorie-dense quick boost, but burns off much faster than a meal.',
  },
  dried_berries: {
    name: 'Dried Forest Berries',
    secondary: 'Kuivatatud marjad',
    description: 'Lingonberries and bilberries. Light trail snack with a touch of moisture.',
  },
  roasted_mushrooms: {
    name: 'Roasted Mushroom Skewer',
    secondary: 'Röstitud seened',
    description: 'Campfire-roasted wild mushrooms. Warm and far more filling than raw.',
  },
  flashlight: {
    name: 'Field Flashlight',
    secondary: 'Taskulamp',
    description: 'Enables [L] night beam. Runs on replaceable AA battery packs.',
  },
  extra_battery: {
    name: 'Extra Batteries',
    secondary: 'Patareid',
    description: 'Restores 100% flashlight charge from your backpack.',
  },
  lighter: {
    name: 'Windproof Lighter',
    secondary: 'Välgumihkel',
    description: 'Reliable campfire ignition even in damp wind (35 strikes).',
  },
  matches: {
    name: 'Safety Matchbox',
    secondary: 'Tikud',
    description: 'Featherweight 12-match box. Can fizzle in heavy rain or storm wind.',
  },
  firewood: {
    name: 'Split Firewood',
    secondary: 'Küttepuu',
    description:
      'Dry split timber kicked from fallen treestumps. Heavy to carry; stack 3 pieces [G] or from Pack to build a campfire.',
  },
  tent: {
    name: 'Waterproof Field Tent',
    secondary: 'Matkatelk',
    description:
      'Compact waterproof A-frame trekking tent. Pitch on dry ground [H] or from Pack to sleep dry in rain & wind.',
  },
  sleeping_bag: {
    name: 'Insulated Sleeping Bag',
    secondary: 'Magamiskott',
    description:
      'Warm three-season down bag (+8.5°C sleep warmth). Lets you sleep anywhere dry and stay warm on cold nights.',
  },
  rain_jacket: {
    name: 'Waterproof Rain Jacket',
    secondary: 'Vihmajope',
    description:
      'Hooded Baltic storm shell. Wear [J] or from Pack to block 88% of rain soaking and cut cold wind.',
  },
  mushroom_kukeseen: {
    name: 'Golden Chanterelle',
    secondary: 'Harilik kukeseen',
    description: 'Edible choice: funnel-shaped apricot-gold ridges under mossy spruce & birch.',
  },
  mushroom_kivipuravik: {
    name: 'Penny Bun (Porcini)',
    secondary: 'Harilik kivipuravik',
    description: 'Edible choice: chestnut bun cap with plump cream net-veined stem.',
  },
  mushroom_kasepuravik: {
    name: 'Birch Bolete',
    secondary: 'Kasepuravik',
    description: 'Edible: charcoal-flecked slender stem growing beside silver birches.',
  },
  mushroom_kuuseriisikas: {
    name: 'Saffron Milk Cap',
    secondary: 'Kuuseriisikas',
    description: 'Edible choice: concentric zoned carrot-orange cap thriving in spruce shade.',
  },
  mushroom_sapipuravik: {
    name: 'Bitter Bolete',
    secondary: 'Sapipuravik',
    description: 'Inedible! Porcini lookalike with pale rosy-pink pores and fiercely bitter flesh.',
  },
  mushroom_punakarbseseen: {
    name: 'Fly Agaric',
    secondary: 'Punane kärbseseen',
    description: 'POISONOUS! Iconic scarlet cap dotted with white warts, skirt ring, and volva.',
  },
  mushroom_valgekarbseseen: {
    name: 'Destroying Angel',
    secondary: 'Valge kärbseseen',
    description: 'DEADLY POISONOUS! Pure snowy-white cap, white gills, hanging ring, and basal cup.',
  },
};

export const ITEM_COPY_ET: Record<ItemId, LocalizedItemCopy> = {
  compass: {
    name: 'Magnetkompass',
    description: 'Näitab põhjasuunda ja täpset kurssi. Maastikukaardita.',
  },
  paper_map: {
    name: 'Topograafiline paberkaart',
    description: 'Põhjasuunaline maastikukaart. Koos kompassiga näitab asukohta ja liikumissuunda.',
  },
  bottle_05l: {
    name: '0,5 L matkapudel',
    description: 'Kompaktne 0,5 L pudel (tühjalt 0,09 kg, täis 0,59 kg).',
  },
  bottle_1l: {
    name: '1,0 L välipudel',
    description: 'Tasakaalus 1,0 L pudel (tühjalt 0,15 kg, täis 1,15 kg).',
  },
  bottle_2l: {
    name: '2,0 L matkakanister',
    description: 'Suur 2,0 L veepudel (tühjalt 0,24 kg, täis 2,24 kg). Täis peast raske.',
  },
  raw_steak: {
    name: 'Toores metsloomaliha',
    description: 'Küpseta lõkkel toekaks ja kauakestvaks eineks.',
  },
  seared_steak: {
    name: 'Praetud metsloomaliha',
    description: 'Lõkkel pruunistatud steik. Palju kaloreid, mis hoiavad kõhu tunde täis.',
  },
  smoked_sausage: {
    name: 'Suitsuvorst',
    description: 'Söömiseks valmis maasuitsuvorst. Toekad ja kauapüsivad kalorid.',
  },
  toasted_rye_bread: {
    name: 'Röstitud rukkileib',
    description: 'Lõkkel röstitud must leib, mis annab süües veidi sooja.',
  },
  rye_bread: {
    name: 'Must leib',
    description: 'Tihe Eesti juuretisega rukkileib. Ühtlane ja kindel jõuallikas.',
  },
  chocolate_bar: {
    name: 'Tume šokolaad',
    description: 'Kerge ja kiire energialaeng, kuid põleb kõhus märksa kiiremini ära.',
  },
  dried_berries: {
    name: 'Kuivatatud metsamarjad',
    description: 'Pohlad ja mustikad. Kerge matkasnäkk vähese niiskusega.',
  },
  roasted_mushrooms: {
    name: 'Röstitud seenevarras',
    description: 'Lõkkel röstitud metsaseened. Soojad ja märksa toitvam kui toorelt.',
  },
  flashlight: {
    name: 'Taskulamp',
    description: 'Võimaldab [L] öist valgusvihku. Töötab vahetatavate AA-patareidega.',
  },
  extra_battery: {
    name: 'Varupatareid',
    description: 'Taastab seljakotist taskulambi laetuse 100%-ni.',
  },
  lighter: {
    name: 'Tormikindel välgumihkel',
    description: 'Kindel lõkkesüütaja ka niiskes tuules (35 süütamist).',
  },
  matches: {
    name: 'Tikutoos',
    description: 'Ülikerge 12 tikuga toos. Võib tugevas vihmas või tormituules kustuda.',
  },
  firewood: {
    name: 'Küttepuu',
    description:
      'Kuiv lõhutud puit lamavatest kändudest. Raske kanda; lao 3 halgu [G] või kotist lõkke tegemiseks.',
  },
  tent: {
    name: 'Veekindel matkatelk',
    description:
      'Kompaktne veekindel matkatelk. Püstita kuivale maale [H] või kotist, et magada kuivalt vihmas ja tuules.',
  },
  sleeping_bag: {
    name: 'Soojustatud magamiskott',
    description:
      'Soe kolme hooaja magamiskott (+8,5°C une soojust). Lubab magada kuival maal ja hoiab öösel sooja.',
  },
  rain_jacket: {
    name: 'Veekindel vihmajope',
    description:
      'Kapuutsiga tormijope. Pane selga [J] või seljakotist, et tõrjuda 88% vihmast ja külma tuult.',
  },
  mushroom_kukeseen: {
    name: 'Harilik kukeseen',
    description: 'Hea söögiseen: lehtrikujuline kuldkollane kübar samblases kuusikus ja kaasikus.',
  },
  mushroom_kivipuravik: {
    name: 'Harilik kivipuravik',
    description: 'Väärt söögiseen: kastanpruun kübar ja jässakas võrguline hele jalg.',
  },
  mushroom_kasepuravik: {
    name: 'Kasepuravik',
    description: 'Söödav: tumedate soomustega sale jalg kaskede läheduses.',
  },
  mushroom_kuuseriisikas: {
    name: 'Kuuseriisikas',
    description: 'Hea söögiseen: kontsentriliste ringidega porgandioranž kübar kuuskede all.',
  },
  mushroom_sapipuravik: {
    name: 'Sapipuravik',
    description: 'Mittesöödav! Kivipuraviku teisik kahvaturoosade torukeste ja kibeda viljalihaga.',
  },
  mushroom_punakarbseseen: {
    name: 'Punane kärbseseen',
    description: 'MÜRGINE! Ere sarlakpunane kübar valgete täppide, rõnga ja tupega.',
  },
  mushroom_valgekarbseseen: {
    name: 'Valge kärbseseen',
    description: 'ELUOHTLIKULT MÜRGINE! Lumivalge kübar, valged eoslehed, rõngas ja tupp.',
  },
};
