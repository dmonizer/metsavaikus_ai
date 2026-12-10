import type { WaterBodyKind } from './waterInteraction';
import type { WaterImpulse } from './waterSimulationMath';

const TWO_PI = Math.PI * 2;
const DEFAULT_SPLASH_CAPACITY = 24;
const SPLASH_PROPAGATION_SPEED = 1.68;

export interface WaterWaveSample {
  heightOffset: number;
  velY: number;
  gradX: number;
  gradZ: number;
  flowX: number;
  flowZ: number;
  waveEnergy: number;
}

export interface AmbientWaterWaveParams {
  x: number;
  z: number;
  elapsed: number;
  windStrength: number;
  swellStrength: number;
  waterDepth: number;
  waterKind: WaterBodyKind;
  propRadius?: number;
}

interface SplashWavePacket {
  active: boolean;
  x: number;
  z: number;
  startElapsed: number;
  initialRadius: number;
  rawStrength: number;
  amplitude: number;
  speed: number;
  k: number;
  sigma: number;
  maxDist: number;
  duration: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createZeroWaterWaveSample(): WaterWaveSample {
  return {
    heightOffset: 0,
    velY: 0,
    gradX: 0,
    gradZ: 0,
    flowX: 0,
    flowZ: 0,
    waveEnergy: 0,
  };
}

export class WaterSplashWaveBuffer {
  private readonly packets: SplashWavePacket[];
  private cursor = 0;

  constructor(private readonly capacity = DEFAULT_SPLASH_CAPACITY) {
    this.packets = Array.from({ length: capacity }, () => ({
      active: false,
      x: 0,
      z: 0,
      startElapsed: -999,
      initialRadius: 0.25,
      rawStrength: 0,
      amplitude: 0,
      speed: SPLASH_PROPAGATION_SPEED,
      k: 4.5,
      sigma: 0.7,
      maxDist: 6,
      duration: 4,
    }));
  }

  pushFromImpulse(impulse: WaterImpulse, elapsed: number): boolean {
    const rawStrength = Math.abs(impulse.strength);
    if (!Number.isFinite(rawStrength) || rawStrength < 0.12) return false;
    if (!Number.isFinite(impulse.x) || !Number.isFinite(impulse.z) || !Number.isFinite(elapsed)) {
      return false;
    }

    for (let i = 0; i < this.capacity; i++) {
      const existing = this.packets[i];
      if (!existing.active) continue;
      if (Math.abs(elapsed - existing.startElapsed) <= 0.025) {
        const dx = existing.x - impulse.x;
        const dz = existing.z - impulse.z;
        if (dx * dx + dz * dz <= 0.04) {
          if (rawStrength <= existing.rawStrength) return false;
          this.populatePacket(existing, impulse, elapsed, rawStrength);
          return true;
        }
      }
    }

    let target = this.packets[0];
    let oldestStart = Infinity;
    let foundInactive = false;
    for (let i = 0; i < this.capacity; i++) {
      const idx = (this.cursor + i) % this.capacity;
      const p = this.packets[idx];
      if (!p.active || elapsed - p.startElapsed >= p.duration) {
        p.active = false;
        target = p;
        this.cursor = (idx + 1) % this.capacity;
        foundInactive = true;
        break;
      }
      if (p.startElapsed < oldestStart) {
        oldestStart = p.startElapsed;
        target = p;
      }
    }
    if (!foundInactive) {
      this.cursor = (this.cursor + 1) % this.capacity;
    }

    this.populatePacket(target, impulse, elapsed, rawStrength);
    return true;
  }

  private populatePacket(
    packet: SplashWavePacket,
    impulse: WaterImpulse,
    elapsed: number,
    rawStrength: number
  ): void {
    const safeRadius = clamp(Number.isFinite(impulse.radius) ? impulse.radius : 0.35, 0.16, 1.4);
    const amplitude = clamp(0.03 + rawStrength * (0.046 + safeRadius * 0.048), 0.032, 0.24);
    const wavelength = clamp(0.85 + safeRadius * 1.15, 0.95, 2.5);
    const maxDist = clamp(5.2 + rawStrength * 3.1 + safeRadius * 2.4, 5.5, 13.5);
    const speed = SPLASH_PROPAGATION_SPEED + safeRadius * 0.18;

    packet.active = true;
    packet.x = impulse.x;
    packet.z = impulse.z;
    packet.startElapsed = elapsed;
    packet.initialRadius = Math.max(0.14, safeRadius * 0.55);
    packet.rawStrength = rawStrength;
    packet.amplitude = amplitude;
    packet.speed = speed;
    packet.k = TWO_PI / wavelength;
    packet.sigma = 0.55 + wavelength * 0.42;
    packet.maxDist = maxDist;
    packet.duration = maxDist / speed + 1.0;
  }

  hasActiveWaves(elapsed: number): boolean {
    for (let i = 0; i < this.capacity; i++) {
      const p = this.packets[i];
      if (!p.active) continue;
      const age = elapsed - p.startElapsed;
      if (age >= p.duration || age < -0.05) {
        if (age >= p.duration) p.active = false;
        continue;
      }
      return true;
    }
    return false;
  }

  hasNearbyWave(x: number, z: number, elapsed: number, margin = 1.0): boolean {
    for (let i = 0; i < this.capacity; i++) {
      const p = this.packets[i];
      if (!p.active) continue;
      const age = elapsed - p.startElapsed;
      if (age >= p.duration || age < -0.05) {
        if (age >= p.duration) p.active = false;
        continue;
      }
      const frontDist = p.initialRadius + p.speed * Math.max(0, age);
      const reach = Math.min(p.maxDist, frontDist + p.sigma * 2.2) + margin;
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz <= reach * reach) {
        return true;
      }
    }
    return false;
  }

  accumulateInto(x: number, z: number, elapsed: number, depthMask: number, out: WaterWaveSample): void {
    if (depthMask <= 0.005) return;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.packets[i];
      if (!p.active) continue;
      const age = elapsed - p.startElapsed;
      if (age < 0) continue;
      if (age >= p.duration) {
        p.active = false;
        continue;
      }

      const dx = x - p.x;
      const dz = z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > p.maxDist + p.sigma * 2.0) continue;

      const frontDist = p.initialRadius + p.speed * age;
      const distFromFront = dist - frontDist;
      const tailSigma = distFromFront < 0 ? p.sigma * 1.45 : p.sigma * 0.85;
      if (Math.abs(distFromFront) > tailSigma * 3.0) continue;

      const env = Math.exp(-0.5 * (distFromFront / tailSigma) * (distFromFront / tailSigma));
      const geomDecay = 1 / Math.sqrt(1 + dist * 0.72);
      const distFade = 1 - smoothstep(p.maxDist * 0.65, p.maxDist, dist);
      const timeFade = 1 - smoothstep(p.duration * 0.62, p.duration, age);
      const localAmp = p.amplitude * depthMask * env * geomDecay * distFade * timeFade;
      if (localAmp <= 0.0008) continue;

      const theta = (frontDist - dist) * p.k;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      const omega = p.speed * p.k;

      out.heightOffset += localAmp * cosT;
      out.velY += -localAmp * omega * sinT;

      if (dist > 0.06) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const envSlope = (-distFromFront / (tailSigma * tailSigma)) * cosT;
        const dEtaDd = localAmp * (p.k * sinT + envSlope);
        out.gradX += dEtaDd * dirX;
        out.gradZ += dEtaDd * dirZ;

        const surge = localAmp * omega * (0.48 + 0.52 * Math.max(0, cosT)) * 0.72;
        out.flowX += dirX * surge;
        out.flowZ += dirZ * surge;
      }

      out.waveEnergy += localAmp;
    }
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.packets[i].active = false;
    }
    this.cursor = 0;
  }
}

export function sampleWaterWaveField(
  params: AmbientWaterWaveParams,
  splashes?: WaterSplashWaveBuffer | null,
  out: WaterWaveSample = createZeroWaterWaveSample()
): WaterWaveSample {
  out.heightOffset = 0;
  out.velY = 0;
  out.gradX = 0;
  out.gradZ = 0;
  out.flowX = 0;
  out.flowZ = 0;
  out.waveEnergy = 0;

  if (params.waterKind === 'none' || params.waterDepth <= 0.02) {
    return out;
  }

  const propRadius = Math.max(0.08, params.propRadius ?? 0.2);
  const depthMask = smoothstep(0.02, Math.max(0.14, propRadius * 0.65), params.waterDepth);
  const bodyScale =
    params.waterKind === 'lake' ? 1.0 : params.waterKind === 'bog' ? 0.52 : 0.44;
  const ambientMask = depthMask * bodyScale;

  const t = params.elapsed;
  const windNorm = clamp((params.windStrength - 0.14) / 2.15, 0, 1.35);
  const breezeMask = smoothstep(0, 0.14, params.windStrength);
  const windAngle = 0.56 + Math.sin(t * 0.018) * 0.22;
  const wdX = Math.cos(windAngle);
  const wdZ = Math.sin(windAngle);
  const perpX = -wdZ;
  const perpZ = wdX;

  const chopSpeed = 0.34 + clamp(windNorm, 0, 1) * 0.36;
  const d1x = wdX * 0.96 + perpX * 0.28;
  const d1z = wdZ * 0.96 + perpZ * 0.28;
  const d2x = wdX * 0.88 - perpX * 0.47;
  const d2z = wdZ * 0.88 - perpZ * 0.47;

  const kChop1 = 2.65;
  const wChop1 = 1.85 * chopSpeed;
  const phChop1 = (params.x * d1x + params.z * d1z) * kChop1 - t * wChop1;

  const kChop2 = 4.1;
  const wChop2 = 2.35 * chopSpeed;
  const phChop2 = (params.x * d2x + params.z * d2z) * kChop2 - t * wChop2;

  const chopAmp = (0.008 * breezeMask + clamp(windNorm, 0, 1.25) * 0.019) * ambientMask;
  const a1 = chopAmp * 0.65;
  const a2 = chopAmp * 0.35;

  const c1 = Math.cos(phChop1);
  const s1 = Math.sin(phChop1);
  const c2 = Math.cos(phChop2);
  const s2 = Math.sin(phChop2);

  out.heightOffset += a1 * s1 + a2 * s2;
  out.velY += -a1 * wChop1 * c1 - a2 * wChop2 * c2;
  out.gradX += a1 * kChop1 * c1 * d1x + a2 * kChop2 * c2 * d2x;
  out.gradZ += a1 * kChop1 * c1 * d1z + a2 * kChop2 * c2 * d2z;
  out.waveEnergy += chopAmp;

  const swellStrength = clamp(params.swellStrength, 0, 1);
  if (swellStrength > 0.002 && params.waterKind !== 'stream') {
    const swLenInv1 = 1.05;
    const swLenInv2 = 1.65;
    const swLenInv3 = 2.45;
    const swSpd = 0.24 + clamp(windNorm, 0, 1) * 0.22;

    const sDir1Len = Math.hypot(wdX + perpX * 0.09, wdZ + perpZ * 0.09);
    const s1x = (wdX + perpX * 0.09) / sDir1Len;
    const s1z = (wdZ + perpZ * 0.09) / sDir1Len;

    const sDir2Len = Math.hypot(wdX - perpX * 0.21, wdZ - perpZ * 0.21);
    const s2x = (wdX - perpX * 0.21) / sDir2Len;
    const s2z = (wdZ - perpZ * 0.21) / sDir2Len;

    const sDir3Len = Math.hypot(wdX + perpX * 0.36, wdZ + perpZ * 0.36);
    const s3x = (wdX + perpX * 0.36) / sDir3Len;
    const s3z = (wdZ + perpZ * 0.36) / sDir3Len;

    const wSw1 = 1.05 * swSpd;
    const wSw2 = 1.35 * swSpd;
    const wSw3 = 1.68 * swSpd;

    const pSw1 = (params.x * s1x + params.z * s1z) * swLenInv1 - t * wSw1;
    const pSw2 = (params.x * s2x + params.z * s2z) * swLenInv2 - t * wSw2;
    const pSw3 = (params.x * s3x + params.z * s3z) * swLenInv3 - t * wSw3;

    const swellAmp = (0.026 + clamp(windNorm, 0, 1.2) * 0.024) * swellStrength * ambientMask;
    const sa1 = swellAmp * 0.56;
    const sa2 = swellAmp * 0.3;
    const sa3 = swellAmp * 0.14;

    const cs1 = Math.cos(pSw1);
    const ss1 = Math.sin(pSw1);
    const cs2 = Math.cos(pSw2);
    const ss2 = Math.sin(pSw2);
    const cs3 = Math.cos(pSw3);
    const ss3 = Math.sin(pSw3);

    out.heightOffset += sa1 * ss1 + sa2 * ss2 + sa3 * ss3;
    out.velY += -sa1 * wSw1 * cs1 - sa2 * wSw2 * cs2 - sa3 * wSw3 * cs3;
    out.gradX +=
      sa1 * swLenInv1 * cs1 * s1x + sa2 * swLenInv2 * cs2 * s2x + sa3 * swLenInv3 * cs3 * s3x;
    out.gradZ +=
      sa1 * swLenInv1 * cs1 * s1z + sa2 * swLenInv2 * cs2 * s2z + sa3 * swLenInv3 * cs3 * s3z;
    out.waveEnergy += swellAmp;
  }

  if (params.waterKind !== 'stream') {
    const driftSpeed =
      (0.012 * breezeMask + clamp(windNorm, 0, 1.2) * 0.055 + swellStrength * 0.045) *
      smoothstep(0.04, 0.25, params.waterDepth) *
      bodyScale;
    out.flowX += wdX * driftSpeed;
    out.flowZ += wdZ * driftSpeed;
  }

  if (splashes) {
    splashes.accumulateInto(params.x, params.z, t, depthMask, out);
  }

  return out;
}
