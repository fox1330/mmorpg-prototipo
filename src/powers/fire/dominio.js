import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { family, burst, pose, seeded, rnd } from './kit.js';
import { RAMPS } from '../particles.js';

// ---------------------------------------------------------------------------
// 6. Domínio das Chamas (tecla 6): controle ofensivo de área.
//   Nv 1 Rastro Flamejante       por um tempo, deixa fogo no chão por onde passa
//   Nv 2 Território Incandescente cobre de chamas a região mirada por um tempo
//   Nv 3 Inferno                 transforma uma área enorme em volta num campo de combustão:
//                                dano contínuo e explosões de tempos em tempos
// O fogo do chão queima quem está dentro a cada "tick" segundos (power × tickMul).
// ---------------------------------------------------------------------------
const ground = (x, z) => new THREE.Vector3(x, terrainHeight(x, z), z);

// chamas baixas espalhadas num círculo (só visual)
function carpet(fx, c, r, dt, rate) {
  let n = dt * rate * r * r * (fx.settings.quality || 0);
  while (n > 0) {
    if (n < 1 && Math.random() > n) break;
    n--;
    const a = rnd(0, Math.PI * 2), d = Math.sqrt(Math.random()) * r;
    const x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d;
    fx.fire.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + 0.1, z), vel: new THREE.Vector3(rnd(-0.5, 0.5), rnd(1.5, 3.5), rnd(-0.5, 0.5)),
      life: rnd(0.4, 0.8), size: [rnd(0.6, 1.1), 0.2], ramp: Math.random() < 0.25 ? RAMPS.fireHot : RAMPS.fire, alpha: 0.4, drag: 2, buoyancy: 3, turbulence: 2 });
    if (Math.random() < 0.04) fx.smoke.emit({ pos: new THREE.Vector3(x, terrainHeight(x, z) + 1, z), vel: new THREE.Vector3(0, 2, 0), life: rnd(2, 3), size: [1.5, 5], ramp: RAMPS.smoke, alpha: 0.25, drag: 1, buoyancy: 1, turbulence: 1 });
  }
}

const burnAt = (ctx, s, c, r) => ctx.hit({ center: c.clone().setY(c.y + 0.8), radius: r, power: s.power * s.tickMul, force: 1.5, damage: s.damage * 0.15, burnTime: 2.5, vTol: 2.5 });

function trailCast(ctx, s) {
  const { player, fx } = ctx;
  pose(player, 'raise', { dur: 0.4, at: 0.25 });
  fx.ring(player.position.clone().setY(player.position.y + 0.2), 3, 0.4);
  const patches = []; // { c, left }
  let t = 0, tick = 0;
  const last = player.position.clone();
  patches.push({ c: ground(last.x, last.z), left: s.life });
  return {
    update(dt) {
      t += dt;
      const p = player.position;
      if (t < s.duration && Math.hypot(p.x - last.x, p.z - last.z) >= s.step && p.y - terrainHeight(p.x, p.z) < 2.5) {
        last.copy(p);
        patches.push({ c: ground(p.x, p.z), left: s.life });
      }
      tick -= dt;
      const doTick = tick <= 0;
      if (doTick) tick = s.tick;
      for (let i = patches.length - 1; i >= 0; i--) {
        const q = patches[i];
        if ((q.left -= dt) <= 0) { patches.splice(i, 1); continue; }
        carpet(fx, q.c, s.radius, dt, 10);
        if (doTick) burnAt(ctx, s, q.c, s.radius);
      }
      return t < s.duration || patches.length > 0;
    },
  };
}

function areaCast(ctx, s, { around = false, blasts = false }) {
  const { player, fx } = ctx;
  const src = around ? player.position : ctx.aim();
  const c = ground(src.x, src.z);
  const rand = seeded(c.x, c.z, s.radius);
  pose(player, around ? 'slam' : 'raise', { dur: 0.6, at: 0.35 });
  fx.ring(c.clone().setY(c.y + 0.2), s.radius, 0.6);
  fx.light(c.clone().setY(c.y + 3), 0xff6a20, around ? 400 : 200, s.radius * 2.5, s.duration, null);
  ctx.scorch(c.x, c.z, s.radius * 0.9);
  let t = 0, tick = 0.3, next = s.every || 0;
  return {
    update(dt) {
      t += dt;
      const fade = Math.min(1, t / 0.5) * Math.min(1, (s.duration - t) / 0.8);
      carpet(fx, c, s.radius, dt, 3 * Math.max(0, fade));
      tick -= dt;
      if (tick <= 0) { tick = s.tick; burnAt(ctx, s, c, s.radius); }
      if (blasts && t >= next && t < s.duration - 0.3) {
        next += s.every;
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * s.radius * 0.9;
        const at = ground(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d);
        at.y += 0.6;
        burst(ctx, at, s, { radius: s.blastRadius, power: s.power, fires: 2, shake: 0.6 });
      }
      return t < s.duration;
    },
  };
}

export const [dominio1, dominio2, dominio3] = family({ key: 'dominio', slot: 6, icon: '♨️' }, [
  {
    name: 'Rastro Flamejante',
    settings: { power: 30, tickMul: 0.3, tick: 0.5, damage: 0.4, radius: 1.5, step: 1.3, life: 4, duration: 7, cost: 16, cooldown: 10 },
    cast: (ctx, s) => trailCast(ctx, s),
  },
  {
    name: 'Território Incandescente', icon: '🔥',
    settings: { power: 40, tickMul: 0.3, tick: 0.5, damage: 0.6, radius: 9, duration: 8, cost: 28, cooldown: 14 },
    cast: (ctx, s) => areaCast(ctx, s, {}),
  },
  {
    name: 'Inferno', icon: '😈',
    settings: { power: 60, tickMul: 0.25, tick: 0.5, damage: 1.2, radius: 22, duration: 12, every: 0.7, blastRadius: 5, force: 16, burnTime: 6, cost: 60, cooldown: 30 },
    cast: (ctx, s) => areaCast(ctx, s, { around: true, blasts: true }),
  },
]);
