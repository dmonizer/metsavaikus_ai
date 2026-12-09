import * as THREE from 'three';
import { createSeededRandom } from './seededRandom';
import {
  buildFlameClusterGeometry,
  buildLogFlameClusterGeometry,
} from './campfireFire/flameGeometry';
import {
  createBurningLogMaterial,
  createEmberBedMaterial,
  createFlameMaterial,
} from './campfireFire/flameMaterials';
import {
  buildAmbientSparksGeometry,
  createAmbientSparksMaterial,
  createBurstSparkField,
} from './campfireFire/sparks';

export {
  buildAmbientSparksGeometry,
  buildFlameClusterGeometry,
  buildLogFlameClusterGeometry,
  createAmbientSparksMaterial,
  createBurstSparkField,
  createBurningLogMaterial,
  createEmberBedMaterial,
  createFlameMaterial,
};
export type { BurstSparkField } from './campfireFire/sparks';

export interface CampfireFireVisual {
  group: THREE.Group;
  setLit: (lit: boolean) => void;
  update: (elapsed: number, dt?: number, onLogCaughtFire?: () => void) => void;
  triggerSparkBurst: (
    localX?: number,
    localY?: number,
    localZ?: number,
    intensity?: number
  ) => void;
  addFuelLog: (
    localX: number,
    localY: number,
    localZ: number,
    rotY?: number,
    poseQuaternion?: THREE.Quaternion
  ) => { willCatchFire: boolean };
  getIntensityBoost: () => number;
  getActiveFuelLogCount: () => number;
  getActiveBurstSparkCount: () => number;
  dispose: () => void;
}

const LOG_CATCH_DELAY_SEC = 1.9;
const LOG_GLOW_START_SEC = 0.9;
const LOG_GLOW_RAMP_SEC = 3.4;
const LOG_BURN_DURATION_SEC = 44.0;
const MAX_ADDED_LOGS = 6;

interface BaseLogSlot {
  logMat: THREE.ShaderMaterial;
  flameMat: THREE.ShaderMaterial;
  flameMesh: THREE.Mesh;
  burnAge: number;
  catchDelay: number;
  caughtFire: boolean;
}

interface FuelLogSlot {
  wrapper: THREE.Group;
  logMat: THREE.ShaderMaterial;
  flameMat: THREE.ShaderMaterial;
  flameMesh: THREE.Mesh;
  age: number;
  ignitionTime: number;
  caughtFire: boolean;
  ignitedInFire: boolean;
  seed: number;
}

export function createCampfireFireVisual(
  seed: number,
  initiallyLit: boolean
): CampfireFireVisual {
  const group = new THREE.Group();
  let isLit = initiallyLit;

  const litGroup = new THREE.Group();
  litGroup.visible = initiallyLit;

  const baseLogsGroup = new THREE.Group();
  const fuelLogsGroup = new THREE.Group();
  group.add(litGroup, baseLogsGroup, fuelLogsGroup);

  const seedPhase = ((seed >>> 0) % 1000) * 0.037;
  const rng = createSeededRandom(seed ^ 0x9e3779b9);

  const baseLogGeo = new THREE.CylinderGeometry(0.078, 0.092, 0.88, 7);
  const baseLogFlameGeo = buildLogFlameClusterGeometry(seed + 7);
  const baseLogsSpec: Array<{ px: number; py: number; pz: number; rx: number; ry: number; rz: number }> = [
    { px: 0.0, py: 0.11, pz: 0.08, rx: 0.05, ry: 0.28, rz: Math.PI / 2 - 0.1 },
    { px: 0.06, py: 0.16, pz: -0.06, rx: -0.06, ry: -0.85, rz: Math.PI / 2 + 0.14 },
    { px: -0.07, py: 0.19, pz: 0.02, rx: 0.08, ry: 1.28, rz: Math.PI / 2 - 0.16 },
    { px: 0.02, py: 0.15, pz: -0.11, rx: -0.04, ry: 2.15, rz: Math.PI / 2 + 0.12 },
  ];
  const baseLogSlots: BaseLogSlot[] = [];
  for (let i = 0; i < baseLogsSpec.length; i++) {
    const ls = baseLogsSpec[i];
    const bWrap = new THREE.Group();
    bWrap.position.set(ls.px, ls.py, ls.pz);
    bWrap.rotation.set(ls.rx, ls.ry, ls.rz);

    const logMat = createBurningLogMaterial(seedPhase + i * 2.3, 1.0, initiallyLit ? 0.84 : 0.0);
    const lm = new THREE.Mesh(baseLogGeo, logMat);
    lm.receiveShadow = true;
    lm.raycast = () => {};

    const flameWrapper = new THREE.Group();
    flameWrapper.position.set(ls.px, ls.py + 0.02, ls.pz);
    flameWrapper.rotation.y = ls.ry;
    const bFlameMat = createFlameMaterial(seedPhase + i * 5.7);
    bFlameMat.uniforms.uIntensityScale.value = initiallyLit ? 0.82 : 0.0;
    const bFlameMesh = new THREE.Mesh(baseLogFlameGeo, bFlameMat);
    bFlameMesh.scale.set(1.25, 0.92, 1.0);
    bFlameMesh.renderOrder = 2;
    bFlameMesh.frustumCulled = false;
    bFlameMesh.visible = initiallyLit;
    bFlameMesh.raycast = () => {};
    flameWrapper.add(bFlameMesh);

    bWrap.add(lm);
    baseLogsGroup.add(bWrap, flameWrapper);
    baseLogSlots.push({
      logMat,
      flameMat: bFlameMat,
      flameMesh: bFlameMesh,
      burnAge: initiallyLit ? 5.0 : 0.0,
      catchDelay: 0.9 + i * 0.25 + rng() * 0.25,
      caughtFire: initiallyLit,
    });
  }

  const emberGeo = new THREE.CircleGeometry(0.62, 20);
  emberGeo.rotateX(-Math.PI / 2);
  const emberMat = createEmberBedMaterial(seedPhase);
  const emberMesh = new THREE.Mesh(emberGeo, emberMat);
  emberMesh.position.y = 0.048;
  emberMesh.renderOrder = 1;
  emberMesh.raycast = () => {};

  const flameGeo = buildFlameClusterGeometry(seed);
  const flameMat = createFlameMaterial(seedPhase);
  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.renderOrder = 2;
  flameMesh.frustumCulled = false;
  flameMesh.raycast = () => {};

  const sparksGeo = buildAmbientSparksGeometry(seed, 36);
  const sparksMat = createAmbientSparksMaterial(seedPhase);
  const sparksPoints = new THREE.Points(sparksGeo, sparksMat);
  sparksPoints.renderOrder = 3;
  sparksPoints.frustumCulled = false;
  sparksPoints.raycast = () => {};

  const burstSparks = createBurstSparkField(rng);

  litGroup.add(emberMesh, flameMesh, sparksPoints, burstSparks.points);

  const addedLogGeo = new THREE.CylinderGeometry(0.068, 0.082, 0.54, 7);
  const addedLogFlameGeo = buildLogFlameClusterGeometry(seed + 19);
  const fuelLogSlots: FuelLogSlot[] = [];

  let prevElapsed: number | null = null;
  let fuelBoost = 0;

  function addFuelLog(
    localX: number,
    localY: number,
    localZ: number,
    rotY = rng() * Math.PI,
    poseQuaternion?: THREE.Quaternion
  ): { willCatchFire: boolean } {
    if (fuelLogSlots.length >= MAX_ADDED_LOGS) {
      const oldest = fuelLogSlots.shift()!;
      fuelLogsGroup.remove(oldest.wrapper);
      oldest.logMat.dispose();
      oldest.flameMat.dispose();
    }

    const slotSeed = rng();
    const wrapper = new THREE.Group();
    wrapper.position.set(
      THREE.MathUtils.clamp(localX, -0.56, 0.56),
      THREE.MathUtils.clamp(localY, 0.08, 0.38),
      THREE.MathUtils.clamp(localZ, -0.56, 0.56)
    );
    if (poseQuaternion) {
      wrapper.quaternion.copy(poseQuaternion);
    } else {
      wrapper.rotation.y = rotY;
      wrapper.rotation.x = (rng() - 0.5) * 0.24;
      wrapper.rotation.z = (rng() - 0.5) * 0.18;
    }

    const logMat = createBurningLogMaterial(seedPhase + slotSeed * 10);
    const logMesh = new THREE.Mesh(addedLogGeo, logMat);
    logMesh.rotation.z = Math.PI / 2;
    logMesh.castShadow = false;
    logMesh.receiveShadow = true;
    logMesh.raycast = () => {};

    const flameMat = createFlameMaterial(seedPhase + slotSeed * 17.3);
    flameMat.uniforms.uIntensityScale.value = 0.0;
    const logFlameMesh = new THREE.Mesh(addedLogFlameGeo, flameMat);
    logFlameMesh.quaternion.copy(wrapper.quaternion).invert();
    logFlameMesh.renderOrder = 3;
    logFlameMesh.frustumCulled = false;
    logFlameMesh.visible = false;
    logFlameMesh.raycast = () => {};

    wrapper.add(logMesh, logFlameMesh);
    fuelLogsGroup.add(wrapper);

    const slot: FuelLogSlot = {
      wrapper,
      logMat,
      flameMat,
      flameMesh: logFlameMesh,
      age: 0,
      ignitionTime: LOG_CATCH_DELAY_SEC + rng() * 0.6,
      caughtFire: false,
      ignitedInFire: isLit,
      seed: slotSeed,
    };
    fuelLogSlots.push(slot);

    if (isLit) {
      burstSparks.triggerSparkBurst(
        wrapper.position.x,
        wrapper.position.y + 0.06,
        wrapper.position.z,
        1.0
      );
    }

    return { willCatchFire: isLit };
  }

  return {
    group,
    setLit: (lit: boolean) => {
      isLit = lit;
      litGroup.visible = lit;
      if (lit) {
        for (let i = 0; i < baseLogSlots.length; i++) {
          const b = baseLogSlots[i];
          b.burnAge = 0;
          b.caughtFire = false;
          b.flameMesh.visible = false;
          b.flameMat.uniforms.uIntensityScale.value = 0;
        }
        for (let i = 0; i < fuelLogSlots.length; i++) {
          const s = fuelLogSlots[i];
          if (!s.ignitedInFire) {
            s.ignitedInFire = true;
            s.age = 0;
          }
          s.flameMesh.visible = s.caughtFire;
        }
      } else {
        burstSparks.clear();
        fuelBoost = 0;
        for (let i = 0; i < baseLogSlots.length; i++) {
          const b = baseLogSlots[i];
          b.caughtFire = false;
          b.burnAge = 0;
          b.logMat.uniforms.uHeat.value = 0;
          b.flameMesh.visible = false;
          b.flameMat.uniforms.uIntensityScale.value = 0;
        }
        for (let i = 0; i < fuelLogSlots.length; i++) {
          fuelLogSlots[i].flameMesh.visible = false;
        }
      }
    },
    triggerSparkBurst: burstSparks.triggerSparkBurst,
    addFuelLog,
    getIntensityBoost: () => fuelBoost,
    getActiveFuelLogCount: () => fuelLogSlots.length,
    getActiveBurstSparkCount: () => burstSparks.getActiveCount(),
    update: (elapsed: number, explicitDt?: number, onLogCaughtFire?: () => void) => {
      const dt =
        explicitDt !== undefined
          ? Math.max(0, Math.min(0.1, explicitDt))
          : prevElapsed !== null
            ? Math.max(0, Math.min(0.1, elapsed - prevElapsed))
            : 1 / 60;
      prevElapsed = elapsed;

      if (!isLit) return;

      if (fuelBoost > 0) {
        fuelBoost = Math.max(0, fuelBoost - dt * 0.065);
      }

      flameMat.uniforms.uTime.value = elapsed;
      flameMat.uniforms.uIntensityScale.value = 1.0 + fuelBoost;
      emberMat.uniforms.uTime.value = elapsed;
      emberMat.uniforms.uBoost.value = fuelBoost;
      sparksMat.uniforms.uTime.value = elapsed;
      burstSparks.setTime(elapsed);

      burstSparks.step(elapsed, dt);

      for (let i = 0; i < baseLogSlots.length; i++) {
        const b = baseLogSlots[i];
        b.burnAge += dt;
        b.logMat.uniforms.uTime.value = elapsed;
        const baseHeat = Math.min(0.88, Math.pow(Math.min(1, b.burnAge / 3.2), 1.2) * 0.88);
        b.logMat.uniforms.uHeat.value = Math.min(1.0, baseHeat + fuelBoost * 0.22);

        if (!b.caughtFire && b.burnAge >= b.catchDelay) {
          b.caughtFire = true;
          b.flameMesh.visible = true;
        }
        if (b.caughtFire) {
          const ramp = Math.min(1, (b.burnAge - b.catchDelay) / 0.55);
          b.flameMat.uniforms.uTime.value = elapsed;
          b.flameMat.uniforms.uIntensityScale.value = ramp * (0.8 + fuelBoost * 0.55);
        }
      }

      for (let i = fuelLogSlots.length - 1; i >= 0; i--) {
        const slot = fuelLogSlots[i];
        slot.age += dt;
        slot.logMat.uniforms.uTime.value = elapsed;

        if (!slot.ignitedInFire) {
          slot.ignitedInFire = true;
          slot.age = 0;
        }

        const burnDownFade =
          slot.age > LOG_BURN_DURATION_SEC - 10
            ? Math.max(0, (LOG_BURN_DURATION_SEC - slot.age) / 10)
            : 1.0;
        const charProgress = Math.min(1, slot.age / 2.2);
        const glowRaw = Math.max(0, Math.min(1, (slot.age - LOG_GLOW_START_SEC) / LOG_GLOW_RAMP_SEC));
        const glowProgress = glowRaw * glowRaw * (3 - 2 * glowRaw);

        slot.logMat.uniforms.uChar.value = charProgress;
        slot.logMat.uniforms.uHeat.value = glowProgress * 0.96 * (0.35 + 0.65 * burnDownFade);

        if (!slot.caughtFire && slot.age >= slot.ignitionTime) {
          slot.caughtFire = true;
          slot.flameMesh.visible = true;
          fuelBoost = Math.min(0.45, fuelBoost + 0.24);
          burstSparks.triggerSparkBurst(
            slot.wrapper.position.x,
            slot.wrapper.position.y + 0.1,
            slot.wrapper.position.z,
            0.38
          );
          onLogCaughtFire?.();
        }

        if (slot.caughtFire) {
          const sinceCatch = slot.age - slot.ignitionTime;
          const rampUp = Math.min(1, sinceCatch / 0.65);
          slot.flameMat.uniforms.uTime.value = elapsed;
          slot.flameMat.uniforms.uIntensityScale.value = rampUp * burnDownFade * 0.95;
          slot.wrapper.scale.setScalar(0.55 + 0.45 * burnDownFade);
        }

        if (slot.age >= LOG_BURN_DURATION_SEC) {
          fuelLogsGroup.remove(slot.wrapper);
          slot.logMat.dispose();
          slot.flameMat.dispose();
          fuelLogSlots.splice(i, 1);
        }
      }
    },
    dispose: () => {
      baseLogGeo.dispose();
      baseLogFlameGeo.dispose();
      for (const b of baseLogSlots) {
        b.logMat.dispose();
        b.flameMat.dispose();
      }
      baseLogSlots.length = 0;
      emberGeo.dispose();
      emberMat.dispose();
      flameGeo.dispose();
      flameMat.dispose();
      sparksGeo.dispose();
      sparksMat.dispose();
      burstSparks.dispose();
      addedLogGeo.dispose();
      addedLogFlameGeo.dispose();
      for (const slot of fuelLogSlots) {
        slot.logMat.dispose();
        slot.flameMat.dispose();
      }
      fuelLogSlots.length = 0;
    },
  };
}
