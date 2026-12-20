import * as THREE from 'three';
import { terrainHeight, WORLD_HALF } from '../terrain.js';
import { createGrabber } from '../combat/grab.js';

// ---------------------------------------------------------------------------
// Núcleo de um boss (genérico). Cada boss é um arquivo de definição (ex.: colossus.js) com:
//   id, name, title, height, radius
//   settings    { hp, speed, ... }  (configurações do tipo, painel)
//   build()     → { root, parts, sockets: { handR, mouth, ... } } modelo com pivôs
//   locomotion(model, st, dt)       pose de andar / parado
//   attacks     [{ id, name, dur, defaults: { enabled, damage, cooldown, minRange, maxRange, weight },
//                  pose(t, c) → pose,  events: [[t, (c) => ...]],  start(c), update(c, t, dt),
//                  render(view, c, t, dt) (só navegador) }]
//   onEvent(view, ev, boss)          efeitos dos eventos (só navegador)
//   render(view, boss, dt)           efeitos contínuos (só navegador)
// A simulação (IA, dano, agarrar) roda no jogo solo e no servidor; no multiplayer o navegador
// recebe o estado (netState/applyNet) e os eventos, e só desenha.
//
// Poses: objeto { canal: [x, y, z] | número }. track(keys, t) mistura quadros-chave suave.
// ---------------------------------------------------------------------------

const V = () => new THREE.Vector3();
const smooth = (x) => x * x * (3 - 2 * x);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// quadros-chave: keys = [[t, pose], ...] (t em segundos, em ordem)
export function track(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, p1] = keys[i];
    if (t > t1) continue;
    const [t0, p0] = keys[i - 1];
    return mixPose(p0, p1, smooth((t - t0) / Math.max(1e-6, t1 - t0)));
  }
  return keys[keys.length - 1][1];
}
export function mixPose(a, b, k) {
  const out = {};
  for (const ch of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[ch] ?? (Array.isArray(b[ch]) ? [0, 0, 0] : 0), vb = b[ch] ?? (Array.isArray(a[ch]) ? [0, 0, 0] : 0);
    out[ch] = Array.isArray(va) ? va.map((x, i) => x + ((vb[i] ?? 0) - x) * k) : va + (vb - va) * k;
  }
  return out;
}

export const BOSS_COMMON = {
  hp: 6000,
  scale: 1,            // tamanho (1 = altura do modelo)
  damage: 1,           // multiplicador de dano de todos os ataques
  speed: 3.4,          // m/s andando
  turnRate: 1.6,       // rad/s girando para o alvo
  attackSpeed: 1,      // velocidade das animações de ataque (x)
  restTime: 0.9,       // pausa entre ataques (s)
  aggroRange: 70,      // vê jogadores até essa distância
  stopDistance: 6,     // para de andar a essa distância do alvo
  enrageAt: 0.5,       // fúria com essa fração de vida
  enrageSpeed: 1.3,    // na fúria: anda e ataca mais rápido (x)
  enrageDamage: 1.25,  // na fúria: dano (x)
  corpseTime: 15,      // segundos caído antes de sumir
  knockResist: 0.97,   // quanto ignora empurrões (1 = nada)
  xp: 0,               // XP dado a cada jogador quando o boss é derrotado
  xpRange: 150,        // ganha o XP quem estiver vivo até essa distância (m) na morte
};

const MODES = ['intro', 'idle', 'move', 'attack', 'dead'];

export function createBoss(def, { id, scene, colliders, health, emit = () => {}, targets = () => [], settings, attackSettings,
  position, facing = 0, headless = false, remote = false }) {
  const S = settings;
  const model = def.build({ headless });
  scene.add(model.root);
  const ATT = def.attacks;

  const st = {
    pos: new THREE.Vector3(position.x, terrainHeight(position.x, position.z), position.z),
    vel: V(), facing, mode: 'intro', t: 0, phase: 0,
    attack: null,          // { i, def, t, dur, side, endAt, fired: Set, data }
    cds: {}, rest: 0, enraged: false, deadT: 0, gone: false,
    target: null, aim: V(), aimY: 0, side: 1, knock: V(),
    shots: [],             // projéteis em voo (simulação)
  };

  // corpo para o jogador não atravessar
  const collider = { x: st.pos.x, z: st.pos.z, r: 2.5, h: 12, dyn: true };
  colliders.push(collider);

  const socketPos = (name, out = V()) => { const s = model.sockets[name]; return s ? s.getWorldPosition(out) : out.copy(st.pos); };
  const grabber = createGrabber({ socket: (out) => socketPos('handR', out), facing: () => st.facing, owner: null });

  const life = health.register({
    kind: 'boss', typeId: 'boss:' + def.id, name: def.name, maxHp: S.hp, pos: st.pos,
    get height() { return def.height * S.scale; }, get radius() { return def.radius * S.scale; },
    getMaxHp: () => S.hp, getRoot: () => model.root, active: () => !st.gone,
    noRespawn: true, noDeathFx: true, boss: true,
    knock: (vx, vy, vz) => { const k = 1 - S.knockResist; st.knock.x += vx * k; st.knock.z += vz * k; },
    onDeath() { die(); },
    onRevive() { st.mode = 'idle'; st.deadT = 0; },
  });
  life.netId = 'B' + id;
  grabber.owner = life;

  const speedMul = () => (st.enraged ? S.enrageSpeed : 1);
  const dmgMul = () => S.damage * (st.enraged ? S.enrageDamage : 1);

  // ---------- dano (só simulação) ----------
  // acerta quem estiver na área. falloff: dano na borda (fração). Devolve quem acertou.
  function hitArea(center, radius, damage, { falloff = 0.5, up = 6, knock = 14, stun = 0.6, height = 4, sphere = false, from = null, exclude = null } = {}) {
    const hit = [];
    for (const t of targets()) {
      const L = t.life, ch = t.character;
      if (!L.alive || (exclude && t.id === exclude.id) || ch.heldBy) continue;
      const dx = ch.position.x - center.x, dz = ch.position.z - center.z, dy = ch.position.y - center.y;
      const d = sphere ? Math.hypot(dx, dy + 0.9, dz) : Math.hypot(dx, dz);
      if (d > radius + 0.4) continue;
      if (!sphere && (dy > height || dy < -2)) continue; // pulou por cima / embaixo
      if (t.fighter?.iframes > 0) { emit({ k: 'boss', b: id, e: 'evade', t: t.id }); continue; } // esquivou
      const k = 1 - Math.min(1, d / Math.max(0.1, radius)) * (1 - falloff);
      const o = from || center;
      let nx = ch.position.x - o.x, nz = ch.position.z - o.z;
      const n = Math.hypot(nx, nz) || 1; nx /= n; nz /= n;
      hurt(t, damage * k, nx * knock * k, nz * knock * k, up * k, stun);
      hit.push(t);
    }
    return hit;
  }
  // cone na frente (golpe comum)
  function hitCone(origin, dir, range, arcDeg, damage, opts = {}) {
    const hit = [];
    for (const t of targets()) {
      const ch = t.character;
      if (!t.life.alive || ch.heldBy) continue;
      const dx = ch.position.x - origin.x, dz = ch.position.z - origin.z, d = Math.hypot(dx, dz);
      if (d > range || ch.position.y - origin.y > (opts.height ?? 5)) continue;
      if (d > 1 && Math.abs(wrap(Math.atan2(dx, dz) - dir)) * 180 / Math.PI > arcDeg / 2) continue;
      if (t.fighter?.iframes > 0) { emit({ k: 'boss', b: id, e: 'evade', t: t.id }); continue; }
      const kn = opts.knock ?? 14;
      hurt(t, damage, (dx / (d || 1)) * kn, (dz / (d || 1)) * kn, opts.up ?? 5, opts.stun ?? 0.5);
      hit.push(t);
    }
    return hit;
  }
  function hurt(t, damage, kx, kz, up, stun) {
    health.damage(t.life, damage * dmgMul(), { dk: 1 });
    if (t.life.alive) t.fighter?.hurt({ stun, heavy: true, up }, kx, kz, null);
    emit({ k: 'boss', b: id, e: 'hurt', t: t.id, kx: +kx.toFixed(2), kz: +kz.toFixed(2), up: +up.toFixed(2), st: +stun.toFixed(2) });
  }

  // projétil: sai de from e explode em to (o navegador desenha pelo evento 'shot')
  function shoot({ from, to, speed = 40, radius = 5, damage = 30, kind = 'orb', ...opts }) {
    const dist = from.distanceTo(to);
    const dur = Math.max(0.1, dist / speed);
    st.shots.push({ from: from.clone(), to: to.clone(), t: 0, dur, radius, damage, kind, opts });
    emit({ k: 'boss', b: id, e: 'shot', kind, f: from.toArray().map((v) => +v.toFixed(2)), to: to.toArray().map((v) => +v.toFixed(2)), d: +dur.toFixed(3), r: radius });
  }

  // contexto passado aos ataques
  const ctx = {
    id, st, S, model, life, grabber, hitArea, hitCone, shoot, socketPos, hurt, targets, attackSettings,
    view: null, // navegador: efeitos (bosses/index.js)
    get A() { return st.attack ? attackSettings[st.attack.def.id] : null; },
    get target() { return st.target; },
    fx: (e, data = {}) => emit({ k: 'boss', b: id, e, ...data }),
    endAt: (t) => { if (st.attack) st.attack.dur = t; },
    dmg: (x) => x,
  };

  // ---------- IA ----------
  function pickTarget() {
    let best = null, bd = S.aggroRange * S.aggroRange;
    for (const t of targets()) {
      if (!t.life.alive) continue;
      const d = t.character.position.distanceToSquared(st.pos);
      // fica no mesmo alvo se ele ainda estiver perto (não troca toda hora)
      const bias = st.target && t.id === st.target.id ? 0.6 : 1;
      if (d * bias < bd) { bd = d * bias; best = t; }
    }
    st.target = best;
  }

  function startAttack(i) {
    const a = ATT[i];
    st.attack = { i, def: a, t: 0, dur: a.dur, side: (st.side = -st.side), fired: new Set(), data: {} };
    if (st.target) st.aim.copy(st.target.character.position);
    a.start?.(ctx);
  }

  function chooseAttack(dist) {
    const opts = [];
    let sum = 0;
    ATT.forEach((a, i) => {
      const A = attackSettings[a.id];
      if (!A || !A.enabled || a.auto === false || (st.cds[a.id] || 0) > 0) return;
      if (dist < A.minRange * S.scale || dist > A.maxRange * S.scale) return;
      opts.push([i, A.weight]); sum += A.weight;
    });
    if (!opts.length) return -1;
    let r = Math.random() * sum;
    for (const [i, w] of opts) { r -= w; if (r <= 0) return i; }
    return opts[opts.length - 1][0];
  }

  function turnTo(x, z, dt, rate = S.turnRate) {
    const want = Math.atan2(x - st.pos.x, z - st.pos.z);
    const d = wrap(want - st.facing);
    const step = rate * speedMul() * dt;
    st.facing += Math.abs(d) < step ? d : Math.sign(d) * step;
    return Math.abs(d);
  }

  function simulate(dt) {
    st.t += dt;
    for (const k in st.cds) st.cds[k] = Math.max(0, st.cds[k] - dt);
    // fúria
    if (!st.enraged && life.alive && life.hp / life.maxHp <= S.enrageAt) {
      st.enraged = true;
      emit({ k: 'boss', b: id, e: 'enrage' });
      st.pendingRoar = true; // ruge quando terminar o ataque atual
    }
    if (st.mode === 'dead') { st.deadT += dt; if (st.deadT >= S.corpseTime + 3) st.gone = true; grabber.drop(); return; }
    if (st.mode === 'intro') {
      const r = ATT.findIndex((a) => a.id === 'roar');
      st.mode = 'attack';
      if (r >= 0) startAttack(r); else st.mode = 'idle';
    }
    pickTarget();
    const tg = st.target;
    const tp = tg ? tg.character.position : null;
    const dist = tp ? Math.hypot(tp.x - st.pos.x, tp.z - st.pos.z) : Infinity;

    let want = 0;
    if (st.attack) {
      const a = st.attack, ad = a.def;
      const sp = S.attackSpeed * speedMul();
      a.t += dt * sp;
      // vira para o alvo até o ponto de travar (a.def.track)
      if (tp && a.t < (ad.trackUntil ?? 0.5)) turnTo(tp.x, tp.z, dt, S.turnRate * (ad.turnMul ?? 1.5));
      ad.update?.(ctx, a.t, dt * sp);
      for (const [at, fn] of ad.events || []) {
        if (a.t >= at && !a.fired.has(at)) { a.fired.add(at); fn(ctx); }
      }
      // ataque pode empurrar o corpo para frente (avanço)
      const lunge = ad.lunge?.(a.t) || 0;
      if (lunge) { st.vel.x = Math.sin(st.facing) * lunge * S.scale; st.vel.z = Math.cos(st.facing) * lunge * S.scale; }
      else st.vel.multiplyScalar(Math.exp(-8 * dt));
      if (a.t >= a.dur) {
        st.cds[ad.id] = attackSettings[ad.id]?.cooldown ?? 3;
        ad.end?.(ctx);
        grabber.drop();
        st.attack = null;
        st.rest = S.restTime / speedMul();
      }
    } else if (tg) {
      st.rest -= dt;
      const ang = turnTo(tp.x, tp.z, dt);
      const roar = st.pendingRoar ? ATT.findIndex((a) => a.id === 'roar') : -1;
      st.pendingRoar = false;
      const i = roar >= 0 ? roar : st.rest <= 0 && ang < 0.6 ? chooseAttack(dist) : -1;
      if (i >= 0) startAttack(i);
      else if (dist > S.stopDistance * S.scale) want = S.speed * speedMul() * S.scale * (ang > 1.2 ? 0.25 : 1);
      st.mode = st.attack ? 'attack' : want > 0 ? 'move' : 'idle';
    } else st.mode = 'idle';
    if (st.attack) st.mode = 'attack';

    if (!st.attack) {
      const k = 1 - Math.exp(-3 * dt);
      st.vel.x += (Math.sin(st.facing) * want - st.vel.x) * k;
      st.vel.z += (Math.cos(st.facing) * want - st.vel.z) * k;
    }
    st.pos.x += (st.vel.x + st.knock.x) * dt;
    st.pos.z += (st.vel.z + st.knock.z) * dt;
    st.knock.multiplyScalar(Math.exp(-3 * dt));
    st.pos.x = THREE.MathUtils.clamp(st.pos.x, -WORLD_HALF, WORLD_HALF);
    st.pos.z = THREE.MathUtils.clamp(st.pos.z, -WORLD_HALF, WORLD_HALF);
    st.pos.y = terrainHeight(st.pos.x, st.pos.z);

    // projéteis
    for (let i = st.shots.length - 1; i >= 0; i--) {
      const s = st.shots[i];
      s.t += dt;
      if (s.t < s.dur) continue;
      st.shots.splice(i, 1);
      hitArea(s.to, s.radius, s.damage, { sphere: s.opts.sphere ?? true, falloff: 0.45, up: 8, knock: 16, stun: 0.8 });
      emit({ k: 'boss', b: id, e: 'boom', kind: s.kind, at: s.to.toArray().map((v) => +v.toFixed(2)), r: s.radius });
    }
    grabber.update(dt);
  }

  function die() {
    if (st.mode === 'dead') return;
    st.mode = 'dead'; st.deadT = 0;
    if (st.attack) { st.attack.def.end?.(ctx); st.attack = null; }
    grabber.drop();
    emit({ k: 'boss', b: id, e: 'die' });
  }

  // ---------- pose ----------
  const pose = { cur: null };
  function applyPose(dt) {
    model.root.position.copy(st.pos);
    model.root.rotation.y = st.facing;
    model.root.scale.setScalar(S.scale);
    const spd = Math.hypot(st.vel.x, st.vel.z) / Math.max(0.1, S.scale);
    st.phase += dt * (0.4 + spd * 0.55);
    let p = def.locomotion(st, spd);
    if (st.attack) {
      const a = st.attack;
      const ap = a.def.pose(a.t, ctx, a);
      const w = Math.min(1, a.t / 0.25, Math.max(0, a.dur - a.t) / 0.35);
      p = mixPose(p, ap, smooth(Math.max(0, Math.min(1, w))));
    }
    if (st.mode === 'dead') p = def.deathPose(st.deadT, p);
    model.apply(p);
    // modelo importado (editor → Criaturas do jogo): st.skin é ligado pelo navegador (main.js)
    if (st.skin) {
      const a = st.attack;
      const slot = st.mode === 'dead' ? 'death' : st.mode === 'intro' || a?.def?.id === 'roar' ? 'intro' : a ? 'attack' : spd > 0.3 ? 'walk' : 'idle';
      st.skin.update(dt, slot, { speed: slot === 'walk' ? Math.max(0.6, Math.min(1.8, spd / Math.max(0.5, S.speed))) : 1 });
    }
    model.root.updateMatrixWorld(true);
    collider.x = st.mode === 'dead' ? 1e6 : st.pos.x; collider.z = st.pos.z;
    collider.r = def.colliderRadius * S.scale; collider.h = def.height * S.scale;
  }

  function update(dt) {
    if (!remote) simulate(dt);
    applyPose(dt);
  }

  // ---------- rede ----------
  const r3 = (v) => Math.round(v * 1000) / 1000;
  function netState() {
    const a = st.attack;
    return [r3(st.pos.x), r3(st.pos.y), r3(st.pos.z), r3(st.facing), MODES.indexOf(st.mode), a ? a.i : -1, a ? r3(a.t) : 0, a ? r3(a.dur) : 0,
      r3(st.aim.x), r3(st.aim.y), r3(st.aim.z), st.enraged ? 1 : 0, a ? a.side : 1, r3(st.deadT), Math.round(life.hp), Math.round(life.maxHp),
      r3(st.vel.x), r3(st.vel.z)];
  }
  function applyNet(A, B, k, dt) {
    const L = (i) => A[i] + (B[i] - A[i]) * k;
    st.pos.set(L(0), L(1), L(2));
    st.facing = A[3] + wrap(B[3] - A[3]) * k;
    st.mode = MODES[B[4]] || 'idle';
    const ai = B[5];
    if (ai >= 0 && ATT[ai]) {
      if (!st.attack || st.attack.i !== ai || B[6] < st.attack.t - 0.3) st.attack = { i: ai, def: ATT[ai], t: B[6], dur: B[7], side: B[12], fired: new Set(), data: {} };
      // tempo do ataque: o da foto mais nova (interpolado quando dá)
      st.attack.t = A[5] === ai ? L(6) : B[6];
      st.attack.dur = B[7]; st.attack.side = B[12];
    } else st.attack = null;
    st.aim.set(B[8], B[9], B[10]);
    st.enraged = !!B[11];
    st.deadT = L(13);
    st.vel.set(B[16], 0, B[17]);
    applyPose(dt);
  }

  function dispose() {
    scene.remove(model.root);
    const i = colliders.indexOf(collider);
    if (i >= 0) colliders.splice(i, 1);
    health.unregister(life);
    grabber.drop();
  }

  return { id, def, settings: S, attackSettings, st, model, life, grabber, ctx, update, netState, applyNet, dispose, socketPos, applyPose,
    get gone() { return st.gone; } };
}
