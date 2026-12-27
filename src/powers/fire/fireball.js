import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { pushOut, topOf, solidAt } from '../../collision.js';
import { shotColliders } from '../../world/shield.js';
import { RAMPS } from '../particles.js';
import { explosionSettings, explosionCfg } from '../explosion.js';

// Bola de fogo: conjurada na mão direita, arremessada para onde a câmera mira.
// Ao colidir (chão, casa, árvore, aldeão, animal, lobisomem) explode e queima em volta.
const rnd = (a, b) => a + Math.random() * (b - a);
const coreGeo = new THREE.SphereGeometry(1, 20, 14);

export function fireball() {
  return {
    id: 'fireball',
    name: 'Bola de Fogo',
    icon: '🔥',
    element: 'fire',
    slot: 1,
    settings: {
      power: 60,        // dano na vida (no centro do golpe)
      cost: 12,         // essência gasta
      cooldown: 0.8,
      hideWeapon: true,  // guarda a arma da mão durante o poder
      speed: 40,          // m/s
      gravity: 2.5,       // queda da bola (m/s²)
      size: 0.45,         // raio do núcleo
      radius: 7,          // raio da explosão
      force: 16,          // empurrão
      damage: 0.9,        // dano nas casas
      wind: 6,            // força da onda de vento
      burnTime: 7,        // segundos queimando
      trail: 1,           // densidade do rastro
      maxTime: 4,         // explode sozinha depois disso
      // tempos da conjuração (s)
      charge: 0.3,        // bola crescendo na mão antes de sair
      recoverTime: 0.32,  // voltando à pose normal
      // explosão (pasta 💥 Explosão no painel)
      ...explosionSettings({}),
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const CHARGE = Math.max(0.05, s.charge);
      const aimPt = ctx.aim();
      const camDir = ctx.camera.getWorldDirection(new THREE.Vector3());
      const face = Math.atan2(camDir.x, camDir.z);
      player.playAction({
        dur: CHARGE + Math.max(0.1, s.recoverTime), face,
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          // levanta a mão (carrega) e arremessa para a frente
          const throwK = THREE.MathUtils.smoothstep(t, CHARGE - 0.05, CHARGE + 0.08);
          L(m.armR.rotation, 'x', -2.5 + throwK * 1.0);
          L(m.armR.rotation, 'z', 0.35 - throwK * 0.3);
          L(m.armL.rotation, 'x', -0.6 - throwK * 0.3);
          L(m.torso.rotation, 'y', -0.35 + throwK * 0.6);
          L(m.torso.rotation, 'x', -0.08 + throwK * 0.25);
        },
      });

      const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5, 1.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const halo = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.8, 0.1), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.renderOrder = halo.renderOrder = 6;
      ctx.scene.add(core, halo);
      const pos = player.handPos('R');
      const vel = new THREE.Vector3();
      const prev = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      const lightSlot = fx.light(pos, 0xff7a28, 60, 16, 99, pos);
      let t = 0, flying = false, flyT = 0, trailAcc = 0, done = false, traveled = 0;

      function cleanup() {
        ctx.scene.remove(core, halo);
        // material não é descartado: o shader fica pronto na GPU (descartar = recompilar no próximo poder = travada)
        if (lightSlot) lightSlot.t = lightSlot.dur; // libera a luz
      }

      // impacto com a velocidade da lança/bola: fumaça, fagulhas, destroços e poeira seguem junto
      function explode(at) { return ctx.impact ? ctx.impact(vel.clone(), () => explodeNow(at)) : explodeNow(at); }
      function explodeNow(at) {
        done = true;
        cleanup();
        const R = s.radius;
        ctx.explode(at, { radius: R, element: 'fire', cfg: explosionCfg(s) });
        ctx.hit({ center: at, radius: R, power: s.power, force: s.force, damage: s.damage, burnTime: s.burnTime, sphere: true });
        // a onda de vento sai junto com a onda de choque (módulo de explosão)
        ctx.shake(1.3 * (R / 7), at);
        const gr = ctx.groundReach(at, R * 0.9);
        if (gr > 1) {
          ctx.scorch(at.x, at.z, gr);
          ctx.groundFires(at, gr, 7, { duration: s.burnTime });
        }
      }

      // colisão com o mundo num ponto
      function collides(p) {
        const g = terrainHeight(p.x, p.z);
        if (p.y < g + s.size * 0.5) { p.y = g + 0.3; return true; }
        if (traveled < 1.5) return false; // não explode na cerca/parede colada na mão
        for (const c of shotColliders(ctx.world.colliders, p.x, p.z, 1.5)) {
          if (c === ctx.player.selfCollider || !solidAt(c, p.y)) continue; // não bate em quem lançou
          tmp.copy(p);
          if (pushOut(tmp, s.size * 0.6, c)) return true;
        }
        for (const q of ctx.world.targets()) {
          if (Math.abs(p.x - q.x) < 1 && Math.abs(p.z - q.z) < 1 && p.y > q.y - 0.2 && p.y < q.y + 2.2) return true;
        }
        return false;
      }

      return {
        // ficou sem poderes enquanto preparava (powers/index.js sealLife): some sem disparar
        abort() { if (!flying && !done) { done = true; cleanup(); } },
        update(dt) {
          if (done) return false;
          t += dt;
          if (!flying) {
            // carregando na mão: cresce
            player.handPos('R', pos);
            pos.y += 0.15;
            const k = Math.min(1, t / CHARGE);
            core.scale.setScalar(s.size * (0.3 + 0.7 * k));
            halo.scale.setScalar(s.size * (0.6 + 1.4 * k));
            for (let i = 0; i < 3; i++) {
              fx.fire.emit({ pos: tmp.copy(pos).add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(s.size * 1.6)),
                vel: new THREE.Vector3(0, rnd(0.5, 2), 0), life: rnd(0.2, 0.4), size: [s.size * 1.4, 0.1], ramp: RAMPS.fire, alpha: 0.6, drag: 3 });
            }
            if (t >= CHARGE) {
              flying = true;
              const dir = aimPt.clone().sub(pos);
              // compensa a queda pela gravidade para acertar o ponto mirado
              const dist = dir.length();
              const tt = dist / s.speed;
              dir.normalize().multiplyScalar(s.speed);
              dir.y += 0.5 * s.gravity * tt;
              vel.copy(dir);
            }
          } else {
            flyT += dt;
            prev.copy(pos);
            vel.y -= s.gravity * dt;
            const steps = Math.max(1, Math.ceil((vel.length() * dt) / 0.8));
            for (let i = 1; i <= steps; i++) {
              tmp.copy(prev).lerp(prev.clone().addScaledVector(vel, dt), i / steps);
              if (collides(tmp)) { explode(tmp.clone()); return false; }
            }
            pos.addScaledVector(vel, dt);
            traveled += vel.length() * dt;
            if (flyT > s.maxTime) { explode(pos.clone()); return false; }
            // rastro
            trailAcc += dt * 160 * s.trail * fx.settings.quality;
            while (trailAcc >= 1) {
              trailAcc -= 1;
              const f = Math.random();
              const p = prev.clone().lerp(pos, f).add(new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(s.size * 0.7));
              fx.fire.emit({ pos: p, vel: vel.clone().multiplyScalar(-0.08).add(new THREE.Vector3(rnd(-1, 1), rnd(0, 2), rnd(-1, 1))),
                life: rnd(0.25, 0.55), size: [s.size * rnd(2, 3), s.size * 0.5], ramp: RAMPS.fireHot, alpha: 0.55, drag: 2, buoyancy: 2, turbulence: 3 });
              if (Math.random() < 0.18) fx.smoke.emit({ pos: p, vel: new THREE.Vector3(0, 1, 0), life: rnd(1, 2), size: [s.size * 2, s.size * 6], ramp: RAMPS.smoke, alpha: 0.25, drag: 1, buoyancy: 1, turbulence: 1 });
              if (Math.random() < 0.12) fx.embers.emit({ pos: p, vel: new THREE.Vector3(rnd(-3, 3), rnd(-1, 3), rnd(-3, 3)), life: rnd(0.5, 1.2), size: [0.09, 0.03], ramp: RAMPS.ember, drag: 1, buoyancy: -4 });
            }
            const pulse = 1 + Math.sin(t * 40) * 0.08;
            core.scale.setScalar(s.size * pulse);
            halo.scale.setScalar(s.size * 2 * pulse);
          }
          core.position.copy(pos);
          halo.position.copy(pos);
          return true;
        },
      };
    },
  };
}
