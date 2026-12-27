import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { pushOut, topOf, solidAt } from '../../collision.js';
import { shotColliders } from '../../world/shield.js';
import { RAMPS } from '../particles.js';
import { explosionSettings, explosionCfg } from '../explosion.js';

// Lança de Raio:
//  1. o personagem ergue o braço e a energia começa a se juntar na mão;
//  2. VÁCUO: o ar em volta é sugado para a mão (grama se inclina para dentro, poeira,
//     faíscas e arcos convergindo, a tela escurece, cascas de energia implodindo);
//  3. um raio cai do céu na mão e a lança se forma;
//  4. segurando: a lança despeja raios para todo lado (chão, céu, corpo, arcos rastejando);
//  5. arremesso na mira → explosão elétrica, arcos saltando para os alvos próximos.
const rnd = (a, b) => a + Math.random() * (b - a);
const cyl = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
const tip = new THREE.ConeGeometry(1, 1, 10);
const ball = new THREE.SphereGeometry(1, 20, 14);

export function lightningSpear() {
  return {
    id: 'lspear',
    name: 'Lança de Raio',
    icon: '⚡',
    element: 'lightning',
    slot: 1,
    settings: {
      power: 90,        // dano na vida (no centro do golpe)
      cost: 20,         // essência gasta
      cooldown: 1.2,
      hideWeapon: true,  // guarda a arma da mão durante o poder
      speed: 85,         // m/s
      length: 2.4,       // comprimento da lança (m)
      radius: 6,         // raio da explosão
      force: 18,
      damage: 1.2,
      wind: 5,
      shockTime: 3,      // segundos eletrocutado
      chain: 4,          // arcos que saltam para alvos próximos
      maxTime: 3,
      vacuumRadius: 7,   // alcance do vácuo (m)
      suction: 4,        // força com que o vácuo puxa a grama/ar
      holdArcs: 1,       // quantidade de raios enquanto segura a lança (x)
      // tempos da conjuração (s)
      raiseTime: 0.55,   // erguendo o braço e juntando energia
      vacuumTime: 0.7,   // o ar sendo sugado antes do raio cair
      formTime: 0.35,    // a lança se formando na mão
      holdTime: 0.6,     // segurando a lança antes de arremessar
      throwTime: 0.18,   // impulso do arremesso (braço vai para trás)
      recoverTime: 0.35, // voltando à pose normal
      // explosão (pasta 💥 Explosão no painel)
      ...explosionSettings({ exFlash: 1.2, exSmoke: 0.6, exSmokeTime: 4, exFlare: 1.2 }),
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const E = fx.settings.electric;
      const VAC = Math.max(0.05, s.raiseTime);                // começa o vácuo
      const STRIKE = VAC + Math.max(0, s.vacuumTime);          // raio cai
      const FORMED = STRIKE + Math.max(0.01, s.formTime);
      const WIND = FORMED + Math.max(0, s.holdTime);           // começa o impulso
      const THROW = WIND + Math.max(0.02, s.throwTime);        // solta a lança
      const camDir = ctx.camera.getWorldDirection(new THREE.Vector3());
      const face = Math.atan2(camDir.x, camDir.z);
      player.playAction({
        dur: THROW + Math.max(0.1, s.recoverTime), face,
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const up = THREE.MathUtils.smoothstep(t, 0, Math.min(0.35, VAC * 0.7));
          const back = THREE.MathUtils.smoothstep(t, WIND, THROW - 0.02);
          const thr = THREE.MathUtils.smoothstep(t, THROW - 0.03, THROW + 0.07);
          const strain = t > VAC && t < STRIKE ? 1 : 0;           // segurando o vácuo
          const shiver = t > VAC && t < WIND ? Math.sin(t * 70) * (0.03 + 0.03 * strain) : 0;
          // braço reto para o céu → recua atrás da cabeça → arremessa para a frente
          L(m.armR.rotation, 'x', (-3.05 - 0.45 * back + shiver) * (1 - thr) - 1.35 * thr);
          L(m.armR.rotation, 'z', 0.12);
          // braço esquerdo firma o corpo durante o vácuo
          L(m.armL.rotation, 'x', -0.5 * up - 0.4 * strain);
          L(m.armL.rotation, 'z', -0.5 * up - 0.4 * strain);
          L(m.torso.rotation, 'x', -0.12 * up * (1 - thr) + 0.25 * thr + 0.08 * strain);
          L(m.torso.rotation, 'y', -0.3 * up * (1 - thr) + 0.35 * thr);
          L(m.legL.rotation, 'x', 0.25 * strain);
          L(m.legR.rotation, 'x', -0.2 * strain);
        },
      });

      // lança: núcleo branco-azulado + brilho
      const group = new THREE.Group();
      const add = (geo, color, op, sx, sy, sz, y = 0) => {
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
        mesh.scale.set(sx, sy, sz); mesh.position.y = y; mesh.renderOrder = 6;
        group.add(mesh);
        return mesh;
      };
      const L = s.length;
      add(cyl, new THREE.Color(3, 3.5, 5), 1, 0.05, L, 0.05);
      const aura = add(cyl, new THREE.Color(0.6, 0.9, 2.4), 0.45, 0.16, L * 1.05, 0.16);
      add(tip, new THREE.Color(3, 3.5, 5), 1, 0.12, 0.5, 0.12, L / 2 + 0.2);
      add(tip, new THREE.Color(0.6, 0.9, 2.4), 0.45, 0.3, 0.8, 0.3, L / 2 + 0.25);
      group.visible = false;
      ctx.scene.add(group);

      // núcleo do vácuo: esfera escura com halo azul
      const core = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: 0x02040a, transparent: true, opacity: 0, depthWrite: false }));
      const halo = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 0.6, 1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.renderOrder = 6; halo.renderOrder = 5;
      core.visible = halo.visible = false;
      ctx.scene.add(core, halo);

      const pos = new THREE.Vector3(), vel = new THREE.Vector3(), prev = new THREE.Vector3(), tmp = new THREE.Vector3();
      const d = new THREE.Vector3();
      const Y = new THREE.Vector3(0, 1, 0);
      let t = 0, struck = false, vacStarted = false, flying = false, flyT = 0, traveled = 0, done = false, arcT = 0;
      let lightSlot = null, gatherAcc = 0, vacAcc = 0, vacArc = 0, shellAcc = 0;
      const hold = { arc: 0, ground: 0, sky: 0, body: 0, crawl: 0, spark: 0, strike: 0 };
      // brilho no céu enquanto a energia se junta
      fx.flash(player.position.clone().add(new THREE.Vector3(0, 90, 0)), 10, new THREE.Color(0.3, 0.4, 0.75), STRIKE + 0.1);

      function cleanup() {
        ctx.scene.remove(group, core, halo);
        // material não é descartado: o shader fica pronto na GPU (descartar = recompilar no próximo poder = travada)
        if (lightSlot) lightSlot.t = lightSlot.dur;
      }

      function collides(p) {
        const g = terrainHeight(p.x, p.z);
        if (p.y < g + 0.1) { p.y = g + 0.3; return true; }
        if (traveled < 1.5) return false;
        for (const c of shotColliders(ctx.world.colliders, p.x, p.z, 1.5)) {
          if (c === ctx.player.selfCollider || !solidAt(c, p.y)) continue; // não bate em quem lançou
          tmp.copy(p);
          if (pushOut(tmp, 0.25, c)) return true;
        }
        for (const q of ctx.world.targets()) {
          if (Math.abs(p.x - q.x) < 0.9 && Math.abs(p.z - q.z) < 0.9 && p.y > q.y - 0.2 && p.y < q.y + 2.2) return true;
        }
        return false;
      }

      // impacto com a velocidade da lança/bola: fumaça, fagulhas, destroços e poeira seguem junto
      function explode(at) { return ctx.impact ? ctx.impact(vel.clone(), () => explodeNow(at)) : explodeNow(at); }
      function explodeNow(at) {
        done = true;
        cleanup();
        const R = s.radius;
        fx.electricBurst(at, R, R / 6);
        ctx.explode(at, { radius: R, element: 'lightning', power: 0.8, cfg: explosionCfg(s) });
        fx.screenFlash(0.25, 0.12);
        let chained = 0;
        ctx.hit({ center: at, radius: R, power: s.power, force: s.force, damage: s.damage, sphere: true, status: 'shock', burnTime: s.shockTime,
          onHit: (p) => {
            if (chained++ >= s.chain) return;
            fx.bolt(at, new THREE.Vector3(p.x, p.y + 1, p.z), { width: 0.07, glow: 6, dur: 0.35, branches: 1, jag: 0.18, seg: 0.3 });
          } });
        // a onda de vento sai junto com a onda de choque (módulo de explosão)
        const gr = ctx.groundReach(at, R * 0.7);
        if (gr > 1) ctx.scorch(at.x, at.z, gr);
        ctx.shake(1.2 * (R / 6), at);
      }

      // ---------- fase 2: vácuo ----------
      function vacuum(dt) {
        const k = THREE.MathUtils.clamp((t - VAC) / Math.max(0.01, STRIKE - VAC), 0, 1);
        const VR = s.vacuumRadius;
        const q = fx.settings.quality;
        if (!vacStarted) {
          vacStarted = true;
          // sucção: grama e poeira puxadas para o personagem
          ctx.blast({ x: pos.x, z: pos.z, radius: VR * 1.6, strength: -Math.abs(s.suction), speed: 400, duration: Math.max(0.2, STRIKE - VAC), width: 4 });
          fx.screenFlash(0.35, Math.max(0.2, STRIKE - VAC) + 0.1, '#28324a', 'multiply');
          core.visible = halo.visible = true;
        }
        // núcleo escuro cresce na mão
        core.position.copy(pos); halo.position.copy(pos);
        core.scale.setScalar(0.08 + 0.32 * k);
        core.material.opacity = 0.9 * Math.min(1, k * 3);
        halo.scale.setScalar((0.2 + 0.5 * k) * (0.9 + Math.random() * 0.2));
        halo.material.opacity = 0.35 + 0.35 * k;
        // cascas de energia implodindo em ondas
        shellAcc += dt;
        if (shellAcc > 0.18) {
          shellAcc = 0;
          fx.shell(pos, VR * rnd(0.6, 1), 0.35, new THREE.Color(0.35, 0.55, 1.5), { implode: true, follow: pos, power: 2.5 });
        }
        // ar sendo sugado: faíscas, plasma e poeira convergindo para a mão
        vacAcc += dt * (180 + 380 * k) * q * E;
        while (vacAcc >= 1) {
          vacAcc -= 1;
          d.set(rnd(-1, 1), rnd(-0.7, 1), rnd(-1, 1)).normalize();
          const r = VR * rnd(0.35, 1);
          const life = rnd(0.2, 0.4);
          tmp.copy(pos).addScaledVector(d, r);
          const g = terrainHeight(tmp.x, tmp.z);
          if (tmp.y < g + 0.1) {
            // vindo do chão: poeira subindo até a mão
            tmp.y = g + 0.1;
            fx.smoke.emit({ pos: tmp, vel: pos.clone().sub(tmp).divideScalar(life * 1.6), life: life * 1.6, size: [0.6, 0.15], ramp: RAMPS.smoke, alpha: 0.25, drag: 0, ground: false });
            continue;
          }
          const v = pos.clone().sub(tmp).divideScalar(life);
          if (Math.random() < 0.7) fx.sparks.emit({ pos: tmp, vel: v, life, size: [0.07, 0.03], ramp: RAMPS.spark, drag: 0, ground: false });
          else fx.fire.emit({ pos: tmp, vel: v, life, size: [0.7, 0.1], ramp: RAMPS.plasma, alpha: 0.2, drag: 0, ground: false });
        }
        // ar ionizado: arcos convergindo para a mão
        vacArc += dt * (8 + 22 * k) * E;
        while (vacArc >= 1) {
          vacArc -= 1;
          d.set(rnd(-1, 1), rnd(-0.5, 1), rnd(-1, 1)).normalize();
          fx.bolt(pos.clone().addScaledVector(d, VR * rnd(0.3, 0.8)), pos, { width: 0.035, glow: 6, dur: rnd(0.06, 0.14), branches: 1, jag: 0.22, seg: 0.25, follow: { to: pos } });
        }
        if (Math.random() < dt * 10 * E) fx.groundArcs(player.position, VR * 0.8, 1, { width: 0.04, dur: [0.06, 0.14] });
        ctx.world.shake?.impulse(0.05 * k);
      }

      // ---------- fase 4: segurando — raios para todo lado ----------
      function holdStorm(dt, form) {
        const A = s.holdArcs * E * (0.4 + 0.6 * form);
        const top = tmp.clone();
        const spearPt = () => group.position.clone().addScaledVector(Y, rnd(-L / 2, L / 2) * form);
        // arcos colados na lança
        hold.arc += dt * 45 * A;
        while (hold.arc >= 1) { hold.arc -= 1; fx.arc(spearPt(), rnd(0.5, 1.4), { width: 0.04 }); }
        // raios da lança até o chão em volta
        hold.ground += dt * 9 * A;
        while (hold.ground >= 1) {
          hold.ground -= 1;
          const a = rnd(0, Math.PI * 2), r = rnd(1.5, 5.5);
          const x = player.position.x + Math.cos(a) * r, z = player.position.z + Math.sin(a) * r;
          const to = new THREE.Vector3(x, terrainHeight(x, z), z);
          fx.bolt(spearPt(), to, { width: 0.05, glow: 6, dur: rnd(0.08, 0.2), branches: 2, jag: 0.2, seg: 0.3 });
          fx.sparkBurst(to, 8, 5, 0.4);
        }
        // raios subindo para o céu
        hold.sky += dt * 5 * A;
        while (hold.sky >= 1) {
          hold.sky -= 1;
          top.copy(group.position).addScaledVector(Y, L / 2);
          fx.bolt(top, top.clone().add(new THREE.Vector3(rnd(-2, 2), rnd(2.5, 7), rnd(-2, 2))), { width: 0.045, glow: 6, dur: rnd(0.08, 0.18), branches: 2, jag: 0.22, seg: 0.3 });
        }
        // arcos descendo pelo corpo do personagem
        hold.body += dt * 7 * A;
        while (hold.body >= 1) {
          hold.body -= 1;
          const b = player.position.clone().add(new THREE.Vector3(rnd(-0.3, 0.3), rnd(0.2, 1.5), rnd(-0.3, 0.3)));
          fx.bolt(spearPt(), b, { width: 0.03, glow: 5, dur: rnd(0.05, 0.12), branches: 0, jag: 0.25, seg: 0.15 });
        }
        // arcos rastejando no chão em volta dos pés
        hold.crawl += dt * 8 * A;
        while (hold.crawl >= 1) { hold.crawl -= 1; fx.groundArcs(player.position, rnd(2, 5), 1, { width: 0.045, dur: [0.06, 0.16] }); }
        // faíscas pingando da lança
        hold.spark += dt * 90 * A * fx.settings.quality;
        while (hold.spark >= 1) {
          hold.spark -= 1;
          fx.sparks.emit({ pos: spearPt(), vel: new THREE.Vector3(rnd(-3, 3), rnd(-1, 3), rnd(-3, 3)), life: rnd(0.2, 0.6), size: [0.08, 0.02], ramp: RAMPS.spark, drag: 1, buoyancy: -8 });
        }
        // de vez em quando outro raio do céu alimenta a lança
        hold.strike += dt * 2.2 * A;
        if (hold.strike >= 1) {
          hold.strike -= 1;
          top.copy(group.position).addScaledVector(Y, L / 2);
          fx.bolt(top.clone().add(new THREE.Vector3(rnd(-8, 8), 70, rnd(-8, 8))), top, { width: 0.14, glow: 6, dur: 0.18, branches: 3, jag: 0.12, seg: 1.2, follow: { to: group.position } });
          fx.screenFlash(0.12, 0.08);
        }
        // brilho pulsando
        aura.material.opacity = 0.35 + Math.random() * 0.35;
        aura.scale.set(0.16 + Math.random() * 0.08, L * 1.05, 0.16 + Math.random() * 0.08);
        if (lightSlot) lightSlot.peak = (60 + 140 * form) * (0.6 + Math.random() * 0.8);
        if (Math.random() < 0.6) fx.fire.emit({ pos: group.position.clone(), vel: new THREE.Vector3(), life: 0.2, size: [1.4 * form, 0.8], ramp: RAMPS.plasma, alpha: 0.18, drag: 3, ground: false });
      }

      return {
        // ficou sem poderes enquanto preparava (powers/index.js sealLife): some sem disparar
        abort() { if (!flying && !done) { done = true; cleanup(); } },
        update(dt) {
          if (done) return false;
          t += dt;
          if (!flying) {
            player.handPos('R', pos);
            if (t < VAC) {
              // fase 1: juntando energia (faíscas sendo puxadas para a mão)
              const k = Math.min(1, t / VAC);
              gatherAcc += dt * (30 + 160 * k) * fx.settings.quality;
              while (gatherAcc >= 1) {
                gatherAcc -= 1;
                d.set(rnd(-1, 1), rnd(-0.3, 1), rnd(-1, 1)).normalize();
                const r = rnd(0.8, 2.2);
                fx.sparks.emit({ pos: pos.clone().addScaledVector(d, r), vel: d.clone().multiplyScalar(-r * 4), life: 0.22, size: [0.08, 0.02], ramp: RAMPS.spark, drag: 0, ground: false });
              }
              if (Math.random() < dt * 12 * k * E) fx.arc(pos, 0.8 + k);
            } else if (t < STRIKE) {
              vacuum(dt);
            }
            if (t >= STRIKE && !struck) {
              // o vácuo colapsa e o raio cai do céu na mão
              struck = true;
              core.visible = halo.visible = false;
              const sky = pos.clone().add(new THREE.Vector3(rnd(-12, 12), 90, rnd(-12, 12)));
              fx.bolt(sky, pos, { width: 0.32, glow: 6, dur: 0.4, branches: 5, jag: 0.12, seg: 1.2, follow: { to: pos } });
              fx.flash(pos, 1.4, new THREE.Color(0.8, 1.0, 1.8), 0.18);
              fx.shell(pos, 3.5, 0.3, new THREE.Color(0.5, 0.8, 2.0));
              fx.sparkBurst(pos, 120, 12, 0.7);
              fx.groundArcs(player.position, 6, Math.round(5 * E), { width: 0.06, dur: [0.12, 0.3] });
              fx.screenFlash(0.35, 0.15);
              lightSlot = fx.light(pos, 0x9cc8ff, 60, 18, 99, pos);
              ctx.shake(0.9);
              // o ar volta de uma vez: rajada para fora
              ctx.blast({ x: pos.x, z: pos.z, radius: s.vacuumRadius * 1.6, strength: Math.abs(s.suction) * 0.8, speed: 40, duration: 0.5, width: 4 });
              group.visible = true;
            }
            if (struck) {
              // lança se formando (cresce do centro) e depois despejando raios
              const form = THREE.MathUtils.smoothstep(t, STRIKE, FORMED);
              group.scale.set(0.4 + 0.6 * form, Math.max(0.02, form), 0.4 + 0.6 * form);
              group.position.copy(pos).addScaledVector(Y, 0.2);
              group.quaternion.identity();
              holdStorm(dt, form);
            }
            if (t >= THROW) {
              flying = true;
              group.scale.set(1, 1, 1);
              const aimPt = ctx.aim();
              vel.copy(aimPt).sub(pos).normalize().multiplyScalar(s.speed);
              group.quaternion.setFromUnitVectors(Y, vel.clone().normalize());
              fx.sparkBurst(pos, 60, 10, 0.5);
            }
          } else {
            flyT += dt;
            prev.copy(pos);
            const steps = Math.max(1, Math.ceil((vel.length() * dt) / 0.7));
            for (let i = 1; i <= steps; i++) {
              tmp.copy(prev).addScaledVector(vel, (dt * i) / steps);
              traveled = prev.distanceTo(tmp) + (flyT - dt) * s.speed;
              const p = tmp.clone();
              if (collides(p)) { explode(p); return false; }
            }
            pos.addScaledVector(vel, dt);
            if (flyT > s.maxTime) { explode(pos.clone()); return false; }
            group.position.copy(pos);
            // rastro: faíscas, plasma e arcos (e raios até o chão se estiver baixo)
            for (let i = 0; i < 10 * fx.settings.quality * E; i++) {
              tmp.copy(prev).lerp(pos, Math.random());
              fx.sparks.emit({ pos: tmp, vel: new THREE.Vector3(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)), life: rnd(0.15, 0.4), size: [0.09, 0.02], ramp: RAMPS.spark, drag: 2 });
            }
            fx.fire.emit({ pos: pos.clone(), vel: new THREE.Vector3(), life: 0.25, size: [0.9, 0.2], ramp: RAMPS.plasma, alpha: 0.35, drag: 3, ground: false });
            arcT += dt;
            if (arcT > 0.03 / E) {
              arcT = 0;
              fx.arc(tmp.copy(pos).addScaledVector(vel, -rnd(0, 0.02)), 1.4);
              fx.bolt(prev.clone(), pos.clone().addScaledVector(vel, -rnd(0.05, 0.12)), { width: 0.05, glow: 6, dur: 0.12, branches: 1, jag: 0.2, seg: 0.4 });
              const g = terrainHeight(pos.x, pos.z);
              if (pos.y - g < 6 && Math.random() < 0.5) fx.bolt(pos.clone(), new THREE.Vector3(pos.x + rnd(-2, 2), g, pos.z + rnd(-2, 2)), { width: 0.04, glow: 6, dur: 0.1, branches: 1, jag: 0.2, seg: 0.3 });
            }
          }
          return true;
        },
      };
    },
  };
}
