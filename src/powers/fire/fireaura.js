import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { RAMPS } from '../particles.js';

// Aura de Fogo: o personagem se encolhe juntando calor (chamas girando para dentro)
// e explode numa ESFERA de fogo com diâmetro definido, centrada nele (no chão ou no ar).
// Tudo dentro da esfera é arremessado e pega fogo; onde ela encosta no chão, a grama queima.
const rnd = (a, b) => a + Math.random() * (b - a);

export function fireAura() {
  return {
    id: 'fireaura',
    name: 'Aura de Fogo',
    icon: '💥',
    element: 'fire',
    slot: 3,
    settings: {
      power: 130,        // dano na vida (no centro do golpe)
      cost: 35,         // essência gasta
      cooldown: 6,
      hideWeapon: false, // guarda a arma da mão durante o poder
      charge: 0.75,      // tempo juntando energia (s)
      diameter: 36,      // diâmetro da esfera de explosão (m)
      speed: 34,         // velocidade de expansão (m/s)
      force: 28,
      damage: 3,
      wind: 11,
      burnTime: 9,
      flames: 1,
      bodyFire: 2.5,     // segundos com o corpo em chamas depois
      recoverTime: 0.85, // pose aberta depois da explosão
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const C = s.charge;
      const R = Math.max(1, s.diameter / 2);
      player.playAction({
        dur: C + Math.max(0.15, s.recoverTime), lockMove: true,
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const crouch = THREE.MathUtils.smoothstep(t, 0, C * 0.8);
          const burst = THREE.MathUtils.smoothstep(t, C, C + 0.1);
          // encolhido com os braços cruzados → explode abrindo tudo
          L(m.torso.rotation, 'x', 0.55 * crouch * (1 - burst) - 0.22 * burst);
          L(m.torso.position, 'y', (m.hipY ?? 0.82) - 0.16 * crouch * (1 - burst) + 0.04 * burst);
          L(m.armL.rotation, 'x', -1.3 * (1 - burst) - 0.2 * burst);
          L(m.armR.rotation, 'x', -1.3 * (1 - burst) - 0.2 * burst);
          L(m.armL.rotation, 'z', 0.75 * (1 - burst) - 2.3 * burst);
          L(m.armR.rotation, 'z', -0.75 * (1 - burst) + 2.3 * burst);
          L(m.legL.rotation, 'x', 0.5 * crouch * (1 - burst) - 0.15 * burst);
          L(m.legR.rotation, 'x', -0.35 * crouch * (1 - burst) + 0.15 * burst);
        },
      });

      const center = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      const dirV = new THREE.Vector3();
      const glow = fx.light(player.position.clone().setY(player.position.y + 1), 0xff6a20, 20, 14, C + 0.05, null);
      let t = 0, burst = false, prevFront = 0, acc = 0, groundAcc = 0;
      const life = R / s.speed + 0.25;

      let off = false;
      return {
        // ficou sem poderes enquanto preparava (powers/index.js sealLife): some sem disparar
        abort() { if (!burst) off = true; },
        update(dt) {
          if (off) return false;
          t += dt;
          if (!burst) {
            const k = t / C;
            center.copy(player.position);
            if (glow) { glow.l.position.set(center.x, center.y + 1, center.z); glow.peak = 40 + 300 * k * k; }
            // chamas girando e sendo puxadas para o corpo
            const n = Math.round((30 + 90 * k) * fx.settings.quality * s.flames * dt * 60);
            for (let i = 0; i < n; i++) {
              const a = rnd(0, Math.PI * 2), r = rnd(2.5, 6) * (1.1 - k * 0.5);
              tmp.set(center.x + Math.cos(a) * r, center.y + rnd(-0.6, 2.4), center.z + Math.sin(a) * r);
              const inward = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a));
              const tang = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
              fx.fire.emit({ pos: tmp, vel: inward.multiplyScalar(r * 2.6).addScaledVector(tang, 7).add(new THREE.Vector3(0, 1, 0)),
                life: rnd(0.3, 0.42), size: [rnd(0.5, 1), 0.15], ramp: RAMPS.fire, alpha: 0.5 + k * 0.3, drag: 0.4, ground: false });
            }
            for (let i = 0; i < 4 * k; i++) {
              tmp.set(center.x + rnd(-0.4, 0.4), center.y + rnd(0.1, 1.8), center.z + rnd(-0.4, 0.4));
              fx.fire.emit({ pos: tmp, vel: new THREE.Vector3(0, rnd(1, 3), 0), life: rnd(0.3, 0.6), size: [0.9, 0.2], ramp: RAMPS.fireHot, alpha: 0.6, drag: 2, buoyancy: 3 });
            }
            ctx.world.shake?.impulse(0.04 * k);
            if (t < C) return true;

            // ---------- explosão ----------
            burst = true;
            center.copy(player.position);
            center.y += 1.1; // centro da esfera no peito do personagem
            fx.flash(center, Math.min(6, R * 0.3), new THREE.Color(2.2, 0.9, 0.22), 0.35);
            fx.shell(center, R, life + 0.35, new THREE.Color(1.6, 0.55, 0.1), { reach: (life - 0.25) / (life + 0.35) });
            fx.light(center, 0xff7a2a, 450, R * 3, 1.4);
            ctx.shake(3);
            // vento no chão proporcional ao quanto a esfera encosta nele
            const reach = ctx.groundReach(center, R);
            // onda de vento esférica: no ar ela desce até a grama
            ctx.blast({ x: center.x, y: center.y, z: center.z, radius: R * 1.35, strength: s.wind, speed: s.speed * 1.1, duration: life + 0.7, width: 8 });
            if (reach > 0) {
              fx.ring(center.clone().setY(terrainHeight(center.x, center.z)), reach * 1.1, 0.75, new THREE.Color(1.8, 0.6, 0.12));
            }
            const q = fx.settings.quality * s.flames;
            // núcleo e fumaça
            for (let i = 0; i < 160 * q; i++) {
              const d = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1.4), rnd(-1, 1)).normalize();
              fx.fire.emit({ pos: center.clone().addScaledVector(d, rnd(0, 2)), vel: d.multiplyScalar(rnd(6, 20)),
                life: rnd(0.5, 1.1), size: [rnd(1.2, 2.4), rnd(3, 5)], ramp: Math.random() < 0.25 ? RAMPS.fireHot : RAMPS.fire, alpha: 0.16, drag: 2.2, buoyancy: 6, turbulence: 6 });
            }
            for (let i = 0; i < 140 * q; i++) {
              const d = new THREE.Vector3(rnd(-1, 1), rnd(-0.6, 1.5), rnd(-1, 1)).normalize();
              fx.smoke.emit({ pos: center.clone().addScaledVector(d, rnd(0, 3)), vel: d.multiplyScalar(rnd(3, 10)),
                life: rnd(3, 6), size: [rnd(2, 4), rnd(8, 14)], ramp: RAMPS.smoke, alpha: 0.38, drag: 1, buoyancy: 2.2, turbulence: 2 });
            }
            for (let i = 0; i < 260 * q; i++) {
              const d = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1.3), rnd(-1, 1)).normalize();
              fx.embers.emit({ pos: center.clone(), vel: d.multiplyScalar(rnd(10, 34)), life: rnd(1.2, 2.8), size: [0.15, 0.05], ramp: RAMPS.ember, drag: 0.45, buoyancy: -7 });
            }
            // chão queimado só onde a esfera alcança
            if (reach > 1.5) {
              ctx.scorch(center.x, center.z, reach * 0.6);
              const n = Math.min(7, Math.round(reach / 4));
              for (let i = 0; i < n; i++) {
                const a = (i / n) * Math.PI * 2 + rnd(-0.2, 0.2), r = reach * rnd(0.55, 0.85);
                ctx.scorch(center.x + Math.cos(a) * r, center.z + Math.sin(a) * r, reach * 0.32);
              }
            }
            if (s.bodyFire > 0) fx.burn(player.position, { duration: s.bodyFire, radius: 0.45, height: 1.9, offY: 0.2, rate: 1.2 });
            return true;
          }

          // ---------- esfera de fogo se expandindo ----------
          const tw = t - C;
          const front = Math.min(R, tw * s.speed);
          if (front > prevFront + 0.01) {
            ctx.hit({ center, radius: front, power: s.power, reach: R, minR: prevFront, force: s.force, damage: s.damage, burnTime: s.burnTime, sphere: true });
            const gr = ctx.groundReach(center, front), gp = ctx.groundReach(center, prevFront);
            if (gr > 0 && Math.random() < (gr - gp) * 0.5) ctx.groundFires(center, gr, 2, { minR: gp, duration: s.burnTime });
          }
          const fade = 1 - front / R;
          // chamas na superfície da esfera (densidade ~ área, com limite)
          acc += dt * Math.min(5000, 400 + front * front * 5) * s.flames * fx.settings.quality * (0.35 + 0.65 * fade);
          while (acc >= 1) {
            acc -= 1;
            dirV.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
            if (dirV.lengthSq() > 1 || dirV.lengthSq() < 0.01) continue;
            dirV.normalize();
            const r = Math.max(1, front - rnd(0, 2.5));
            tmp.copy(center).addScaledVector(dirV, r);
            const g = terrainHeight(tmp.x, tmp.z);
            if (tmp.y < g) continue; // parte da esfera dentro do chão
            fx.fire.emit({ pos: tmp, vel: dirV.clone().multiplyScalar(s.speed * rnd(0.15, 0.4)).add(new THREE.Vector3(0, rnd(1, 4), 0)),
              life: rnd(0.4, 0.85), size: [rnd(1.3, 2.4), rnd(2.5, 5) * (0.6 + fade)], ramp: Math.random() < 0.3 ? RAMPS.fireHot : RAMPS.fire,
              alpha: 0.24, drag: 1.8, buoyancy: 3, turbulence: 5 });
            if (Math.random() < 0.05) fx.smoke.emit({ pos: tmp, vel: new THREE.Vector3(0, rnd(2, 4), 0), life: rnd(2.5, 4.5), size: [2, 8], ramp: RAMPS.smoke, alpha: 0.3, drag: 1, buoyancy: 1.2, turbulence: 2 });
          }
          // onde a esfera corta o chão: anel de fogo rente ao chão
          const gr = ctx.groundReach(center, front);
          if (gr > 0.5) {
            groundAcc += dt * (200 + gr * 60) * s.flames * fx.settings.quality * (0.35 + 0.65 * fade);
            while (groundAcc >= 1) {
              groundAcc -= 1;
              const a = rnd(0, Math.PI * 2), r = Math.max(0.5, gr - rnd(0, 3));
              const x = center.x + Math.cos(a) * r, z = center.z + Math.sin(a) * r;
              tmp.set(x, terrainHeight(x, z) + rnd(0, 1.5), z);
              fx.fire.emit({ pos: tmp, vel: new THREE.Vector3(Math.cos(a) * s.speed * 0.3, rnd(2, 6), Math.sin(a) * s.speed * 0.3),
                life: rnd(0.45, 0.9), size: [rnd(1.2, 2.2), rnd(3, 5) * (0.6 + fade)], ramp: RAMPS.fire, alpha: 0.24, drag: 1.8, buoyancy: 4, turbulence: 5 });
            }
          }
          prevFront = front;
          return tw < life;
        },
      };
    },
  };
}
