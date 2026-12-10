export const ESTONIAN_DECLINATION_DEG = 8.5;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

export interface CompassInstrumentState {
  bezelBearingDeg: number;
  declinationEnabled: boolean;
  showNumericBearing: boolean;
  sightingActive: boolean;
  needleYawRad: number;
  needleVelRadPerSec: number;
}

export interface StepCompassNeedleParams {
  dt: number;
  elapsed: number;
  speedMps: number;
  onGround: boolean;
  isSwimming: boolean;
  declinationEnabled: boolean;
  sightingActive: boolean;
}

export interface MapBaseplateAzimuthInput {
  plateScreenDeg: number;
  sheetRotationRad: number;
  declinationDeg: number;
}

export interface MapBaseplateAzimuthResult {
  gridBearingDeg: number;
  magneticBearingDeg: number;
  bezelOffsetFromPlateDeg: number;
}

export function normalizeDegrees(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod === 0 ? 0 : mod;
}

export function wrapAngleRad(rad: number): number {
  let r = (rad + Math.PI) % TWO_PI;
  if (r < 0) r += TWO_PI;
  return r - Math.PI;
}

export function getActiveDeclinationDeg(declinationEnabled: boolean): number {
  return declinationEnabled ? ESTONIAN_DECLINATION_DEG : 0;
}

export function gridBearingToMagnetic(trueDeg: number, declinationDeg: number): number {
  return normalizeDegrees(trueDeg - declinationDeg);
}

export function magneticBearingToGrid(magDeg: number, declinationDeg: number): number {
  return normalizeDegrees(magDeg + declinationDeg);
}

export function createInitialCompassInstrumentState(): CompassInstrumentState {
  return {
    bezelBearingDeg: 0,
    declinationEnabled: false,
    showNumericBearing: true,
    sightingActive: false,
    needleYawRad: 0,
    needleVelRadPerSec: 0,
  };
}

export function stepCompassNeedle(
  state: CompassInstrumentState,
  params: StepCompassNeedleParams
): void {
  if (!Number.isFinite(params.dt) || params.dt <= 0) return;

  const declinationRad = getActiveDeclinationDeg(params.declinationEnabled) * DEG_TO_RAD;
  const speedNorm = Math.min(1, Math.max(0, params.speedMps / 4.5));
  const moveActive = params.onGround || params.isSwimming ? speedNorm : 0.25 * speedNorm;
  const swayAmp = params.sightingActive ? 0.011 : 0.055;
  const swayOffset = moveActive * swayAmp * Math.sin(params.elapsed * 6.8);
  const targetYaw = wrapAngleRad(-declinationRad + swayOffset);

  const omega = params.sightingActive ? 11.5 : 9.2;
  const zeta = params.sightingActive ? 0.72 : 0.54;
  let remaining = Math.min(0.25, params.dt);

  while (remaining > 1e-5) {
    const step = Math.min(0.02, remaining);
    const err = wrapAngleRad(targetYaw - state.needleYawRad);
    const accel = omega * omega * err - 2 * zeta * omega * state.needleVelRadPerSec;
    state.needleVelRadPerSec += accel * step;
    state.needleYawRad = wrapAngleRad(state.needleYawRad + state.needleVelRadPerSec * step);
    remaining -= step;
  }
}

export function computeMapBaseplateAzimuth(
  input: MapBaseplateAzimuthInput
): MapBaseplateAzimuthResult {
  const sheetDeg = input.sheetRotationRad * RAD_TO_DEG;
  const gridBearingDeg = normalizeDegrees(input.plateScreenDeg - sheetDeg);
  const magneticBearingDeg = gridBearingToMagnetic(gridBearingDeg, input.declinationDeg);
  const bezelOffsetFromPlateDeg = normalizeDegrees(sheetDeg - input.plateScreenDeg);
  return {
    gridBearingDeg,
    magneticBearingDeg,
    bezelOffsetFromPlateDeg,
  };
}

export function computeRedInShedErrorDeg(
  playerYaw: number,
  needleYawRad: number,
  bezelBearingDeg: number
): number {
  const magHeadingDeg = normalizeDegrees((-playerYaw + needleYawRad) * RAD_TO_DEG);
  const diff = ((magHeadingDeg - normalizeDegrees(bezelBearingDeg) + 540) % 360) - 180;
  return diff;
}
