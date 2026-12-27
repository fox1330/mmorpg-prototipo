import { growSize } from '../scale.js';
import * as THREE from 'three';
import { createHold } from '../../combat/hold.js';
import { PRESS_DEFAULTS, pressOn, pressTick, pressOff, weigh } from '../../combat/press.js';
import { duel, resOf, gapCost, strainOf } from '../../combat/duel.js';
import * as L from '../cosmic/look.js';

// ---------------------------------------------------------------------------
// kind 'gravity': Aumento Gravitacional. Uma coluna de gravidade no inimigo mirado (sem inimigo: no chão
// mirado, e pega quem entrar). O alvo é erguido (lift m por liftTime s), despenca (burst de dano) e fica
// pressionado: lento (slowK), sem pular, voar nem esquivar, com dano contínuo (power por segundo).
// Resistir (combat/press.js): o jogador clica várias vezes na tela; o NPC resiste sozinho. Resistência ajuda;
// resistHard = dificuldade. Quem se livra sai do efeito na hora.
//   radius raio da coluna · maxHeld quantos pega · bosses: ergue bosses também (sem isso só pressiona)
//   hold: dura enquanto a tecla está apertada e houver essência (holdMax s no máximo; 0 = sem limite). NPCs não têm
//     tecla: seguram por duration s. Sem hold: dura duration s para todos.
//   essência: upkeep por segundo × (1 + (tamanho - 1) × upkeepGrow) + o que cada um resiste (resistCost por clique,
//     × (1 + Resistência × resistPerRes)); a Técnica de quem lança economiza (techSave) e bate mais (techDmg)
//   tamanho: cresce até cobrir o maior alvo (coverK); Técnica não aumenta a coluna (growK)
//   alvo mais forte que quem lançou: o gasto por segundo × gapCost (gapK, gapMax) e cada tentativa dele × strainOf (resistForce,
//     resistMax), subindo resistGrow por segundo preso
//   seal: o alvo não usa poderes enquanto está na coluna (sealLoose: nem o que resiste e anda normalmente)
//   Técnica × Resistência (combat/duel.js): decide lentidão, dano e dificuldade; Resistência bem maior = anda normal
// Rede: servidor → navegadores { p: [x,y,z], t: alvo } começou · { c: id } pegou · { f: id } se livrou · { r: 1 } fim
//   { z: [raio, altura, solto, encarece x, força que ele faz] } tamanho agora (repetido a cada segundo: sem notícia por 3 s, quem assiste encerra)
// ---------------------------------------------------------------------------
const r2 = (x) => +x.toFixed(2);
const TICK = 0.5, OUT = 0.5;

function makeLook(g) {
  const o = { floor: L.groundRings({ n: 5, r0: 0.34, r1: 0.95, width: 0.011, spin: 0.8 }), beams: L.shafts({ n: 30 }), wall: L.curtain(), rocks: null, waist: null, core: L.shafts({ n: 2, center: true, seed: 5 }) };
  o.waist = L.strands([
    { at: L.ring(1.62, 0, 0.07, 0.4), width: 0.12, speed: 0.75, gain: 2 },
    { at: L.ring(1.7, 0.05, 0.12, 2.1), width: 0.045, speed: 0.55, gain: 1.3 },
    { at: L.ring(1.5, -0.06, 0.1, 4), width: 0.022, speed: -0.5, gain: 0.7 },
  ]);
  const rnd = L.seq(91), X = [1, 0, 0], Z = [0, 0, 1], list = [];
  for (let i = 0; i < 20; i++) {
    const near = i < 11; // perto do chão, em volta da coluna; as outras sobem por dentro
    list.push({ u: X, v: Z, r: 0.5 + rnd() * (near ? 1.0 : 0.6), a: rnd() * L.TAU, spin: 0.15 + rnd() * 0.35, y: near ? 0.05 + rnd() * 0.13 : 0.02, rise: near ? 0 : 0.1 + rnd() * 0.14, size: near ? 0.1 + rnd() * rnd() * 0.24 : 0.06 + rnd() * 0.1, sx: 0.8 + rnd() * 0.6, sy: 0.7 + rnd() * 0.6 });
  }
  o.rocks = L.rocks(list);
  g.add(o.floor, o.wall, o.beams, o.core, o.waist, o.rocks);
  return o;
}

export function gravityKind(P) {
  const { def, ctx, s, body, vis, mirror } = P;
  const H = ctx.world.health, S = H?.poise?.settings?.pressClick ? H.poise.settings : PRESS_DEFAULTS;
  const pos = new THREE.Vector3(), tmp = new THREE.Vector3(), mid = new THREE.Vector3(), token = {};
  const caught = []; // { e, hold, age, tick }
  const HOLD = !!def.hold, human = !ctx.self || ctx.self.kind === 'player' || ctx.self.kind === 'rplayer';
  // raio e altura sem a Técnica/Power Up (growK devolve uma parte)
  const K1 = 1 + ((def.radius > 0 ? s.radius / def.radius : 1) - 1) * s.growK, R0 = def.radius * K1, H0 = def.height * K1;
  let R = R0, high = H0, wantR = R0, wantH = H0, sentR = 0, sentF = -1, letGo = false, freed = false, extra = 0, loose = false, posed = false, beat = 0, gap = 1, strain = 0, strainT = 0;
  let started = false, released = false, life = 0, fade = 0, main = null, set = null, glow = null, slamT = -1, waitT = 0, windT = 0;
  const height = () => high;
  const limit = () => (HOLD && human ? (s.holdMax > 0 ? s.holdMax : Infinity) : s.duration);
  const sizeF = () => Math.max(wantR / R0, wantH / H0); // quantas vezes maior que o normal (encarece: upkeepGrow)
  P.grow = sizeF;
  P.load = () => (mirror ? gap : caught.reduce((m, x) => Math.max(m, x.gap), 1)); // alvo mais forte que quem lançou: gasta mais (gapCost)
  // peso de cada tentativa dele: Resistência × força (strainOf) × quanto tempo já está preso (resistGrow)
  const pull = (x) => (1 + resOf(x.e) * s.resistPerRes) * x.force * (1 + x.age * s.resistGrow);
  const strainNow = () => (mirror ? strain : caught.reduce((m, x) => m + pull(x), 0));
  // cobre o maior alvo preso (ou o mirado)
  function cover() {
    wantR = R0; wantH = H0;
    if (s.coverK > 0) for (const e of caught.length ? caught.map((x) => x.e) : main ? [main] : []) {
      wantR = Math.max(wantR, (e.radius || 0.4) * s.coverK + 0.5, (e.height || 1.8) * 0.5 * s.coverK); // altura: braços e ombros passam do raio de colisão
      wantH = Math.max(wantH, (e.height || 1.8) * Math.max(1.1, s.coverK));
    }
    wantR = growSize(R0, wantR / R0, def.radius, s); wantH = growSize(H0, wantH / H0, def.height, s); // cresce até o teto "ao segurar"
    const f = caught.length && caught.every((x) => x.d.free) ? 1 : 0;
    if (Math.abs(wantR - sentR) > 0.1 || f !== sentF || beat >= 1) { beat = 0; sentR = wantR; sentF = f; loose = !!f; ctx.net({ z: [r2(wantR), r2(wantH), f, r2(P.load()), r2(strainNow())] }); }
  }
  // o campo protetor de alguém (field.js) segura a gravidade vinda de fora
  const walled = (e) => !!e.ward?.block && H.block(e, ctx.self, 0) != null;

  const ok = (e) => e !== ctx.self && e.alive && !e.safe && (!e.active || e.active()) && !P.skips(e);
  // inimigo mais perto da linha da mira (ou colado no ponto mirado)
  function pick() {
    const ray = ctx.aimRay(), aim = ctx.aim(), start = Math.max(0, tmp.subVectors(body.position, ray.origin).dot(ray.dir));
    let best = null, bd = 1e9;
    for (const e of H ? H.entities : []) {
      if (!ok(e) || e.fixed) continue;
      mid.set(e.pos.x, e.pos.y + (e.height || 1.8) * 0.5, e.pos.z);
      if (Math.hypot(mid.x - body.position.x, mid.z - body.position.z) > s.range) continue;
      tmp.subVectors(mid, ray.origin);
      const al = tmp.dot(ray.dir), off = al < start - 1 ? 1e9 : Math.sqrt(Math.max(0, tmp.lengthSq() - al * al));
      const near = Math.min(off, mid.distanceTo(aim) * 0.8) - (e.radius || 0.4) - (e.height || 1.8) * 0.25;
      if (near < s.grabWidth && near + al * 0.02 < bd) { bd = near + al * 0.02; best = e; }
    }
    return best;
  }
  const chest = (e) => tmp.set(e.pos.x, e.pos.y + (e.height || 1.8) * 0.55, e.pos.z);

  function begin(at, e = null) {
    started = true;
    P.handOff();
    main = e;
    pos.set(at.x, P.ground(at.x, at.z), at.z);
    if (!mirror) { ctx.net({ p: [r2(pos.x), r2(pos.y), r2(pos.z)], t: e?.netId ?? null }); if (e) take(e); }
    if (HOLD && human) { P.aimAt(mid.copy(pos).setY(pos.y + 1.4)); P.holdPose(def.lockMove); posed = true; }
    if (!mirror) cover();
    glow = P.light(mid.copy(pos).setY(pos.y + 1.6), def.lightPower, wantR * 6, 999, mid);
    if (vis) { set = L.takeSet('gravity', makeLook, L.colorsOf(def.shader)); ctx.scene.add(set.group); }
    ctx.blast({ x: pos.x, y: pos.y + 1, z: pos.z, radius: wantR * 3, strength: -4, speed: 40, duration: 0.6, width: 4 });
    P.fire('capture', pos);
  }
  function take(e) {
    if (caught.length >= Math.max(1, s.maxHeld) || caught.some((x) => x.e === e)) return;
    if (walled(e)) return;
    const d = duel(ctx.self, e, s), left = limit() - life;
    if (!pressOn(e, S, { hard: s.resistHard * d.hard, time: left < 1e6 ? Math.max(0.5, left) : 0, owner: token, loose: d.free, seal: def.seal && (!d.free || def.sealLoose) })) return;
    if (e.press.seal) ctx.seal?.(e); // o que ele estava lançando para
    const x = { e, d, gap: gapCost(ctx.self, e, s), force: strainOf(ctx.self, e, s), n: 0, hold: null, age: 0, tick: 0, from: new THREE.Vector3().copy(e.pos), slam: false };
    if (!d.free && s.lift > 0 && s.liftTime > 0 && (!e.boss || def.bosses) && !e.held && !e.fixed && !e.body?.heldBy) {
      x.hold = createHold({ follow: 7, point: (o) => o.set(x.from.x, x.from.y + (e.height || 1.8) * 0.5 + s.lift + Math.sin(x.age * 5) * 0.08, x.from.z),
        onTake: (l) => ctx.world.onHold?.(l, true), onRelease: (l, v) => ctx.world.onHold?.(l, false, v) });
      if (!x.hold.take(e)) x.hold = null;
    }
    caught.push(x);
    ctx.world.onPress?.(e, e.press);
    if (e !== main) ctx.net({ c: e.netId });
  }
  function drop(x, freed = false) {
    const i = caught.indexOf(x);
    if (i < 0) return;
    caught.splice(i, 1);
    if (x.hold?.life) x.hold.release(null);
    if (x.e.press?.owner === token) pressOff(x.e, S, freed);
    ctx.world.onPress?.(x.e, null);
    if (freed) { ctx.net({ f: x.e.netId }); free(x.e); }
    cover();
  }
  // se livrou: a coluna perde o alvo com um estalo de luz
  function free(e) { P.fire('release', chest(e)); P.burst('impact', chest(e), 0.6); if (vis) ctx.fx.ring?.(tmp.copy(e.pos).setY(e.pos.y + 0.1), R * 2, 0.45, new THREE.Color(def.light).multiplyScalar(1.6)); if (e === main) main = null; freed = true; }
  function slam(e) {
    slamT = 0;
    ctx.shake(s.shake, pos);
    P.burst('impact', tmp.set(e ? e.pos.x : pos.x, pos.y + 0.2, e ? e.pos.z : pos.z), 1);
    ctx.blast({ x: pos.x, y: pos.y + 0.5, z: pos.z, radius: R * 3.4, strength: Math.max(2, s.wind), speed: 34, duration: 0.6, width: 4 });
    P.fire('impact', pos);
  }
  function stop() {
    if (released) return;
    released = true;
    if (posed) { posed = false; P.endPose(); }
    for (const x of [...caught]) drop(x);
    if (!mirror) ctx.net({ r: 1 });
    P.fire(letGo ? 'release' : 'timeout', pos);
  }

  function press(dt) {
    for (const e of H ? H.entities : []) {
      if (caught.length >= Math.max(1, s.maxHeld)) break;
      if (!ok(e) || e.fixed || e.press || Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) > R + (e.radius || 0.4) || Math.abs(e.pos.y - pos.y) > height()) continue;
      if (!main) main = e;
      if (walled(e)) { wallT.set(e, (wallT.get(e) || 0) + dt); if (wallT.get(e) >= TICK) { wallT.set(e, 0); P.damage(e, def.power * P.dmgK() * TICK, { element: P.element }); } continue; }
      take(e);
    }
    cover();
    for (const x of [...caught]) {
      const e = x.e;
      x.age += dt;
      if (!e.alive || e.safe || e.press?.owner !== token) { drop(x); if (e === main) main = null; continue; }
      const out = pressTick(e, dt, S);
      // cada tentativa de se livrar custa essência a quem prende, mais ainda contra quem tem Resistência
      extra += (e.press.n - x.n) * s.resistCost * pull(x) * (e.boss ? S.pressBoss : 1); x.n = e.press.n;
      if (out) { drop(x, true); continue; }
      ctx.world.onPress?.(e, e.press);
      if (x.hold) {
        x.hold.update(dt);
        if (x.age < s.liftTime && x.hold.life) continue;
        if (x.hold.life) x.hold.release(e.body?.update ? null : new THREE.Vector3(0, -16, 0));
        x.hold = null;
      }
      if (!x.d.free) weigh(e, 0.25);
      if (!x.d.free && e.body?.velocity) e.body.velocity.y = Math.min(e.body.velocity.y, -4);
      if (!x.slam && x.age >= (s.lift > 0 ? s.liftTime + 0.12 : 0.15)) { x.slam = true; if (slamT < 0) slam(e); if (s.burst > 0 && P.damage(e, s.burst * P.dmgK() * x.d.dmg, { element: P.element })?.killed) { P.fire('kill', chest(e)); continue; } H.poise?.hit(e, s.burst, ctx.self, { heavy: true }); }
      if (!x.d.free) P.slow(e, x.d.slow, 0.35);
      if ((x.tick += dt) >= TICK) { x.tick -= TICK; if (P.damage(e, def.power * P.dmgK() * x.d.dmg * TICK, { element: P.element })?.killed) P.fire('kill', chest(e)); }
    }
  }

  const wallT = new Map();
  return {
    liveAim: () => !started,
    // soltou a tecla (só segurando): termina, com um mínimo para o toque rápido não sumir na hora
    ...(HOLD ? { release() { letGo = true; if (mirror && started) stop(); } } : {}),
    finish: stop,
    running: () => started && !released,
    ...(human ? { extraCost() { const x = extra; extra = 0; return x; } } : {}),
    point: () => pos,
    onNet(d) {
      if (!mirror) return;
      beat = 0;
      if (d.p) begin({ x: d.p[0], z: d.p[2] }, d.t != null ? ctx.world.lifeOf?.(d.t) || null : null);
      if (d.c != null) main ||= ctx.world.lifeOf?.(d.c) || null;
      if (d.f != null) { const e = ctx.world.lifeOf?.(d.f); if (e) free(e); }
      if (d.z) { [wantR, wantH] = d.z; loose = !!d.z[2]; gap = +d.z[3] || 1; strain = +d.z[4] || 0; }
      if (d.r) stop();
    },
    step(dt) {
      if (!started) {
        if (P.charging(dt)) return true;
        if (mirror && !body.warm) return (waitT += dt) < 2; // online: o servidor diz onde começa
        const e = pick();
        if (e) begin(e.pos, e);
        else {
          tmp.subVectors(ctx.aim(), body.position).setY(0);
          if (tmp.length() > s.range) tmp.setLength(s.range);
          begin(tmp.add(body.position));
        }
      }
      if (!released) {
        life += dt; beat += dt;
        if (posed) P.aimAt(mid.copy(pos).setY(pos.y + 1.4));
        fade = Math.min(1, fade + dt / 0.28);
        if (main?.alive) { const k = 1 - Math.exp(-dt * 10); pos.x += (main.pos.x - pos.x) * k; pos.z += (main.pos.z - pos.z) * k; pos.y = P.ground(pos.x, pos.z); }
        if (!mirror) press(dt); else { if (main && !loose) weigh(main, 0.2); if (slamT < 0 && life >= s.liftTime + 0.12 && main) slam(main); }
        if (!mirror && !H && slamT < 0 && life > s.liftTime) { slam(null); }
        if (!vis) { R = wantR; high = wantH; }
        // acabou o tempo, ou o alvo se livrou / caiu e não há mais ninguém
        // agarrado por quem acabou de ser esmagado: ele tem um instante para soltar (kheigar.js); se continuar agarrado, acaba
        // segurando: continua até soltar a tecla, acabar a essência, ou o alvo se livrar / fugir para longe
        const gone = HOLD && human ? freed && !caught.length : life > 2.2 && !caught.length;
        const far = Math.hypot(pos.x - body.position.x, pos.z - body.position.z) > s.range * 1.4 + wantR;
        if (!mirror && (life >= limit() || (letGo && life >= 0.45) || (ctx.self && !ctx.self.alive) || (body.heldBy && life > 0.4) || gone || far)) stop();
        else if (mirror && (life > limit() + 1.5 || (beat > 3 && !body.warm))) stop();
      } else fade = Math.max(0, fade - dt / OUT);
      if (slamT >= 0) slamT += dt;
      // inimigo forte lutando contra a gravidade: trancos que quem segura sente (a essência vai junto)
      if (vis && !released && slamT > 0.5 && main && (strainT += dt) > 0.8) {
        strainT = 0;
        const f = Math.min(1, (strainNow() - 2) / 16);
        if (f > 0) { ctx.shake(0.15 + 0.5 * f, pos); ctx.fx.ring?.(tmp.copy(pos).setY(pos.y + 0.12), R * (1.6 + 1.2 * f), 0.4, new THREE.Color(def.light).multiplyScalar(0.8 + 0.9 * f)); }
      }
      mid.copy(pos).setY(pos.y + 1.4);
      if (glow) glow.peak = def.lightPower * fade * (0.85 + 0.15 * Math.sin(life * 17));
      if (vis && set) {
        R += (wantR - R) * (1 - Math.exp(-dt * 7)); high += (wantH - high) * (1 - Math.exp(-dt * 7));
        const down = slamT >= 0, up = THREE.MathUtils.smoothstep(Math.min(life, 0.5) / 0.5, 0, 1);
        L.tickSet(set, dt, fade);
        set.floor.lay(pos.x, pos.z, R * 2.3 * (0.6 + 0.4 * up), P.ground);
        set.floor.material.uniforms.uShock.value = down ? Math.min(1, slamT / 0.45) : 0;
        for (const m of [set.beams, set.wall, set.core, set.waist, set.rocks]) m.position.copy(pos);
        const fl = down ? -1.7 : 1; // subindo enquanto ergue, descendo enquanto esmaga
        set.beams.material.uniforms.uR.value = R * 0.95; set.beams.material.uniforms.uH.value = height() * up; set.beams.material.uniforms.uFlow.value = fl;
        set.core.material.uniforms.uR.value = 1; set.core.material.uniforms.uH.value = height() * 0.8 * up; set.core.material.uniforms.uFlow.value = fl; set.core.material.uniforms.uFade.value = fade * 0.22;
        set.wall.scale.set(R * 0.95, height() * 0.9 * up + 0.01, R * 0.95); set.wall.material.uniforms.uFlow.value = fl;
        set.rocks.material.uniforms.uR.value = R; set.rocks.material.uniforms.uH.value = height() * 0.5;
        const wy = main ? Math.max(0.5, main.pos.y - pos.y + (main.height || 1.8) * 0.55) : 1.1;
        set.waist.position.y += wy; set.waist.scale.setScalar(Math.max(R, 0.1) * (down ? 1 + 0.12 * Math.sin(life * 9) : 1)); set.waist.rotation.y = life * 0.5;
      }
      if (!released) {
        P.mark(mid, 1);
        P.stream('trail', dt, pos, null);
        if ((windT -= dt) <= 0 && s.wind > 0) { windT = 0.5; ctx.blast({ x: pos.x, y: pos.y + 1, z: pos.z, radius: R * 2.4, strength: -s.wind * 0.4, speed: 30, duration: 0.5, width: 3 }); }
      }
      return !(released && fade <= 0);
    },
    end() {
      for (const x of [...caught]) drop(x);
      if (posed) { posed = false; P.endPose(); }
      if (glow) glow.t = glow.dur;
      if (set) { L.giveSet(set, ctx.scene); set = null; }
    },
  };
}
