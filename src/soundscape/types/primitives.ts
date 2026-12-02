export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export type ClockDomain = 'simulation' | 'real';

export type DurationInput = number | string;
export type DistanceInput = number | string;
export type RangeInput = number | [number, number];

export interface TimeWindowDef {
  from: string; // "HH:MM"
  to: string;   // "HH:MM"
}

export type BusId = string;
