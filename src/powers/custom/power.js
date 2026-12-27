import { capK, sizeCap, dmgCap, growVal, growSize, growDmg, canGrow, HOLD_CAP_KEYS } from '../scale.js';
import * as THREE from 'three';
import { terrainHeight, terrainHeightFast } from '../../terrain.js';
import { pushOut, topOf, solidAt } from '../../collision.js';
import { shotColliders, shieldPush } from '../../world/shield.js';
import { powerMesh, GEO } from './shader.js';
import { explosionCfg } from '../explosion.js';
import { createHold } from '../../combat/hold.js';
import { BASE_ELEMENTS } from './defaults.js';
import { createLayers } from './layers.js';
import { createEvents } from './events.js';
import { castGame, gameSettings, baseOf } from './game.js';
import { orbKind } from './orb.js';
import { gravityKind } from './gravity.js';
import { orbitKind } from './orbit.js';
import { fieldKind } from './field.js';
import { seeded } from '../fire/kit.js';
import { applySlow } from '../../combat/slow.js';
import { techOf, techEff } from '../../combat/duel.js';

// ---------------------------------------------------------------------------
// Um poder criado no editor vira um poder normal do jogo (powers.register):
//   makeCustomPower(def) → { id, name, icon, element, slot, settings, cast(ctx, s) }
// O mesmo código roda no servidor (acerto, dano, empurrão) e no navegador (desenha).
// def = dados do poder (defaults.js); s = atributos já multiplicados pelo Power Up/Técnica.
//
// Tipos:  projectile  sai da mão, voa até o ponto mirado e explode ao bater
//         nova        onda que cresce em volta de quem lançou
//         strike      coluna que cai do céu no ponto mirado
//         beam        feixe da mão até onde bate, acertando de tempos em tempos
//         gravity (gravity.js), orbit (orbit.js), field (field.js): os do elemento Cósmico
//         cone, grab, vortex (abaixo) · orb (orb.js) · game = poder original do jogo (game.js)
// Por cima do tipo: camadas (layers.js), eventos (events.js), gasto contínuo (upkeep), animação (anim).
// Emissores de partículas: charge (na mão, carregando), trail (rastro / corpo do poder),
//   impact (explosão), aura (em volta de quem lança enquanto o poder dura).
// ctx.preview (editor): partículas não batem no chão do mundo; ctx.groundAt(x,z) dá o chão.
// ---------------------------------------------------------------------------
const rnd = (a, b) => a + Math.random() * (b - a);
const STATUS_ELEMENT = { fire: 'fire', shock: 'shock', none: 'wind' };
const STYLE_SYS = { soft: 'fire', spark: 'sparks', smoke: 'smoke' };
const _u = new THREE.Vector3();

// rampa de cor de cada emissor: a mesma lista é reaproveitada (o sistema de partículas guarda no máx. 255)
const ramps = new Map();
function rampOf(key, em) {
  let r = ramps.get(key);
  if (!r) { r = [new THREE.Color(), new THREE.Color(), new THREE.Color()]; ramps.set(key, r); }
  r[0].set(em.color0).multiplyScalar(em.glow);
  r[1].set(em.color1).multiplyScalar(em.glow);
  r[2].set(em.color2).multiplyScalar(em.glow);
  return r;
}
function randomUnit(out) {
  const z = rnd(-1, 1), a = rnd(0, Math.PI * 2), r = Math.sqrt(1 - z * z);
  return out.set(Math.cos(a) * r, z, Math.sin(a) * r);
}

// poses (mesmo jeito dos poderes do jogo: m = pivôs do boneco, t = tempo, w = peso)
const POSES = {
  throw: (C) => (m, t, w) => {
    const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
    const k = THREE.MathUtils.smoothstep(t, C - 0.05, C + 0.08);
    L(m.armR.rotation, 'x', -2.5 + k * 1.0); L(m.armR.rotation, 'z', 0.35 - k * 0.3);
    L(m.armL.rotation, 'x', -0.6 - k * 0.3);
    L(m.torso.rotation, 'y', -0.35 + k * 0.6); L(m.torso.rotation, 'x', -0.08 + k * 0.25);
  },
  push: (C) => (m, t, w) => {
    const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
    const k = THREE.MathUtils.smoothstep(t, C * 0.5, C + 0.06);
    L(m.armR.rotation, 'x', -0.9 - k * 0.7); L(m.armL.rotation, 'x', -0.9 - k * 0.7);
    L(m.armR.rotation, 'z', 0.3 - k * 0.25); L(m.armL.rotation, 'z', -0.3 + k * 0.25);
    L(m.torso.rotation, 'x', -0.1 + k * 0.25);
  },
  raise: (C) => (m, t, w) => {
    const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
    const k = THREE.MathUtils.smoothstep(t, 0, C);
    L(m.armR.rotation, 'x', -2.9 * k); L(m.armL.rotation, 'x', -2.9 * k);
    L(m.armR.rotation, 'z', 0.4 * k); L(m.armL.rotation, 'z', -0.4 * k);
    L(m.torso.rotation, 'x', -0.15 * k);
  },
  // braços abertos para baixo, tremendo enquanto carrega, e se abrem de vez ao soltar (Onda de Choque)
  open: (C) => (m, t, w) => {
    const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
    const rise = THREE.MathUtils.smoothstep(t, 0, C * 0.6), burst = THREE.MathUtils.smoothstep(t, C, C + 0.08);
    const tr = Math.sin(t * 60) * 0.04 * rise * (1 - burst);
    L(m.armL.rotation, 'x', -0.25 * rise); L(m.armR.rotation, 'x', -0.25 * rise);
    L(m.armL.rotation, 'z', -0.75 * rise * (1 - burst) - 2.0 * burst + tr); L(m.armR.rotation, 'z', 0.75 * rise * (1 - burst) + 2.0 * burst - tr);
    L(m.torso.rotation, 'x', -0.22 * rise * (1 - burst) - 0.1 * burst);
  },
  // aponta a mão direita para a mira (Relâmpago)
  point: (C) => (m, t, w) => {
    const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
    const k = THREE.MathUtils.smoothstep(t, 0, Math.min(0.25, C));
    L(m.armR.rotation, 'x', -1.55 * k); L(m.armR.rotation, 'z', 0.1 * k); L(m.torso.rotation, 'y', -0.25 * k);
  },
  // se encolhe juntando calor e abre tudo ao explodir (Aura de Fogo)
  crouch: (C) => (m, t, w) => {
    const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
    const k = THREE.MathUtils.smoothstep(t, 0, C * 0.8), b = THREE.MathUtils.smoothstep(t, C, C + 0.1);
    L(m.torso.rotation, 'x', 0.45 * k * (1 - b) - 0.2 * b);
    L(m.armL.rotation, 'x', -1.2 * k * (1 - b) - 0.3 * b); L(m.armR.rotation, 'x', -1.2 * k * (1 - b) - 0.3 * b);
    L(m.armL.rotation, 'z', 0.5 * k * (1 - b) - 1.6 * b); L(m.armR.rotation, 'z', -0.5 * k * (1 - b) + 1.6 * b);
    L(m.legL.rotation, 'x', -0.4 * k * (1 - b)); L(m.legR.rotation, 'x', -0.4 * k * (1 - b));
  },
  // abre os braços para os lados carregando e bate as palmas à frente ao soltar (Palmas Flamejantes)
  clap: (C) => (m, t, w) => {
    const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
    const open = THREE.MathUtils.smoothstep(t, 0, C * 0.7), k = THREE.MathUtils.smoothstep(t, C - 0.05, C + 0.04);
    const tr = Math.sin(t * 55) * 0.03 * open * (1 - k);
    L(m.armR.rotation, 'x', -1.35 * open - 0.15 * k); L(m.armL.rotation, 'x', -1.35 * open - 0.15 * k);
    L(m.armR.rotation, 'z', 1.25 * open * (1 - k) - 0.3 * k + tr); L(m.armL.rotation, 'z', -1.25 * open * (1 - k) + 0.3 * k - tr);
    L(m.torso.rotation, 'x', -0.12 * open * (1 - k) + 0.22 * k);
  },
  none: () => () => {},
};
// tipos que já duram enquanto a tecla está apertada (não usam "segurar para carregar")
const HOLD_KINDS = ['beam', 'vortex', 'orb', 'grab', 'spray', 'gravity', 'orbit', 'field', 'game'];

// orig = poder do jogo que este substitui (def.replaces): fica no lugar dele (tecla, família, nível)
// sem poder do jogo no id (ex.: as técnicas de fogo, que só existem no editor): o id diz família e nível
//   'fogo-punho-2' → família 'fogo-punho', nível 2 (a tecla mostra o nível mais alto liberado pela árvore)
const tierOf = (id) => { const m = /^(.+)-([1-9])$/.exec(id || ''); return m ? { family: m[1], tier: +m[2] } : {}; };
export function makeCustomPower(def, orig = null) {
  const settings = {};
  for (const [k, v] of Object.entries(def)) if (typeof v === 'number' || typeof v === 'boolean') settings[k] = v;
  delete settings.slot; delete settings.enabled;
  if (def.kind === 'game') { for (const k of Object.keys(settings)) delete settings[k]; Object.assign(settings, gameSettings(def), { upkeep: def.upkeep, maxSizeK: def.maxSizeK, maxDmgK: def.maxDmgK, maxSizePuK: def.maxSizePuK, maxDmgPuK: def.maxDmgPuK }); }
  if (!canGrow(def)) for (const k of HOLD_CAP_KEYS) delete settings[k]; // teto "ao segurar" só em quem carrega ou cresce
  return {
    id: def.replaces || def.id, name: def.name, icon: def.icon, element: orig?.element || def.element, slot: orig?.slot ?? def.slot, custom: true, def, settings,
    ...(orig ? { family: orig.family, tier: orig.tier, hidden: orig.hidden, replaced: orig } : tierOf(def.replaces)),
    cast(ctx, s) { return castCustom(this.def, ctx, s); },
  };
}

function castCustom(def, ctx, s0) {
  const GAME = def.kind === 'game';
  const { fx } = ctx;
  // poder do jogo: s0 = configurações originais; o resto (camadas, partículas) usa os padrões do poder
  // segurar para carregar: s muda enquanto carrega (cópia, para não mexer nas configurações do poder)
  const CH = !!def.chargeHold && !HOLD_KINDS.includes(def.kind);
  const s = GAME ? { ...def, ...s0, castTime: 0 } : CH ? { ...s0 } : s0;
  const body = ctx.player;
  const vis = !ctx.world.headless;
  const ground = ctx.groundAt || terrainHeight;
  const gs = GAME ? gameSettings(def) : null, sk = gs && ['radius', 'diameter', 'range', 'size', 'wind'].find((k) => gs[k] > 0);
  const K = GAME ? (sk ? s0[sk] / gs[sk] : 1) : def.radius > 0 ? s.radius / def.radius : 1; // Power Up: partículas maiores
  const element = STATUS_ELEMENT[def.status] || 'wind';
  const quality = () => (fx.settings?.quality ?? 1);
  const CAST = Math.max(0.02, s.castTime);
  const aimPt = ctx.aim().clone();
  const look = aimPt.clone().sub(body.position).setY(0);
  if (look.lengthSq() < 1e-4) look.set(Math.sin(body.facing || 0), 0, Math.cos(body.facing || 0));
  look.normalize();
  // ---------- segurar para carregar ----------
  // Enquanto a tecla fica apertada (até chargeMax s) o dano cresce até chargePower x e o tamanho até chargeSize x;
  // soltar (ou chegar ao máximo) lança. Rede: servidor → navegadores { ch: carga 0..1 }
  let holding = CH, chargeK = 0, shift = 0, act0 = null;
  const base0 = CH ? { ...s } : null;
  const REF = gs || def; // valores normais, sem Power Up: os tetos contam a partir deles
  const CH_DMG = ['power', 'damage', 'force', 'zonePower', 'burst'], CH_SIZE = ['radius', 'size', 'width', 'area'];
  function chargeTo(k) {
    chargeK = k;
    const mp = 1 + (base0.chargePower - 1) * k, ms = 1 + (base0.chargeSize - 1) * k;
    for (const x of CH_DMG) if (typeof base0[x] === 'number') s[x] = growDmg(base0[x], mp, REF[x], s);
    for (const x of CH_SIZE) if (typeof base0[x] === 'number') s[x] = growSize(base0[x], ms, REF[x], s);
    if (def.kind === 'cone') s.range = growSize(base0.range, ms, REF.range, s);
  }
  function letGo(k = chargeK) {
    if (!holding) return;
    holding = false;
    chargeTo(Math.min(1, Math.max(0, k)));
    shift = Math.max(0, t - CAST);
    if (!ctx.world.mirror) ctx.net?.({ ch: +chargeK.toFixed(3) });
    if (act0 && body.action === act0) act0.dur = act0.t + Math.max(0, CAST - t) + Math.max(0.05, s.recover);
    EV?.fire('release', hand);
  }
  const ready = () => t >= CAST && !holding;
  const LEV = s.levitate, HOLD = LEV > 0 ? s.hover : 0;
  const pose0 = (POSES[def.pose] || POSES.none)(CAST);
  if (!GAME) body.playAction?.({ dur: CAST + Math.max(0.05, s.recover, HOLD + 0.1) + (CH ? s.chargeMax : 0), face: Math.atan2(look.x, look.z),
    pose: CH ? (m, tt, w) => pose0(m, holding ? Math.min(tt, Math.max(0, CAST - 0.06)) : tt - shift, w) : pose0,
    lockMove: def.lockMove || LEV > 0,
    ...(LEV > 0 ? { levitate: (tt) => (tt < CAST + HOLD ? LEV * THREE.MathUtils.smoothstep(tt, 0, CAST * 0.7) : 0) } : {}) });
  if (!GAME) act0 = body.action;

  // onde o poder nasce (mão, entre as mãos, acima da cabeça)
  const hand = new THREE.Vector3();
  function castPoint(out = hand) {
    if (def.pose === 'throw') { body.handPos('R', out); out.y += 0.15; }
    else if (def.pose === 'push' || def.pose === 'clap') { body.handPos('R', out); out.add(body.handPos('L', _u)).multiplyScalar(0.5); out.addScaledVector(look, 0.35); }
    else if (def.pose === 'raise') out.copy(body.position).add({ x: 0, y: 2.5, z: 0 });
    else if (def.pose === 'point') { body.handPos('R', out); out.addScaledVector(look, 0.2); }
    else if (def.pose === 'open' || def.pose === 'crouch') out.copy(body.position).add({ x: 0, y: 1.1, z: 0 });
    else out.copy(body.position).addScaledVector(look, 0.8).add({ x: 0, y: 1.3, z: 0 });
    return out;
  }
  castPoint();

  // ---------- partículas ----------
  const ems = def.emitters.map((em, i) => ({ em, i, acc: 0 })).filter((x) => x.em.on);
  const byWhen = (w) => (vis ? ems.filter((x) => x.em.when === w) : []);
  const charges = byWhen('charge'), trails = byWhen('trail'), impacts = byWhen('impact'), auras = byWhen('aura');
  const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _r = new THREE.Vector3();
  // n partículas de um emissor; at(out) escolhe o ponto; motion = direção do poder (rastro/para trás)
  let api = null;
  const _c = new THREE.Vector3();
  function emit(x, n, at, motion = look, center = null) {
    const em = x.em, sys = fx[STYLE_SYS[em.style]];
    if (!sys?.emit || n <= 0) return;
    const ramp = rampOf(def.id + ':' + x.i, em);
    const K1 = em.grow && api ? api.size() : K; // acompanha o tamanho do poder
    for (let i = 0; i < n; i++) {
      at(_p);
      if (em.shape !== 'ball') _c.copy(_p); // formas e giro: em volta deste ponto
      switch (em.shape) {
        case 'shell': randomUnit(_r).multiplyScalar(em.offset * K1); break;
        case 'ring': { const a = rnd(0, Math.PI * 2); _r.set(Math.cos(a), rnd(-0.05, 0.05), Math.sin(a)).multiplyScalar(em.offset * K1); break; }
        case 'column': _r.set(rnd(-0.15, 0.15), Math.random(), rnd(-0.15, 0.15)).multiplyScalar(em.offset * K1); break;
        default: randomUnit(_r).multiplyScalar(em.offset * K1 * Math.cbrt(Math.random()));
      }
      _p.add(_r);
      switch (em.dir) {
        case 'up': _v.set(0, 1, 0); break;
        case 'down': _v.set(0, -1, 0); break;
        case 'random': randomUnit(_v); break;
        case 'back': _v.copy(motion).negate(); break;
        case 'forward': _v.copy(motion); break;
        case 'in': _v.copy(_p).sub(center || _c.copy(_p).sub(_r)).negate().normalize(); break;
        case 'orbit': _v.copy(_p).sub(center || _c.copy(_p).sub(_r)); _v.set(-_v.z - _v.x * 0.3, -_v.y * 0.3, _v.x - _v.z * 0.3); if (_v.lengthSq() < 1e-6) randomUnit(_v); _v.normalize(); break;
        default: if (center) _v.copy(_p).sub(center); else _v.copy(_r); if (_v.lengthSq() < 1e-6) randomUnit(_v); _v.normalize();
      }
      _v.addScaledVector(randomUnit(_r), em.spread).normalize().multiplyScalar(em.speed * K1 * rnd(0.6, 1.2));
      sys.emit({ pos: _p.clone(), vel: _v.clone(), life: em.life * (1 + rnd(-em.lifeVar, em.lifeVar)), size: [em.size0 * K1, em.size1 * K1], ramp,
        alpha: em.alpha, drag: em.drag, buoyancy: em.buoyancy, turbulence: em.turbulence, ground: em.ground && !ctx.preview });
    }
  }
  const stream = (list, dt, at, motion, center) => {
    for (const x of list) { x.acc += dt * x.em.rate * quality(); const n = Math.floor(x.acc); x.acc -= n; emit(x, n, at, motion, center); }
  };
  const burst = (list, at, center, k = 1) => { for (const x of list) emit(x, Math.round(x.em.count * k * quality()), (o) => o.copy(at), look, center); };

  // ---------- objetos com o shader ----------
  const meshes = []; // { mesh, life, t, grow, from, to } que somem sozinhos
  function addMesh(geo) {
    if (!vis) return null;
    const m = powerMesh(geo, def.shader);
    ctx.scene.add(m);
    return m;
  }
  // base: tamanho em cada eixo (multiplicado de from até to enquanto some)
  function fading(geo, pos, from, to, life, base = null) {
    const m = addMesh(geo);
    if (!m) return null;
    m.position.copy(pos);
    return fadeOut(m, life, from, to, base);
  }
  function fadeOut(m, life, from = 1, to = 1, base = null) {
    const f = { mesh: m, t: 0, life, from, to, base: base || new THREE.Vector3(1, 1, 1) };
    m.scale.copy(f.base).multiplyScalar(from);
    meshes.push(f);
    return f;
  }
  function tickMeshes(dt) {
    for (let i = meshes.length - 1; i >= 0; i--) {
      const f = meshes[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.mesh.scale.copy(f.base).multiplyScalar(f.from + (f.to - f.from) * (1 - (1 - k) * (1 - k)));
      f.mesh.userData.fade = 1 - k;
      if (k >= 1) { ctx.scene.remove(f.mesh); meshes.splice(i, 1); }
    }
  }
  const lights = [];
  function light(pos, intensity, dist, dur, follow = null) {
    if (!vis || !(def.lightPower > 0)) return null;
    const l = fx.light?.(pos, new THREE.Color(def.light).getHex(), intensity, dist, dur, follow);
    if (l && follow) lights.push(l);
    return l;
  }

  // ponto encostando em algum ser vivo (menos quem lançou): vale no servidor e no navegador
  function touchesBody(p, pad, skip = null, only = null) {
    const list = only || ctx.world.health?.entities;
    if (!list) {
      for (const q of ctx.world.targets?.() || []) if (Math.abs(p.x - q.x) < 0.6 + pad && Math.abs(p.z - q.z) < 0.6 + pad && p.y > q.y - 0.2 && p.y < q.y + 2.2) return true;
      return false;
    }
    for (const e of list) {
      // a distância primeiro: é a conta mais barata e descarta quase todos
      const r = (e.radius || 0.4) + pad, dx = p.x - e.pos.x, dz = p.z - e.pos.z;
      if (dx * dx + dz * dz >= r * r || p.y <= e.pos.y - 0.2 || p.y >= e.pos.y + (e.height || 1.8) + 0.2) continue;
      if (e === ctx.self || !e.alive || e.safe || (e.active && !e.active())) continue;
      if (e.kind === 'player' && ctx.self === undefined) continue;
      if (skip && skip.has(e)) continue;
      return e;
    }
    return false;
  }

  // ---------- explosão padrão, onda de choque, chão e raios (iguais aos poderes do jogo) ----------
  const exElement = def.explosion === 'auto' ? (BASE_ELEMENTS.includes(def.element) ? def.element : 'neutral') : def.explosion;
  const shockCol = () => new THREE.Color(def.shockColor).multiplyScalar(s.shockGlow);
  // dur = tempo da onda crescendo (nova); sem dur = estouro rápido
  function bigImpact(at, R, dur = 0) {
    if (def.explosion !== 'none') ctx.explode?.(at, { radius: R * s.exScale, element: exElement, power: s.exPower, cfg: explosionCfg(s) });
    const gr = ctx.groundReach ? ctx.groundReach(at, R) : 0;
    if (s.scorch > 0 && gr > 1) ctx.scorch?.(at.x, at.z, gr * s.scorch);
    if (s.fires > 0 && gr > 1) ctx.groundFires?.(at, gr, s.fires, { duration: s.fireTime });
    if (s.chain > 0) chainBolts(at, 1);
    if (!vis) return;
    if (def.shock) {
      const life = dur > 0 ? dur + 0.3 : s.shockTime;
      fx.shell?.(at, R * s.shockSize, life, shockCol(), { reach: dur > 0 ? dur / life : 0, power: 1.8 });
      if (def.shockRing && gr > 0) fx.ring?.(_p.set(at.x, ground(at.x, at.z) + 0.05, at.z), gr * 1.1, Math.max(0.3, life * 0.8), shockCol());
    }
    if (s.screenFlash > 0) fx.screenFlash?.(s.screenFlash, 0.15);
    for (let i = 0; i < s.shockBolts; i++) {
      _v.set(rnd(-1, 1), rnd(-0.5, 0.8), rnd(-1, 1)).normalize();
      fx.bolt?.(at, at.clone().addScaledVector(_v, R * s.shockSize * rnd(0.4, 0.9)), { width: 0.1, glow: 6, dur: rnd(0.2, 0.4), branches: 3, jag: 0.14, seg: 0.6 });
    }
    if (s.groundArcs > 0 && gr > 0) fx.groundArcs?.(_p.set(at.x, ground(at.x, at.z), at.z), gr * 1.4, s.groundArcs, { width: 0.06, dur: [0.12, 0.35] });
  }
  // raios saltando para os seres vivos perto do ponto (Lança de Raio)
  function chainBolts(at, k) {
    const list = ctx.world.health?.entities, found = [];
    if (list) {
      for (const e of list) {
        if (e === ctx.self || !e.alive || e.safe || (e.active && !e.active())) continue;
        const d = Math.hypot(e.pos.x - at.x, e.pos.z - at.z);
        if (d < s.chainRange && d > 0.5) found.push({ d, p: new THREE.Vector3(e.pos.x, e.pos.y + (e.height || 1.8) * 0.55, e.pos.z) });
      }
    } else for (const q of ctx.world.targets?.() || []) { const d = Math.hypot(q.x - at.x, q.z - at.z); if (d < s.chainRange && d > 0.5) found.push({ d, p: new THREE.Vector3(q.x, q.y + 0.9, q.z) }); }
    found.sort((a, b) => a.d - b.d);
    for (const f of found.slice(0, s.chain)) {
      if (vis) fx.bolt?.(at, f.p, { width: 0.07, glow: 6, dur: 0.3, branches: 2, jag: 0.16, seg: 0.4 });
      hit({ center: f.p, radius: 1.2, power: s.power * 0.4 * k, force: s.force * 0.3, damage: 0, status: 'shock', burn: true, burnTime: s.burnTime, sphere: true, element: 'lightning' });
    }
  }
  // arcos elétricos na mão enquanto carrega
  let arcAcc = 0;
  function chargeExtra(dt) {
    if (!vis || !(s.chargeArcs > 0)) return;
    arcAcc += dt * s.chargeArcs * (fx.settings?.electric ?? 1) * Math.min(1, 0.3 + t / CAST);
    while (arcAcc >= 1) { arcAcc -= 1; fx.arc?.(hand, rnd(0.6, 1.5 + s.size * 3), { width: 0.04 }); }
  }

  // primeiro ponto (corpo ou chão) na linha da mira de agora, até "max" metros do corpo
  const _ah = new THREE.Vector3(), nearRay = [];
  // só quem está perto da linha entra na busca passo a passo (antes: todos os seres do mundo a cada meio metro)
  function rayBodies(r, d0, max) {
    nearRay.length = 0;
    const list = ctx.world.health?.entities; if (!list) return null;
    for (const e of list) {
      const x = e.pos.x - r.origin.x, z = e.pos.z - r.origin.z, hh = r.dir.x * r.dir.x + r.dir.z * r.dir.z;
      const k = hh > 1e-6 ? Math.max(d0, Math.min(d0 + max, (x * r.dir.x + z * r.dir.z) / hh)) : d0, dx = x - r.dir.x * k, dz = z - r.dir.z * k, q = (e.radius || 0.4) + 0.4;
      if (dx * dx + dz * dz < q * q) nearRay.push(e);
    }
    return nearRay;
  }
  function aimHit(max, out) {
    const r = ctx.aimRay(), d0 = Math.max(0, _ah.subVectors(body.position, r.origin).dot(r.dir)) + 1, bodies = rayBodies(r, d0, max);
    for (let d = d0; ; d += 0.5) {
      _ah.copy(r.origin).addScaledVector(r.dir, d);
      if (d >= d0 + max || (_ah.y < terrainHeightFast(_ah.x, _ah.z) + 3 && _ah.y < ground(_ah.x, _ah.z)) || (d > d0 + 0.5 && (!bodies || bodies.length) && touchesBody(_ah, 0.3, null, bodies))) return out.copy(_ah);
    }
  }

  // ---------- acerto ----------
  let hitT = 0;
  // golpe em área avisando os eventos "Acertou alguém" e "Matou alguém"
  function hit(o) {
    if (!EV) return ctx.hit(o);
    return ctx.hit({ ...o, onHit: (p) => { o.onHit?.(p); if (hitT <= 0) { hitT = 0.1; EV.fire('hit', new THREE.Vector3(p.x, p.y + 1, p.z)); } }, onKill: (p) => EV.fire('kill', new THREE.Vector3(p.x, p.y + 1, p.z)) });
  }
  // boost: explosão maior (ex.: mergulho do salto) · zone: false = sem área em chamas (a chuva faz uma só)
  function impact(at, k = 1, { boost = 1, zone = true } = {}) {
    const R = growVal(s.radius, boost, REF.radius, sizeCap(s)); // mergulho maior: dentro do teto
    if (k >= 1) EV?.fire('impact', at);
    hit({ center: at, radius: R, power: growVal(s.power, k * boost, REF.power, dmgCap(s)), force: s.force * Math.max(0.3, k) * Math.sqrt(boost), damage: growVal(s.damage, k * boost, REF.damage, dmgCap(s)), status: def.status === 'none' ? null : def.status,
      burn: def.status !== 'none', burnTime: s.burnTime, sphere: true, element, up: 4 + s.launch });
    if (k >= 1 && zone && s.zoneTime > 0) addZone(at, R * s.zoneSize);
    if (s.wind > 0 && k >= 1 && def.explosion === 'none') ctx.blast({ x: at.x, y: at.y, z: at.z, radius: R * 2, strength: s.wind, speed: 40, duration: 1, width: 8 });
    if (k >= 1) { ctx.shake(s.shake * (R / 7), at); bigImpact(at, R); }
    else if (s.chain > 0) chainBolts(at, k);
    if (!vis) return;
    if (k >= 1) LY.spawn('impact', at, def.layers.some((l) => l.when === 'impact' && l.grow) ? R : 1);
    if (def.impact === 'sphere' || def.impact === 'both') fading(GEO.sphere, at, R * 0.15, R, 0.45);
    if (def.impact === 'ring' || def.impact === 'both') fading(GEO.ring, _p.set(at.x, ground(at.x, at.z) + 0.08, at.z), R * 0.2, R * 1.3, 0.6);
    light(at, def.lightPower * 3, R * 4, 0.5);
    burst(impacts, at, at, k);
  }

  // ---------- área em chamas (zoneTime): o chão continua queimando e machucando quem pisa ----------
  const zones = [], _z = new THREE.Vector3();
  function addZone(at, R) {
    const c = new THREE.Vector3(at.x, ground(at.x, at.z), at.z);
    zones.push({ c, R, left: s.zoneTime, tick: 0.25 });
    ctx.groundFires?.(c, R, Math.round(Math.min(36, 4 + R * 2)), { duration: s.zoneTime });
    ctx.scorch?.(c.x, c.z, R);
    if (vis) light(_z.copy(c).add({ x: 0, y: 1.5, z: 0 }), def.lightPower * 1.5, R * 3, s.zoneTime);
  }
  function tickZones(dt) {
    for (let i = zones.length - 1; i >= 0; i--) {
      const z = zones[i];
      z.left -= dt; z.tick -= dt;
      if (z.tick <= 0) {
        z.tick = 0.5;
        hit({ center: _z.copy(z.c).add({ x: 0, y: 1, z: 0 }), radius: z.R, power: s.zonePower * 0.5, force: 0, damage: 0, up: 0, vTol: 2.5, status: def.status === 'none' ? 'fire' : def.status,
          burn: true, burnTime: Math.min(3, s.burnTime), element: element === 'wind' ? 'fire' : element });
      }
      if (vis && impacts.length && Math.random() < dt * 3) burst(impacts, _z.set(z.c.x + rnd(-z.R, z.R) * 0.7, z.c.y + 0.3, z.c.z + rnd(-z.R, z.R) * 0.7), null, 0.08);
      if (z.left <= 0) zones.splice(i, 1);
    }
  }

  let t = 0, done = false, cleanupDone = false;
  const core = def.core && !GAME ? addMesh(GEO.sphere) : null;
  const handLight = GAME ? null : light(hand, def.lightPower, 10, 99, hand);
  const auraAt = (o) => o.copy(body.position).add({ x: 0, y: 1, z: 0 });

  function cleanup() {
    if (cleanupDone) return;
    cleanupDone = true;
    if (core) ctx.scene.remove(core);
    for (const l of lights) l.t = l.dur; // libera as luzes do pool
  }

  // ---------- tipos ----------
  const kinds = {
    projectile() {
      const shots = [];
      const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
      // trajetória que muda no ar: o servidor manda a posição e o impacto { s: i, p, v } · { x: i, p }
      const guided = s.steer > 0 || s.homing > 0, sync = guided || s.bounces > 0 || s.pierce > 0;
      let netT = 0;
      function collides(p, sh) {
        if (p.y < ground(p.x, p.z) + s.size * 0.4) { p.y = ground(p.x, p.z) + 0.3; return 'ground'; }
        if (sh.traveled < 1.5) return false;
        for (const c of shotColliders(ctx.world.colliders || [], p.x, p.z, 1.5)) {
          if (c === body.selfCollider || !solidAt(c, p.y)) continue;
          tmp.copy(p);
          if (pushOut(tmp, s.size * 0.6, c)) { sh.wallN = tmp2.subVectors(tmp, p).setY(0).clone(); return 'wall'; }
        }
        const e = touchesBody(p, 0.4, sh.skip);
        if (e?.pos) sh.victim = e;
        return e ? 'body' : false;
      }
      const N = Math.max(1, s.count | 0);
      let fired = 0, fireT = 0;
      function launch() {
        // rajada: com intervalo, um de cada vez
        while (fired < N && fireT <= 0) { shoot(fired++); fireT += s.shotDelay; if (!(s.shotDelay > 0)) fireT = 0; }
        if (core && fired >= N) core.visible = false;
      }
      // alvo mais perto à frente (perseguir)
      function seek(sh) {
        let best = null, bd = s.homingRange;
        const list = ctx.world.health ? ctx.world.health.entities.filter((e) => e !== ctx.self && e.alive && !e.safe && (!e.active || e.active()) && !skips(e) && !sh.skip.has(e)).map((e) => _v.set(e.pos.x, e.pos.y + (e.height || 1.8) * 0.5, e.pos.z).clone())
          : (ctx.world.targets?.() || []).map((q) => new THREE.Vector3(q.x, q.y + 0.9, q.z));
        for (const q of list) { const d = q.distanceTo(sh.pos); if (d < bd && tmp2.subVectors(q, sh.pos).dot(sh.vel) > -0.2 * d * sh.vel.length()) { bd = d; best = q; } }
        return best;
      }
      function turnTo(sh, to, deg, dt) {
        const sp = sh.vel.length();
        tmp2.subVectors(to, sh.pos).normalize();
        const a = _v.copy(sh.vel).divideScalar(sp || 1).angleTo(tmp2);
        if (a < 1e-3) return;
        _v.lerp(tmp2, Math.min(1, THREE.MathUtils.degToRad(deg) * dt / a)).normalize();
        sh.vel.copy(_v).multiplyScalar(sp);
      }
      function bounce(sh, kind, at) {
        const n = kind === 'ground' ? new THREE.Vector3(ground(at.x - 0.5, at.z) - ground(at.x + 0.5, at.z), 1, ground(at.x, at.z - 0.5) - ground(at.x, at.z + 0.5)).normalize()
          : sh.wallN && sh.wallN.lengthSq() > 1e-8 ? sh.wallN.normalize() : sh.vel.clone().setY(0).negate().normalize();
        sh.vel.reflect(n).multiplyScalar(s.bounceK);
        if (kind === 'ground') sh.vel.y = Math.max(sh.vel.y, 1.5);
        sh.pos.copy(at).addScaledVector(n, 0.25); sh.bounces++;
      }
      function shoot(i) {
        {
          const n = N;
          const pos = hand.clone();
          const dir = aimPt.clone().sub(pos);
          const dist = dir.length();
          dir.normalize();
          if (n > 1 && s.spread > 0) {
            // leque: espalha para os lados (e um pouco para cima) em volta da mira
            const a = THREE.MathUtils.degToRad(s.spread) * (s.shotDelay > 0 ? Math.sin(i * 12.9898 + 4) : (i / (n - 1) - 0.5) * 2); // igual no servidor e em todos os navegadores
            dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), a).normalize();
          }
          const vel = dir.multiplyScalar(s.speed);
          vel.y += 0.5 * s.gravity * (dist / s.speed); // compensa a queda para acertar o ponto mirado
          const m = def.core ? addMesh(GEO.sphere) : null;
          if (m) { m.position.copy(pos); m.scale.setScalar(s.size); }
          shots.push({ i, pos, vel, prev: pos.clone(), mesh: m, t: 0, traveled: 0, dead: false,
            light: light(pos, def.lightPower, 14, 99, pos), skip: new Map(), bounces: 0, pierced: 0, layers: LY.attach('active'), floor: LY.attach('ground'), victim: null });
        }
      }
      let flying = false;
      const boom = (sh, at) => {
        sh.dead = true;
        if (sh.mesh) ctx.scene.remove(sh.mesh);
        if (sh.light) sh.light.t = sh.light.dur;
        sh.layers.end(); sh.floor.end();
        if (ctx.impact) ctx.impact(sh.vel.clone(), () => impact(at)); else impact(at); // explosão e destroços seguem o projétil
        if (sync && !mirror) ctx.net({ x: sh.i, p: at.toArray().map((x) => +x.toFixed(2)) });
      };
      const step = (dt) => {
        if (flying && fired < N) { fireT -= dt; castPoint(); launch(); }
        if (!flying) {
          castPoint();
          const k = Math.min(1, t / CAST);
          if (core) { core.position.copy(hand); core.scale.setScalar(s.size * (0.3 + 0.7 * k)); }
          stream(charges, dt, (o) => o.copy(hand), look, hand); chargeExtra(dt);
          if (ready()) { flying = true; launch(); }
          return true;
        }
        let alive = fired < N;
        netT -= dt;
        const send = sync && !mirror && netT <= 0;
        if (send) netT = 0.15;
        for (const sh of shots) {
          if (sh.dead) continue;
          sh.t += dt;
          sh.prev.copy(sh.pos);
          sh.vel.y -= s.gravity * dt;
          if (s.accel) sh.vel.setLength(THREE.MathUtils.clamp(sh.vel.length() + s.accel * dt, 1, 300));
          if (s.steer > 0) { const r = ctx.aimRay(), a = Math.max(0, tmp.subVectors(sh.pos, r.origin).dot(r.dir)); turnTo(sh, tmp.copy(r.origin).addScaledVector(r.dir, a + 12), s.steer, dt); }
          if (s.homing > 0) { const q = seek(sh); if (q) turnTo(sh, q, s.homing, dt); }
          for (const [e, left] of sh.skip) if (left - dt <= 0) sh.skip.delete(e); else sh.skip.set(e, left - dt);
          const step = sh.vel.length() * dt;
          const steps = Math.max(1, Math.ceil(step / 0.8));
          let hitAt = null, what = false;
          for (let i = 1; i <= steps && !hitAt; i++) {
            tmp.copy(sh.prev).addScaledVector(sh.vel, (dt * i) / steps);
            if ((what = collides(tmp, sh))) hitAt = tmp.clone();
          }
          if (!hitAt && sh.t > s.maxTime) { hitAt = sh.pos.clone(); what = 'timeout'; }
          if (hitAt) {
            if (what !== 'body') EV?.fire(what, hitAt);
            if (what === 'body' && sh.pierced < s.pierce) {
              // atravessa: acerta só quem está ali e segue voando
              sh.pierced++;
              if (sh.victim) sh.skip.set(sh.victim, 1); else sh.skip.set({}, 1);
              hit({ center: hitAt, radius: Math.max(0.8, s.size), power: s.power, force: s.force, damage: 0, status: def.status === 'none' ? null : def.status, burn: def.status !== 'none', burnTime: s.burnTime, sphere: true, element });
              burst(impacts, hitAt, hitAt, 0.4);
            } else if ((what === 'ground' || what === 'wall') && sh.bounces < s.bounces) { bounce(sh, what, hitAt); alive = true; burst(impacts, hitAt, hitAt, 0.3); continue; }
            else if (sync && mirror && sh.t < s.maxTime + 1) { alive = true; sh.pos.copy(hitAt); continue; } // espera o servidor dizer onde bateu
            else { boom(sh, hitAt); continue; }
          }
          alive = true;
          sh.pos.addScaledVector(sh.vel, dt);
          sh.traveled += step;
          if (sh.mesh) { sh.mesh.position.copy(sh.pos); sh.mesh.scale.setScalar(s.size * (1 + Math.sin(t * 40) * 0.06)); }
          if (send) ctx.net({ s: sh.i, p: sh.pos.toArray().map((x) => +x.toFixed(2)), v: sh.vel.toArray().map((x) => +x.toFixed(2)) });
          const st = { pos: sh.pos, size: s.size, dir: sh.vel };
          point.copy(sh.pos);
          sh.layers.update(dt, st); sh.floor.update(dt, { ...st, pos: tmp.set(sh.pos.x, ground(sh.pos.x, sh.pos.z) + 0.08, sh.pos.z), dir: null });
          const mv = _u.copy(sh.vel).normalize();
          stream(trails, dt, (o) => o.copy(sh.prev).lerp(sh.pos, Math.random()), mv.clone(), sh.pos);
        }
        return alive;
      };
      if (!sync) return step;
      return { step, liveAim: () => s.steer > 0 && !done, onNet(d) {
        if (!mirror) return;
        const sh = shots.find((x) => x.i === (d.s ?? d.x));
        if (!sh || sh.dead || !Array.isArray(d.p)) return;
        if (d.x != null) boom(sh, new THREE.Vector3(...d.p));
        else { sh.pos.lerp(tmp.set(...d.p), 0.5); if (d.v) sh.vel.set(...d.v); }
      } };
    },

    nova() {
      const center = new THREE.Vector3();
      let started = false, front = 0, waveT = 0;
      return (dt) => {
        if (!started) {
          castPoint();
          if (core) { core.position.copy(hand); core.scale.setScalar(s.size * Math.min(1, t / CAST)); }
          stream(charges, dt, (o) => o.copy(hand), look, hand); chargeExtra(dt);
          if (!ready()) return true;
          started = true;
          center.copy(body.position).add({ x: 0, y: 1, z: 0 });
          if (core) core.visible = false;
          if (s.wind > 0) ctx.blast({ x: center.x, y: center.y, z: center.z, radius: s.radius * 1.6, strength: s.wind, speed: s.radius / s.growTime, duration: s.growTime + 0.5, width: 6 });
          ctx.shake(s.shake * (s.radius / 7), center);
          bigImpact(center, s.radius, s.growTime);
          if (def.impact !== 'none' && def.impact !== 'ring') fading(GEO.sphere, center, 0.3, s.radius, s.growTime);
          if (def.impact === 'ring' || def.impact === 'both') fading(GEO.ring, _p.set(center.x, ground(center.x, center.z) + 0.08, center.z), 0.5, s.radius * 1.1, s.growTime * 1.2);
          light(center, def.lightPower * 3, s.radius * 3, s.growTime + 0.3);
          burst(impacts, center, center);
        }
        waveT += dt;
        const prev = front;
        front = s.radius * Math.min(1, waveT / s.growTime);
        mark(center, Math.max(0.05, front));
        if (front > prev) {
          hit({ center, radius: front, minR: prev, reach: s.radius, power: s.power, force: s.force, damage: s.damage, status: def.status === 'none' ? null : def.status,
            burn: def.status !== 'none', burnTime: s.burnTime, sphere: true, element, up: 4 + s.launch });
          stream(trails, dt, (o) => o.copy(center).add(randomUnit(_r).multiplyScalar(front)), look, center);
        }
        return waveT < s.growTime;
      };
    },

    strike() {
      const at = aimPt.clone();
      const off = at.clone().sub(body.position).setY(0);
      if (off.length() > s.range) at.copy(body.position).addScaledVector(off.normalize(), s.range);
      at.y = ground(at.x, at.z);
      let col = null, fallT = -1;
      return (dt) => {
        if (fallT < 0) {
          castPoint();
          if (core) { core.position.copy(hand); core.scale.setScalar(s.size * Math.min(1, t / CAST)); }
          stream(charges, dt, (o) => o.copy(hand), look, hand); chargeExtra(dt);
          if (!ready()) return true;
          fallT = 0;
          if (core) core.visible = false;
          col = def.column ? addMesh(GEO.column) : null;
          if (col) { col.position.copy(at); col.scale.set(s.width, s.height, s.width); }
          if (def.impact === 'ring' || def.impact === 'both') fading(GEO.ring, _p.set(at.x, at.y + 0.08, at.z), s.radius * 0.9, s.radius, Math.max(0.2, s.delay));
        }
        fallT += dt;
        const k = Math.min(1, fallT / Math.max(0.01, s.delay));
        mark(at, s.radius);
        if (col) { col.scale.set(s.width * (0.3 + 0.7 * k), s.height, s.width * (0.3 + 0.7 * k)); col.userData.fade = 0.3 + 0.7 * k; }
        stream(trails, dt, (o) => o.copy(at).add({ x: 0, y: Math.random() * s.height, z: 0 }), _u.set(0, -1, 0).clone(), null);
        if (k < 1) return true;
        if (col) { fadeOut(col, 0.35, 1, 1.6, new THREE.Vector3(s.width, s.height, s.width)); col = null; } // a coluna engrossa e some
        if (def.skyBolt && vis) {
          fx.bolt?.(_p.copy(at).add({ x: rnd(-3, 3), y: s.height, z: rnd(-3, 3) }), at, { width: 0.35 * Math.max(0.3, s.width), glow: 9, dur: 0.4, branches: 5, jag: 0.12, seg: 1.2 });
          fx.electricBurst?.(at, s.radius * 0.6, 1);
        }
        EV?.fire('ground', at);
        impact(at.clone().add({ x: 0, y: 0.5, z: 0 }));
        return false;
      };
    },

    beam() {
      const end = new THREE.Vector3(), dir = new THREE.Vector3(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
      let beam = null, beamT = -1, tickT = 0, released = false, netT = 0, far = null;
      const DUR = () => s.duration;
      function trace() {
        castPoint();
        if (beamT >= 0 && s.steer > 0) {
          // acompanha a mira (steer graus por segundo); quem só assiste recebe a direção do servidor
          const r = far && ctx.self !== ctx.world.playerLife ? null : ctx.aimRay();
          const to = r ? aimHit(s.range, _v).sub(hand).normalize() : _v.copy(far);
          const a = dir.angleTo(to);
          if (a > 1e-3) dir.lerp(to, Math.min(1, THREE.MathUtils.degToRad(s.steer) * frame / a)).normalize();
          look.copy(dir).setY(0).normalize(); aimAt(_p.copy(hand).addScaledVector(dir, 20));
        } else dir.copy(aimPt).sub(hand).normalize();
        let len = s.range;
        for (let d = 0.5; d < s.range; d += 0.5) {
          _p.copy(hand).addScaledVector(dir, d);
          if (_p.y < ground(_p.x, _p.z)) { len = d; break; }
          if (touchesBody(_p, 0.2)) { len = d; break; }
        }
        end.copy(hand).addScaledVector(dir, len);
        return len;
      }
      let frame = 0;
      const step = (dt) => {
        frame = dt;
        if (beamT < 0) {
          castPoint();
          if (core) { core.position.copy(hand); core.scale.setScalar(s.size * Math.min(1, t / CAST)); }
          stream(charges, dt, (o) => o.copy(hand), look, hand); chargeExtra(dt);
          if (!ready()) return true;
          beamT = 0;
          beam = addMesh(GEO.column);
          // o feixe segura a pose até acabar
          dir.copy(aimPt).sub(hand).normalize();
          if (def.hold || s.steer > 0) holdPose(def.lockMove);
          else body.playAction?.({ dur: s.duration + Math.max(0.05, s.recover), face: Math.atan2(look.x, look.z), pose: (POSES[def.pose] || POSES.none)(0.01) });
        }
        beamT += dt;
        const len = trace();
        mark(hand, 1, dir);
        if (s.steer > 0 && !mirror && (netT -= dt) <= 0) { netT = 0.12; ctx.net({ d: dir.toArray().map((x) => +x.toFixed(3)) }); }
        if (core) { core.position.copy(hand); core.scale.setScalar(s.size * (1 + Math.sin(t * 30) * 0.1)); }
        if (beam) {
          beam.position.copy(hand);
          beam.quaternion.copy(q.setFromUnitVectors(Y, dir));
          const k = Math.min(1, beamT / 0.12) * Math.min(1, (s.duration - beamT) / 0.15 + 0.001);
          beam.scale.set(s.width * k, len, s.width * k);
        }
        stream(trails, dt, (o) => o.copy(hand).addScaledVector(dir, Math.random() * len), dir, null);
        tickT -= dt;
        if (tickT <= 0) {
          tickT = s.tick;
          impact(end.clone(), def.hold ? Math.min(0.99, s.tick) : Math.min(1, s.tick / s.duration)); // o dano total se divide pelos acertos (segurável: dano por segundo)
          if (vis) burst(impacts, end, end, 0.25);
        }
        if (beamT < DUR() && !released) return true;
        if (beamT >= DUR()) EV?.fire('timeout', end);
        if (beam) fadeOut(beam, 0.2, 1, 0.2, beam.scale.clone());
        beam = null;
        return false;
      };
      if (!def.hold && !(s.steer > 0)) return step;
      return { step, liveAim: () => !released && !done && s.steer > 0,
        ...(def.hold ? { release() { if (released) return; released = true; if (!mirror) ctx.net({ r: 1 }); EV?.fire('release', end); } } : {}),
        onNet(d) { if (d.d) far = new THREE.Vector3(...d.d); if (d.r) released = true; } };
    },
  };
  // rajada em cone (Palma de Fogo / Palma de Vento): a frente anda até o alcance, acertando o que estiver no cone
  kinds.cone = () => {
    const origin = new THREE.Vector3(), _q = new THREE.Vector3();
    let started = false, front = 0, waveT = 0;
    const life = () => s.range / Math.max(1, s.speed);
    return (dt) => {
      if (!started) {
        castPoint();
        if (core) { core.position.copy(hand); core.scale.setScalar(s.size * Math.min(1, t / CAST)); }
        stream(charges, dt, (o) => o.copy(hand), look, hand); chargeExtra(dt);
        if (!ready()) return true;
        started = true;
        if (core) core.visible = false;
        origin.copy(body.position).add({ x: 0, y: 1, z: 0 });
        const full = s.angle >= 359;
        if (s.wind > 0) ctx.blast({ x: origin.x, z: origin.z, radius: s.range * 1.2, strength: s.wind, speed: s.speed * 1.1, duration: life() + 0.6, width: 7, ...(full ? {} : { dir: look, coneDeg: s.angle + 10 }) });
        ctx.shake(s.shake, origin);
        light(origin.clone().addScaledVector(look, 2), def.lightPower * 3, s.range, life() + 0.3);
        burst(impacts, origin, origin);
        if (def.explosion !== 'none' && !def.coneBoom) ctx.explode?.(origin.clone().addScaledVector(look, 1.5), { radius: s.radius * s.exScale, element: exElement, power: s.exPower, cfg: explosionCfg(s) }); // explode ao bater: a explosão fica para o impacto
        if (s.screenFlash > 0 && vis) fx.screenFlash?.(s.screenFlash, 0.15);
        if (s.fires > 0) ctx.groundFires?.(_p.copy(origin).setY(ground(origin.x, origin.z)), s.range, s.fires, { dir: look, coneDeg: s.angle, minR: 1.5, duration: s.fireTime });
      }
      waveT += dt;
      const prev = front;
      front = Math.min(s.range, waveT * s.speed);
      mark(_p.copy(origin).addScaledVector(look, front), Math.max(0.05, front), look);
      if (front > prev) {
        const full = s.angle >= 359;
        hit({ center: origin, radius: front, minR: prev, reach: s.range, power: s.power, force: s.force, damage: s.damage, status: def.status === 'none' ? null : def.status,
          burn: def.status !== 'none', burnTime: s.burnTime, element, vTol: 3.5, up: 4 + s.launch, ...(full ? {} : { dir: look, coneDeg: s.angle }) });
        // explode ao bater num obstáculo ou num alvo na linha do meio (Palma da Devastação)
        if (def.coneBoom) for (let d = Math.max(1.5, prev); d <= front; d += 1) {
          _q.copy(origin).addScaledVector(look, d);
          if (touchesBody(_q, 0.6) || P.hitsWall(_q, 0.8) || _q.y < ground(_q.x, _q.z) - 0.3) { impact(_q.clone()); return false; }
        }
        // partículas de rastro na frente da onda (dentro do cone)
        const half = THREE.MathUtils.degToRad(Math.min(360, s.angle) / 2), base = Math.atan2(look.x, look.z);
        stream(trails, dt, (o) => { const a = base + rnd(-half, half); return o.set(origin.x + Math.sin(a) * front, origin.y + rnd(-0.8, 0.8), origin.z + Math.cos(a) * front); },
          look, origin);
        if (s.scorch > 0 && front > 2 && Math.random() < dt * 8) { const a = base + rnd(-half, half) * 0.8; ctx.scorch?.(origin.x + Math.sin(a) * front * 0.8, origin.z + Math.cos(a) * front * 0.8, 1.5 * s.scorch); }
      }
      return front < s.range;
    };
  };
  // ---------- seguráveis ----------
  const mirror = !!ctx.world.mirror; // multiplayer (navegador): só desenha, o servidor decide e manda ctx.net
  const H = ctx.world.health;
  let yaw = Math.atan2(look.x, look.z), pitch = 0, act = null;
  // pose segurando: braço direito apontando para o alvo / funil enquanto dura
  function holdPose(lock) {
    body.playAction?.({ dur: 999, face: () => yaw, lockMove: lock, turn: 14, pose(m, tt, w) {
      const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
      const up = Math.min(1, tt / 0.15);
      L(m.armR.rotation, 'x', (-Math.PI / 2 - THREE.MathUtils.clamp(pitch, -1.1, 1.4)) * up + Math.sin(tt * 47) * 0.03);
      L(m.armR.rotation, 'z', 0.08 * up); L(m.armL.rotation, 'x', -0.35 * up); L(m.armL.rotation, 'z', -0.35 * up); L(m.torso.rotation, 'y', -0.22 * up);
    } });
    act = body.action;
  }
  function endPose() { if (act && body.action === act) act.dur = Math.min(act.dur, act.t + Math.max(0.1, s.recover)); act = null; }
  function aimAt(p) {
    _u.subVectors(p, body.position).setY(0);
    if (_u.lengthSq() > 0.01) yaw = Math.atan2(_u.x, _u.z);
    pitch = Math.atan2(p.y - body.position.y - 1.45, Math.max(0.5, Math.hypot(p.x - body.position.x, p.z - body.position.z)));
  }
  function charging(dt) {
    castPoint();
    if (core) { core.position.copy(hand); core.scale.setScalar(s.size * Math.min(1, t / CAST)); }
    stream(charges, dt, (o) => o.copy(hand), look, hand); chargeExtra(dt);
    if (!ready()) return true;
    if (core) core.visible = false;
    return false;
  }

  // Prender e arrastar (Prisão de Vento): pega quem estiver na linha da mira, o alvo acompanha a mira
  // e leva dano; no fim (tempo, ou apertar a tecla de novo) estoura e arremessa.
  // Rede: servidor → navegadores { t: netId } pegou · { m: 1 } errou · { e: 1 } estourou
  kinds.grab = () => {
    const tmp = new THREE.Vector3(), v = new THREE.Vector3(), center = new THREE.Vector3();
    let phase = 0, held = null, holdT = 0, dist = 10, dmgAcc = 0, dmgT = 0, waitT = 0, radius = 1, sph = null, glow = null, flashT = 0;
    const hold = mirror || !H ? null : createHold({
      follow: s.follow,
      point(out) {
        const r = ctx.aimRay();
        const sa = Math.max(0, tmp.subVectors(body.position, r.origin).dot(r.dir));
        out.copy(r.origin).addScaledVector(r.dir, sa + dist);
        out.y += s.lift * Math.min(1, holdT / 0.35);
        return out;
      },
      onTake: (l) => ctx.world.onHold?.(l, true),
      onRelease: (l, vel) => ctx.world.onHold?.(l, false, vel),
    });
    const cand = (e) => ({ e, h: e.height || 1.8, r: e.radius || 0.4, p: new THREE.Vector3(e.pos.x, e.pos.y + (e.height || 1.8) * 0.5, e.pos.z) });
    function pick() {
      const r = ctx.aimRay();
      const start = Math.max(0, tmp.subVectors(body.position, r.origin).dot(r.dir));
      const list = H ? H.entities.filter((e) => e !== ctx.self && e.alive && !e.safe && (!e.active || e.active()) && !e.held && !e.fixed && !e.body?.heldBy && (!e.boss || def.bosses)).map(cand)
        : (ctx.world.targets?.() || []).map((q) => ({ e: null, h: 1.8, r: 0.4, p: new THREE.Vector3(q.x, q.y + 0.9, q.z) }));
      let best = null, bestA = Infinity;
      for (const c of list) {
        v.copy(c.p).sub(r.origin);
        const al = v.dot(r.dir);
        if (al < start - 1 || al - start > s.range) continue;
        if (Math.sqrt(Math.max(0, v.lengthSq() - al * al)) > s.grabWidth + c.r + c.h * 0.3) continue;
        if (al < bestA) { bestA = al; best = c; }
      }
      if (best) dist = THREE.MathUtils.clamp(bestA - start, s.minDist, Math.max(s.minDist, s.range));
      return best;
    }
    function centerNow(out) {
      if (hold?.life) return out.copy(hold.center);
      if (held?.e) return out.set(held.e.pos.x, held.e.pos.y + held.h * 0.5, held.e.pos.z);
      return held ? out.copy(held.p) : out;
    }
    function grabbed(c) {
      held = c; holdT = 0; phase = 1;
      EV?.fire('capture', c.p);
      radius = (c.h * 0.5 + 0.7) * s.grabSize;
      centerNow(center);
      holdPose(true);
      sph = addMesh(GEO.sphere);
      if (sph) { sph.position.copy(center); sph.scale.setScalar(0.01); }
      glow = light(center, def.lightPower, radius * 5, 999, center);
      if (vis) { fx.shell?.(center, radius * 2.2, 0.35, shockCol(), { implode: true, follow: center, power: 2 }); burst(charges, center, center, 0.5); }
      ctx.blast({ x: center.x, y: center.y, z: center.z, radius: radius * 3, strength: -4, speed: 60, duration: 0.4, width: 3 });
      ctx.shake(0.35, center);
    }
    function miss() {
      phase = 2; endPose();
    }
    function pop() {
      if (phase === 2) return;
      phase = 2;
      if (held) centerNow(center);
      EV?.fire('impact', center);
      if (!mirror && hold?.life) {
        const vel = hold.vel.clone().multiplyScalar(s.throwForce);
        vel.y += 2;
        if (vel.length() > s.maxThrow) vel.setLength(s.maxThrow);
        const life = hold.life;
        hold.release(s.throwForce > 0 ? vel : null);
        ctx.damage(life, dmgAcc + s.burst, { element });
        dmgAcc = 0;
        ctx.net({ e: 1 });
      } else if (!mirror && held && !held.e) ctx.hit({ center, radius: 1, power: s.burst, force: 0, damage: 0, burn: false });
      ctx.blast({ x: center.x, y: center.y, z: center.z, radius: radius * 4, strength: 5, speed: 35, duration: 0.5, width: 4 });
      ctx.shake(s.shake, center);
      bigImpact(center, radius);
      burst(impacts, center, center);
      if (sph) { fadeOut(sph, 0.4, 1, 1.8, new THREE.Vector3(radius, radius, radius)); sph = null; }
      if (glow) glow.t = glow.dur;
      light(center, def.lightPower * 3, radius * 6, 0.4);
      endPose();
    }
    return {
      liveAim: () => phase < 2,
      recast() { if (phase === 1 && !mirror) pop(); },
      onNet(d) {
        if (!mirror || phase === 2) return;
        if (d.t != null && !held) { const life = ctx.world.lifeOf?.(d.t); if (life) grabbed(cand(life)); else miss(); }
        else if (d.m) miss();
        else if (d.e) pop();
      },
      step(dt) {
        if (phase === 0) {
          if (charging(dt)) { const r = ctx.aimRay(); yaw = Math.atan2(r.dir.x, r.dir.z); return true; }
          if (mirror) { if ((waitT += dt) > 1.5) miss(); return phase !== 2; }
          const c = pick();
          if (c && (!hold || hold.take(c.e))) { grabbed(c); ctx.net({ t: c.e?.netId ?? null }); }
          else { ctx.net({ m: 1 }); miss(); return false; }
          return true;
        }
        if (phase === 2) return false;
        holdT += dt;
        if (!mirror) {
          if (hold) {
            hold.update(dt);
            if (!hold.life) { pop(); return false; }
            dmgAcc += s.power * dt; dmgT += dt;
            if (dmgT >= 0.3) { ctx.damage(hold.life, dmgAcc, { element }); dmgAcc = 0; dmgT = 0; }
          } else if ((flashT -= dt) <= 0) { flashT = 0.3; ctx.hit({ center, radius: 1, power: 0, force: 0, damage: 0, burn: false }); }
          const selfDown = (ctx.self && !ctx.self.alive) || body.heldBy;
          if (holdT >= s.duration || selfDown || (held.e && !held.e.alive)) { pop(); return false; }
        } else if (holdT > s.duration + 1.5) { pop(); return false; }
        centerNow(center);
        mark(center, radius);
        aimAt(center);
        const k = Math.min(1, holdT / 0.18);
        if (sph) { sph.position.copy(center); sph.scale.setScalar(Math.max(0.01, radius * k * (1 + Math.sin(t * 7) * 0.02))); sph.rotation.y += dt * 2.5; }
        // rastro: partículas na superfície da esfera; corrente da mão até ela
        stream(trails, dt, (o) => o.copy(center).add(randomUnit(_r).multiplyScalar(radius * k)), look, center);
        castPoint();
        if (vis && charges.length) stream(charges, dt * 0.5, (o) => o.copy(hand).lerp(center, Math.random()), _v.subVectors(center, hand).normalize().clone(), null);
        return true;
      },
    };
  };

  // Funil segurável (Tornado): enquanto a tecla fica apertada (ou até a Duração), um funil anda até a
  // mira no chão, puxando, girando e levantando quem chega perto. Soltar a tecla desfaz.
  // Rede: servidor → navegadores { p: [x, z] } posição · { r: 1 } soltou
  kinds.vortex = () => {
    const pos = new THREE.Vector3(), target = new THREE.Vector3(), heading = new THREE.Vector3(), srv = new THREE.Vector3(), want = new THREE.Vector3();
    const acc = new Map();
    let started = false, released = false, life = 0, reach = 0, netT = 0, dmgT = 0, blastT = 0, col = null, glow = null;
    const clampD = (p) => {
      const dx = p.x - body.position.x, dz = p.z - body.position.z;
      let d = Math.hypot(dx, dz), nx = dx, nz = dz;
      if (d < 1e-3) { nx = look.x; nz = look.z; d = 1e-3; } else { nx /= d; nz /= d; }
      const c = THREE.MathUtils.clamp(d, s.minDist, Math.max(s.minDist, s.range));
      p.set(body.position.x + nx * c, 0, body.position.z + nz * c);
      p.y = ground(p.x, p.z);
      return p;
    };
    const aimGround = (out) => {
      const { origin: o, dir: d } = ctx.aimRay();
      const start = Math.max(0, o.distanceTo(body.position) - 1), far = start + s.range * 2.5 + 20;
      let hit = -1;
      for (let x = start; x < far; x += 1) if (o.y + d.y * x < ground(o.x + d.x * x, o.z + d.z * x)) { hit = x; break; }
      if (hit >= 0) out.copy(o).addScaledVector(d, hit);
      else out.set(body.position.x + d.x * 1e3, 0, body.position.z + d.z * 1e3);
      return clampD(out);
    };
    function release() {
      if (released || !started) { released = true; return; }
      released = true;
      EV?.fire('release', pos);
      if (!mirror) ctx.net({ r: 1, p: [+pos.x.toFixed(2), +pos.z.toFixed(2)] });
      endPose();
    }
    function pull(dt, k) {
      dmgT += dt;
      const tick = dmgT >= 0.25;
      if (tick) dmgT = 0;
      if (!H) { if (tick) ctx.hit({ center: _p.copy(pos).add({ x: 0, y: 1, z: 0 }), radius: s.radius * k, power: 0, force: 0, damage: 0, burn: false }); return; }
      for (const e of H.entities) {
        if (e === ctx.self || !e.alive || e.safe || (e.active && !e.active()) || skips(e)) continue;
        const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
        const R = s.radius * k + (e.radius || 0.4);
        if (d > R || e.pos.y - pos.y > s.height * 0.6) continue;
        const f = 1 - d / R;
        acc.set(e, (acc.get(e) || 0) + s.power * (s.edgeDamage + (1 - s.edgeDamage) * f) * dt * k);
        if (!tick) continue;
        const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0;
        const big = e.boss && !def.bosses;
        const P = s.pull * k * (0.4 + 0.6 * f) * (big ? 0.25 : 1);
        const vx = -nz * P * 1.1 - nx * P * 0.6, vz = nx * P * 1.1 - nz * P * 0.6;
        const vy = big ? 0 : s.liftForce * f * k * rnd(0.5, 1);
        const amount = acc.get(e) || 0;
        acc.set(e, 0);
        const res = amount > 0 ? ctx.damage(e, amount, { element, dk: 1 - f, knock: { x: vx * 2, z: vz * 2 } }) : null;
        if (amount > 0) EV?.fire(res?.killed ? 'kill' : 'hit', _p.set(e.pos.x, e.pos.y + 1, e.pos.z));
        if (!res?.killed) e.knock?.(vx, vy, vz);
      }
    }
    return {
      liveAim: () => !released,
      release,
      onNet(d) {
        if (!mirror) return;
        if (d.p) srv.set(d.p[0], 0, d.p[1]);
        if (d.r && !released) { released = true; endPose(); }
      },
      step(dt) {
        if (!started) {
          if (charging(dt)) return true;
          started = true;
          clampD(pos.copy(ctx.aim()));
          heading.set(pos.x - body.position.x, 0, pos.z - body.position.z).normalize();
          srv.copy(pos);
          col = addMesh(GEO.column);
          glow = light(pos, def.lightPower, s.radius * 3, 999, pos);
          holdPose(def.lockMove);
          burst(impacts, pos, pos, 0.5);
          if (released) { released = false; release(); } // soltou a tecla ainda carregando
        }
        if (!released) { life += dt; if (life >= s.duration) release(); reach = Math.min(1, reach + dt / s.growTime); }
        else reach = Math.max(0, reach - dt / s.growTime);
        const k = THREE.MathUtils.smoothstep(reach, 0, 1);
        if (!released) {
          aimGround(target);
          want.set(target.x - pos.x, 0, target.z - pos.z);
          const dist = want.length();
          if (dist > 0.4) {
            const cur = Math.atan2(heading.x, heading.z), tgt = Math.atan2(want.x, want.z);
            const diff = Math.atan2(Math.sin(tgt - cur), Math.cos(tgt - cur));
            const na = cur + THREE.MathUtils.clamp(diff, -s.turn * dt, s.turn * dt);
            heading.set(Math.sin(na), 0, Math.cos(na));
            pos.addScaledVector(heading, Math.min(s.speed * dt * (0.3 + 0.7 * k) * Math.max(0.25, Math.cos(diff)), dist));
          }
          clampD(pos); shieldPush(pos, s.radius * 0.3);
        }
        if (mirror) pos.lerp(_p.set(srv.x, pos.y, srv.z), 1 - Math.exp(-dt * 3));
        else if ((netT -= dt) <= 0 && !released) { netT = 0.25; ctx.net({ p: [+pos.x.toFixed(2), +pos.z.toFixed(2)] }); }
        pos.y = ground(pos.x, pos.z);
        mark(pos, s.radius * Math.max(0.02, k), heading);
        aimAt(_v.copy(pos).add({ x: 0, y: s.height * 0.3, z: 0 }));
        if (k > 0.3 && !mirror) pull(dt, k);
        if ((blastT -= dt) <= 0 && k > 0.2) { blastT = 0.3; if (s.wind > 0) ctx.blast({ x: pos.x, z: pos.z, radius: s.radius * 1.6, strength: s.wind * k, speed: 30, duration: 0.45, width: 4 }); }
        if (col) {
          col.position.copy(pos);
          col.scale.set(s.width * (0.3 + 0.7 * k), s.height * k, s.width * (0.3 + 0.7 * k));
          col.rotation.y += dt * 6;
          col.userData.fade = k;
        }
        // rastro: espiral subindo em volta do funil (mais largo em cima)
        stream(trails, dt * (0.2 + 0.8 * k), (o) => {
          const h = Math.random(), a = Math.random() * Math.PI * 2, r = (s.width * 0.5 + h * s.radius * 0.5) * k;
          return o.set(pos.x + Math.cos(a) * r, pos.y + h * s.height * k, pos.z + Math.sin(a) * r);
        }, _u.set(0, 1, 0).clone(), pos);
        if (released && reach <= 0) {
          if (col) { ctx.scene.remove(col); col = null; }
          if (glow) glow.t = glow.dur;
          return false;
        }
        return true;
      },
    };
  };
  // ---------- lugar do poder agora (camadas "no corpo do poder", eventos) ----------
  const skips = (e) => (e.kind === 'player' && ctx.self === ctx.world.playerLife && !ctx.world.headless) || !!ctx.spare?.(e); // solo: não se acerta
  const point = new THREE.Vector3(), mdir = new THREE.Vector3(), from = new THREE.Vector3();
  let msize = 1, mainL = null, mainG = null, marked = false;
  function mark(p, size = 1, dir = null) {
    point.copy(p); msize = size; mdir.copy(dir || look);
    if (!mainL) { mainL = LY.attach('active'); mainG = LY.attach('ground'); }
    marked = true;
  }
  const slowT = new WeakMap();
  const P = {
    handOff: () => { if (handLight) handLight.t = handLight.dur; }, // apaga a luz da mão
    def, ctx, s, K, fx, vis, body, look, hand, ground, mirror, element, exElement, skips, castPoint, charging, holdPose, endPose, aimAt, hit, light, emit, mark,
    quality, grow: () => 1, size: () => msize, dmgK: () => capK((def.power > 0 && !GAME ? s.power / def.power : 1) * (1 + techOf(ctx.self) * (s.techDmg || 0)), dmgCap(s)), eff: () => (s.techSave > 0 ? techEff(ctx.self, s) : 1), layers: () => LY,
    emitters: (name) => (vis ? ems.filter((x) => (name ? x.em.name === name : x.em.when === 'event')) : []),
    burst: (when, at, k) => burst(when === 'impact' ? impacts : charges, at, at, k),
    stream: (when, dt, at, dir) => stream(when === 'trail' ? trails : charges, dt, (o) => o.copy(at), dir, at),
    addCore: () => addMesh(GEO.sphere),
    boom: (at, R) => { EV?.fire('impact', at); LY.spawn('impact', at, P.size()); ctx.shake(s.shake, at); bigImpact(at, R); if (def.impact === 'sphere' || def.impact === 'both') fading(GEO.sphere, at, R * 0.15, R, 0.45); },
    fire: (trigger, at) => EV?.fire(trigger, at),
    damage: (e, n, o) => ctx.damage(e, n, o),
    slow(e, k, time) {
      applySlow(e, k, time);
      const now = performance.now(); // jogador de longe: o navegador dele também precisa saber
      if (ctx.world.onSlow && now - (slowT.get(e) || 0) > 200) { slowT.set(e, now); ctx.world.onSlow(e, k, time); }
    },
    hitsWall(p, r) {
      for (const c of shotColliders(ctx.world.colliders || [], p.x, p.z, r + 1.5)) {
        if (c === body.selfCollider || !solidAt(c, p.y, r)) continue;
        _v.copy(p);
        if (pushOut(_v, r * 0.6, c)) return true;
      }
      return false;
    },
    finish() { if (KI.finish) KI.finish(); else if (KI.release) KI.release(); else if (!GAME) over = true; },
  };
  api = P;
  let over = false, dry = false;
  const LY = vis ? createLayers(def, { scene: ctx.scene, worldScene: ctx.worldScene || ctx.scene, camera: ctx.viewCamera || null, base: ctx.assetBase || '' }) : { attach: () => ({ update() {}, end() {} }), spawn() {}, update: () => 0, clear() {} };
  const EV = def.events.length ? createEvents(P) : null;

  kinds.orb = () => orbKind(P);
  kinds.gravity = () => gravityKind(P);
  kinds.orbit = () => orbitKind(P);
  kinds.field = () => fieldKind(P);

  // Jato contínuo (Lança-chamas): enquanto a tecla fica apertada (até a Duração) as chamas saem da mão na
  // direção da mira e acertam tudo no caminho até o alcance (atravessa). Para em paredes e no chão.
  // Calor (heatTime): segurando, o dano cresce até heatMax x e o alcance até +35%.
  // Rede: servidor → navegadores { d: direção } · { r: 1 } soltou
  kinds.spray = () => {
    const dir = new THREE.Vector3().copy(aimPt).sub(hand).normalize(), end = new THREE.Vector3(), flat = look.clone(), q = new THREE.Vector3();
    let on = false, released = false, life = 0, tickT = 0, netT = 0, far = null, glow = null, len = s.range;
    const heatK = () => (s.heatTime > 0 ? Math.min(1, life / s.heatTime) : 0);
    const reach = () => growSize(s.range, 1 + 0.35 * heatK(), def.range, s);
    function trace(dt) {
      castPoint();
      const r = far && ctx.self !== ctx.world.playerLife ? null : ctx.aimRay();
      const to = r ? aimHit(reach() + 5, _v).sub(hand) : _v.copy(far);
      if (to.lengthSq() > 1e-4) dir.lerp(to.normalize(), 1 - Math.exp(-dt * 14)).normalize();
      flat.copy(dir).setY(0);
      if (flat.lengthSq() > 1e-4) { flat.normalize(); look.copy(flat); }
      aimAt(_p.copy(hand).addScaledVector(dir, 20));
      const R = reach();
      len = R;
      for (let d = 0.6; d < R; d += 0.6) {
        q.copy(hand).addScaledVector(dir, d);
        if (q.y < ground(q.x, q.z) || P.hitsWall(q, 0.25)) { len = d; break; }
      }
      end.copy(hand).addScaledVector(dir, len);
    }
    function burnTick() {
      const got = new Set(), mul = growDmg(s.power, 1 + (s.heatMax - 1) * heatK(), def.power, s) / (s.power || 1), tan = Math.tan(THREE.MathUtils.degToRad(Math.min(80, s.angle) / 2));
      for (let d = 1; d <= len + 0.5; d += 1.5) {
        hit({ center: q.copy(hand).addScaledVector(dir, Math.min(d, len)), radius: s.width * 0.5 + d * tan, power: s.power * s.tick * mul, force: s.force, damage: s.damage * s.tick * mul,
          dir: flat, sphere: true, touch: d + 1.5 > len + 0.5, up: 0.5 + s.launch, // touch: a ponta das chamas batendo numa barreira status: def.status === 'none' ? null : def.status, burn: def.status !== 'none', burnTime: s.burnTime, element,
          spare: (e) => got.has(e.pos), onHit: (p) => got.add(p) });
      }
    }
    const step = (dt) => {
      if (!on) {
        if (charging(dt)) return true;
        on = true;
        holdPose(def.lockMove);
        trace(1);
        glow = light(end, def.lightPower * 2, s.range, 999, end);
      }
      life += dt;
      trace(dt);
      const hk = heatK();
      mark(end, Math.max(1, len * 0.12) * (1 + hk * 0.5), dir);
      if (!mirror && (netT -= dt) <= 0) { netT = 0.12; ctx.net({ d: dir.toArray().map((x) => +x.toFixed(3)) }); }
      if (vis) {
        stream(trails, dt * (1 + hk * 1.5), (o) => o.copy(hand).addScaledVector(dir, Math.random() * 0.5), dir, null);
        if (core) { core.visible = true; core.position.copy(hand); core.scale.setScalar(s.size * (1 + hk * 0.6) * (1 + Math.sin(t * 30) * 0.1)); }
      }
      if ((tickT -= dt) <= 0) {
        tickT = s.tick;
        burnTick();
        if (len < reach() - 0.5) burst(impacts, end, end, 0.25);
        const gh = end.y - ground(end.x, end.z);
        if (gh < 1.5) {
          if (s.scorch > 0) ctx.scorch?.(end.x, end.z, 1.2 * s.scorch * (1 + hk));
          if (s.fires > 0 && Math.random() < s.tick * s.fires * 0.25) ctx.groundFires?.(_p.set(end.x, ground(end.x, end.z), end.z), 1.5 + hk, 1, { duration: s.fireTime });
        }
      }
      if (!(released && life > 0.3) && life < s.duration) return true;
      if (life >= s.duration) EV?.fire('timeout', end);
      if (glow) glow.t = glow.dur;
      if (core) core.visible = false;
      endPose();
      return false;
    };
    return { step, point: () => end, liveAim: () => !released && !done,
      release() { if (released) return; released = true; if (!mirror) ctx.net({ r: 1 }); EV?.fire('release', end); },
      onNet(d) { if (d.d) far = new THREE.Vector3(...d.d); if (d.r) released = true; } };
  };

  // Salto: pula longe na direção da mira e explode ao cair (ou ao bater em alguém / numa parede).
  //   airJumps: tecla de novo no ar = mais um impulso · dive: tecla de novo no ar = mergulha até a mira (explosão x diveBoost)
  //   flightDamage: queima quem atravessar no caminho
  // Só o navegador do próprio jogador mexe no corpo; servidor e os outros acompanham a posição que chega.
  // Rede: servidor → navegadores { j: n } impulso no ar · { v: 1 } mergulho · { l: [x, y, z] } caiu
  kinds.leap = () => {
    const own = !!ctx.self && ctx.self === ctx.world.playerLife && !!body.velocity;
    const dir = look.clone(), tgt = new THREE.Vector3(), at = new THREE.Vector3(), mid = new THREE.Vector3();
    const got = new Set();
    let phase = 0, air = 0, jumps = 0, diving = false, wasUp = false, endT = 0, fwd = s.leapForward, act = null, burnT = 0;
    function flyPose() {
      body.playAction?.({ dur: s.maxTime + 1, face: () => Math.atan2(dir.x, dir.z), lockMove: true,
        drive: own ? () => (diving ? { x: tgt.x, z: tgt.z, accel: 40 } : { x: dir.x * fwd, z: dir.z * fwd, accel: 25 }) : null,
        pose(m, tt, w) {
          const L = (o, k, v) => { o[k] += (v - o[k]) * w; };
          const dv = diving ? 1 : 0;
          L(m.torso.rotation, 'x', 0.35 + 0.45 * dv);
          L(m.armL.rotation, 'x', 0.9 - 3.4 * dv); L(m.armR.rotation, 'x', 0.9 - 3.4 * dv);
          L(m.armL.rotation, 'z', -0.5 * (1 - dv)); L(m.armR.rotation, 'z', 0.5 * (1 - dv));
          L(m.legL.rotation, 'x', -1.0 * (1 - dv)); L(m.legR.rotation, 'x', 0.35 * (1 - dv));
        } });
      act = body.action;
    }
    function jump(vy) { if (own) { body.velocity.y = vy; body.grounded = false; } }
    // explosão pequena embaixo dos pés (impulso)
    function puff(k) {
      const p = _p.copy(body.position);
      burst(impacts, p, p, 0.5 * k);
      if (vis) fx.ring?.(new THREE.Vector3(p.x, ground(p.x, p.z) + 0.1, p.z), 3 * k, 0.35);
      if (def.explosion !== 'none') ctx.explode?.(p.clone(), { radius: Math.max(1, s.radius * 0.3 * k), element: exElement, power: 0.3 });
      ctx.shake(0.35 * k, p);
      light(p, def.lightPower * 2, 10, 0.3);
    }
    function land(pos = null) {
      if (phase === 2) return;
      phase = 2;
      at.copy(pos || body.position);
      if (!pos) at.y = Math.max(at.y, ground(at.x, at.z)) + 0.6;
      if (own && act && body.action === act) act.dur = act.t + 0.35;
      if (own && diving) { body.velocity.x *= 0.15; body.velocity.z *= 0.15; }
      EV?.fire('ground', at);
      const boost = diving ? s.diveBoost : 1 + 0.15 * jumps;
      const vel = diving ? _v.set(tgt.x, -s.diveSpeed, tgt.z).clone() : _v.set(dir.x * fwd, -8, dir.z * fwd).clone();
      if (ctx.impact) ctx.impact(vel, () => impact(at, 1, { boost })); else impact(at, 1, { boost });
      if (!mirror) ctx.net({ l: at.toArray().map((x) => +x.toFixed(2)) });
    }
    function dive() {
      diving = true;
      const a = ctx.aim(), p = body.position;
      _v.subVectors(a, p);
      const h = Math.hypot(_v.x, _v.z), down = Math.max(1, p.y - a.y);
      const hs = Math.min(s.diveSpeed * 0.8, (s.diveSpeed * h) / down);
      tgt.set(h > 0.1 ? (_v.x / h) * hs : 0, 0, h > 0.1 ? (_v.z / h) * hs : 0);
      if (h > 0.1) dir.set(_v.x / h, 0, _v.z / h);
      jump(-s.diveSpeed);
      puff(0.7);
      EV?.fire('release', p);
    }
    return {
      liveAim: () => !!def.dive && phase === 1 && !diving, // mergulho: a mira de agora decide onde cai
      point: () => (phase ? body.position : hand),
      recast() {
        if (phase !== 1 || air < 0.12) return;
        if (def.dive && !diving) { dive(); if (!mirror) ctx.net({ v: 1 }); return; }
        if (jumps < s.airJumps && !diving) { jumps++; jump(s.airUp); fwd = s.leapForward * 1.2; puff(1); if (!mirror) ctx.net({ j: jumps }); }
      },
      onNet(d) {
        if (!mirror) return;
        if (!own) { if (d.j) puff(1); if (d.v && !diving) { diving = true; puff(0.7); } }
        if (d.l && phase !== 2) land(new THREE.Vector3(...d.l));
      },
      step(dt) {
        if (phase === 0) {
          if (charging(dt)) return true;
          phase = 1;
          flyPose();
          jump(s.leapUp);
          puff(0.8);
          return true;
        }
        if (phase === 2) { endT += dt; return endT < 0.4; }
        air += dt;
        const p = body.position, h = p.y - ground(p.x, p.z);
        if (h > 1.2) wasUp = true;
        if (own && diving) body.velocity.y = Math.min(body.velocity.y, -s.diveSpeed);
        mid.copy(p).add({ x: 0, y: 1, z: 0 });
        mark(mid, 1, dir);
        stream(trails, dt * (diving ? 2.5 : 1), (o) => o.set(p.x + rnd(-0.4, 0.4), p.y + rnd(0.2, 1.7), p.z + rnd(-0.4, 0.4)), dir, null);
        if (def.flightDamage && (burnT -= dt) <= 0) {
          burnT = 0.1;
          hit({ center: mid, radius: 1.6, power: s.power * 0.25, force: s.force * 0.4, damage: s.damage * 0.2, sphere: true, status: def.status === 'none' ? null : def.status,
            burn: def.status !== 'none', burnTime: s.burnTime, element, spare: (e) => got.has(e.pos), onHit: (q) => got.add(q) });
        }
        if (mirror && !own) { if ((wasUp && h < 0.8) || air >= s.maxTime + 1) land(); return true; } // espera o servidor dizer onde caiu
        const onFloor = own ? body.grounded && air > 0.15 : wasUp ? h < 0.8 : air > 0.7 && h < 0.5;
        if (onFloor || air >= s.maxTime || (air > 0.2 && (touchesBody(mid, 0.4) || (diving && P.hitsWall(mid, 0.6))))) land();
        return true;
      },
    };
  };

  // Chuva: projéteis caem do céu sobre a área mirada (até range de distância), um atrás do outro durante a
  // Duração (count no total); cada um explode no chão. A área continua em chamas (zoneTime).
  // O sorteio usa uma semente do ponto mirado: servidor e navegadores veem as mesmas quedas.
  kinds.rain = () => {
    const at = aimPt.clone();
    const off = at.clone().sub(body.position).setY(0);
    if (off.length() > s.range) at.copy(body.position).addScaledVector(off.normalize(), s.range);
    at.y = ground(at.x, at.z);
    const rng = seeded(at.x, at.z, s.count, s.area);
    const N = Math.max(1, s.count | 0), drops = [], back = look.clone().negate();
    let started = false, rt = 0, made = 0, glow = null, zoned = false;
    function spawn() {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * s.area;
      const to = new THREE.Vector3(at.x + Math.cos(a) * r, 0, at.z + Math.sin(a) * r);
      to.y = ground(to.x, to.z);
      const from = to.clone().addScaledVector(back, s.height * 0.3).add({ x: (rng() - 0.5) * 8, y: s.height, z: (rng() - 0.5) * 8 });
      const vel = to.clone().sub(from).normalize().multiplyScalar(s.speed);
      const m = def.core ? addMesh(GEO.sphere) : null;
      if (m) { m.position.copy(from); m.scale.setScalar(s.size); }
      drops.push({ pos: from, prev: from.clone(), vel, mesh: m, t: 0, dead: false });
    }
    return {
      liveAim: () => false,
      point: () => at,
      step(dt) {
        if (!started) {
          if (charging(dt)) return true;
          started = true;
          if (def.impact === 'ring' || def.impact === 'both') fading(GEO.ring, _p.set(at.x, at.y + 0.1, at.z), s.area, s.area * 1.05, s.duration + 1);
          glow = light(_p.set(at.x, at.y + 6, at.z).clone(), def.lightPower * 2, s.area * 3, s.duration + 1);
        }
        rt += dt;
        while (made < N && rt >= (made * s.duration) / N) { spawn(); made++; }
        let alive = made < N;
        for (const d of drops) {
          if (d.dead) continue;
          d.t += dt;
          d.prev.copy(d.pos);
          d.pos.addScaledVector(d.vel, dt);
          const g = ground(d.pos.x, d.pos.z);
          let hitAt = null;
          if (d.pos.y <= g + 0.2) hitAt = d.pos.clone().setY(g + 0.4);
          else if (d.t > 0.2 && (touchesBody(d.pos, 0.3) || P.hitsWall(d.pos, Math.max(0.3, s.size)))) hitAt = d.pos.clone();
          else if (d.t > 10) hitAt = d.pos.clone();
          if (hitAt) {
            d.dead = true;
            if (d.mesh) ctx.scene.remove(d.mesh);
            if (ctx.impact) ctx.impact(d.vel.clone(), () => impact(hitAt, 1, { zone: false })); else impact(hitAt, 1, { zone: false });
            if (!zoned && s.zoneTime > 0) { zoned = true; addZone(at, s.area * s.zoneSize); }
            continue;
          }
          alive = true;
          if (d.mesh) { d.mesh.position.copy(d.pos); d.mesh.scale.setScalar(s.size * (1 + Math.sin(t * 40 + d.t) * 0.08)); }
          stream(trails, dt, (o) => o.copy(d.prev).lerp(d.pos, Math.random()), _u.copy(d.vel).normalize(), d.pos);
        }
        mark(at, s.area);
        if (!alive && glow) glow.t = glow.dur;
        return alive;
      },
    };
  };
  // poder do jogo: o código original roda inteiro; aqui só se acompanha onde ele está
  kinds.game = () => {
    let focus = null;
    from.copy(body.position).add({ x: 0, y: 1.2, z: 0 }); point.copy(from);
    const G = castGame(def, ctx, s0, {
      ground,
      focus: (v) => { focus = v; }, mesh: (v) => { if (!focus) point.copy(v); }, at: (v) => { if (!focus) point.copy(v); },
      fire: (trigger, p) => EV?.fire(trigger, p || point),
    });
    if (!G) return () => false;
    return { ...G, liveAim: () => !!G.liveAim, castDone: G.castDone, recast: G.recast || undefined, release: G.release ? () => { G.release(); EV?.fire('release', point); } : undefined, onNet: G.onNet || undefined,
      step(dt) { const on = G.step(dt); if (focus) point.copy(focus); if (G.castDone()) { mark(point, K); stream(trails, dt, (o) => o.copy(point), look, point); } else stream(charges, dt, (o) => o.copy(point), look, point); return on; } };
  };
  const KI = (kinds[def.kind] || kinds.projectile)();
  const step = typeof KI === 'function' ? KI : KI.step;
  const chargeL = LY.attach('charge'), casterL = LY.attach('caster');
  let casted = false, begun = false, ended = false, upT = 0;
  const castDone = () => (GAME ? (KI.castDone ? KI.castDone() : true) : ready());

  // gasto contínuo de essência enquanto dura; acabou: solta a tecla sozinho
  function upkeep(dt) {
    if (!(s.upkeep > 0 || KI.extraCost) || dry || (KI.running && !KI.running())) return;
    if ((upT += dt) < 0.1) return;
    const n = ((s.upkeep || 0) * upT * (1 + (P.grow() - 1) * (s.upkeepGrow ?? 1)) * (P.load?.() ?? 1) + (KI.extraCost?.() || 0)) * P.eff(); // eff: a Técnica economiza (techSave)
    upT = 0;
    if (ctx.drain && !ctx.drain(n)) {
      dry = true;
      if (mirror) return; // multiplayer: quem encerra é o servidor
      EV?.fire('noEssence', KI.point ? KI.point() : point);
      P.finish();
    }
  }

  const inst = {
    get camPull() { return casted && !done ? def.camPull || 0 : 0; }, // câmera de quem lançou se afasta (main.js)
    liveAim: def.aimWhen === 'fire' || (typeof KI === 'function' ? false : !!KI.liveAim?.()),
    ...(KI.recast ? { recast: () => KI.recast() } : {}),
    ...(KI.release ? { release: () => KI.release() } : CH ? { release: () => letGo() } : {}),
    // quem lançou ficou sem poderes (combat/press.js): conjurando some; seguravel solta
    abort() { if (!casted) over = true; else if (KI.finish) KI.finish(); else KI.release?.(); },
    onNet(d) { if (d?.ch != null) { if (mirror) letGo(+d.ch || 0); } else if (d?.c != null) EV?.net(d); else KI.onNet?.(d); },
    update(dt) {
      t += dt;
      tickMeshes(dt);
      if (zones.length) tickZones(dt);
      // carregando (segurar a tecla): cresce até o máximo; lá solta sozinho (quem assiste espera o servidor)
      if (holding) { chargeTo(Math.min(1, t / base0.chargeMax)); if (t >= base0.chargeMax + (mirror && ctx.self !== ctx.world.playerLife ? 0.6 : 0)) letGo(1); }
      hitT -= dt;
      if (!begun) { begun = true; EV?.fire('castStart', hand); }
      // mira decidida no fim da conjuração
      if (!casted && def.aimWhen === 'fire' && !GAME) {
        if (mirror && ctx.self !== ctx.world.playerLife) { /* quem assiste usa a mira do começo */ } else {
          aimHit(Math.max(60, s.range), aimPt); look.copy(_p).sub(body.position).setY(0).normalize(); yaw = Math.atan2(look.x, look.z);
          if (!body.action?.lockedFace && body.action && typeof body.action.face === 'number') body.action.face = yaw;
        }
      }
      if (!casted && castDone()) { casted = true; if (!GAME) EV?.fire('cast', hand); chargeL.end(); }
      if (!casted) chargeL.update(dt, { pos: GAME ? body.handPos('R', hand) : hand, size: s.size || 1, dir: look });
      if (!done && casted) upkeep(dt);
      if (auras.length && !done) stream(auras, dt, auraAt, look, body.position);
      marked = false;
      if (!done && (over || !step(dt))) { done = true; KI.end?.(); cleanup(); endPose(); }
      if (marked && mainL) { const st = { pos: point, size: msize, dir: mdir }; mainL.update(dt, st); mainG.update(dt, { ...st, pos: from.set(point.x, ground(point.x, point.z) + 0.08, point.z), dir: null }); }
      if (!done) casterL.update(dt, { pos: from.copy(body.position), size: 1, dir: look });
      if (done && !ended) { ended = true; mainL?.end(); mainG?.end(); chargeL.end(); casterL.end(); EV?.fire('end', KI.point ? KI.point() : point); }
      EV?.update(dt, KI.point ? KI.point() : point, !done);
      const left = LY.update(dt);
      inst.liveAim = !done && ((def.aimWhen === 'fire' && !casted) || !!KI.liveAim?.() || !!EV?.liveAim);
      if (done && handLight) handLight.t = handLight.dur;
      return !done || meshes.length > 0 || left > 0 || !!EV?.busy || zones.length > 0;
    },
  };
  return inst;
}
