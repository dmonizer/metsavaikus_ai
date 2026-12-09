export const CAMPFIRE_EMBER_RADIUS_M = 0.65;
export const CAMPFIRE_EMBER_MIN_DY = -0.35;
export const CAMPFIRE_EMBER_MAX_DY = 0.48;
export const CAMPFIRE_SETTLED_SPEED_SQ = 1.15;
export const CAMPFIRE_LOG_IGNITE_HOLD_SEC = 0.42;
export const CAMPFIRE_RING_STONES = 9;
export const CAMPFIRE_RING_RADIUS_M = 0.72;
export const CAMPFIRE_RING_STONE_RADIUS_M = 0.19;

export interface EmberCampfireTarget {
  x: number;
  y: number;
  z: number;
  lit: boolean;
}

export function isPointInCampfireEmberZone(dx: number, dy: number, dz: number): boolean {
  return (
    dx * dx + dz * dz <= CAMPFIRE_EMBER_RADIUS_M * CAMPFIRE_EMBER_RADIUS_M &&
    dy >= CAMPFIRE_EMBER_MIN_DY &&
    dy <= CAMPFIRE_EMBER_MAX_DY
  );
}

export function findCampfireEmberHit<T extends EmberCampfireTarget>(
  campfires: readonly T[],
  x: number,
  y: number,
  z: number
): T | null {
  for (let i = 0; i < campfires.length; i++) {
    const cf = campfires[i];
    if (!cf.lit) continue;
    if (isPointInCampfireEmberZone(x - cf.x, y - cf.y, z - cf.z)) {
      return cf;
    }
  }
  return null;
}

export function stepFirewoodHeatState<K extends object, T extends EmberCampfireTarget>(
  heatMap: WeakMap<K, number>,
  objKey: K,
  x: number,
  y: number,
  z: number,
  speedSq: number,
  resting: boolean,
  campfires: readonly T[],
  dt: number
): T | null {
  const cf = findCampfireEmberHit(campfires, x, y, z);
  const settled = resting || speedSq <= CAMPFIRE_SETTLED_SPEED_SQ;
  const prevHeat = heatMap.get(objKey) ?? 0;

  if (!cf || !settled) {
    if (prevHeat > 0) {
      const cooled = Math.max(0, prevHeat - dt * 0.6);
      if (cooled <= 0) heatMap.delete(objKey);
      else heatMap.set(objKey, cooled);
    }
    return null;
  }

  const nextHeat = prevHeat + Math.max(0, dt);
  if (nextHeat >= CAMPFIRE_LOG_IGNITE_HOLD_SEC) {
    heatMap.delete(objKey);
    return cf;
  }
  heatMap.set(objKey, nextHeat);
  return null;
}
