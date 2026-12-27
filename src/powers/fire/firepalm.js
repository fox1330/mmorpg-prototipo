import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { RAMPS } from '../particles.js';

// Palma de Fogo: o personagem abre os braços e bate palma. Na frente dele, num cone,
// sai uma rajada de vento quente muito forte com uma parede de fogo que avança e
// devasta tudo no caminho (casas, aldeões, animais, grama).
const rnd = (a, b) => a + Math.random() * (b - a);

export function firePalm() {
  return {
    id: 'firepalm',
    name: 'Palma de Fogo',
    icon: '👏',
    element: 'fire',
    slot: 2,
    settings: {
      power: 75,        // dano na vida (no centro do golpe)
      cost: 22,         // essência gasta
      cooldown: 3,
      hideWeapon: true,  // guarda a arma da mão durante o poder
      range: 34,         // alcance (m)
      angle: 70,         // abertura do cone (graus)
      speed: 36,         // velocidade da onda (m/s)
      force: 26,         // empurrão
      damage: 2.4,       // dano nas casas
      wind: 9,           // força do vento
      burnTime: 7,
      flames: 1,         // densidade das chamas
      // tempos da conjuração (s)
      windup: 0.36,      // abrindo os braços até a palma
      recoverTime: 0.6,  // segurando o empurrão e voltando
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const CLAP = Math.max(0.12, s.windup, player.palmWindup || 0); // palmWindup: chefes avisam por mais tempo (kheigar.js)
      const camDir = ctx.camera.getWorldDirection(new THREE.Vector3());
      camDir.y = 0;
      if (camDir.lengthSq() < 1e-4) camDir.set(Math.sin(player.facing), 0, Math.cos(player.facing));
      camDir.normalize();
      const face = Math.atan2(camDir.x, camDir.z);

      player.playAction({
        dur: CLAP + Math.max(0.15, s.recoverTime), face, lockMove: true,
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          // abre (0 → 0.28), fecha com força (0.28 → 0.36), segura empurrando
          // abre devagar e fecha rápido (as últimas ~0,09 s)
          const SHUT = Math.min(0.09, CLAP * 0.3);
          const open = THREE.MathUtils.smoothstep(t, 0, CLAP - SHUT - 0.01);
          const shut = THREE.MathUtils.smoothstep(t, CLAP - SHUT, CLAP);
          const spread = 1.35 * open * (1 - shut) - 0.32 * shut;
          L(m.armL.rotation, 'x', -1.45 - 0.15 * shut);
          L(m.armR.rotation, 'x', -1.45 - 0.15 * shut);
          L(m.armL.rotation, 'z', -spread);
          L(m.armR.rotation, 'z', spread);
          L(m.torso.rotation, 'x', -0.18 * open * (1 - shut) + 0.32 * shut);
          L(m.legL.rotation, 'x', 0.35 * shut);
          L(m.legR.rotation, 'x', -0.3 * shut);
        },
      });

      const origin = new THREE.Vector3();
      const dir = camDir.clone();
      const half = THREE.MathUtils.degToRad(s.angle / 2);
      const base = Math.atan2(dir.x, dir.z);
      const once = new Set(); // quem esta onda já atingiu
      let t = 0, clapped = false, prevFront = 0, acc = 0, airH = 0, grounded = true, groundK = 1;
      const life = s.range / s.speed + 0.15;
      const tmp = new THREE.Vector3();

      let off = false;
      return {
        // ficou sem poderes enquanto preparava (powers/index.js sealLife): some sem disparar
        abort() { if (!clapped) off = true; },
        update(dt) {
          if (off) return false;
          t += dt;
          if (!clapped) {
            // calor juntando nas mãos durante a abertura
            const hl = player.handPos('L'), hr = player.handPos('R');
            for (const h of [hl, hr]) fx.fire.emit({ pos: h, vel: new THREE.Vector3(0, 1.5, 0), life: 0.25, size: [0.5, 0.1], ramp: RAMPS.fire, alpha: 0.6, drag: 2 });
            if (t < CLAP) return true;
            clapped = true;
            origin.copy(hl).add(hr).multiplyScalar(0.5);
            airH = origin.y - terrainHeight(origin.x, origin.z);
            grounded = airH < 3.5;
            groundK = THREE.MathUtils.clamp(1 - (airH - 3) / 25, 0, 1); // vento no chão some se estiver muito alto
            fx.flash(origin.clone().addScaledVector(dir, 0.6), 2.4, new THREE.Color(3, 1.6, 0.6), 0.22);
            fx.light(origin.clone().addScaledVector(dir, 6), 0xff8a35, 260, 40, 1.0);
            ctx.shake(1.8);
            if (groundK > 0) ctx.blast({ x: origin.x, z: origin.z, radius: s.range * 1.2, strength: s.wind * groundK, speed: s.speed * 1.1, duration: life + 0.6, dir, coneDeg: s.angle + 10, width: 7 });
            // jato saindo das mãos
            const q = fx.settings.quality * s.flames;
            for (let i = 0; i < 260 * q; i++) {
              const a = base + rnd(-half, half) * 0.8;
              const d = new THREE.Vector3(Math.sin(a), rnd(-0.05, 0.25), Math.cos(a));
              fx.fire.emit({ pos: origin.clone().addScaledVector(d, rnd(0, 1.5)), vel: d.multiplyScalar(rnd(18, 42)),
                life: rnd(0.4, 0.95), size: [rnd(0.4, 0.9), rnd(2.5, 4.5)], ramp: RAMPS.fireHot, alpha: 0.3, drag: 1.2, buoyancy: 3, turbulence: 6 });
            }
            for (let i = 0; i < 120 * q; i++) {
              const a = base + rnd(-half, half);
              const d = new THREE.Vector3(Math.sin(a), rnd(0, 0.4), Math.cos(a));
              fx.embers.emit({ pos: origin.clone(), vel: d.multiplyScalar(rnd(20, 45)), life: rnd(0.8, 1.6), size: [0.12, 0.04], ramp: RAMPS.ember, drag: 0.9, buoyancy: -3 });
            }
            // marcas de queimado ao longo do cone (só se a rajada estiver rente ao chão)
            if (grounded) for (const f of [0.28, 0.58, 0.86]) {
              const r = s.range * f;
              const w = Math.max(2, Math.tan(half) * r * 0.26);
              ctx.scorch(origin.x + dir.x * r, origin.z + dir.z * r, w);
            }
            return true;
          }
          // onda de fogo avançando
          const tw = t - CLAP;
          const front = Math.min(s.range, tw * s.speed);
          if (front > prevFront + 0.01) {
            // no ar: só atinge quem está na faixa de altura do cone
            const vTol = grounded ? Infinity : 2.5 + Math.tan(half) * front * 0.45;
            ctx.hit({ center: origin, radius: front, power: s.power, reach: s.range, minR: prevFront, force: s.force, damage: s.damage, dir, coneDeg: s.angle, burnTime: s.burnTime, vTol, once });
            if (grounded && Math.random() < 0.7) ctx.groundFires(origin, front, 1, { dir, coneDeg: s.angle, minR: prevFront, duration: s.burnTime });
          }
          const fade = 1 - front / s.range;
          // parede de fogo: chamas ao longo do arco da frente da onda
          acc += dt * 1400 * s.flames * fx.settings.quality * (0.4 + 0.6 * fade) * Math.min(1, front / 6 + 0.3);
          while (acc >= 1) {
            acc -= 1;
            const a = base + rnd(-half, half);
            const r = Math.max(1.5, front - rnd(0, 4));
            const x = origin.x + Math.sin(a) * r, z = origin.z + Math.cos(a) * r;
            // na altura do personagem (rente ao chão quando ele está no chão)
            const spreadY = grounded ? rnd(0, 1.2 + 3 * fade) : rnd(-1, 1) * (1 + Math.tan(half) * r * 0.3);
            tmp.set(x, Math.max(terrainHeight(x, z) + 0.1, (grounded ? terrainHeight(x, z) : origin.y) + spreadY), z);
            const out = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
            fx.fire.emit({ pos: tmp, vel: out.multiplyScalar(s.speed * rnd(0.25, 0.55)).add(new THREE.Vector3(0, rnd(2, 6), 0)),
              life: rnd(0.45, 0.9), size: [rnd(1.2, 2.2), rnd(3, 5.5) * (0.6 + fade)], ramp: Math.random() < 0.3 ? RAMPS.fireHot : RAMPS.fire,
              alpha: 0.24, drag: 1.8, buoyancy: 4, turbulence: 5 });
            if (Math.random() < 0.12) fx.smoke.emit({ pos: tmp, vel: new THREE.Vector3(0, rnd(2, 4), 0), life: rnd(2.5, 4), size: [2, 7], ramp: RAMPS.smoke, alpha: 0.32, drag: 1, buoyancy: 1.2, turbulence: 2 });
          }
          prevFront = front;
          return tw < life;
        },
      };
    },
  };
}
