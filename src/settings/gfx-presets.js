// ---------------------------------------------------------------------------
// Predefinições gráficas, da mais leve à mais bonita. Cada uma ajusta também grama, partículas, luzes, folhas,
// poeira, nuvens e lagos. Usadas por graphics.js (jogo) e quality.js (menu, inclusive antes de o jogo carregar).
// Criar uma nova: acrescentar aqui e em LEVELS (o automático desce por essa ordem).
// ---------------------------------------------------------------------------
export const LEVELS = ['Mínimo', 'Simples', 'Equilibrado', 'Alto', 'Cinematográfico'];
export const LEVEL_INFO = {
  'Mínimo': 'Para PCs e celulares fracos',
  'Simples': 'Leve, com sombras',
  'Equilibrado': 'Bonito e fluido',
  'Alto': 'Raios de sol e reflexos',
  'Cinematográfico': 'Tudo no máximo',
};
export const maxDpr = () => Math.min(globalThis.devicePixelRatio || 1, 2);

export function gfxPresets() {
  return {
    'Mínimo': {
      gfx: { pixelRatio: 0.6, shadows: false, softShadows: false, bloom: false, godRays: false, grading: false, lens: false, msaa: 0,
        lampLights: false, fxLights: 0, ao: false, wetReflections: false, particles: 0.35, maxParticles: 0.3, shadowEvery: 3, shadowDistance: 20, drawDistance: 110, terrainDetail: 160 },
      clouds: { mode: 'Simples', simpleCount: 40 },
      grass: { enabled: true, quality: 'Leve', segments: 1, width: 2.2, height: 0.66, distance: 24, density: 6, flowers: 0.6, castShadows: false, shadows: false },
      lakes: { reflections: false },
      leaves: { count: 400 },
      dust: { burst: 0.4, dirtRate: 0.3 },
    },
    'Simples': {
      gfx: { pixelRatio: 1, shadows: true, shadowRes: 1024, softShadows: true, bloom: false, godRays: false, grading: false, lens: false, msaa: 0,
        lampLights: false, fxLights: 2, ao: false, wetReflections: false, particles: 0.6, maxParticles: 0.6, shadowEvery: 2, shadowDistance: 25, drawDistance: 180, terrainDetail: 240 },
      clouds: { mode: 'Simples', simpleCount: 110 },
      grass: { enabled: true, quality: 'Leve', segments: 1, width: 1.7, height: 0.7, distance: 30, density: 8, flowers: 0.8, castShadows: false, shadows: true },
      lakes: { reflections: false },
      leaves: { count: 2000 },
      dust: { burst: 0.7, dirtRate: 0.6 },
    },
    // meio-termo: boa aparência, bem mais leve (sem raios de sol, nuvens e reflexos em resolução menor)
    'Equilibrado': {
      gfx: { pixelRatio: 1, shadows: true, shadowRes: 2048, softShadows: true, bloom: true, bloomStrength: 0.3, godRays: false, grading: true, lens: true, vignette: 0.3, saturation: 1.08, contrast: 1.1, warmth: 0.25,
        msaa: 2, lampLights: true, fxLights: 3, ao: true, wetReflections: true, wetResolution: 0.33, particles: 0.85, maxParticles: 0.85, shadowEvery: 1, shadowDistance: 30, drawDistance: 400, terrainDetail: 480 },
      clouds: { mode: 'Volumétrica', steps: 28, lightSteps: 2, resolution: 0.33 },
      grass: { enabled: true, quality: 'Alta', segments: 2, width: 1.2, height: 0.7, distance: 38, density: 12, flowers: 1, castShadows: false, shadows: true },
      lakes: { reflections: true, resolution: 0.33 },
      leaves: { count: 3500 },
      dust: { burst: 1, dirtRate: 1 },
    },
    // entre os dois: raios de sol e reflexos melhores, sem as opções mais caras (sombra 4096 com grama, nuvens finas)
    'Alto': {
      gfx: { pixelRatio: Math.min(maxDpr(), 1.5), shadows: true, shadowRes: 4096, softShadows: true, bloom: true, bloomStrength: 0.35, godRays: true, godRayIntensity: 0.6, grading: true, lens: true, vignette: 0.32, saturation: 1.1, contrast: 1.12, warmth: 0.28,
        msaa: 4, lampLights: true, fxLights: 4, ao: true, wetReflections: true, wetResolution: 0.33, particles: 1, maxParticles: 1, shadowEvery: 1, shadowDistance: 30, drawDistance: 800, terrainDetail: 480 },
      clouds: { mode: 'Volumétrica', steps: 40, lightSteps: 3, resolution: 0.33 },
      grass: { enabled: true, quality: 'Alta', segments: 2, width: 1.1, height: 0.7, distance: 43, density: 13, flowers: 1, castShadows: false, shadows: true },
      lakes: { reflections: true, resolution: 0.4 },
      leaves: { count: 4200 },
      dust: { burst: 1, dirtRate: 1 },
    },
    'Cinematográfico': {
      gfx: { pixelRatio: maxDpr(), shadows: true, shadowRes: 4096, softShadows: true, bloom: true, bloomStrength: 0.35, godRays: true, godRayIntensity: 0.7, grading: true, lens: true, vignette: 0.35, saturation: 1.1, contrast: 1.13, warmth: 0.3,
        msaa: 4, lampLights: true, fxLights: 4, ao: true, wetReflections: true, wetResolution: 0.5, particles: 1, maxParticles: 1, shadowEvery: 1, shadowDistance: 30, drawDistance: 2000, terrainDetail: 480 },
      clouds: { mode: 'Volumétrica', steps: 56, lightSteps: 3, resolution: 0.5 },
      grass: { enabled: true, quality: 'Alta', segments: 2, width: 1, height: 0.7, distance: 48, density: 15, flowers: 1, castShadows: true, castDistance: 25, shadows: true },
      lakes: { reflections: true, resolution: 0.5 },
      leaves: { count: 5000 },
      dust: { burst: 1, dirtRate: 1 },
    },
  };
}
