import { clamp } from '../world/terrainMath';

export interface BiomechanicalThrowInput {
  massKg: number;
  physicalTiredness: number;
  energy: number;
  isGentleDrop: boolean;
}

const BASE_THROW_ENERGY_J = 82;
const MAX_HAND_THROW_SPEED_MPS = 13.5;

export function computeThrowLaunchSpeed({
  massKg,
  physicalTiredness,
  energy,
  isGentleDrop,
}: BiomechanicalThrowInput): number {
  const safeMass = Math.max(0.25, massKg);
  if (isGentleDrop) {
    return clamp(1.85 / Math.sqrt(Math.max(0.45, safeMass / 1.5)), 0.75, 2.2);
  }
  const tirednessScale = clamp(1 - (physicalTiredness / 100) * 0.42, 0.55, 1.0);
  const energyScale = clamp(0.65 + (energy / 100) * 0.35, 0.65, 1.0);
  const availableEnergy = BASE_THROW_ENERGY_J * tirednessScale * energyScale;
  return Math.min(MAX_HAND_THROW_SPEED_MPS, Math.sqrt((2 * availableEnergy) / safeMass));
}

export function computeThrowExertionCost(massKg: number, isGentleDrop: boolean): number {
  if (isGentleDrop) return 0.35;
  return clamp(1.2 + Math.sqrt(Math.max(0.3, massKg)) * 1.15, 1.4, 6.5);
}

export function computeKickImpulseMagnitude(massKg: number): number {
  return Math.min(18.0, 6.8 * Math.sqrt(Math.max(0.4, massKg)));
}

export function computeCarryHoldLerpAlpha(dt: number, massKg: number): number {
  const stiffness = clamp(24 / (1 + Math.max(0, massKg - 0.8) * 0.35), 4.5, 24);
  return 1 - Math.exp(-stiffness * Math.max(0, dt));
}
