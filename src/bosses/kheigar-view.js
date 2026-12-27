import * as THREE from 'three';
import { RAMPS } from '../powers/particles.js';
import { floorAt } from '../collision.js';
import { KH_EVENTS } from './kheigar.js';
import { tigerFur } from '../forms/tiger.js';
import { createRig, RIG_TUNE } from './kh/rig.js';
import { createKhFx } from './kh/fx.js';

// ---------------------------------------------------------------------------
// Visual do Kheigar (só navegador): tigre negro com listras de lava acesas, olhos em brasa,
// brasas saindo das mãos e dos pés, luz quente no peito, e os efeitos dos eventos
// (entrada, despertar, fúria, postura quebrada, salto, derrota).
//
//   const view = createKheigarView({ powers, shake, hud, dust })
//   view.dress({ character, life })  veste um corpo (solo: kheigar.js chama; multiplayer: mp-game)
//   view.undress(corpo) · view.update(dt) · view.event(ev, corpo)
//   view.restore()   no começo do quadro, antes de qualquer boneco se mexer
//   view.late(dt)    no fim do quadro, depois de finishAllRigs(): monta as animações dele (kh/rig.js) e os rastros
//   view.hit(alvo)   golpe dele acertou: chamas no alvo
// ---------------------------------------------------------------------------
// tigre → Kheigar: peça do corpo (material.userData.part, tiger.js) → material novo
const PALETTE = {
  pants: { color: 0x4a0f0a, roughness: 0.9 },                              // calça: vinho
  sash: { color: 0xc8902c, metalness: 0.45, roughness: 0.45 },             // faixa: dourada
  horn: { color: 0x0b0807, metalness: 0.3, roughness: 0.22 },              // chifres: obsidiana
  eye: { color: 0xffc23a, emissive: 0xffa020, emissiveIntensity: 4 },      // olhos: brasa
  nose: { color: 0x1c1210, roughness: 0.6 },
  claw: { color: 0x0b0807, roughness: 0.3 },
};
let MATS = null;
function matFor(old) {
  if (!MATS) MATS = new Map();
  const part = old.userData.part;
  let m = MATS.get(old.uuid);
  if (m) return m;
  if (part === 'fur') { m = tigerFur({ fur: 0x231a17, cream: 0x4a3932, ink: 0xff5a10, glow: 0xff4a06, roughness: 0.7 }); } // pelo carvão com listras de lava
  else if (PALETTE[part]) { m = new THREE.MeshStandardMaterial({ vertexColors: old.vertexColors, ...PALETTE[part] }); m.userData.part = part; }
  else m = old;
  MATS.set(old.uuid, m);
  return m;
}
// pinta o tigre com as cores do Kheigar (devolve false se o corpo ainda não foi montado)
// piso embaixo dele (terreno, laje ou telhado): os efeitos do chão nascem ali
const terrainHeight = (x, z, ch) => floorAt(ch.colliders, x, z, ch.position.y);

export function recolorKheigar(ch) {
  let found = false;
  ch.model.root.traverse((o) => {
    if (!o.isMesh || o.userData.form !== 'tiger') return;
    found = true;
    if (!o.userData.khOld) o.userData.khOld = o.material;
    o.material = matFor(o.userData.khOld);
  });
  return found;
}
const rnd = (a, b) => a + Math.random() * (b - a);
const V = () => new THREE.Vector3();

export function createKheigarView({ powers, shake = null, hud = null, settings = null, scene = null, me = null }) {
  const fx = powers.fx;
  const F = createKhFx({ fx, scene, shake, settings });
  const tune = settings ? Object.assign(settings, { rig: { ...RIG_TUNE, ...settings.rig } }).rig : RIG_TUNE;
  const bodies = new Map(); // corpo → { life, light, t, enraged() }
  const tmp = V(), tmp2 = V();
  let recolorPending = [];

  const recolor = recolorKheigar;

  // fighter: quem ele encara (solo: o lutador; online: o corpo desenhado)
  function dress({ character: ch, life, enraged = null, fighter = null }) {
    if (bodies.has(ch)) return;
    const b = { life, t: 0, light: null, enraged: enraged || (() => !!life.enraged), breathT: 0 };
    bodies.set(ch, b); if (ch.palmWindup == null) Object.defineProperty(ch, 'palmWindup', { get: () => settings?.palmWindup ?? 0.6, configurable: true }); ch.auraGlow = 0.4; // o brilho do Power Up não pode apagar as listras
    b.rig = createRig(ch, { enraged: b.enraged, alive: () => life.alive, hp: () => life.hp / (life.maxHp || 1), settings: tune,
      target: () => fighter?.target?.pos || (me && Math.hypot(me.position.x - ch.position.x, me.position.z - ch.position.z) < 40 ? me.position : null) });
    b.rig.events.step = (x, y, z, k, kind) => F.step(x, y, z, k, kind);
    if (!recolor(ch)) recolorPending.push(ch); // a forma ainda não montou o modelo
  }
  function undress(k) {
    const ch = k.character || k;
    const b = bodies.get(ch);
    F.drop(ch); if (F.nova_?.ch === ch) F.novaEnd(true);
    if (b?.light && b.light.follow === b.chest) b.light.follow = null;
    bodies.delete(ch);
  }

  const q = () => fx.settings.quality ?? 1;
  function emitEmbers(p, n, spread = 0.25, up = 3, big = 1) {
    for (let i = 0; i < n; i++) {
      fx.embers.emit({ pos: tmp2.set(p.x + rnd(-spread, spread), p.y + rnd(-spread, spread), p.z + rnd(-spread, spread)).clone(),
        vel: new THREE.Vector3(rnd(-1, 1), rnd(1, up), rnd(-1, 1)), life: rnd(0.4, 1.1), size: [0.12 * big, 0.03], ramp: RAMPS.ember, drag: 0.9, buoyancy: 2 });
    }
  }
  function emitFlame(p, n, size = 0.5, up = 2.5) {
    for (let i = 0; i < n; i++) {
      fx.fire.emit({ pos: p.clone().add(tmp2.set(rnd(-0.12, 0.12), rnd(-0.1, 0.1), rnd(-0.12, 0.12))), vel: new THREE.Vector3(rnd(-0.4, 0.4), rnd(1, up), rnd(-0.4, 0.4)),
        life: rnd(0.25, 0.55), size: [size, size * 0.3], ramp: F.FIRE, drag: 1.2, buoyancy: 2.5, turbulence: 0.8 });
    }
  }

  function update(dt) {
    if (recolorPending.length) recolorPending = recolorPending.filter((ch) => !recolor(ch));
    for (const [ch, b] of bodies) {
      b.t += dt;
      if (!b.life.alive) {
        // corpo caído: brasas se apagando
        if (Math.random() < dt * 6 * q()) emitEmbers(tmp.copy(ch.position).setY(ch.position.y + 0.6), 1, 1.2, 2);
        continue;
      }
      const rage = b.enraged();
      const s = ch.model.root.scale.x || 1;
      const k = q() * (rage ? 2 : 1);
      // mãos em chamas
      for (const side of ['L', 'R']) {
        ch.handPos(side, tmp);
        const hotHand = ch.action || ch.netClip ? 3 : 1; // armando um golpe as mãos acendem (dá para ler de noite)
        if (Math.random() < dt * 22 * k * hotHand) emitFlame(tmp, 1, (hotHand > 1 ? 0.2 : 0.15) * s, 2);
        if (Math.random() < dt * 14 * k) emitEmbers(tmp, 1, 0.15 * s, 3);
      }
      // brasas subindo do corpo (e da cabeça na fúria)
      if (Math.random() < dt * 18 * k) emitEmbers(tmp.copy(ch.position).setY(ch.position.y + rnd(0.3, 1.6) * s), 1, 0.45 * s, 4);
      if (rage && Math.random() < dt * 30 * q()) emitFlame(tmp.copy(ch.position).setY(ch.position.y + 1.75 * s), 1, 0.5 * s, 3.5);
      // pés deixam marcas de fogo correndo
      const sp = Math.hypot(ch.velocity.x, ch.velocity.z);
      if (ch.grounded && sp > 5 && Math.random() < dt * 8 * q()) {
        emitFlame(tmp.set(ch.position.x, terrainHeight(ch.position.x, ch.position.z, ch) + 0.1, ch.position.z), 2, 0.4 * s, 1.5);
      }
      // luz quente no peito (segue o corpo)
      b.chest = b.chest || V();
      b.chest.copy(ch.position).setY(ch.position.y + 1.2 * s);
      const I = (rage ? 240 : 140) * (ch.action || ch.netClip ? 1.7 : 1) * (0.85 + 0.15 * Math.sin(b.t * 9));
      // luz curta renovada a cada quadro (se outro efeito pegou a luz, pede outra)
      if (!b.light || b.light.follow !== b.chest || !b.light.busy) b.light = fx.light(b.chest, 0xff6a20, I, 16, 0.5, b.chest);
      if (b.light) { b.light.t = 0; b.light.peak = I; }
    }
  }

  function restore() { for (const b of bodies.values()) b.rig.restore(); }
  const before = V(), after = V();
  function late(dt) {
    for (const [ch, b] of bodies) {
      if (!ch.object.visible || ch.object.parent == null || recolorPending.includes(ch)) continue;
      const held = [...(ch.model.root.parent ? heldOf(ch) : [])];
      if (held.length) { ch.object.updateMatrixWorld(true); ch.handPos('R', before); }
      b.rig.update(dt);
      const act = ch.action || ch.netClip;
      if (!act && b.breathT > 0) b.breathT -= dt;
      ch.object.updateMatrixWorld(true);
      if (tune.enabled) F.trails(ch, b.rig, dt, !!act && /^kh|jab|flyKick|launcher|counter/.test(act.clip || '') && b.life.alive);
      if (b.breathT > 0 && act) { b.breathT -= dt; F.breath(ch, b.rig, dt); }
      // quem ele segura acompanha a mão desenhada
      if (held.length) { ch.handPos('R', after).sub(before); for (const o of held) o.position.add(after); }
    }
    F.update(dt);
  }
  // corpos presos na mão dele (só o desenho é deslocado; a posição de verdade é a do jogo)
  function heldOf(ch) { const g = ch.model.weaponHolder && heldBodies?.(ch); return g || []; }
  let heldBodies = null;

  // ---------- eventos ----------
  function title(e) {
    const t = KH_EVENTS[e];
    if (t && hud) hud.title(t[0], t[1], t[2]);
  }
  function event(ev, ch) {
    const p = ch?.position;
    title(ev.e);
    if (ev.e === 'tele') { F.zone({ x: ev.x, z: ev.z, r: ev.r, d: ev.d, w: ev.w, fy: ev.y, y0: p?.y ?? 0 }); return; }
    if (!p) return;
    const b0 = bodies.get(ch);
    const g = terrainHeight(p.x, p.z, ch);
    const c = V().set(p.x, p.y + 1.5, p.z);
    if (ev.e === 'spawn') {
      // pilar de fogo + anel no chão + chão em chamas
      shake?.(2.5, c);
      fx.flash(c, 3, new THREE.Color(0.8, 0.2, 0.03), 0.3); F.gust(p.x, g, p.z, 9, 70);
      fx.light(c, 0xff6a20, 500, 45, 1.6);
      fx.ring(V().set(p.x, g + 0.2, p.z), 12, 0.7, new THREE.Color(0.9, 0.26, 0.04));
      powers.ctx.groundFires?.(V().set(p.x, g, p.z), 7, 14, { duration: 5 });
      for (let i = 0; i < 150 * q(); i++) {
        const a = rnd(0, Math.PI * 2), r = rnd(0, 1.6);
        fx.fire.emit({ pos: V().set(p.x + Math.cos(a) * r, g + rnd(0, 1), p.z + Math.sin(a) * r), vel: V().set(Math.cos(a) * rnd(0, 2), rnd(10, 26), Math.sin(a) * rnd(0, 2)),
          life: rnd(0.6, 1.4), size: [rnd(0.9, 1.7), 0.4], ramp: F.FIRE, drag: 0.6, buoyancy: 3, turbulence: 1.2 });
      }
      emitEmbers(c, 120 * q(), 1.5, 14, 1.5);
    } else if (ev.e === 'awake' || ev.e === 'enrage') {
      shake?.(ev.e === 'enrage' ? 2.2 : 1.4, c);
      fx.flash(c, ev.e === 'enrage' ? 4 : 3, new THREE.Color(0.8, 0.2, 0.03), 0.3); F.gust(p.x, g, p.z, ev.e === 'enrage' ? 12 : 8, 60);
      fx.ring(V().set(p.x, g + 0.2, p.z), ev.e === 'enrage' ? 20 : 12, 0.7, new THREE.Color(1, 0.26, 0.04));
      fx.shell?.(c, ev.e === 'enrage' ? 9 : 6, 0.9, new THREE.Color(1, 0.26, 0.04), { reach: 0.6 });
      emitEmbers(c, 160 * q(), 1, 16, 1.4);
      if (ev.e === 'enrage') powers.ctx.groundFires?.(V().set(p.x, g, p.z), 9, 18, { duration: 6 });
    } else if (ev.e === 'break') {
      // postura quebrada: faíscas e um estalo (janela para bater)
      fx.flash(c, 1.5, new THREE.Color(3, 2.5, 1.5), 0.18);
      fx.ring(V().set(p.x, p.y + 1.4, p.z), 3.5, 0.35, new THREE.Color(3, 2.4, 1.4));
      emitEmbers(c, 60 * q(), 0.8, 8);
    } else if (ev.e === 'upper') {
      // preparando o soco ascendente: o punho acende (aviso para esquivar)
      ch.handPos('R', c);
      fx.flash(c, 0.7, new THREE.Color(4, 1.5, 0.3), 0.3);
      emitFlame(c, 30 * q(), 0.9, 5);
      emitEmbers(c, 50 * q(), 0.4, 9, 1.3);
      fx.ring(V().set(p.x, g + 0.2, p.z), 3.5, 0.45, new THREE.Color(3, 1, 0.2));
    } else if (ev.e === 'roar') {
      // onda do rugido: poeira e ar tremendo
      shake?.(1.3, c);
      for (let i = 0; i < 3; i++) setTimeout(() => { if (b0?.life.alive) { F.gust(ch.position.x, terrainHeight(ch.position.x, ch.position.z, ch), ch.position.z, 5 + i * 3, 34); if (!i) fx.ring(V().set(ch.position.x, g + 0.3, ch.position.z), 14, 0.6, new THREE.Color(0.35, 0.14, 0.05)); } }, 520 + i * 170);
      emitEmbers(c, 60 * q(), 1.2, 9, 1.3);
    } else if (ev.e === 'rend') {
      ch.handPos('R', c); emitFlame(c, 24 * q(), 0.9, 6); emitEmbers(c, 50 * q(), 0.5, 10, 1.4); shake?.(0.9, c);
    } else if (ev.e === 'inhale') {
      if (b0) b0.breathT = 0; emitEmbers(c, 30 * q(), 1.4, 4);
    } else if (ev.e === 'breath') {
      if (b0) b0.breathT = ev.d || 1.3; shake?.(0.7, c);
    } else if (ev.e === 'hush') { if (b0) b0.breathT = 0;
    } else if (ev.e === 'nova') { F.nova(ch, ev.d, ev.r); emitEmbers(c, 80 * q(), 1.2, 10, 1.4);
    } else if (ev.e === 'novaBreak') { F.novaEnd(true); shake?.(1.6, c); fx.ring(V().set(p.x, p.y + 1.4, p.z), 6, 0.5, new THREE.Color(3, 2.4, 1.4));
    } else if (ev.e === 'leap') {
      emitEmbers(V().set(p.x, g + 0.3, p.z), 80 * q(), 1.2, 10);
      fx.ring(V().set(p.x, g + 0.2, p.z), 5, 0.4, new THREE.Color(2.4, 0.9, 0.2));
    } else if (ev.e === 'hurl') { // arremessou com tudo: o ar estala e o chão levanta poeira
      ch.handPos('R', c); shake?.(1.4, c); emitFlame(c, 34 * q(), 1.1, 9); emitEmbers(c, 60 * q(), 0.6, 14, 1.3);
      F.gust(p.x, g, p.z, 5, 34); fx.ring(V().set(p.x, g + 0.2, p.z), 6, 0.35, new THREE.Color(1.6, 0.6, 0.14));
    } else if (ev.e === 'die') {
      shake?.(3, c);
      powers.ctx.explode?.(c, { radius: 4.5, element: 'fire', power: 0.8 });
      fx.light(c, 0xff7a2a, 1500, 50, 2.5);
      emitEmbers(c, 300 * q(), 2, 18, 1.6);
    }
  }

  // golpe dele: chamas onde acertou
  function hit(targetLife) {
    const p = targetLife?.pos;
    if (!p) return;
    const c = V().set(p.x, p.y + (targetLife.height || 1.8) * 0.55, p.z);
    emitFlame(c, 10 * q(), 0.7, 3);
    emitEmbers(c, 20 * q(), 0.4, 6);
  }

  // ao soltar com 'kh' de um Salto Meteoro: o impacto ganha um anel de fogo
  function landFire(ch) {
    const p = ch.position, g = terrainHeight(p.x, p.z, ch);
    fx.ring(V().set(p.x, g + 0.2, p.z), 9, 0.6, new THREE.Color(3, 1, 0.2));
    powers.ctx.groundFires?.(V().set(p.x, g, p.z), 5, 10, { duration: 4 });
  }

  // compila os efeitos e o corpo com ossos antes de jogar (senão trava na primeira vez que ele aparece)
  function warmup(ch, compile) {
    const undo = F.warm(); if (ch) { recolor(ch); ch.object.updateMatrixWorld(true); const r = createRig(ch); r.update(0.016); }
    compile?.(); undo();
  }
  return { dress, undress, update, restore, late, warmup, event, hit, landFire, bodies, tune, fx: F, set heldBodies(fn) { heldBodies = fn; } };
}
