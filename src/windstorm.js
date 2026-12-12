import * as THREE from 'three';
import { wind } from './wind.js';
import { createVortex } from './vortex.js';

// ---------------------------------------------------------------------------
// Ventania local reutilizável: rajada de vento em volta de um ponto (dobra grama,
// árvores, arrasta poeira, sacode a câmera) + redemoinho de folhas.
//   const storm = createWindstorm(scene);
//   storm.update(dt, posição, intensidade 0..1)   ← chamar todo frame
// Sobe e desce suave (não liga/desliga de golpe). Só existe uma rajada local
// no shader do vento, então use uma ventania ativa por vez.
// ---------------------------------------------------------------------------
export function createWindstorm(scene) {
  const settings = {
    enabled: true,
    radius: 9,         // raio do vento (m)
    strength: 1.6,     // força do vento
    vortex: true,      // redemoinho de folhas
    fade: 1.5,         // segundos para ligar/desligar suave
  };
  const vortex = createVortex();
  scene.add(vortex.mesh);
  const pos = new THREE.Vector3();
  let level = 0;

  return {
    settings, vortex,
    get level() { return level; },
    // intensity: 0..1 (ex.: 0.75 parado, 1 andando)
    update(dt, center, intensity = 1) {
      const want = settings.enabled && center ? THREE.MathUtils.clamp(intensity, 0, 1) : 0;
      const k = 1 - Math.exp(-dt * 3 / Math.max(0.05, settings.fade));
      level += (want - level) * k;
      if (center) pos.copy(center);
      const power = settings.strength * level;
      wind.setGust(pos, settings.radius, power);
      vortex.settings.radius = settings.radius * 0.4;
      vortex.update(dt, pos, settings.vortex ? Math.min(power / 1.5, 1) : 0);
    },
  };
}
