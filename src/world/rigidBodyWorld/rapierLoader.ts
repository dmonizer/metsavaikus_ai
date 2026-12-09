import RAPIER from '@dimforge/rapier3d-compat';

export type RapierModule = typeof RAPIER;

let initPromise: Promise<RapierModule> | null = null;
let initialized = false;

export function isRigidBodyPhysicsReady(): boolean {
  return initialized;
}

export function getRapier(): RapierModule | null {
  return initialized ? RAPIER : null;
}

export function initRigidBodyPhysics(): Promise<RapierModule> {
  if (initialized) return Promise.resolve(RAPIER);
  if (!initPromise) {
    initPromise = RAPIER.init()
      .then(() => {
        initialized = true;
        return RAPIER;
      })
      .catch((err) => {
        initPromise = null;
        throw err;
      });
  }
  return initPromise;
}
