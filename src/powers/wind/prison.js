import * as THREE from 'three';
import { terrainHeight } from '../../terrain.js';
import { RAMPS } from '../particles.js';
import { createHold } from '../../combat/hold.js';

// Prisão de Vento:
//  1. o personagem ergue a mão apontando para a mira;
//  2. se tiver alguém (criatura, animal, aldeão, jogador...) na linha da mira, uma esfera de vento
//     se fecha em volta dele;
//  3. enquanto durar, o alvo preso acompanha a mira (mesma distância) e leva dano;
//  4. no fim (tempo acabou ou apertou a tecla de novo) a esfera estoura: dano final e o alvo sai
//     arremessado na direção em que estava sendo arrastado.
// Quem decide (alvo, posição, dano) é o jogo solo ou o servidor; no multiplayer os navegadores só
// desenham e o de quem lançou manda a mira enquanto dura (inst.liveAim).
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = THREE.MathUtils.smoothstep;
let sphereGeo = null, rockGeo = null, rockMats = null;

// Esfera de vento: faixas brancas em espiral (como fitas de ar girando), que sobem e se fecham
// num redemoinho no topo. Cada camada tem fitas com inclinação, largura e velocidade próprias.
//   uBands: quantas fitas · uHelix: o quanto sobem a cada volta · uWidth: largura · uSpeed: giro
//   uGlass: corpo transparente (borda levemente visível, como bolha de ar)
export function windMaterial({ bands = 7, helix = 1, width = 0.12, speed = 1, glass = 0, tint = [0.92, 0.96, 1.0] } = {}) {
  return new THREE.ShaderMaterial({ name: 'vento',
    uniforms: {
      uColor: { value: new THREE.Color(...tint) }, uOpacity: { value: 0 }, uTime: { value: 0 },
      uBands: { value: bands }, uHelix: { value: helix }, uWidth: { value: width }, uSpeed: { value: speed }, uGlass: { value: glass },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vP = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = cameraPosition - wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity, uTime, uBands, uHelix, uWidth, uSpeed, uGlass;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      const float PI = 3.14159265;
      void main() {
        vec3 p = normalize(vP);
        float lat = asin(clamp(p.y, -1.0, 1.0));             // -PI/2 (baixo) .. PI/2 (topo)
        float lon = atan(p.z, p.x);
        float face = abs(dot(normalize(vN), normalize(vV)));
        // fitas em hélice: sobem uHelix faixas a cada volta
        float w = (lat / PI + 0.5) * uBands + lon / (2.0 * PI) * uHelix;
        // a fita ondula um pouco (vento não é reto)
        w += (n(vec2(cos(lon) * 2.0 + uTime * 0.3, sin(lon) * 2.0 + lat * 2.0)) - 0.5) * 0.35;
        float f = fract(w) - 0.5;
        float wid = uWidth * (0.6 + 0.8 * n(vec2(floor(w) * 3.7, 1.3)));
        float stripe = exp(-f * f / (wid * wid));
        // pedaços ao longo da fita andando com o giro (pontas finas, como rajadas)
        float l2 = lon - uTime * uSpeed * 2.4;
        float seg = n(vec2(cos(l2) * 1.3 + floor(w) * 5.1, sin(l2) * 1.3 + lat * 0.8));
        seg = smoothstep(0.25, 0.6, seg);
        // embaixo some; em cima fica mais forte (redemoinho fechando no topo)
        float vert = smoothstep(-0.95, -0.35, p.y) * (0.75 + 0.5 * smoothstep(0.2, 0.95, p.y));
        // de lado (borda) a fita fica mais densa, como um tubo de ar visto de lado
        float edge = mix(0.7, 1.0, pow(1.0 - face, 1.5));
        float a = stripe * seg * vert * edge * 1.5;
        // corpo de vidro bem fraco (só a borda aparece)
        a += uGlass * (pow(1.0 - face, 3.0) * 0.6 + 0.04);
        a *= uOpacity;
        if (a < 0.004) discard;
        // fita mais branca no meio, mais azulada na borda
        vec3 col = mix(uColor * 0.62, vec3(1.0), smoothstep(0.3, 1.0, stripe * seg));
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }`,
  });
}

export function windPrison() {
  return {
    id: 'wprison',
    name: 'Prisão de Vento',
    icon: '🌀',
    element: 'wind',
    slot: 1,
    settings: {
      power: 22,         // dano por segundo enquanto preso
      burst: 30,         // dano quando a esfera estoura
      cost: 25,          // essência gasta
      cooldown: 6,
      hideWeapon: true,  // guarda a arma da mão durante o poder
      range: 45,         // alcance da mira (m)
      aimWidth: 1.4,     // folga da mira (m): o quanto pode errar e ainda pegar
      duration: 4,       // tempo máximo preso (s); apertar a tecla de novo solta antes
      minDist: 4,        // o alvo nunca chega mais perto que isso (m)
      follow: 7,         // rapidez com que o alvo acompanha a mira
      lift: 1.5,         // quanto o alvo sobe ao ser preso (m)
      throwForce: 1,     // arremesso ao soltar (x velocidade do arrasto)
      maxThrow: 35,      // arremesso máximo (m/s)
      sphere: 1,         // tamanho da esfera (x)
      opacity: 1,        // brilho da esfera (x)
      particles: 1,      // vento em volta (x)
      bosses: false,     // pode prender bosses
      // tempos (s)
      raiseTime: 0.3,    // erguendo a mão
      recoverTime: 0.35, // voltando à pose normal
    },

    cast(ctx, s) {
      const { fx, player } = ctx;
      const world = ctx.world;
      const headless = !!world.headless;
      const mirror = !!world.mirror;   // multiplayer (navegador): só desenha, o servidor decide
      const RAISE = Math.max(0.05, s.raiseTime);
      const REC = Math.max(0.1, s.recoverTime);
      const Q = () => fx.settings.quality * s.particles;

      // ---------- pose: mão apontando para a mira (ou para o alvo preso) ----------
      const ray0 = ctx.aimRay();
      let yaw = Math.atan2(ray0.dir.x, ray0.dir.z), pitch = Math.asin(THREE.MathUtils.clamp(ray0.dir.y, -1, 1));
      player.playAction({
        dur: RAISE + s.duration + REC + 2, face: () => yaw, lockMove: true, turn: 14,
        pose(m, t, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const up = smooth(t, 0, RAISE);
          const strain = held ? Math.sin(t * 47) * 0.035 : 0; // tremendo de força
          L(m.armR.rotation, 'x', (-Math.PI / 2 - THREE.MathUtils.clamp(pitch, -1.1, 1.4)) * up + strain);
          L(m.armR.rotation, 'z', 0.08 * up);
          L(m.armL.rotation, 'x', -0.35 * up);
          L(m.armL.rotation, 'z', -0.35 * up);
          L(m.torso.rotation, 'y', -0.22 * up);
          L(m.torso.rotation, 'x', (held ? -0.08 : 0) * up);
          L(m.legL.rotation, 'x', 0.2 * up);
          L(m.legR.rotation, 'x', -0.15 * up);
        },
      });
      const act = player.action;
      function endPose() { if (player.action === act) act.dur = Math.min(act.dur, act.t + REC); }

      // ---------- visual (navegador) ----------
      // camadas: corpo de vidro + três cascas de fitas (tamanho, opacidade, giro, inclinação)
      const LAYERS = [
        { sc: 1.0, op: 0.45, spin: 0.6, tilt: [0.0, 0.0], mat: { bands: 1, helix: 0, width: 0.001, glass: 1, tint: [0.7, 0.8, 0.95] } },
        { sc: 1.0, op: 0.95, spin: 2.6, tilt: [0.18, -0.1], mat: { bands: 6, helix: 1, width: 0.13, speed: 1.0 } },
        { sc: 0.93, op: 0.8, spin: 3.4, tilt: [-0.25, 0.15], mat: { bands: 5, helix: 2, width: 0.1, speed: 1.3 } },
        { sc: 0.84, op: 0.7, spin: -2.2, tilt: [0.35, 0.3], mat: { bands: 4, helix: -1, width: 0.15, speed: -0.8, tint: [0.8, 0.88, 1.0] } },
      ];
      const group = headless ? null : new THREE.Group();
      const layers = [], rocks = [];
      if (!headless) {
        sphereGeo ||= new THREE.SphereGeometry(1, 48, 32);
        for (const L of LAYERS) {
          const m = new THREE.Mesh(sphereGeo, windMaterial(L.mat));
          m.scale.setScalar(L.sc);
          m.rotation.set(L.tilt[0], 0, L.tilt[1]);
          m.renderOrder = 6;
          group.add(m);
          layers.push({ ...L, m });
        }
        // pedrinhas e terra girando junto com o vento
        rockGeo ||= new THREE.DodecahedronGeometry(1, 0);
        rockMats ||= [0x6b5233, 0x7d6544, 0x4f3d28].map((c) => new THREE.MeshBasicMaterial({ color: c }));
        const nRocks = Math.round(14 * Math.min(2, Math.max(0, s.particles)));
        for (let i = 0; i < nRocks; i++) {
          const r = new THREE.Mesh(rockGeo, rockMats[i % rockMats.length]);
          const sz = rnd(0.022, 0.055);
          r.scale.set(sz * rnd(0.7, 1.3), sz * rnd(0.6, 1), sz * rnd(0.7, 1.3));
          r.renderOrder = 5;
          group.add(r);
          rocks.push({ m: r, a: rnd(0, Math.PI * 2), y: rnd(-0.75, 0.7), rr: rnd(0.75, 1.15), sp: rnd(2.5, 4.5) * (Math.random() < 0.85 ? 1 : -1),
            bob: rnd(0, 6), spin: new THREE.Vector3(rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)), out: new THREE.Vector3() });
        }
        // já entra na cena (minúscula): o shader compila no aquecimento, não no meio da luta
        player.handPos('R', group.position);
        group.scale.setScalar(0.01);
        ctx.scene.add(group);
      }
      function cleanup() { if (group) ctx.scene.remove(group); }
      // desenha as camadas: k = abertura (0..1), op = opacidade (x), grow = estourando (0..1)
      function drawSphere(dt, k, op, grow = 0) {
        const T = performance.now() * 0.001;
        group.position.copy(center);
        group.scale.setScalar(Math.max(0.01, radius * k * (1 + Math.sin(T * 7) * 0.02)));
        for (const L of layers) {
          L.m.rotation.y += dt * L.spin;
          L.m.scale.setScalar(L.sc * (1 + grow * (0.8 + 0.6 * (1 - L.sc))));
          const u = L.m.material.uniforms;
          u.uTime.value = T;
          u.uOpacity.value = L.op * s.opacity * op;
        }
        for (const r of rocks) {
          if (grow > 0) {
            // estourou: as pedras saem voando para fora
            r.m.position.addScaledVector(r.out, dt);
            r.out.y -= 9 * dt / Math.max(0.01, radius);
          } else {
            r.a += r.sp * dt;
            const y = r.y + Math.sin(T * 2 + r.bob) * 0.08;
            const rr = Math.sqrt(Math.max(0.05, 1 - y * y)) * r.rr;
            r.m.position.set(Math.cos(r.a) * rr, y, Math.sin(r.a) * rr);
            r.out.set(Math.cos(r.a) * 3 - Math.sin(r.a) * 2, 1.5, Math.sin(r.a) * 3 + Math.cos(r.a) * 2);
          }
          r.m.rotation.x += r.spin.x * dt; r.m.rotation.y += r.spin.y * dt; r.m.rotation.z += r.spin.z * dt;
          r.m.visible = op > 0.02;
        }
      }

      // ---------- estado ----------
      let t = 0, held = null;         // held: vida presa
      let holdT = 0, dist = 10, startAlong = 0, ended = false, endT = 0, missed = false;
      let dmgAcc = 0, dmgT = 0, gustT = 0, partAcc = 0, tetherAcc = 0, radius = 1;
      const hand = new THREE.Vector3(), center = new THREE.Vector3(), tmp = new THREE.Vector3(), v = new THREE.Vector3();
      const hold = mirror ? null : createHold({
        follow: s.follow,
        point(out) {
          // ponto na linha da mira, na mesma distância de quando prendeu (+ subida no começo)
          const r = ctx.aimRay();
          const sa = Math.max(0, tmp.subVectors(player.position, r.origin).dot(r.dir));
          out.copy(r.origin).addScaledVector(r.dir, sa + dist);
          out.y += s.lift * smooth(holdT, 0, 0.35);
          return out;
        },
        onTake: (l) => world.onHold?.(l, true),
        onRelease: (l, vel) => world.onHold?.(l, false, vel),
      });

      // alvo na linha da mira (o mais perto)
      function pick() {
        const H = world.health;
        if (!H) return null;
        const r = ctx.aimRay();
        startAlong = Math.max(0, tmp.subVectors(player.position, r.origin).dot(r.dir));
        let best = null, bestAlong = Infinity;
        for (const e of H.entities) {
          if (e === ctx.self || !e.alive || !e.active() || e.safe || e.held || e.fixed || e.body?.heldBy) continue;
          if (e.boss && !s.bosses) continue;
          const hh = e.height || 1.8;
          v.set(e.pos.x, e.pos.y + hh * 0.5, e.pos.z).sub(r.origin);
          const along = v.dot(r.dir);
          if (along < startAlong - 1 || along - startAlong > s.range) continue;
          const perp = Math.sqrt(Math.max(0, v.lengthSq() - along * along));
          if (perp > s.aimWidth + (e.radius || 0.4) + hh * 0.3) continue;
          if (along < bestAlong) { bestAlong = along; best = e; }
        }
        if (best) dist = THREE.MathUtils.clamp(bestAlong - startAlong, s.minDist, s.range);
        return best;
      }

      function centerOf(life, out) {
        if (hold?.life === life) return out.copy(hold.center);
        return out.copy(life.pos).setY(life.pos.y + (life.height || 1.8) * 0.5);
      }

      // ---------- momentos ----------
      function grabbed(life) {
        held = life;
        holdT = 0;
        radius = ((life.height || 1.8) * 0.5 + 0.7) * s.sphere;
        centerOf(life, center);
        if (!headless) {
          group.position.copy(center);
          fx.shell(center, radius * 2.2, 0.35, new THREE.Color(0.9, 1.9, 1.6), { implode: true, follow: center, power: 2 });
          fx.flash(center, radius * 1.2, new THREE.Color(1.2, 2.2, 2.0), 0.2);
          // rajada da mão até o alvo
          player.handPos('R', hand);
          for (let i = 0; i < 70 * Q(); i++) {
            const k = Math.random();
            tmp.copy(hand).lerp(center, k);
            fx.sparks.emit({ pos: tmp, vel: v.subVectors(center, hand).normalize().multiplyScalar(rnd(25, 45)), life: rnd(0.1, 0.25), size: [0.1, 0.03], ramp: RAMPS.wind, drag: 2, ground: false });
          }
        }
        ctx.blast({ x: center.x, z: center.z, y: center.y, radius: radius * 3, strength: -4, speed: 60, duration: 0.4, width: 3 });
        ctx.shake(0.35, center);
      }

      function miss() {
        missed = true;
        endPose();
        if (headless) return;
        // só um sopro saindo da mão na direção da mira
        player.handPos('R', hand);
        const r = ctx.aimRay();
        for (let i = 0; i < 50 * Q(); i++) {
          v.copy(r.dir).add(tmp.set(rnd(-0.15, 0.15), rnd(-0.15, 0.15), rnd(-0.15, 0.15))).normalize();
          fx.sparks.emit({ pos: hand.clone(), vel: v.multiplyScalar(rnd(18, 32)), life: rnd(0.2, 0.45), size: [0.09, 0.03], ramp: RAMPS.wind, drag: 3, ground: false });
        }
      }

      function burst() {
        ended = true;
        endT = 0;
        endPose();
        if (held) centerOf(held, center);
        if (!mirror && held) {
          const vel = hold.vel.clone().multiplyScalar(s.throwForce);
          vel.y += 2;
          if (vel.length() > s.maxThrow) vel.setLength(s.maxThrow);
          const life = held;
          hold.release(s.throwForce > 0 ? vel : null);
          ctx.damage(life, dmgAcc + s.burst);
          dmgAcc = 0;
          ctx.net({ e: 1 });
        }
        ctx.blast({ x: center.x, z: center.z, y: center.y, radius: radius * 4, strength: 5, speed: 35, duration: 0.5, width: 4 });
        if (!headless) {
          fx.shell(center, radius * 2.4, 0.4, new THREE.Color(1.0, 2.1, 1.8), { power: 2 });
          for (let i = 0; i < 120 * Q(); i++) {
            v.set(rnd(-1, 1), rnd(-0.6, 1), rnd(-1, 1)).normalize();
            fx.sparks.emit({ pos: tmp.copy(center).addScaledVector(v, radius * 0.8), vel: v.multiplyScalar(rnd(12, 26)), life: rnd(0.2, 0.5), size: [0.1, 0.03], ramp: RAMPS.wind, drag: 3, ground: false });
          }
          ctx.shake(0.5, center);
        }
      }

      // ---------- vento em volta da esfera ----------
      function swirl(dt, k) {
        if (headless) return;
        drawSphere(dt, k, Math.min(1, k * 1.5));
        // correntes de vento rodando em volta
        partAcc += dt * 50 * Q() * k;
        while (partAcc >= 1) {
          partAcc -= 1;
          const a = rnd(0, Math.PI * 2), y = rnd(-0.85, 0.85), rr = Math.sqrt(1 - y * y) * radius * rnd(0.9, 1.15);
          tmp.set(center.x + Math.cos(a) * rr, center.y + y * radius, center.z + Math.sin(a) * rr);
          const sp = rnd(10, 18);
          v.set(-Math.sin(a) * sp, rnd(-1, 2), Math.cos(a) * sp); // tangente (gira em volta)
          fx.sparks.emit({ pos: tmp, vel: v, life: rnd(0.08, 0.18), size: [0.09, 0.02], ramp: RAMPS.wind, drag: 1, ground: false });
        }
        // corrente da mão até a esfera
        player.handPos('R', hand);
        tetherAcc += dt * 60 * Q();
        while (tetherAcc >= 1) {
          tetherAcc -= 1;
          tmp.copy(hand).lerp(center, rnd(0, 0.3));
          v.subVectors(center, hand);
          const len = Math.max(0.1, v.length());
          v.multiplyScalar(rnd(1.4, 2.2) / 0.35 / Math.max(1, len / 12));
          fx.sparks.emit({ pos: tmp, vel: v, life: Math.min(0.35, len / Math.max(1, v.length())), size: [0.06, 0.02], ramp: RAMPS.wind, drag: 0, ground: false });
        }
        // poeira e grama embaixo, se estiver perto do chão
        const g = terrainHeight(center.x, center.z);
        gustT -= dt;
        if (center.y - g < radius + 4 && gustT <= 0) {
          gustT = 0.25;
          ctx.blast({ x: center.x, z: center.z, radius: radius + 4, strength: 3, speed: 30, duration: 0.35, width: 3 });
          for (let i = 0; i < 6 * Q(); i++) {
            const a = rnd(0, Math.PI * 2), rr = rnd(0.5, radius + 2);
            tmp.set(center.x + Math.cos(a) * rr, 0, center.z + Math.sin(a) * rr);
            tmp.y = terrainHeight(tmp.x, tmp.z) + 0.1;
            fx.smoke.emit({ pos: tmp, vel: new THREE.Vector3(-Math.sin(a) * 4, rnd(1, 3), Math.cos(a) * 4), life: rnd(0.6, 1.1), size: [0.8, 2], ramp: RAMPS.smoke, alpha: 0.18, drag: 1.5, ground: false });
          }
        }
      }

      const inst = {
        recast() { if (!ended && !missed && held && !mirror) burst(); },
        abort() { if (ended || missed) return; if (held) { if (!mirror) burst(); } else miss(); }, // ficou sem poderes: solta quem prendeu
        // mensagens do servidor (navegadores): { t: alvo } prendeu · { m: 1 } errou · { e: 1 } estourou
        onNet(d) {
          if (!mirror || ended || missed) return;
          if (d.t != null && !held) { const life = world.lifeOf?.(d.t); if (life) grabbed(life); else miss(); }
          else if (d.m) miss();
          else if (d.e) burst();
        },
        update(dt) {
          t += dt;
          // mão segue a mira (ou o alvo)
          if (held && !ended) {
            centerOf(held, center);
            player.handPos('R', hand);
            v.subVectors(center, player.position).setY(0);
            if (v.lengthSq() > 0.01) yaw = Math.atan2(v.x, v.z);
            const shoulderY = player.position.y + 1.45;
            pitch = Math.atan2(center.y - shoulderY, Math.max(0.5, Math.hypot(center.x - player.position.x, center.z - player.position.z)));
          } else if (!ended && !missed) {
            const r = ctx.aimRay();
            yaw = Math.atan2(r.dir.x, r.dir.z);
            pitch = Math.asin(THREE.MathUtils.clamp(r.dir.y, -1, 1));
          }
          if (missed) { cleanup(); return t < RAISE + REC; }
          if (ended) {
            // esfera estourando
            endT += dt;
            const k = endT / 0.5;
            if (group) drawSphere(dt, 1, Math.max(0, 1 - k) ** 1.5, Math.min(1, k));
            if (k >= 1) { cleanup(); return false; }
            return true;
          }
          if (t < RAISE) return true;

          if (!held) {
            if (mirror) {
              // esperando o servidor dizer quem foi preso
              if (t > RAISE + 1.5) { miss(); }
              return true;
            }
            const life = pick();
            if (life && hold.take(life)) { grabbed(life); ctx.net({ t: life.netId ?? null }); }
            else { ctx.net({ m: 1 }); miss(); }
            return true;
          }

          // ---------- preso ----------
          holdT += dt;
          if (!mirror) {
            hold.update(dt);
            if (!hold.life) { burst(); return true; } // morreu preso
            // dano aos poucos (em pedaços, para não encher a tela de números)
            dmgAcc += s.power * dt;
            dmgT += dt;
            if (dmgT >= 0.3) { ctx.damage(held, dmgAcc); dmgAcc = 0; dmgT = 0; }
            const selfDown = (ctx.self && !ctx.self.alive) || player.heldBy;
            if (holdT >= s.duration || selfDown || !held.alive) { burst(); return true; }
          } else if (holdT > s.duration + 1.5) { burst(); return true; } // o aviso do servidor se perdeu
          centerOf(held, center);
          swirl(dt, smooth(holdT, 0, 0.18));
          return true;
        },
      };
      // segue a mira: no multiplayer o navegador de quem lançou manda o raio ao servidor (powers/index.js)
      inst.liveAim = !ended;
      return inst;
    },
  };
}
