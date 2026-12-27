export type GraphicsQuality = 'ULTRA' | 'HIGH' | 'BALANCED';

export interface GraphicsPresetFlags {
  quality: GraphicsQuality;
  planarReflections: boolean;
  reflectionResolution: number;
  volumetricLight: boolean;
  gpuParticles: boolean;
  gpuParticleCount: number;
  hdrBloom: boolean;
  motionBlur: boolean;
  shadowMapSize: 1024 | 2048;
  clearcoatEnabled: boolean;
}

const STORAGE_KEY = 'timber_stack_graphics_quality_v1';

let currentQuality: GraphicsQuality = (() => {
  if (typeof window === 'undefined') return 'ULTRA';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'ULTRA' || raw === 'HIGH' || raw === 'BALANCED') return raw;
  } catch {
    // Ignore storage errors
  }
  return 'ULTRA';
})();

const listeners = new Set<(q: GraphicsQuality) => void>();

export function getGraphicsQuality(): GraphicsQuality {
  return currentQuality;
}

export function setGraphicsQuality(q: GraphicsQuality): void {
  if (currentQuality === q) return;
  currentQuality = q;
  try {
    window.localStorage.setItem(STORAGE_KEY, q);
  } catch {
    // Ignore
  }
  for (const fn of listeners) fn(q);
}

export function subscribeGraphicsQuality(fn: (q: GraphicsQuality) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getGraphicsFlags(q: GraphicsQuality = currentQuality): GraphicsPresetFlags {
  if (q === 'BALANCED') {
    return {
      quality: q,
      planarReflections: false,
      reflectionResolution: 256,
      volumetricLight: true,
      gpuParticles: true,
      gpuParticleCount: 160,
      hdrBloom: false,
      motionBlur: false,
      shadowMapSize: 1024,
      clearcoatEnabled: true,
    };
  }
  if (q === 'HIGH') {
    return {
      quality: q,
      planarReflections: true,
      reflectionResolution: 256,
      volumetricLight: true,
      gpuParticles: true,
      gpuParticleCount: 320,
      hdrBloom: true,
      motionBlur: false,
      shadowMapSize: 1024,
      clearcoatEnabled: true,
    };
  }
  return {
    quality: 'ULTRA',
    planarReflections: true,
    reflectionResolution: 512,
    volumetricLight: true,
    gpuParticles: true,
    gpuParticleCount: 520,
    hdrBloom: true,
    motionBlur: true,
    shadowMapSize: 2048,
    clearcoatEnabled: true,
  };
}
