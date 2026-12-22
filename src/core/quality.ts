import type { QualityName, QualitySettings } from './types';
export const QUALITY: Record<QualityName, QualitySettings> = {
  low: { name: 'low', renderScale: .6, terrainError: 9, patchSize: 32, cloudSteps: 28, cloudResolution: .34, fogSteps: 10, treeDistance: 1100, treeDensity: .5, waterReflectionSteps: 14, shadowSize: 1024, anisotropy: 2 },
  balanced: { name: 'balanced', renderScale: .75, terrainError: 6.5, patchSize: 64, cloudSteps: 40, cloudResolution: .5, fogSteps: 14, treeDistance: 1800, treeDensity: .75, waterReflectionSteps: 24, shadowSize: 2048, anisotropy: 4 },
  high: { name: 'high', renderScale: 1, terrainError: 5, patchSize: 64, cloudSteps: 56, cloudResolution: .5, fogSteps: 18, treeDistance: 2500, treeDensity: 1, waterReflectionSteps: 36, shadowSize: 2048, anisotropy: 8 },
  ultra: { name: 'ultra', renderScale: 1, terrainError: 3.6, patchSize: 64, cloudSteps: 80, cloudResolution: .65, fogSteps: 26, treeDistance: 3200, treeDensity: 1, waterReflectionSteps: 56, shadowSize: 2048, anisotropy: 16 },
};
