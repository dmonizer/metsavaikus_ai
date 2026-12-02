import { WORLD_HALF, WORLD_SIZE } from '../terrainMath';

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function computeCompassHeadingDeg(yaw: number): number {
  const deg = ((-yaw * 180) / Math.PI) % 360;
  const norm = deg < 0 ? deg + 360 : deg;
  return norm === 0 ? 0 : norm;
}

export function formatCardinalDirection(headingDeg: number): string {
  const norm = ((headingDeg % 360) + 360) % 360;
  const idx = Math.round(norm / 45) % 8;
  return CARDINALS[idx];
}

export function formatCompassLabel(yaw: number): string {
  const deg = computeCompassHeadingDeg(yaw);
  const rounded = Math.round(deg) % 360;
  const cardinal = formatCardinalDirection(rounded);
  return `${cardinal} · ${String(rounded).padStart(3, '0')}°`;
}

export function worldToBaseMapPixel(
  worldX: number,
  worldZ: number,
  mapSize: number
): { px: number; pz: number } {
  return {
    px: ((worldX + WORLD_HALF) / WORLD_SIZE) * mapSize,
    pz: ((worldZ + WORLD_HALF) / WORLD_SIZE) * mapSize,
  };
}

export function projectPointOnHeadingMinimap(
  targetX: number,
  targetZ: number,
  playerX: number,
  playerZ: number,
  playerYaw: number,
  radiusPx: number,
  viewRadiusMeters: number
): { x: number; y: number } {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const scale = radiusPx / viewRadiusMeters;
  const cosY = Math.cos(playerYaw);
  const sinY = Math.sin(playerYaw);
  const rx = (dx * cosY - dz * sinY) * scale;
  const ry = (dx * sinY + dz * cosY) * scale;
  return { x: radiusPx + rx, y: radiusPx + ry };
}
