import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { RAMPS } from '../particles.js';
import { explosionSettings, explosionCfg } from '../explosion.js';

// Onda de Choque: o personagem levita, a eletricidade vai se acumulando em volta
// (faíscas e arcos cada vez mais intensos) e ele solta uma onda elétrica esférica
// que devasta tudo no raio, eletrocutando quem for atingido.
const rnd = (a, b) => a + Math.random() * (b - a);

export function lightningShockwave() {
  return {
    id: 'lshock',
    name: 'Onda de Choque',
    icon: '🌩️',
    element: 'lightning',
    slot: 2,
    settings: {
      power: 110,        // dano na vida (no centro do golpe)
      cost: 35,         // essência gasta
      cooldown: 5,
      hideWeapon: false, // guarda a arma da mão durante o poder
      levitate: 2.4,     // altura que ele sobe (m)
      charge: 1.2,       // tempo acumulando energia (s)
      radius: 24,        // raio da onda (m)
      speed: 42,         // velocidade da onda (m/s)
      force: 26,
      damage: 2.6,
      wind: 10,
      shockTime: 4,
      arcs: 1,           // quantidade de arcos (x)
      hoverAfter: 0.6,   // segundos ainda flutuando depois da onda
      recoverTime: 1.0,  // tempo até voltar à pose normal
      // explosão (pasta 💥 Explosão no painel)
      ...explosionSettings({ exSmoke: 0.5, exSmokeTime: 4, exFlare: 0.8 }),
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const C = s.charge, R = s.radius;
      const life = R / s.speed + 0.25;
      const H = s.levitate;
      player.playAction({
        dur: C + Math.max(s.hoverAfter + 0.1, s.recoverTime), lockMove: true,
        // sobe devagar, fica no alto e desce depois da onda
        levitate: (t) => (t < C + s.hoverAfter ? H * THREE.MathUtils.smoothstep(t, 0, C * 0.7) : 0),
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const rise = THREE.MathUtils.smoothstep(t, 0, C * 0.6);
          const burst = THREE.MathUtils.smoothstep(t, C, C + 0.08);
          const tremble = Math.sin(t * 60) * 0.04 * rise * (1 - burst);
          // braços abertos para baixo, cabeça e tronco para trás → explode com tudo aberto
          L(m.armL.rotation, 'x', -0.25 * rise);
          L(m.armR.rotation, 'x', -0.25 * rise);
          L(m.armL.rotation, 'z', -0.75 * rise * (1 - burst) - 2.0 * burst + tremble);
          L(m.armR.rotation, 'z', 0.75 * rise * (1 - burst) + 2.0 * burst - tremble);
          L(m.torso.rotation, 'x', -0.22 * rise * (1 - burst) - 0.1 * burst);
          L(m.legL.rotation, 'x', 0.15 * rise + Math.sin(t * 3) * 0.08);
          L(m.legR.rotation, 'x', -0.1 * rise - Math.sin(t * 3) * 0.08);
        },
      });

      const center = new THREE.Vector3(), tmp = new THREE.Vector3(), d = new THREE.Vector3();
      const body = new THREE.Vector3();
      const glow = fx.light(player.position, 0x8ab8ff, 20, 16, C + 0.05, null);
      let t = 0, burst = false, prevFront = 0, sacc = 0, aacc = 0, cacc = 0;

      let off = false;
      return {
        // ficou sem poderes enquanto preparava (powers/index.js sealLife): some sem disparar
        abort() { if (!burst) off = true; },
        update(dt) {
          if (off) return false;
          t += dt;
          if (!burst) {
            const k = Math.min(1, t / C);
            body.copy(player.position); body.y += 1.1;
            if (glow) { glow.l.position.copy(body); glow.peak = 30 + 260 * k * k; }
            const q = fx.settings.quality;
            // faíscas saindo do corpo
            sacc += dt * (40 + 260 * k) * q;
            while (sacc >= 1) {
              sacc -= 1;
              d.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
              tmp.copy(body).addScaledVector(d, rnd(0.2, 0.7));
              fx.sparks.emit({ pos: tmp, vel: d.multiplyScalar(rnd(2, 8) * (0.5 + k)), life: rnd(0.2, 0.6), size: [0.09, 0.02], ramp: RAMPS.spark, drag: 2, buoyancy: -3 });
            }
            // brilho de plasma em volta
            if (Math.random() < 0.6) fx.fire.emit({ pos: body.clone(), vel: new THREE.Vector3(0, 0.5, 0), life: 0.3, size: [1.2 + k * 1.5, 0.8], ramp: RAMPS.plasma, alpha: 0.18 + k * 0.2, drag: 3, ground: false });
            // arcos do corpo para o ar e para o chão, cada vez mais frequentes
            const E = fx.settings.electric;
            aacc += dt * (4 + 30 * k) * s.arcs * E;
            while (aacc >= 1) {
              aacc -= 1;
              const len = rnd(1.5, 3 + 4 * k);
              if (Math.random() < 0.3) {
                const a = rnd(0, Math.PI * 2), r = rnd(1, 4);
                const x = body.x + Math.cos(a) * r, z = body.z + Math.sin(a) * r;
                fx.bolt(body, new THREE.Vector3(x, terrainHeight(x, z), z), { width: 0.04, glow: 5, dur: rnd(0.08, 0.18), branches: 1, jag: 0.22, seg: 0.2 });
              } else fx.arc(body, len, { width: 0.045 });
            }
            // raios rastejando no chão embaixo dele e subindo da lança de energia para o céu
            if (Math.random() < dt * (3 + 14 * k) * E) fx.groundArcs(player.position, rnd(2, 3 + 5 * k), 1, { width: 0.045, dur: [0.06, 0.16] });
            if (Math.random() < dt * 4 * k * E) fx.bolt(body, body.clone().add(new THREE.Vector3(rnd(-2, 2), rnd(3, 8), rnd(-2, 2))), { width: 0.05, glow: 6, dur: rnd(0.08, 0.18), branches: 2, jag: 0.22, seg: 0.3 });
            ctx.world.shake?.impulse(0.03 * k);
            if (t < C) return true;

            // ---------- onda ----------
            burst = true;
            center.copy(body);
            fx.shell(center, R, life + 0.3, new THREE.Color(0.35, 0.65, 1.8), { reach: (life - 0.25) / (life + 0.3), power: 1.8 });
            fx.electricBurst(center, 5, 1.4);
            ctx.explode(center, { radius: 6, element: 'lightning', power: 0.7, cfg: explosionCfg(s) });
            fx.screenFlash(0.3, 0.15);
            // raios grossos saindo em todas as direções
            for (let i = 0; i < Math.round(10 * fx.settings.electric); i++) {
              d.set(rnd(-1, 1), rnd(-0.5, 0.8), rnd(-1, 1)).normalize();
              fx.bolt(center, center.clone().addScaledVector(d, R * rnd(0.4, 0.9)), { width: 0.1, glow: 6, dur: rnd(0.2, 0.4), branches: 3, jag: 0.14, seg: 0.6 });
            }
            fx.light(center, 0x9cc8ff, 500, R * 2.5, 1.0);
            ctx.shake(2.6);
            const reach = ctx.groundReach(center, R);
            // onda de vento esférica: no ar ela desce até a grama
            ctx.blast({ x: center.x, y: center.y, z: center.z, radius: R * 1.3, strength: s.wind, speed: s.speed, duration: life + 0.5, width: 7 });
            if (reach > 0) {
              fx.ring(center.clone().setY(terrainHeight(center.x, center.z)), reach * 1.1, 0.6, new THREE.Color(0.7, 1.0, 2.4));
              if (reach > 3) ctx.scorch(center.x, center.z, reach * 0.45);
            }
            return true;
          }

          // ---------- esfera elétrica se expandindo ----------
          const tw = t - C;
          const front = Math.min(R, tw * s.speed);
          if (front > prevFront + 0.01) {
            ctx.hit({ center, radius: front, power: s.power, reach: R, minR: prevFront, force: s.force, damage: s.damage, sphere: true, status: 'shock', burnTime: s.shockTime,
              onHit: (p) => fx.bolt(center, new THREE.Vector3(p.x, p.y + 1, p.z), { width: 0.06, glow: 6, dur: 0.25, branches: 2, jag: 0.15, seg: 0.4 }) });
          }
          const fade = 1 - front / R;
          const q = fx.settings.quality;
          // faíscas e plasma na superfície
          sacc += dt * (500 + front * front * 3) * q * (0.3 + 0.7 * fade);
          while (sacc >= 1) {
            sacc -= 1;
            d.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
            if (d.lengthSq() > 1 || d.lengthSq() < 0.01) continue;
            d.normalize();
            tmp.copy(center).addScaledVector(d, front - rnd(0, 1.5));
            if (tmp.y < terrainHeight(tmp.x, tmp.z)) continue;
            if (Math.random() < 0.75) fx.sparks.emit({ pos: tmp, vel: d.clone().multiplyScalar(rnd(4, 12)), life: rnd(0.2, 0.5), size: [0.12, 0.03], ramp: RAMPS.spark, drag: 2 });
            else fx.fire.emit({ pos: tmp, vel: d.clone().multiplyScalar(s.speed * 0.15), life: rnd(0.25, 0.5), size: [rnd(1, 2), rnd(2, 3.5)], ramp: RAMPS.plasma, alpha: 0.16, drag: 2, ground: false });
          }
          // arcos correndo pela casca
          cacc += dt * 40 * s.arcs * fx.settings.electric * (0.3 + 0.7 * fade);
          // arcos rastejando no chão junto com a frente da onda
          const gr = ctx.groundReach(center, front);
          if (gr > 1 && Math.random() < dt * 30 * fx.settings.electric * fade) fx.groundArcs(center, gr, 1, { minR: Math.max(0, gr - 4), width: 0.06, dur: [0.08, 0.2] });
          while (cacc >= 1) {
            cacc -= 1;
            d.set(rnd(-1, 1), rnd(-0.6, 1), rnd(-1, 1)).normalize();
            const a = center.clone().addScaledVector(d, front);
            if (a.y < terrainHeight(a.x, a.z)) continue;
            const b2 = center.clone().addScaledVector(d.add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(0.25)).normalize(), front);
            fx.bolt(a, b2, { width: 0.05, glow: 5, dur: rnd(0.08, 0.16), branches: 1, jag: 0.25, seg: 0.3 });
          }
          prevFront = front;
          return tw < life;
        },
      };
    },
  };
}
