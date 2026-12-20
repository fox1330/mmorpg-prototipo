import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { family, burst, pose, flames, seeded, rnd, flatDir } from './kit.js';
import { RAMPS } from '../particles.js';

// ---------------------------------------------------------------------------
// 3. Coluna de Fogo (tecla 3): ataque em área, no ponto mirado.
//   Nv 1 Erupção            pequena explosão de fogo sob os pés do alvo
//   Nv 2 Pilar Flamejante   coluna de fogo alta que fica queimando uma área maior
//   Nv 3 Erupção Vulcânica  várias erupções seguidas espalhadas na região mirada
// Antes de cada erupção o chão brilha (aviso). Os pontos das erupções saem de um sorteio com
// semente (o ponto mirado): servidor e navegadores sorteiam os mesmos lugares.
// ---------------------------------------------------------------------------
const ground = (x, z) => new THREE.Vector3(x, terrainHeight(x, z), z);

// brilho no chão antes da erupção
function warn(fx, p, r, k) {
  if (Math.random() < 0.6 * (fx.settings.quality || 0)) {
    const a = rnd(0, Math.PI * 2), d = Math.sqrt(Math.random()) * r;
    fx.embers.emit({ pos: new THREE.Vector3(p.x + Math.sin(a) * d, p.y + 0.1, p.z + Math.cos(a) * d), vel: new THREE.Vector3(0, rnd(1, 3) * (0.5 + k), 0),
      life: rnd(0.3, 0.6), size: [0.12, 0.04], ramp: RAMPS.ember, drag: 1, buoyancy: -1 });
  }
}

// jato de fogo subindo (só visual)
function jet(fx, p, r, h, n = 40) {
  const q = fx.settings.quality || 0;
  for (let i = 0; i < n * q; i++) {
    const a = rnd(0, Math.PI * 2), d = Math.sqrt(Math.random()) * r * 0.7;
    fx.fire.emit({ pos: new THREE.Vector3(p.x + Math.sin(a) * d, p.y + rnd(0, 0.5), p.z + Math.cos(a) * d), vel: new THREE.Vector3(rnd(-1, 1), rnd(0.6, 1) * h * 1.6, rnd(-1, 1)),
      life: rnd(0.4, 0.8), size: [r * rnd(0.4, 0.7), r * 0.2], ramp: Math.random() < 0.4 ? RAMPS.fireHot : RAMPS.fire, alpha: 0.4, drag: 1.5, buoyancy: 3, turbulence: 3 });
  }
}

function eruptions(ctx, s, { count, spread, delay, every, tall = 0, hold = 0 }) {
  const { player, fx } = ctx;
  const aim = ctx.aim();
  const center = ground(aim.x, aim.z);
  const rand = seeded(center.x, center.z, count);
  const spots = [];
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2, d = i === 0 ? 0 : Math.sqrt(rand()) * spread;
    spots.push({ p: ground(center.x + Math.sin(a) * d, center.z + Math.cos(a) * d), at: delay + i * every, fired: false, tick: 0 });
  }
  const dir = flatDir(ctx);
  pose(player, count > 1 ? 'raise' : 'slam', { dur: 0.6, at: 0.3, face: Math.atan2(dir.x, dir.z) });
  let t = 0;
  const end = delay + (count - 1) * every + hold + 0.1;
  return {
    update(dt) {
      t += dt;
      for (const sp of spots) {
        if (t < sp.at) { if (t > sp.at - delay) warn(fx, sp.p, s.radius, 1 - (sp.at - t) / delay); continue; }
        if (!sp.fired) {
          sp.fired = true;
          const at = sp.p.clone().setY(sp.p.y + 0.5);
          burst(ctx, at, s, { big: count > 1 || tall > 0, fires: 3, shake: 0.8 });
          jet(fx, sp.p, s.radius, Math.max(4, tall * 0.6), 60);
          if (tall) fx.light(sp.p.clone().setY(sp.p.y + tall * 0.5), 0xff7a30, 300, tall * 2, hold + 0.3);
          continue;
        }
        // pilar: continua queimando quem fica dentro (e jogando para cima)
        if (tall && t < sp.at + hold) {
          jet(fx, sp.p, s.radius, tall, 22);
          sp.tick -= dt;
          if (sp.tick <= 0) {
            sp.tick = s.tick;
            ctx.hit({ center: sp.p.clone().setY(sp.p.y + 1), radius: s.radius, power: s.power * s.tickMul, force: s.lift, damage: s.damage * 0.3, burnTime: s.burnTime, vTol: tall });
          }
        }
      }
      return t < end;
    },
  };
}

export const [coluna1, coluna2, coluna3] = family({ key: 'coluna', slot: 3, icon: '🌋' }, [
  {
    name: 'Erupção',
    settings: { power: 55, radius: 3, force: 12, damage: 0.6, burnTime: 4, delay: 0.45, cost: 12, cooldown: 2 },
    cast: (ctx, s) => eruptions(ctx, s, { count: 1, spread: 0, delay: s.delay, every: 0 }),
  },
  {
    name: 'Pilar Flamejante', icon: '🔥',
    settings: { power: 60, radius: 6, force: 14, damage: 1.2, burnTime: 6, delay: 0.5, height: 22, hold: 1.6, tick: 0.4, tickMul: 0.3, lift: 9, cost: 22, cooldown: 4.5 },
    cast: (ctx, s) => eruptions(ctx, s, { count: 1, spread: 0, delay: s.delay, every: 0, tall: s.height, hold: s.hold }),
  },
  {
    name: 'Erupção Vulcânica', icon: '🌋',
    settings: { power: 70, radius: 4.5, force: 18, damage: 1.5, burnTime: 7, delay: 0.5, count: 9, spread: 13, every: 0.28, cost: 42, cooldown: 12 },
    cast: (ctx, s) => eruptions(ctx, s, { count: Math.max(1, Math.round(s.count)), spread: s.spread, delay: s.delay, every: s.every }),
  },
]);
