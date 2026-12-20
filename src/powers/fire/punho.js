import * as THREE from 'three';
import { family, burst, pose, flames, flatDir, isOwn } from './kit.js';
import { RAMPS } from '../particles.js';

// ---------------------------------------------------------------------------
// 2. Punho Flamejante (tecla 2): combate corpo a corpo.
//   Nv 1 Punho em Chamas      punhos em fogo por um tempo: golpes dão dano extra e queimam
//   Nv 2 Punho Explosivo      por um tempo, cada golpe que acerta solta uma pequena explosão
//   Nv 3 Punho da Calamidade  um único soco carregado com uma explosão devastadora no impacto
//
// Os níveis 1 e 2 deixam body.fireFist = { onHit(vida) } enquanto duram. Quem chama é bindFireFist(core)
// (combate: evento 'hit'), ligado no navegador (solo) e no servidor (multiplayer).
// ---------------------------------------------------------------------------
export function bindFireFist(core) {
  core.on('hit', ({ attacker, target, res }) => {
    if (res !== 'hit' && res !== 'chit' && res !== 'armor') return;
    attacker?.character?.fireFist?.onHit(target);
  });
}

function enchant(ctx, s, explosive) {
  const { player, fx } = ctx;
  pose(player, 'raise', { dur: 0.45, at: 0.3 });
  fx.flash(player.position.clone().setY(player.position.y + 1.2), 1.6, new THREE.Color(5, 2, 0.5), 0.25);
  let t = 0, acc = 0;
  const hp = new THREE.Vector3();
  // visual do golpe (aqui, ou vindo do servidor)
  const draw = (p) => {
    if (explosive) burst(ctx, p, s, { radius: s.radius, big: false, scorch: false, shake: 0.4, hit: false });
    else { fx.flash(p, 0.9, new THREE.Color(6, 2.4, 0.6), 0.15); flames(fx, p, 10, 0.6, 4); }
  };
  const me = {
    onHit(e) {
      if (ctx.world.mirror || !e?.pos) return; // multiplayer: quem decide é o servidor
      const p = new THREE.Vector3(e.pos.x, e.pos.y + (e.height || 1.6) * 0.5, e.pos.z);
      if (explosive) ctx.hit({ center: p, radius: s.radius, power: s.power, force: s.force, damage: s.damage, burnTime: s.burnTime, sphere: true });
      else ctx.hit({ center: p, radius: 0.6, power: s.power, force: 2, damage: 0.1, burnTime: s.burnTime, sphere: true });
      draw(p);
      ctx.net({ h: p.toArray().map((x) => +x.toFixed(2)) });
    },
  };
  player.fireFist = me;
  return {
    onNet(d) { if (Array.isArray(d?.h)) draw(new THREE.Vector3(...d.h)); },
    update(dt) {
      t += dt;
      if (player.fireFist !== me) return false; // outro Punho por cima
      if (t >= s.duration) { player.fireFist = null; return false; }
      acc += dt * 50 * (explosive ? 1.5 : 1);
      while (acc >= 1) {
        acc -= 1;
        for (const side of ['L', 'R']) {
          player.handPos(side, hp);
          fx.fire.emit({ pos: hp.clone(), vel: new THREE.Vector3(0, 2, 0), life: 0.3, size: [0.45, 0.1], ramp: explosive ? RAMPS.fireHot : RAMPS.fire, alpha: 0.6, drag: 2, buoyancy: 2 });
        }
      }
      return true;
    },
  };
}

function calamity(ctx, s) {
  const { player, fx } = ctx;
  const dir = flatDir(ctx);
  const own = isOwn(ctx);
  const W = s.windup;
  pose(player, 'heavy', { dur: W + 0.45, at: W, face: Math.atan2(dir.x, dir.z), lockMove: true,
    drive: own ? (t) => (t > W - 0.12 && t < W + 0.05 ? { x: dir.x * s.lunge, z: dir.z * s.lunge, accel: 80 } : { x: 0, z: 0, accel: 30 }) : null });
  let t = 0, done = false;
  const hp = new THREE.Vector3();
  return {
    update(dt) {
      t += dt;
      if (!done) {
        // fogo juntando no punho
        player.handPos('R', hp);
        const k = Math.min(1, t / W);
        flames(fx, hp, 3 + k * 6, 0.4 + k * 0.8, 2);
        if (t < W) return true;
        done = true;
        const at = player.position.clone().addScaledVector(dir, 2.2).setY(player.position.y + 1);
        burst(ctx, at, s, { radius: s.radius, fires: 8, shake: 2.2, dir, coneDeg: s.angle });
        fx.light(at, 0xff7a30, 400, 50, 0.9);
      }
      return t < W + 0.45;
    },
  };
}

export const [punho1, punho2, punho3] = family({ key: 'punho', slot: 2, icon: '👊' }, [
  {
    name: 'Punho em Chamas',
    settings: { duration: 12, power: 14, burnTime: 3, cost: 14, cooldown: 14 },
    cast: (ctx, s) => enchant(ctx, s, false),
  },
  {
    name: 'Punho Explosivo', icon: '💥',
    settings: { duration: 14, power: 26, radius: 3, force: 10, damage: 0.3, burnTime: 4, cost: 22, cooldown: 16 },
    cast: (ctx, s) => enchant(ctx, s, true),
  },
  {
    name: 'Punho da Calamidade', icon: '🌋',
    settings: { power: 220, radius: 10, angle: 200, force: 40, damage: 4, burnTime: 8, windup: 0.75, lunge: 16, cost: 40, cooldown: 12 },
    cast: (ctx, s) => calamity(ctx, s),
  },
]);
