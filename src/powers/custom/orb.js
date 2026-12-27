import { growSize, growDmg } from '../scale.js';
import { shieldPush } from '../../world/shield.js';
import * as THREE from 'three';
import { createHold } from '../../combat/hold.js';
import { resistanceOf } from '../../combat/slow.js';
import { vortexField } from '../../vortexfield.js';
import { suctionForce } from '../../map/carve.js';
import { lensField } from '../lens.js';
import { wind } from '../../wind.js';
import { curtainGeo, curtainMaterial } from '../wind/tornado.js';

// ---------------------------------------------------------------------------
// kind 'orb': orbe controlável. Sai da mão até minDist metros à frente e depois segue a mira em três
// dimensões (girar a câmera move para os lados, para cima e para baixo), sempre à distância range de
// quem lançou (ou antes, se a mira bate no chão). Dura enquanto a tecla está apertada, a essência
// aguenta e duration não acaba. Cresce de 1 até growTo vezes em growSecs; maior = suga mais longe,
// bate mais forte e gasta mais (upkeep, power.js).
//   radius (m) alcance da sucção · pull puxão · power dano por segundo no centro (edgeDamage na borda)
//   capture: quem chega ao centro é engolido e fica girando lá dentro até o fim. Quem tem resistência
//   >= resistMin (atributo, elemento, peso, boss) não é engolido: fica lento (slowK) e só é puxado.
// Prédios do mapa: arranca pedaços cada vez mais rápido conforme cresce (rip × (1 + (tamanho−1) × ripGrow))
// e o que ENCOSTA no orbe some na hora (mapEat). Cortina de poeira (dustSpiral): nasce do chão embaixo
// dele e sobe em braços de espiral até sumir dentro dele (só na placa de vídeo).
// Rede: servidor → navegadores { p: [x,y,z], g } posição e tamanho · { r: 1 } soltou · { c: id } engoliu
// ---------------------------------------------------------------------------
const r2 = (x) => +x.toFixed(2);
const SETS = ['npc'];
const _px = new THREE.Vector2(); // life.knock troca a velocidade (nos outros, soma)

export function orbKind(P) {
  const { def, ctx, s, body, look, vis, mirror } = P;
  const H = ctx.world.health;
  const pos = new THREE.Vector3(), vel = new THREE.Vector3(), want = new THREE.Vector3(), srv = new THREE.Vector3(), tmp = new THREE.Vector3(), dir = look.clone(), last = new THREE.Vector3();
  let started = false, released = false, life = 0, fade = 0, g = 1, srvG = 1, maxed = false, netT = 0, tickT = 0, windT = 0, houseT = 0, floorT = 0, wallT = 0, ripAcc = 0, eatT = 0;
  let body3 = null, floor = null, glow = null, lens = null, swirl = null, core = null, sink = null, spiral = null;
  const holds = []; // { hold, a, r, h } engolidos
  const acc = new Map(), seen = new Map(); // dano juntando · posição no último puxão
  const OUT = 0.45; // segundos para sumir

  // cresce a partir do tamanho lançado, até o teto "ao segurar" (maxSizeHoldK vezes o normal)
  const growTo = s.growTo > 1 ? growSize(s.size, s.growTo, def.size, s) / s.size : s.growTo;
  P.grow = () => g;
  const size = () => s.size * g;
  P.size = () => size() * Math.max(0.05, fade);
  const suck = () => s.radius * (1 + (g - 1) * 0.6) * Math.max(0.1, s.suckRange ?? 1); // distância da sucção
  // força por distância (gente, destroços, poeira e pedaços dos prédios): colado .. borda, curva
  const PROF = { near: s.suckNear ?? 1.95, far: s.suckFar ?? 0.25, curve: s.suckCurve ?? 1.7 };

  // ponto para onde a mira manda: na linha da mira, a "range" metros do corpo, sem entrar no chão
  function target(out) {
    const { origin: o, dir: d } = ctx.aimRay();
    const start = Math.max(0, tmp.subVectors(body.position, o).dot(d));
    const far = start + Math.max(s.minDist, life < 0.6 ? s.minDist + (s.range - s.minDist) * (life / 0.6) : s.range);
    out.copy(o).addScaledVector(d, far);
    const floorY = P.ground(out.x, out.z) + s.floorGap + size();
    if (out.y < floorY) {
      // a mira entra no chão antes: em cima de onde ela encosta (o tamanho não muda a distância)
      for (let x = start + s.minDist; x < far; x += 0.5) {
        tmp.copy(o).addScaledVector(d, x);
        if (tmp.y < P.ground(tmp.x, tmp.z)) { out.copy(tmp); break; }
      }
      out.y = Math.max(out.y, P.ground(out.x, out.z) + s.floorGap + size());
    }
    return out;
  }

  function begin() {
    started = true;
    P.handOff();
    P.castPoint(pos); srv.copy(pos);
    body3 = P.layers().attach('active');
    floor = P.layers().attach('ground');
    core = def.core ? P.addCore() : null;
    glow = P.light(pos, def.lightPower, size() * 10, 999, pos);
    P.holdPose(def.lockMove);
    P.burst('impact', pos, 0.5);
    if (vis && def.lens) lens = lensField.add({ pos, radius: 0.01, power: 0, reach: s.lensSize });
    if (vis && (s.ripRange ?? 0) > 0) sink = vortexField.addSink({ x: pos.x, y: pos.y, z: pos.z, radius: 1, pull: 0, eat: 0.5 });
    if (vis && (s.dustSpiral ?? 0) > 0 && (s.dustSpiralOpacity ?? 0) > 0 && ctx.scene) {
      const n = Math.max(100, Math.round(2600 * s.dustSpiral * Math.min(1.5, P.quality?.() ?? 1) / 50) * 50);
      const mesh = new THREE.Points(curtainGeo(n, false), curtainMaterial());
      mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false;
      const u = mesh.material.uniforms;
      u.uNarrow.value = 1; u.uArms.value = 3; u.uTwist.value = 1.1; u.uThick.value = 0.55; u.uRise.value = 0.16;
      u.uLight.value.setRGB(0.6, 0.56, 0.5); u.uShade.value.setRGB(0.3, 0.27, 0.24);
      mesh.onBeforeRender = (r, sc, cam) => { u.uPx.value = r.getDrawingBufferSize(_px).y * 0.5 * cam.projectionMatrix.elements[5]; };
      ctx.scene.add(mesh);
      spiral = { mesh, u, n };
    }
    if (vis && s.swirl > 0) swirl = vortexField.add({ x: pos.x, y: pos.y, z: pos.z, radius: 1, height: 1, spin: 0, pull: 0, lift: 0, grip: 4 });
    if (released) { released = false; release(); }
  }
  function release() {
    if (released || !started) { released = true; return; }
    released = true;
    if (!mirror) ctx.net({ r: 1, p: [r2(pos.x), r2(pos.y), r2(pos.z)], g: r2(g) });
    P.endPose();
    P.fire('release', pos);
    if (!mirror) {
      if (s.burst > 0 || s.force > 0) P.hit({ center: pos, radius: suck() * 0.6, power: growDmg(s.burst, g, def.burst, s), force: s.force, damage: s.damage, sphere: true });
      for (const x of holds.splice(0)) {
        tmp.set(Math.cos(x.a), 0.5, Math.sin(x.a)).multiplyScalar(Math.min(s.maxThrow, 8 * s.throwForce));
        x.hold.release(s.throwForce > 0 ? tmp.clone() : null);
      }
    }
    P.boom(pos, suck() * 0.5);
    P.burst('impact', pos, 1);
  }

  function swallow(e) {
    const x = { a: Math.atan2(e.pos.z - pos.z, e.pos.x - pos.x), r: size() * s.coreK, e, hold: null };
    x.hold = createHold({
      follow: 10,
      point(out) { return out.set(pos.x + Math.cos(x.a) * x.r, pos.y + Math.sin(x.a * 0.7) * x.r * 0.3, pos.z + Math.sin(x.a) * x.r); },
      onTake: (l) => ctx.world.onHold?.(l, true),
      onRelease: (l, v) => ctx.world.onHold?.(l, false, v),
    });
    if (!x.hold.take(e)) return false;
    holds.push(x);
    P.fire('capture', pos);
    return true;
  }

  function suction(dt) {
    const R = suck(), k = fade;
    tickT += dt; houseT -= dt;
    const tick = tickT >= 0.1, step = tickT;
    if (tick) tickT = 0;
    // prédios do mapa: arranca pedaços (e objetos pequenos inteiros) num alcance maior que a sucção
    const ripR = R * (s.ripRange ?? 0);
    if (ripR > 0 && ctx.world.mapCarve?.rip && k > 0.5) {
      ripAcc += dt * (s.rip ?? 0) * (1 + (g - 1) * (s.ripGrow ?? 1)) * k; // maior = arranca mais por segundo
      const n = Math.min(24, Math.floor(ripAcc));
      if (ripAcc > 48) ripAcc = 48;
      if (n > 0) { ripAcc -= n; ctx.world.mapCarve.rip(pos, ripR, { n, r: (s.ripSize ?? 1.4) * Math.sqrt(g) * (0.8 + 0.4 * Math.random()), whole: (s.ripWhole ?? 0) * Math.sqrt(g), prof: PROF, near: 1.2 }); }
    }
    // o que encosta no orbe some na hora (sem destroços nem poeira)
    if ((s.mapEat ?? 0) > 0 && ctx.world.mapCarve?.eat && k > 0.3 && (eatT -= dt) <= 0) { eatT = 0.06; ctx.world.mapCarve.eat(pos, size() * k * s.mapEat); }
    if (houseT <= 0 && s.damage > 0) { houseT = 0.4; ctx.world.destruction?.damageAt?.(pos.x, pos.z, R * 0.6, s.damage * 0.4 * k, { sphere: true, y: pos.y, coneCos: -2, minR: 0, dir: null, vTol: Infinity }); }
    if (!H) { if (tick) P.hit({ center: pos, radius: R, power: 0, force: 0, damage: 0, sphere: true }); return; }
    for (let i = holds.length - 1; i >= 0; i--) {
      const x = holds[i];
      x.a += dt * 5; x.r += (size() * 0.15 - x.r) * (1 - Math.exp(-dt * 0.8));
      x.hold.update(dt);
      if (!x.hold.life) { holds.splice(i, 1); continue; }
    }
    if (!tick) return;
    for (const e of H.entities) {
      if (e === ctx.self || !e.alive || e.safe || (e.active && !e.active()) || P.skips(e)) continue;
      const held = holds.some((x) => x.e === e && x.hold.life);
      tmp.set(pos.x - e.pos.x, pos.y - (e.pos.y + (e.height || 1.8) * 0.5), pos.z - e.pos.z);
      const d = Math.max(0.01, tmp.length()), reach = R + (e.radius || 0.4);
      if (d > reach && !held) continue;
      const f = held ? 1 : 1 - d / reach;
      // dano acumulado em pedaços maiores (números na tela legíveis)
      acc.set(e, (acc.get(e) || 0) + growDmg(s.power, 1 + (g - 1) * 0.5, def.power, s) * (s.edgeDamage + (1 - s.edgeDamage) * f * f) * step * k);
      const a = acc.get(e);
      if (a >= 4 || (a > 0 && Math.random() < 0.15)) {
        acc.set(e, 0);
        const res = P.damage(e, a, { element: P.element, dk: 1 - f });
        if (res?.killed) { tmp.set(e.pos.x, e.pos.y + 1, e.pos.z); P.fire('kill', tmp); continue; }
      }
      if (held) continue;
      const resist = resistanceOf(e, def.element), heavy = resist >= s.resistMin || (e.boss && !def.bosses);
      if (heavy) P.slow(e, s.slowK, 0.5);
      if (e.held || e.fixed || e.body?.heldBy) continue;
      if (!heavy && s.capture && holds.length < s.maxHeld && d < size() * s.coreK + (e.radius || 0.4) + 0.4 && swallow(e)) continue;
      // puxão para o centro (mais forte perto); quem resiste sente só uma parte
      // perto = MUITO mais forte (f²) e nem quem resiste aguenta tanto
      const pullK = s.pull * k * suctionForce(PROF, f) * (heavy ? Math.max(0.25, 0.6 * (1 - resist)) + 0.5 * f * f : 1);
      tmp.multiplyScalar(Math.min(pullK, (d / step) * 0.35) / d);
      const up = heavy ? 0 : tmp.y > 0 ? Math.max(tmp.y, 2.2) + 2 : tmp.y;
      if (SETS.includes(e.kind)) { e.knock?.(tmp.x, up, tmp.z); continue; }
      // os outros SOMAM o empurrão à velocidade: só o que falta para a velocidade desejada
      const was = seen.get(e) || e.pos, kr = Math.max(0.12, 1 - Math.min(1, e.knockResist || 0));
      const part = heavy ? 0.3 : 0.6, cx = heavy ? 0 : (e.pos.x - was.x) / step, cz = heavy ? 0 : (e.pos.z - was.z) / step;
      e.knock?.(((tmp.x - cx) * part) / kr, up, ((tmp.z - cz) * part) / kr);
      seen.set(e, { x: e.pos.x, z: e.pos.z });
    }
  }

  return {
    liveAim: () => !released,
    release,
    point: () => pos,
    running: () => started && !released,
    onNet(d) {
      if (!mirror) return;
      if (d.p) srv.fromArray(d.p);
      if (d.g) srvG = d.g;
      if (d.r && !released) { started ? release() : (released = true); }
    },
    step(dt) {
      if (!started) { if (P.charging(dt)) return true; begin(); }
      last.copy(pos);
      if (!released) {
        life += dt;
        fade = Math.min(1, fade + dt / 0.35);
        const p = Math.min(1, life / s.growSecs);
        g = 1 + (growTo - 1) * p;
        if (mirror && Math.abs(srvG - g) > 0.4 && life > 1) g += (srvG - g) * 0.2;
        if (p >= 1 && !maxed) { maxed = true; if (growTo !== 1) P.fire('maxSize', pos); }
        // anda até a mira: acelera e freia suave (turn), no máximo a speed m/s
        target(want);
        tmp.subVectors(want, pos);
        const d = tmp.length();
        if (d > 1e-3) tmp.multiplyScalar(Math.min(s.speed, d * 3.2) / d);
        vel.lerp(tmp, 1 - Math.exp(-dt * s.turn * 2));
        pos.addScaledVector(vel, dt);
        if (mirror) pos.lerp(srv, 1 - Math.exp(-dt * 2.5));
        else if ((netT -= dt) <= 0) { netT = 0.15; ctx.net({ p: [r2(pos.x), r2(pos.y), r2(pos.z)], g: r2(g) }); }
        shieldPush(pos, size() * 0.6); // não entra na torre protegida
        const low = P.ground(pos.x, pos.z) + size() * 0.5 + Math.min(s.floorGap, 0.3);
        if (pos.y < low) { pos.y = low; }
        if ((floorT -= dt) <= 0 && pos.y - P.ground(pos.x, pos.z) < size() + s.floorGap + 0.3) { floorT = 0.5; P.fire('ground', tmp.set(pos.x, P.ground(pos.x, pos.z), pos.z)); }
        if ((wallT -= dt) <= 0 && P.hitsWall(pos, size())) { wallT = 0.5; P.fire('wall', pos); }
        if (!mirror) {
          suction(dt);
          const down = (ctx.self && !ctx.self.alive) || body.heldBy;
          if (life >= s.duration) { P.fire('timeout', pos); release(); } else if (down) release();
        } else if (life > s.duration + 2) release();
        P.aimAt(pos);
      } else fade = Math.max(0, fade - dt / OUT);
      if (dt > 1e-4) { tmp.subVectors(pos, last); if (tmp.lengthSq() > 1e-5) dir.lerp(tmp.normalize(), 0.15); }

      // vento: puxa a grama, folhas e poeira para o centro, girando
      if ((windT -= dt) <= 0 && s.wind > 0 && !released) { windT = 0.35; ctx.blast({ x: pos.x, y: pos.y, z: pos.z, radius: suck() * 1.4, strength: -s.wind * (0.6 + 0.4 * g), speed: 40, duration: 0.5, width: 5 }); }
      if (vis) {
        const R = suck(), z = size() * Math.max(0.02, fade), grown = growTo > 1.001 ? (g - 1) / (growTo - 1) : 1;
        if (s.wind > 0) wind.setGust(tmp.set(pos.x, P.ground(pos.x, pos.z), pos.z), R * 2, s.wind * fade, 1, R * 1.5);
        if (sink) Object.assign(sink, { x: pos.x, y: pos.y, z: pos.z, radius: R * (s.ripRange ?? 0) * 1.15, pull: (14 + s.pull * 1.5) * (0.6 + 0.4 * grown) * fade, eat: z * Math.max(0.6, s.coreK), prof: PROF });
        if (swirl) Object.assign(swirl, { x: pos.x, y: pos.y - R * 0.6, z: pos.z, radius: R, height: R * 1.6, spin: 9 * s.swirl * fade, pull: 10 * s.swirl * fade, lift: 5 * s.swirl * fade });
        if (spiral) {
          // poeira do chão embaixo dele: forte com ele perto do chão, some se ele estiver alto
          const gy = P.ground(pos.x, pos.z), hgt = Math.max(0.5, pos.y - gy), u = spiral.u;
          // raio no chão: pelo tamanho que se vê (não pelo alcance da sucção, que pode ser enorme)
          const RG = Math.min(R * 0.9, z * 2.4 + 0.6); // diâmetro cresce junto com o buraco
          const near = 1 - THREE.MathUtils.smoothstep(hgt, RG * 1.2, RG * 2.8);
          u.uTime.value += dt;
          u.uBase.value.set(pos.x, gy, pos.z); u.uTop.value.copy(pos); u.uH.value = hgt; u.uHeight.value = hgt;
          u.uR.value = RG; u.uTopR.value = Math.max(0.5, z * 1.1);
          u.uSpin.value = 0.9 + 0.5 * s.swirl; u.uSize.value = 0.5 + RG * 0.16;
          u.uReach.value = fade * near; u.uOpacity.value = s.dustSpiralOpacity * 1.6;
          spiral.mesh.visible = fade * near > 0.01;
          spiral.mesh.geometry.setDrawRange(0, Math.round(spiral.n * (0.7 + 0.3 * grown)));
        }
        if (lens) { lens.radius = z; lens.power = s.lensPower * fade; lens.reach = s.lensSize; }
        if (glow?.l) { glow.peak = def.lightPower * (0.6 + 0.4 * g) * fade; glow.l.distance = R * 2; }
        if (core) { core.position.copy(pos); core.scale.setScalar(z); core.userData.fade = fade; core.userData.grow = grown; }
        const st = { pos, size: z, dir, fade: 1, grow: grown };
        body3.update(dt, st);
        floor.update(dt, { ...st, pos: tmp.set(pos.x, P.ground(pos.x, pos.z) + 0.08, pos.z), dir: null });
        P.stream('trail', dt * Math.max(0, fade), pos, dir);
      }
      if (released && fade <= 0) return false;
      return true;
    },
    end() {
      body3?.end(); floor?.end();
      if (core) ctx.scene.remove(core);
      if (spiral) { ctx.scene.remove(spiral.mesh); spiral.mesh.geometry.dispose(); spiral.mesh.material.dispose(); spiral = null; }
      if (glow) glow.t = glow.dur;
      if (lens) lensField.remove(lens);
      if (swirl) vortexField.remove(swirl);
      if (sink) vortexField.removeSink(sink);
      if (vis && started && s.wind > 0) wind.setGust(pos, 1, 0);
      for (const x of holds.splice(0)) x.hold.release(null);
    },
  };
}
