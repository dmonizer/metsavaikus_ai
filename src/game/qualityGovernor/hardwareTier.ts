import type { QualityTier } from './qualityProfiles';

export interface HardwareCapabilities {
  isSoftwareGl: boolean;
  isLowPowerGpu: boolean;
  gpuRenderer?: string;
}

export function detectInitialQualityTier(hw: HardwareCapabilities): QualityTier {
  if (hw.isSoftwareGl) return 0;
  if (hw.isLowPowerGpu) return 1;
  return 2;
}
