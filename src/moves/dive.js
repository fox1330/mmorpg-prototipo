import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { inShield } from '../world/shield.js';

// ---------------------------------------------------------------------------
// Queda rápida: no ar (sem voar), segurar Ctrl (ou C) puxa o corpo para baixo bem mais rápido;
// ao tocar o chão rápido o bastante, causa um impacto (dano, empurrão, onda de vento, poeira).
//
//   const dive = createDive({ powers, shake, dust, headless })
//   dive.attach(corpo, { life, mul: () => multiplicador de dano, onImpact(corpo, velocidade) })
//   dive.impact(corpo, velocidade, { life, mul, apply, visual })   (multiplayer: só o desenho)
//
// A física (Player._update) lê corpo.dive = dive.settings e chama corpo.onDiveLand(corpo, velocidade).
// O mesmo código roda no servidor (apply = dano de verdade) e no navegador (visual).
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const DUST = [new THREE.Color(0.62, 0.54, 0.42), new THREE.Color(0.46, 0.4, 0.32), new THREE.Color(0.3, 0.27, 0.22)];
const RING = new THREE.Color(0.9, 0.78, 0.6);

export const DIVE_DEFAULTS = {
  enabled: true,
  accel: 85,         // puxão para baixo (m/s²) enquanto segura
  maxSpeed: 55,      // velocidade máxima de queda (m/s)
  minImpact: 14,     // velocidade mínima no chão para causar impacto (m/s)
  radius: 4,         // raio do impacto mais fraco (m)
  radiusMax: 10,     // raio do impacto na velocidade máxima (m)
  damage: 15,        // dano mais fraco (vida)
  damageMax: 55,     // dano na velocidade máxima (vida)
  force: 14,         // empurrão
  houseDamage: 0.5,  // dano nas casas
  wind: 5,           // força da onda de vento
  shake: 1,          // tremor da tela (x)
  effects: 1,        // poeira e efeitos (x)
};

export function createDive({ powers, shake = null, dust = null, headless = false }) {
  const settings = { ...DIVE_DEFAULTS };
  const hooks = { onImpact: [] };
  // (spare: função (vida) → true para poupar do dano; o jogador não machuca quem está segurando) // (corpo, velocidade, força 0..1)

  // força do impacto (0..1) pela velocidade com que chegou no chão
  const strength = (speed) => THREE.MathUtils.clamp((speed - settings.minImpact) / Math.max(1, settings.maxSpeed - settings.minImpact), 0, 1);

  function impact(body, speed, { life = null, mul = 1, apply = true, visual = !headless, spare = null } = {}) {
    if (!settings.enabled) return;
    const k = strength(speed);
    const p = body.position;
    const R = THREE.MathUtils.lerp(settings.radius, settings.radiusMax, k);
    const ctx = powers.ctx;
    // onda de vento (grama, árvores, poeira, destroços) dos dois lados: é visual e física
    ctx.blast({ x: p.x, y: p.y + 0.3, z: p.z, radius: R * 1.8, strength: settings.wind * (0.4 + 0.6 * k), speed: 40, duration: 0.7, width: 5 });
    if (apply) {
      ctx.hit({
        center: new THREE.Vector3(p.x, p.y + 0.5, p.z), radius: R, force: settings.force * (0.5 + 0.5 * k),
        power: THREE.MathUtils.lerp(settings.damage, settings.damageMax, k) * mul, damage: body.keepFloor ? 0 : settings.houseDamage * (0.4 + 0.6 * k), // keepFloor: pousou num telhado para lutar ali, não fura a laje
        status: null, burn: false, vTol: 2.5, exclude: life, spare, // spare: quem não leva (ex.: o agarrado)
      });
    }
    if (visual) visuals(body, p, R, k);
    for (const f of hooks.onImpact) f(body, speed, k);
  }

  function visuals(body, p, R, k) {
    const fx = powers.fx;
    const t = terrainHeight(p.x, p.z), roof = body.grounded && p.y > t + 1.5, g = roof ? p.y : t; // caiu em cima de um telhado: o efeito é lá em cima
    const q = fx.settings.quality * settings.effects;
    shake?.impulse?.((0.5 + 2.2 * k) * settings.shake);
    fx.ring(new THREE.Vector3(p.x, g + 0.15, p.z), R, 0.45 + 0.3 * k, RING.clone().multiplyScalar(0.5 + 0.6 * k));
    if (k > 0.35 && !roof) fx.scorch(p.x, p.z, 1 + 2 * k); // marca no chão (cratera)
    dust?.burst?.(new THREE.Vector3(p.x, g + 0.5, p.z), new THREE.Vector3(R, 1, R));
    // saia de poeira correndo pelo chão
    for (let i = 0; i < (40 + 110 * k) * q; i++) {
      const a = rnd(0, Math.PI * 2), sp = rnd(6, 14 + 22 * k);
      fx.smoke.emit({ pos: new THREE.Vector3(p.x + Math.cos(a) * 0.6, g + rnd(0.05, 0.5), p.z + Math.sin(a) * 0.6),
        vel: new THREE.Vector3(Math.cos(a) * sp, rnd(0.3, 2.5), Math.sin(a) * sp), life: rnd(0.7, 1.6 + k),
        size: [rnd(0.6, 1.2), rnd(2, 3.5 + 3 * k)], ramp: DUST, alpha: 0.16, drag: 2.4, buoyancy: 0.3, turbulence: 1.5 });
    }
    // pedrinhas e terra pulando
    for (let i = 0; i < (12 + 40 * k) * q; i++) {
      const a = rnd(0, Math.PI * 2), sp = rnd(2, 7 + 6 * k);
      fx.smoke.emit({ pos: new THREE.Vector3(p.x + Math.cos(a) * rnd(0.3, 1.5), g + 0.1, p.z + Math.sin(a) * rnd(0.3, 1.5)),
        vel: new THREE.Vector3(Math.cos(a) * sp * 0.4, rnd(5, 9 + 8 * k), Math.sin(a) * sp * 0.4), life: rnd(0.6, 1.1),
        size: [0.22, 0.16], ramp: DUST, alpha: 0.9, drag: 0.2, buoyancy: -18 });
    }
  }

  // liga a queda rápida num corpo (Player): física + impacto ao chegar no chão
  function attach(body, { life = null, mul = () => 1, onImpact = null, spare = null } = {}) {
    body.dive = settings;
    body.onDiveLand = (b, speed) => {
      if (speed < settings.minImpact || (life && !life.alive) || inShield(b.position)) return; // na torre protegida a queda não vira golpe
      if (onImpact) onImpact(b, speed);
      else impact(b, speed, { life, mul: mul(), spare });
    };
  }

  return { settings, hooks, attach, impact, strength };
}
