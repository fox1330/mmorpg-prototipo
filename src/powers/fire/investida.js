import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { family, burst, pose, flames, flatDir, isOwn, rnd } from './kit.js';
import { RAMPS } from '../particles.js';

// ---------------------------------------------------------------------------
// 4. Investida Ígnea (tecla 4): mobilidade ofensiva. Vai na direção da câmera.
//   Nv 1 Impulso Flamejante  explosão sob os pés que joga o corpo para a frente
//   Nv 2 Investida Explosiva avança em chamas, queimando quem atravessa (cada um uma vez)
//   Nv 3 Meteoro             salta alto e despenca, com uma grande explosão ao aterrissar
// Só o navegador do próprio jogador mexe no corpo (isOwn); servidor e outros jogadores seguem a
// posição que chega pela rede e calculam o dano ao longo dela.
// ---------------------------------------------------------------------------
function trail(fx, p, k = 1) {
  const q = (fx.settings.quality || 0) * k;
  for (let i = 0; i < 6 * q; i++) {
    fx.fire.emit({ pos: p.clone().add({ x: rnd(-0.5, 0.5), y: rnd(0.2, 1.8), z: rnd(-0.5, 0.5) }), vel: new THREE.Vector3(rnd(-1, 1), rnd(1, 3), rnd(-1, 1)),
      life: rnd(0.3, 0.6), size: [rnd(0.8, 1.3), 0.3], ramp: Math.random() < 0.4 ? RAMPS.fireHot : RAMPS.fire, alpha: 0.45, drag: 2, buoyancy: 3, turbulence: 3 });
  }
}

function dash(ctx, s, burning) {
  const { player, fx } = ctx;
  const dir = flatDir(ctx), own = isOwn(ctx);
  const T = s.time;
  pose(player, 'dash', { dur: T + 0.15, face: Math.atan2(dir.x, dir.z), lockMove: true,
    drive: own ? (t) => (t < T ? { x: dir.x * s.speed, z: dir.z * s.speed, accel: 200 } : { x: dir.x * 4, z: dir.z * 4, accel: 40 }) : null });
  if (own && player.velocity) player.velocity.y = Math.max(player.velocity.y, s.hop);
  // explosão de partida sob os pés
  const feet = player.position.clone().setY(player.position.y + 0.3);
  burst(ctx, feet, s, { radius: s.kick, power: s.power * 0.3, big: false, scorch: true, fires: 0, shake: 0.4 });
  const hitSet = new Set();
  let t = 0;
  const p = new THREE.Vector3();
  return {
    update(dt) {
      t += dt;
      p.copy(player.position);
      trail(fx, p, burning ? 1.6 : 0.6);
      if (burning && t < T + 0.1) {
        ctx.hit({ center: p.clone().setY(p.y + 1), radius: s.radius, power: s.power, force: s.force, damage: s.damage, burnTime: s.burnTime, sphere: true,
          spare: (e) => hitSet.has(e.pos), onHit: (q) => hitSet.add(q) });
      }
      return t < T + 0.15;
    },
  };
}

function meteor(ctx, s) {
  const { player, fx } = ctx;
  const dir = flatDir(ctx), own = isOwn(ctx);
  const R = s.rise;
  pose(player, 'dash', { dur: s.maxTime, face: Math.atan2(dir.x, dir.z), lockMove: true,
    drive: own ? (t) => ({ x: dir.x * (t < R ? s.forward : s.forward * 1.4), z: dir.z * (t < R ? s.forward : s.forward * 1.4), accel: 60 }) : null });
  if (own && player.velocity) { player.velocity.y = s.jump; player.grounded = false; }
  burst(ctx, player.position.clone().setY(player.position.y + 0.3), s, { radius: 3, power: 0, hit: false, big: false, fires: 0, shake: 0.5 });
  let t = 0, landed = false, end = 0, wasUp = false;
  return {
    update(dt) {
      t += dt;
      if (landed) { end += dt; return end < 0.4; }
      const p = player.position;
      const h = p.y - terrainHeight(p.x, p.z);
      if (h > 2) wasUp = true;
      if (t >= R) {
        if (own && player.velocity) player.velocity.y = -s.dive;
        trail(fx, p, 2.5);
        fx.embers.emit({ pos: p.clone().setY(p.y + 1), vel: new THREE.Vector3(rnd(-3, 3), rnd(4, 9), rnd(-3, 3)), life: 0.6, size: [0.12, 0.04], ramp: RAMPS.ember, drag: 1, buoyancy: -3 });
      } else trail(fx, p, 1);
      // aterrissou (o corpo daqui sabe; os outros olham a altura)
      if ((t > R && (own ? player.grounded || h < 0.6 : wasUp && h < 0.9)) || t >= s.maxTime) {
        landed = true;
        if (own && player.action) player.action.dur = player.action.t + 0.35;
        const at = p.clone().setY(terrainHeight(p.x, p.z) + 0.6);
        burst(ctx, at, s, { radius: s.radius, fires: 10, shake: 2.4 });
        fx.light(at, 0xff7a30, 500, 60, 0.9);
      }
      return true;
    },
  };
}

export const [investida1, investida2, investida3] = family({ key: 'investida', slot: 4, icon: '💨' }, [
  {
    name: 'Impulso Flamejante',
    settings: { power: 20, kick: 2.5, force: 8, damage: 0.2, burnTime: 2, speed: 34, time: 0.25, hop: 2, cost: 10, cooldown: 2.5 },
    cast: (ctx, s) => dash(ctx, s, false),
  },
  {
    name: 'Investida Explosiva', icon: '☄️',
    settings: { power: 55, kick: 3, radius: 2.6, force: 18, damage: 1, burnTime: 4, speed: 38, time: 0.45, hop: 2.5, cost: 18, cooldown: 4 },
    cast: (ctx, s) => dash(ctx, s, true),
  },
  {
    name: 'Meteoro', icon: '🌠',
    settings: { power: 170, radius: 11, force: 32, damage: 3, burnTime: 8, jump: 24, rise: 0.55, dive: 45, forward: 14, maxTime: 3, cost: 40, cooldown: 14 },
    cast: (ctx, s) => meteor(ctx, s),
  },
]);
