import * as THREE from 'three';
import { options } from './settings/options.js';

// Tremor de tela causado pelo vento.
// A FREQUÊNCIA cresce com a força do vento (vento 1 → hzPerWind Hz; vento 3 → 3x mais rápido).
// A fase é acumulada a cada frame, então mudar o vento não causa "pulos" na câmera.
export class ScreenShake {
  constructor(camera) {
    this.camera = camera;
    this.enabled = true;
    this.amplitude = 0.18;   // graus
    this.hzPerWind = 0.8;    // tremores por segundo para cada unidade de vento
    this.frequency = 0;      // Hz atual (só leitura, mostrado no painel)
    this.phase = 0;
    this.kick = 0;           // tremor extra de explosões (decai sozinho)
    this.kickPhase = 0;
  }

  // Explosões/poderes: tremor forte e rápido que some em ~0,5 s
  impulse(amount = 1) { this.kick = Math.min(3, this.kick + amount); }

  update(dt, windStrength) {
    const user = options.camera.shake; // preferência do jogador (0 = sem tremor)
    if (this.kick > 0.001 && this.enabled && user > 0) {
      this.kickPhase += dt * 38;
      const a = THREE.MathUtils.degToRad(this.kick * 1.2 * user);
      this.camera.rotateX(Math.sin(this.kickPhase) * a);
      this.camera.rotateY(Math.sin(this.kickPhase * 1.37 + 1.3) * a * 0.8);
      this.camera.rotateZ(Math.sin(this.kickPhase * 0.71 + 2.1) * a * 0.5);
    }
    this.kick *= Math.exp(-6 * dt);
    const hz = this.hzPerWind * windStrength;
    this.frequency = Math.round(hz * 100) / 100; // só para exibição
    this.phase += dt * hz * Math.PI * 2;
    if (!this.enabled || windStrength <= 0) return;

    // some com vento quase zero; cresce levemente com ventos fortes
    const amp = user * THREE.MathUtils.degToRad(this.amplitude) *
      THREE.MathUtils.smoothstep(windStrength, 0, 0.4) * (0.7 + 0.3 * Math.min(windStrength, 3) / 3);
    const p = this.phase;
    // senos com razões irracionais = movimento irregular, sem padrão óbvio
    const pitch = (Math.sin(p) * 0.6 + Math.sin(p * 1.73 + 1.1) * 0.4) * amp;
    const yaw = (Math.sin(p * 0.91 + 2.3) * 0.6 + Math.sin(p * 2.37 + 0.4) * 0.4) * amp;
    const roll = Math.sin(p * 1.31 + 4.2) * amp * 0.5;

    this.camera.rotateX(pitch);
    this.camera.rotateY(yaw);
    this.camera.rotateZ(roll);
  }
}
