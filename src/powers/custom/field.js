import * as THREE from 'three';
import { addBarrier, removeBarrier } from '../barrier.js';
import { applySlow } from '../../combat/slow.js';
import { techOf } from '../../combat/duel.js';
import * as L from '../cosmic/look.js';

// ---------------------------------------------------------------------------
// kind 'field': Campo Astral. Cúpula em volta de quem lançou (follow: anda com ele; senão fica no lugar).
//   golpes de FORA: projéteis param na cúpula (barrier.js) e qualquer outro golpe também é defendido (health.block);
//     passa só leak. Cada um custa essência: (blockCost + dano × blockPerDmg), menos com Técnica (techSave)
//   golpe mais forte que blockMax + Técnica × blockPerTech, ou essência acabando: o campo QUEBRA (passa breakLeak do golpe)
//   quem lançou, dentro dela, leva guard (0..1) a menos do que ainda o acerta e fica pesado (selfSlow, sem correr nem dash)
//   inimigos dentro ficam lentos (slowK), fracos (weakK: dano que causam) e, se power > 0, levam dano por segundo
//   tecla de novo: fecha o campo antes da hora
// Rede: { h: [x,y,z] } defendeu · { r: 1 } acabou · { r: 2 } quebrou
// ---------------------------------------------------------------------------
const OUT = 0.55, TICK = 0.5;

function makeLook(g) {
  const o = { dome: L.dome(), floor: L.groundRings({ n: 4, r0: 0.62, r1: 0.9, width: 0.012, core: 0.5, spin: 0.5 }) };
  g.add(o.floor, o.dome.back, o.dome.front, o.dome.rim);
  return o;
}

export function fieldKind(P) {
  const { def, ctx, s, body, vis, mirror } = P;
  const H = ctx.world.health, c = new THREE.Vector3(), mid = new THREE.Vector3(), tmp = new THREE.Vector3(), cam = new THREE.Vector3();
  let started = false, released = false, life = 0, fade = 0, set = null, glow = null, bar = null, tickT = 0, hitT = 9, fxT = 0;
  const own = ctx.self && ctx.self === ctx.world.playerLife, human = ctx.self?.kind === 'player';
  let blockNet = 0, broke = -1;
  const grow = () => { const k = Math.min(1, life / 0.45); return 1 + 1.7 * (k - 1) ** 3 + 0.7 * (k - 1) ** 2; }; // abre com um pequeno exagero

  function place(first = false) {
    if (first || def.domeFollow !== false) c.set(body.position.x, first ? P.ground(body.position.x, body.position.z) : c.y, body.position.z);
    const gy = Math.max(P.ground(c.x, c.z), body.position.y - s.radius * 0.6);
    c.y += (gy - c.y) * (first ? 1 : 0.2);
  }
  function begin() {
    started = true;
    P.handOff(); place(true);
    glow = P.light(mid.copy(c).setY(c.y + 2), def.lightPower, s.radius * 3.5, 999, mid);
    if (vis) { set = L.takeSet('field', makeLook, L.colorsOf(def.shader)); ctx.scene.add(set.group); }
    bar = addBarrier(ctx.world.colliders, { owner: ctx.self, body, center: c, r: s.radius, dome: true, uses: () => (released ? 0 : 1),
      cover: s.leak, onBlock(p, amount) { if (mirror) flash(p); else defend(amount, p); } });
    P.burst('impact', mid, 1);
    ctx.shake(s.shake, c);
    ctx.blast({ x: c.x, y: c.y + 1, z: c.z, radius: s.radius * 2.4, strength: s.wind, speed: 34, duration: 0.8, width: 5 });
  }
  // clarão no ponto da cúpula onde bateu
  function flash(p) {
    hitT = 0;
    tmp.set(p.x - c.x, Math.max(0.1, p.y - c.y), p.z - c.z).normalize();
    if (set) set.dome.front.material.uniforms.uHit.value.set(tmp.x, tmp.y, tmp.z, 0);
    tmp.multiplyScalar(s.radius).add(c);
    P.fire('wall', tmp); P.fire('block', tmp);
    if (vis && fxT <= 0) { fxT = 0.08; ctx.fx.sparkBurst?.(tmp.clone(), 14, 6, 0.4); }
  }
  // golpe de fora: paga a essência; devolve a fração do dano que passa
  function defend(amount, p) {
    if (released) return 1;
    if (!(amount > 0)) return s.leak; // só vento / empurrão: não custa nada
    flash(p);
    if (!mirror && blockNet <= 0) { blockNet = 0.12; ctx.net({ h: [p.x, p.y ?? c.y + 1, p.z].map((v) => +v.toFixed(2)) }); }
    const strong = amount > s.blockMax + techOf(ctx.self) * s.blockPerTech;
    // golpes picados (feixe, lança-chamas) pagam o preço fixo aos poucos
    const paid = !human || !ctx.drain || ctx.drain((s.blockCost * Math.min(1, amount / 10) + amount * s.blockPerDmg) * P.eff());
    if (!strong && paid) return s.leak;
    stop(2);
    if (bar) { bar.cover = s.breakLeak; bar.brokeT = 0.05; } // este mesmo golpe ainda perde força
    return s.breakLeak;
  }
  function stop(how = 1) {
    if (released) return;
    released = true;
    if (ctx.self?.ward?.by === P) ctx.self.ward = null;
    if (!mirror) ctx.net({ r: how });
    if (how === 2) shatter(); else P.fire('timeout', c);
  }
  // quebrou: estilhaços de luz em toda a cúpula, estalo e tremor
  function shatter() {
    broke = 0;
    P.fire('break', c);
    ctx.shake(Math.max(1, s.shake * 1.6), c);
    ctx.blast({ x: c.x, y: c.y + 1, z: c.z, radius: s.radius * 3, strength: Math.max(5, s.wind * 1.5), speed: 40, duration: 0.7, width: 5 });
    P.burst('impact', mid, 1.6);
    if (!vis) return;
    for (let i = 0; i < 14; i++) { const a = i * 2.4, y = 0.15 + 0.8 * ((i * 0.618) % 1), q = Math.sqrt(1 - y * y); ctx.fx.sparkBurst?.(new THREE.Vector3(c.x + Math.cos(a) * q * s.radius, c.y + y * s.radius, c.z + Math.sin(a) * q * s.radius), 12, 9, 0.6); }
    ctx.fx.ring?.(tmp.copy(c).setY(c.y + 0.1), s.radius * 2.2, 0.5, new THREE.Color(def.light).multiplyScalar(2));
  }
  const stop1 = () => stop(1);
  const inside = (p, pad = 0) => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) < s.radius + pad;
  const outside = (p, e) => !inside(tmp.set(p.x, p.y + (e ? (e.height || 1.8) * 0.4 : 0), p.z), e?.radius || 0);
  function protect(dt) {
    const me = ctx.self;
    if (me && s.selfSlow < 1) { P.slow(me, s.selfSlow, 0.35); body.anchorT = 0.3; }
    if (me) { if (inside(tmp.set(me.pos.x, me.pos.y + 0.9, me.pos.z), 0.3)) me.ward = { k: s.guard, until: H ? H.clock + 0.3 : 0, by: P, outside, block: defend }; else if (me.ward?.by === P) me.ward = null; }
    const tick = (tickT += dt) >= TICK;
    if (tick) tickT -= TICK;
    if (!H) return;
    for (const e of H.entities) {
      if (e === me || !e.alive || e.safe || (e.active && !e.active()) || P.skips(e)) continue;
      if (!inside(tmp.set(e.pos.x, e.pos.y + (e.height || 1.8) * 0.4, e.pos.z), e.radius || 0.4)) continue;
      P.slow(e, s.slowK, 0.35);
      if (s.weakK < 1) H.weaken(e, s.weakK, 0.35);
      if (tick && s.power > 0 && P.damage(e, def.power * P.dmgK() * TICK, { element: P.element, dk: 1 })?.killed) P.fire('kill', tmp);
    }
  }
  return {
    liveAim: () => false,
    point: () => c,
    recast() { if (started && !mirror && life > 0.6) stop(); }, // tecla de novo: fecha o campo
    finish: stop1,
    onNet(d) { if (!mirror) return; if (d.h) flash({ x: d.h[0], y: d.h[1], z: d.h[2] }); if (d.r) stop(d.r); },
    step(dt) {
      if (!started) { if (P.charging(dt)) return true; begin(); }
      life += dt; hitT += dt; fxT -= dt; blockNet -= dt;
      if (bar?.brokeT > 0) bar.brokeT -= dt;
      if (broke >= 0) broke += dt;
      place();
      if (!released) {
        fade = Math.min(1, fade + dt / 0.3);
        if (!mirror) protect(dt);
        else if (own && s.selfSlow < 1) { applySlow(ctx.self, s.selfSlow, 0.2); body.anchorT = 0.2; } // o servidor decide; aqui só não deixa correr na frente dele
        if (!mirror && (life >= s.duration || (ctx.self && !ctx.self.alive) || ctx.self?.safe)) stop();
        else if (mirror && life > s.duration + 1) stop();
      } else fade = Math.max(0, fade - dt / (broke >= 0 ? 0.28 : OUT));
      mid.copy(c).setY(c.y + 2);
      if (glow) glow.peak = def.lightPower * fade;
      if (vis && set) {
        const R = s.radius * grow() * (released ? 1 + (broke >= 0 ? 0.35 : 0.12) * (1 - fade) : 1);
        L.tickSet(set, dt, fade);
        set.floor.lay(c.x, c.z, R * 1.16, P.ground);
        for (const m of [set.dome.back, set.dome.front]) { m.position.copy(c); m.scale.setScalar(R); }
        const cv = ctx.viewCamera || ctx.camera, d = Math.max(0.01, cam.copy(cv.position).distanceTo(c)), ins = THREE.MathUtils.clamp((R * 1.12 - d) / (R * 0.2), 0, 1); // câmera dentro: quase transparente
        set.dome.back.material.uniforms.uInside.value = ins;
        const h = set.dome.front.material.uniforms.uHit.value; h.w = Math.min(9, h.w + dt * 1.6);
        // linha da silhueta vista desta distância
        const rim = set.dome.rim, k = d > R * 1.03 ? 1 / Math.sqrt(1 - (R / d) ** 2) : 4;
        rim.visible = k < 3.9; rim.position.copy(c); rim.scale.setScalar(R);
        rim.material.uniforms.uEdge.value = k; rim.material.uniforms.uS.value = k * 2.3; rim.material.uniforms.uOut.value = k * 2.3;
        rim.material.uniforms.uFade.value = fade * (1 - ins);
      }
      if (!released) { P.mark(mid, 1); P.stream('trail', dt * fade, c, null); }
      return !(released && fade <= 0);
    },
    end() {
      if (ctx.self?.ward?.by === P) ctx.self.ward = null;
      if (bar) removeBarrier(ctx.world.colliders, bar);
      if (glow) glow.t = glow.dur;
      if (set) { L.giveSet(set, ctx.scene); set = null; }
    },
  };
}
