import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { RAMPS } from '../particles.js';
import { explosionSettings, explosionCfg } from '../explosion.js';

// Relâmpago: o personagem aponta para a mira, a energia se concentra no ponto
// (faíscas subindo, brilho no céu) e um raio gigante cai ali, com explosão intensa.
const rnd = (a, b) => a + Math.random() * (b - a);

export function lightningStrike() {
  return {
    id: 'lstrike',
    name: 'Relâmpago',
    icon: '🌩',
    element: 'lightning',
    slot: 3,
    settings: {
      power: 160,        // dano na vida (no centro do golpe)
      cost: 30,         // essência gasta
      cooldown: 4,
      hideWeapon: false, // guarda a arma da mão durante o poder
      delay: 0.6,        // aviso antes do raio cair (s)
      radius: 11,        // raio da explosão (m)
      force: 32,
      damage: 3.5,
      wind: 10,
      shockTime: 4,
      fireChance: 0.5,   // chance de o raio também pôr fogo no que atingir
      restrikes: 2,      // raios extras logo depois do primeiro
      skyHeight: 140,    // de onde o raio cai (m acima do alvo)
      screenFlash: 0.55, // clarão na tela (0 = desliga)
      recoverTime: 0.5,  // braço apontando depois do raio
      // explosão (pasta 💥 Explosão no painel)
      ...explosionSettings({ exFlash: 1.4, exShockSpeed: 120, exShockReach: 2.5, exFlare: 1.5, exFlareSize: 0.16, exFlareTime: 0.8 }),
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const target = ctx.aim(400);
      const dir = target.clone().sub(player.position);
      const face = Math.atan2(dir.x, dir.z);
      const D = Math.max(0.05, s.delay);
      player.playAction({
        dur: D + Math.max(0.15, s.recoverTime), face,
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const up = THREE.MathUtils.smoothstep(t, 0, 0.15);
          const hit = THREE.MathUtils.smoothstep(t, D - 0.05, D + 0.05);
          // braço apontando para o alvo; no impacto, puxa o braço para baixo
          L(m.armR.rotation, 'x', -2.2 * up + 0.5 * hit);
          L(m.armR.rotation, 'z', 0.1);
          L(m.armL.rotation, 'x', -0.4 * up);
          L(m.armL.rotation, 'z', -0.35 * up);
          L(m.torso.rotation, 'x', -0.1 * up + 0.2 * hit);
        },
      });

      const tmp = new THREE.Vector3();
      const sky = target.clone().add(new THREE.Vector3(rnd(-15, 15), s.skyHeight, rnd(-15, 15)));
      const mark = fx.light(target.clone().setY(target.y + 2), 0x9cc8ff, 10, 18, D + 0.05, null);
      // brilho na nuvem lá em cima
      fx.flash(sky, 14, new THREE.Color(0.35, 0.45, 0.8), D + 0.1);
      let t = 0, struck = false, restruck = 0, sacc = 0, aacc = 0;

      function strike(main) {
        fx.bolt(sky, target, { width: main ? 0.75 : 0.4, glow: 6, dur: main ? 0.5 : 0.25, branches: main ? 7 : 3, jag: 0.1, seg: 1.4, rejag: 0.06 });
        if (s.screenFlash > 0) fx.screenFlash(s.screenFlash * (main ? 1 : 0.5), main ? 0.25 : 0.12);
      }

      let off = false;
      return {
        // ficou sem poderes enquanto preparava (powers/index.js sealLife): some sem disparar
        abort() { if (!struck) off = true; },
        update(dt) {
          if (off) return false;
          t += dt;
          if (!struck) {
            const k = Math.min(1, t / D);
            if (mark) mark.peak = 20 + 200 * k * k;
            // faíscas subindo do ponto, arcos rasteiros
            sacc += dt * (60 + 300 * k) * fx.settings.quality;
            while (sacc >= 1) {
              sacc -= 1;
              const a = rnd(0, Math.PI * 2), r = rnd(0, s.radius * 0.5) * (1 - k * 0.6);
              const x = target.x + Math.cos(a) * r, z = target.z + Math.sin(a) * r;
              tmp.set(x, Math.max(target.y, terrainHeight(x, z)) + 0.1, z);
              fx.sparks.emit({ pos: tmp, vel: new THREE.Vector3(-Math.cos(a) * 2, rnd(3, 10), -Math.sin(a) * 2), life: rnd(0.2, 0.5), size: [0.1, 0.02], ramp: RAMPS.spark, drag: 1, ground: false });
            }
            aacc += dt * (5 + 25 * k) * fx.settings.electric;
            if (Math.random() < dt * (4 + 16 * k) * fx.settings.electric) fx.groundArcs(target, s.radius * (0.3 + 0.5 * k), 1, { width: 0.05, dur: [0.06, 0.16] });
            while (aacc >= 1) {
              aacc -= 1;
              fx.arc(tmp.copy(target).add(new THREE.Vector3(rnd(-2, 2), rnd(0, 1.5), rnd(-2, 2))), rnd(1.5, 3.5));
            }
            if (t < D) return true;

            // ---------- o raio cai ----------
            struck = true;
            strike(true);
            const R = s.radius;
            fx.electricBurst(target, R * 0.6, R / 5);
            // raios grossos espalhando pelo chão a partir do ponto de impacto
            fx.groundArcs(target, R * 1.8, Math.round(10 * fx.settings.electric), { width: 0.1, dur: [0.2, 0.5] });
            fx.residualCharge(target, 2.5, R * 0.8);
            // o calor do raio explode: clarão, onda de choque e fumaça
            ctx.explode(target, { radius: R, element: 'lightning', power: 1.2, cfg: explosionCfg(s) });
            fx.explosion(target, R * 0.4, R / 20); // um pouco de fogo junto
            fx.flash(target, R * 0.45, new THREE.Color(2.2, 2.6, 3.6), 0.3);
            fx.light(target.clone().setY(target.y + 3), 0xc0dcff, 1200, R * 8, 0.7);
            ctx.shake(3.2, target);
            ctx.hit({ center: target, radius: R, power: s.power, force: s.force, damage: s.damage, sphere: true, status: 'shock', burnTime: s.shockTime,
              onHit: (p) => {
                if (Math.random() < s.fireChance) fx.burn(p, { duration: s.shockTime * 1.5, radius: 0.4, height: 1.6, offY: 0.2, rate: 0.7 });
              } });
            // a onda de vento sai junto com a onda de choque (módulo de explosão)
            const gr = ctx.groundReach(target, R * 0.8);
            if (gr > 1) {
              ctx.scorch(target.x, target.z, gr);
              ctx.groundFires(target, gr, 6, { duration: s.shockTime * 1.5 });
            }
            return true;
          }
          // raios de repetição
          const after = t - D;
          if (restruck < s.restrikes && after > 0.08 + restruck * 0.12) { restruck++; strike(false); }
          return after < 0.6;
        },
      };
    },
  };
}
