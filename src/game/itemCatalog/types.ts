import type { MushroomSpecies } from '../gameLogic';

export type ItemCategory =
  | 'navigation'
  | 'water'
  | 'food'
  | 'gear'
  | 'mushroom'
  | 'tools'
  | 'clothing'
  | 'camp'
  | 'firearms';

export type WaterQuality = 'clean' | 'bog' | 'stale';
export type NavigationMode = 'none' | 'compass' | 'map' | 'both';
export type PoisonKind = 'bitter' | 'fly_agaric' | 'destroying_angel' | 'stale_water' | 'bog_water';

export type ItemId =
  | 'compass'
  | 'paper_map'
  | 'bottle_05l'
  | 'bottle_1l'
  | 'bottle_2l'
  | 'raw_steak'
  | 'seared_steak'
  | 'smoked_sausage'
  | 'rye_bread'
  | 'toasted_rye_bread'
  | 'chocolate_bar'
  | 'dried_berries'
  | 'roasted_mushrooms'
  | 'flashlight'
  | 'extra_battery'
  | 'lighter'
  | 'matches'
  | 'firewood'
  | 'tent'
  | 'sleeping_bag'
  | 'rain_jacket'
  | 'mushroom_kukeseen'
  | 'mushroom_kivipuravik'
  | 'mushroom_kasepuravik'
  | 'mushroom_kuuseriisikas'
  | 'mushroom_sapipuravik'
  | 'mushroom_punakarbseseen'
  | 'mushroom_valgekarbseseen';

export interface FoodTrait {
  fullness: number;
  burnRate: number;
  energyBoost?: number;
  hydrationDelta?: number;
  warmthBoostC?: number;
  stayingPower: 'Short' | 'Moderate' | 'Long';
  poison?: {
    kind: PoisonKind;
    severity: number;
  };
  mushroomSpecies?: MushroomSpecies;
  edibleForCooking?: boolean;
}

export interface WaterContainerTrait {
  capacityLiters: number;
  sipLiters: number;
}

export interface NavigationTrait {
  kind: 'compass' | 'map';
}

export interface LightSourceTrait {
  maxBattery: number;
  drainPerGameHour: number;
}

export interface BatteryTrait {
  rechargeAmount: number;
}

export interface FireStarterTrait {
  kind: 'lighter' | 'matches';
  usesPerItem: number;
  stormReliability: number;
}

export interface ClothingTrait {
  warmthBonusC: number;
  rainResistance: number;
}

export interface SleepGearTrait {
  outdoorWarmthBonusC: number;
  energyCapBonus: number;
}

export interface ToolTrait {
  kind: string;
}

export interface WeaponTrait {
  kind: string;
  caliber?: string;
}

export interface FuelTrait {
  burnValue: number;
}

export interface ItemDefinition {
  id: ItemId;
  name: string;
  estonian?: string;
  category: ItemCategory;
  weightKg: number;
  packable: boolean;
  defaultPackQty: number;
  maxPackQty: number;
  description: string;
  navigation?: NavigationTrait;
  waterContainer?: WaterContainerTrait;
  food?: FoodTrait;
  lightSource?: LightSourceTrait;
  battery?: BatteryTrait;
  fireStarter?: FireStarterTrait;
  fuel?: FuelTrait;
  clothing?: ClothingTrait;
  sleepGear?: SleepGearTrait;
  tool?: ToolTrait;
  weapon?: WeaponTrait;
}

export interface WaterBottleInstance {
  uid: string;
  itemId: 'bottle_05l' | 'bottle_1l' | 'bottle_2l';
  capacityLiters: number;
  waterLiters: number;
  waterQuality: WaterQuality;
  waterTempC: number;
}

export interface InventoryState {
  stacks: Partial<Record<ItemId, number>>;
  bottles: WaterBottleInstance[];
  wornItems: Partial<Record<ItemId, boolean>>;
  flashlightBattery: number;
  lighterUses: number;
  matchStrikes: number;
  nextBottleUid: number;
  debugBallastKg?: number;
}

export type PackingSelection = Record<string, number>;
