import * as THREE from 'three';
import { terrainHeight, WORLD_HALF } from '../terrain.js';
import { pushOut, nearby } from '../collision.js';

// ---------------------------------------------------------------------------
// Uma criatura do catálogo: IA, movimento, ataques (hitboxes e projéteis), vida.
// Só simulação (sem modelo, sem navegador): roda no jogo solo e no servidor.
// No multiplayer o navegador não simula: recebe o estado (applyNet) e o desenho (view.js) segue.
//
//   const c = createCreature(def, { id, colliders, health, emit, targets, position, facing, remote })
//   c.update(dt) · c.netState() · c.applyNet(A, B, k) · c.dispose() · c.gone
// targets() → [{ id, life, fighter, character }]  quem ela pode atacar (jogadores)
// emit(ev)  → eventos { k: 'cr', c: id, e: 'hurt' | 'shot' | 'boom' | 'die' | 'title' | 'enrage', ... }
// ---------------------------------------------------------------------------
export const MODES = ['idle', 'walk', 'run', 'attack', 'hurt', 'alert', 'dead', 'flee', 'return'];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

// ponto relativo à criatura (x direita, y cima, z frente) → mundo
export function localToWorld(pos, facing, x, y, z, out = new THREE.Vector3()) {
  const s = Math.sin(facing), c = Math.cos(facing);
  // frente = (sin f, cos f); direita = (-cos f, sin f) (mesma convenção do jogador: olha para +Z com facing 0)
  return out.set(pos.x + s * z - c * x, pos.y + y, pos.z + c * z + s * x);
}
// distância de um ponto até o corpo (cápsula vertical) de um alvo
function distToBody(p, base, height, radius) {
  const y = Math.max(base.y + radius, Math.min(base.y + height - radius, p.y));
  return Math.max(0, Math.hypot(p.x - base.x, p.y - y, p.z - base.z) - radius);
}
// posição de um ataque melee: hitbox h na fração k do ataque
export function hitboxAt(h, k) {
  if (!h.sweep) return [h.x, h.y, h.z];
  const u = Math.max(0, Math.min(1, (k - h.from) / Math.max(1e-4, h.to - h.from)));
  return [h.x + (h.x2 - h.x) * u, h.y + (h.y2 - h.y) * u, h.z + (h.z2 - h.z) * u];
}

export function createCreature(def, { id, colliders, health, emit = () => {}, targets = () => [], position, facing = 0, remote = false, spawnId = null, home = null }) {
  const S = def.stats, B = def.boss, BD = def.body, ATT = def.attacks;
  const st = {
    pos: new THREE.Vector3(position.x, terrainHeight(position.x, position.z), position.z),
    home: new THREE.Vector3(home?.x ?? position.x, 0, home?.z ?? position.z),
    vel: new THREE.Vector3(), knock: new THREE.Vector3(), facing,
    mode: 'idle', speed: 0,
    attack: null,     // { i, def, t, dur, hit: Set, fired }
    cds: {}, rest: 0.5, target: null, provoked: 0, fleeT: 0, hurtT: 0, alertT: 0, seen: false,
    wanderTo: null, wanderWait: Math.random() * S.wanderPause, enraged: false, deadT: 0, gone: false,
    shots: [], titled: false,
  };

  // corpo para o jogador não atravessar
  const collider = { x: st.pos.x, z: st.pos.z, r: BD.radius, h: BD.height, dyn: true, creature: true };
  if (BD.solid) colliders.push(collider);

  const life = health.register({
    kind: 'creature', name: def.name, maxHp: S.hp, pos: st.pos, height: BD.height, radius: BD.radius,
    getMaxHp: () => S.hp, getRoot: () => null, active: () => !st.gone,
    noRespawn: true, noDeathFx: true, boss: !!B.enabled,
    knock: (vx, vy, vz) => { const k = 1 - Math.min(1, S.knockResist); st.knock.x += vx * k; st.knock.z += vz * k; if (st.pos.y > terrainHeight(st.pos.x, st.pos.z) + 0.05) st.vy = vy * k; },
    onDeath() { die(); },
    onRevive() { st.mode = 'idle'; st.deadT = 0; st.gone = false; },
  });
  life.netId = 'C' + id;

  const enrageMul = () => (st.enraged ? B.enrageSpeed : 1);
  const dmgMul = () => S.damage * (st.enraged ? B.enrageDamage : 1);

  // ---------- dano nos alvos ----------
  function hurt(t, damage, kx, kz, up, stun) {
    health.damage(t.life, damage * dmgMul(), { dk: 1 });
    if (t.life.alive) t.fighter?.hurt({ stun, heavy: stun > 0.5, up }, kx, kz, null);
    emit({ k: 'cr', c: id, e: 'hurt', t: t.id, kx: +kx.toFixed(2), kz: +kz.toFixed(2), up: +up.toFixed(2), st: +stun.toFixed(2) });
  }
  // acerta quem estiver encostando na esfera (centro p, raio r); devolve quantos
  function hitSphere(p, r, A, from, already = null) {
    let n = 0;
    for (const t of targets()) {
      const L = t.life, ch = t.character;
      if (!L.alive || ch.heldBy || (already && already.has(t.id))) continue;
      if (distToBody(p, ch.position, L.height || 1.8, L.radius || 0.4) > r) continue;
      if (t.fighter?.iframes > 0) { emit({ k: 'cr', c: id, e: 'evade', t: t.id }); continue; }
      let nx = ch.position.x - from.x, nz = ch.position.z - from.z;
      const d = Math.hypot(nx, nz) || 1; nx /= d; nz /= d;
      hurt(t, A.damage, nx * A.knock, nz * A.knock, A.up, A.stun);
      already?.add(t.id);
      n++;
    }
    return n;
  }

  // ---------- IA ----------
  function nearestTarget(range) {
    let best = null, bd = range * range;
    for (const t of targets()) {
      if (!t.life.alive) continue;
      const d = t.character.position.distanceToSquared(st.pos);
      const bias = st.target && t.id === st.target.id ? 0.6 : 1; // não troca de alvo toda hora
      if (d * bias < bd) { bd = d * bias; best = t; }
    }
    return best;
  }
  function turnTo(x, z, dt, rate = S.turnRate) {
    const d = wrap(Math.atan2(x - st.pos.x, z - st.pos.z) - st.facing);
    const step = rate * enrageMul() * dt;
    st.facing = wrap(st.facing + (Math.abs(d) < step ? d : Math.sign(d) * step));
    return Math.abs(d);
  }
  function chooseAttack(dist) {
    let sum = 0;
    const opts = [];
    ATT.forEach((a, i) => {
      if (!a.enabled || (st.cds[a.id] || 0) > 0 || dist < a.minRange || dist > a.maxRange) return;
      opts.push([i, a.weight]); sum += Math.max(0, a.weight);
    });
    if (!opts.length || sum <= 0) return -1;
    let r = Math.random() * sum;
    for (const [i, w] of opts) { r -= w; if (r <= 0) return i; }
    return opts[opts.length - 1][0];
  }
  const maxReach = () => ATT.reduce((m, a) => (a.enabled ? Math.max(m, a.maxRange) : m), 0);
  // chega perto o bastante para o ataque de menor alcance (senão pararia fora do alcance)
  const stopAt = () => { let m = Infinity; for (const a of ATT) if (a.enabled) m = Math.min(m, a.maxRange); return Math.max(0.3, Math.min(S.stopDistance, m - 0.25)); };
  function startAttack(i) {
    const a = ATT[i];
    st.attack = { i, def: a, t: 0, dur: a.dur, hit: new Set(), fired: false };
  }
  function endAttack() {
    const a = st.attack;
    if (!a) return;
    st.cds[a.def.id] = a.def.cooldown;
    st.attack = null;
    st.rest = S.restTime / enrageMul();
  }

  function stepAttack(dt) {
    const a = st.attack, A = a.def;
    a.t += dt * A.speed * S.attackSpeed * enrageMul();
    const k = a.t / a.dur;
    const tp = st.target?.character.position;
    if (tp && k < A.trackUntil) turnTo(tp.x, tp.z, dt, S.turnRate * 1.5);
    // avanço
    const lunging = A.lunge > 0 && k >= A.lungeFrom && k <= A.lungeTo;
    if (lunging) { st.vel.x = Math.sin(st.facing) * A.lunge; st.vel.z = Math.cos(st.facing) * A.lunge; }
    else st.vel.multiplyScalar(Math.exp(-10 * dt));
    if (A.kind === 'melee') {
      for (const h of A.hitboxes) {
        if (k < h.from || k > h.to) continue;
        const [x, y, z] = hitboxAt(h, k);
        localToWorld(st.pos, st.facing, x, y, z, _v);
        hitSphere(_v, h.r, A, st.pos, A.hitOnce ? a.hit : null);
      }
    } else if (!a.fired && k >= A.fireAt) {
      a.fired = true;
      fire(A);
    }
    if (a.t >= a.dur) endAttack();
  }

  // ---------- projéteis ----------
  let nextShot = 1;
  function fire(A) {
    const from = localToWorld(st.pos, st.facing, A.from.x, A.from.y, A.from.z, new THREE.Vector3());
    const t = st.target;
    const to = t ? _w.set(t.character.position.x, t.character.position.y + (t.life.height || 1.8) * 0.55, t.character.position.z)
      : localToWorld(st.pos, st.facing, 0, A.from.y, A.projRange, _w);
    const dir = to.clone().sub(from).normalize();
    const s = { n: nextShot++, A, pos: from, dir, dist: 0 };
    st.shots.push(s);
    emit({ k: 'cr', c: id, e: 'shot', n: s.n, f: from.toArray().map((v) => +v.toFixed(2)), d: dir.toArray().map((v) => +v.toFixed(3)),
      sp: A.projSpeed, r: A.projRadius, rg: A.projRange, col: A.color });
  }
  function stepShots(dt) {
    for (let i = st.shots.length - 1; i >= 0; i--) {
      const s = st.shots[i], A = s.A;
      const step = A.projSpeed * dt;
      s.pos.addScaledVector(s.dir, step);
      s.dist += step;
      let boom = s.dist >= A.projRange || s.pos.y < terrainHeight(s.pos.x, s.pos.z);
      if (!boom) {
        for (const t of targets()) {
          if (!t.life.alive) continue;
          if (distToBody(s.pos, t.character.position, t.life.height || 1.8, t.life.radius || 0.4) <= A.projRadius) { boom = true; break; }
        }
      }
      if (!boom) continue;
      st.shots.splice(i, 1);
      hitSphere(s.pos, Math.max(A.projRadius, A.blast), A, s.pos);
      emit({ k: 'cr', c: id, e: 'boom', n: s.n, at: s.pos.toArray().map((v) => +v.toFixed(2)), r: Math.max(A.projRadius, A.blast), col: A.color });
    }
  }

  // ---------- passo ----------
  function simulate(dt) {
    for (const k in st.cds) st.cds[k] = Math.max(0, st.cds[k] - dt);
    if (st.mode === 'dead') { st.deadT += dt; st.vel.set(0, 0, 0); if (st.deadT >= S.corpseTime) st.gone = true; return; }
    stepShots(dt);
    // preso (combat/hold.js): quem prende move st.pos; ela fica se debatendo, sem atacar
    if (life.held) { st.attack = null; st.vel.set(0, 0, 0); st.knock.set(0, 0, 0); st.vy = 0; st.mode = 'hurt'; st.speed = 0; return; }
    if (B.enabled && !st.enraged && B.enrageAt > 0 && life.hp / life.maxHp <= B.enrageAt) {
      st.enraged = true;
      emit({ k: 'cr', c: id, e: 'enrage' });
    }
    st.provoked = Math.max(0, st.provoked - dt);
    st.fleeT = Math.max(0, st.fleeT - dt);
    const homeD = Math.hypot(st.pos.x - st.home.x, st.pos.z - st.home.z);
    let want = 0, wantMode = 'idle', goal = null;

    if (st.hurtT > 0) {
      st.hurtT -= dt;
      st.mode = 'hurt';
      st.vel.multiplyScalar(Math.exp(-10 * dt));
      return move(dt, 0);
    }
    if (st.attack) { st.mode = 'attack'; stepAttack(dt); return move(dt, 0, true); }

    // voltando para casa (longe demais): ignora todo mundo e se cura ao chegar
    if (st.mode === 'return') {
      if (homeD < 1.5) { st.mode = 'idle'; health.heal(life, life.maxHp); }
      else { goal = st.home; want = S.runSpeed; wantMode = 'return'; }
    }
    if (st.mode !== 'return') {
      // alvo
      const calm = S.behavior === 'passive' || (S.behavior === 'neutral' && st.provoked <= 0);
      const range = st.target ? Math.max(S.aggroRange * 1.5, maxReach() + 2) : S.aggroRange;
      st.target = calm && !(S.behavior === 'passive' && st.fleeT > 0) ? null : nearestTarget(st.provoked > 0 ? Math.max(range, 40) : range);
      if (S.leashRange > 0 && homeD > S.leashRange) { st.target = null; st.mode = 'return'; goal = st.home; want = S.runSpeed; wantMode = 'return'; }
      const lowHp = S.fleeHp > 0 && life.hp / life.maxHp <= S.fleeHp;
      const tg = st.target, tp = tg?.character.position;
      if (st.mode === 'return') { /* já decidido */ }
      else if (tg && (S.behavior === 'passive' || lowHp)) {
        // foge: corre para longe do alvo
        goal = _w.set(st.pos.x * 2 - tp.x, 0, st.pos.z * 2 - tp.z);
        want = S.runSpeed; wantMode = 'flee';
      } else if (tg) {
        if (!st.seen) {
          st.seen = true;
          const al = def.anims.alert && def.clips?.[def.anims.alert];
          if (al) st.alertT = al;
          if (B.enabled && !st.titled) { st.titled = true; emit({ k: 'cr', c: id, e: 'title' }); }
        }
        if (st.alertT > 0) { st.alertT -= dt; turnTo(tp.x, tp.z, dt); st.mode = 'alert'; return move(dt, 0); }
        const dist = Math.hypot(tp.x - st.pos.x, tp.z - st.pos.z);
        const ang = turnTo(tp.x, tp.z, dt);
        st.rest -= dt;
        const i = st.rest <= 0 && ang < 0.6 ? chooseAttack(dist) : -1;
        if (i >= 0) { startAttack(i); st.mode = 'attack'; return move(dt, 0, true); }
        if (dist > stopAt()) { goal = tp; want = S.runSpeed * (ang > 1.2 ? 0.3 : 1); wantMode = 'run'; }
      } else {
        st.seen = false; st.alertT = 0;
        // passeia perto de casa
        if (S.wander > 0) {
          if (!st.wanderTo) {
            st.wanderWait -= dt;
            if (st.wanderWait <= 0) {
              const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * S.wander;
              st.wanderTo = new THREE.Vector3(st.home.x + Math.sin(a) * r, 0, st.home.z + Math.cos(a) * r);
            }
          } else if (Math.hypot(st.wanderTo.x - st.pos.x, st.wanderTo.z - st.pos.z) < 0.6 || (st.stuckT || 0) > 2.5) {
            st.wanderTo = null; st.stuckT = 0; st.wanderWait = S.wanderPause * (0.5 + Math.random());
          } else { goal = st.wanderTo; want = S.walkSpeed; wantMode = 'walk'; }
        } else if (homeD > 1) { goal = st.home; want = S.walkSpeed; wantMode = 'walk'; }
      }
    }
    if (goal && want > 0) {
      const ang = turnTo(goal.x, goal.z, dt);
      if (ang > 1.4) want *= 0.25;
    }
    st.mode = want > 0 ? wantMode : 'idle';
    return move(dt, want * enrageMul());
  }

  function move(dt, want, keepVel = false) {
    if (!keepVel) {
      const k = 1 - Math.exp(-6 * dt);
      st.vel.x += (Math.sin(st.facing) * want - st.vel.x) * k;
      st.vel.z += (Math.cos(st.facing) * want - st.vel.z) * k;
    }
    const ox = st.pos.x, oz = st.pos.z;
    st.pos.x += (st.vel.x + st.knock.x) * dt;
    st.pos.z += (st.vel.z + st.knock.z) * dt;
    st.knock.multiplyScalar(Math.exp(-4 * dt));
    // não entra dentro dos jogadores (empurra a si mesma para fora)
    for (const t of targets()) {
      if (!t.life.alive) continue;
      const p = t.character.position, min = BD.radius + (t.life.radius || 0.4);
      const dx = st.pos.x - p.x, dz = st.pos.z - p.z, d = Math.hypot(dx, dz);
      if (d < min && d > 1e-4 && Math.abs(p.y - st.pos.y) < BD.height) { st.pos.x = p.x + (dx / d) * min; st.pos.z = p.z + (dz / d) * min; }
    }
    // casas, pedras, árvores...
    for (const c of nearby(colliders, st.pos.x, st.pos.z, BD.radius + 1.5)) {
      if (c === collider || c.low || c.creature) continue;
      pushOut(st.pos, BD.radius, c);
    }
    st.pos.x = THREE.MathUtils.clamp(st.pos.x, -WORLD_HALF, WORLD_HALF);
    st.pos.z = THREE.MathUtils.clamp(st.pos.z, -WORLD_HALF, WORLD_HALF);
    // no chão; solta no ar (ex.: presa e arremessada): cai
    const gy = terrainHeight(st.pos.x, st.pos.z);
    if (st.pos.y > gy + 0.02) { st.vy = (st.vy || 0) - 25 * dt; st.pos.y = Math.max(gy, st.pos.y + st.vy * dt); }
    else { st.pos.y = gy; st.vy = 0; }
    const moved = Math.hypot(st.pos.x - ox, st.pos.z - oz) / Math.max(dt, 1e-4);
    st.speed = moved;
    st.stuckT = want > 0.5 && moved < want * 0.2 ? (st.stuckT || 0) + dt : 0;
  }

  function die() {
    if (st.mode === 'dead') return;
    st.mode = 'dead'; st.deadT = 0; st.attack = null; st.hurtT = 0; st.shots.length = 0;
    emit({ k: 'cr', c: id, e: 'die' });
  }
  // levou um golpe (o sistema chama pelo health.on('damage'))
  function onHurt(amount) {
    if (st.mode === 'dead' || remote) return;
    st.provoked = 12;
    if (S.behavior === 'passive') st.fleeT = 6;
    if (st.mode === 'return') st.mode = 'idle';
    // boss e quem está atacando não param (só os pequenos levam "susto")
    if (S.hurtStun > 0 && !B.enabled && !st.attack && amount > 0) st.hurtT = S.hurtStun;
  }

  function syncCollider() {
    collider.x = st.mode === 'dead' || st.gone ? 1e6 : st.pos.x;
    collider.z = st.pos.z; collider.r = BD.radius; collider.h = BD.height;
  }
  function update(dt) {
    if (!remote) simulate(dt);
    syncCollider();
  }

  // ---------- rede ----------
  const r2 = (v) => Math.round(v * 100) / 100;
  function netState() {
    const a = st.attack;
    return [r2(st.pos.x), r2(st.pos.y), r2(st.pos.z), r2(st.facing), MODES.indexOf(st.mode), a ? a.i : -1, a ? r2(a.t) : 0,
      r2(st.speed), st.enraged ? 1 : 0, r2(st.deadT), Math.round(life.hp), Math.round(life.maxHp)];
  }
  function applyNet(A, Bs, k) {
    const L = (i) => A[i] + (Bs[i] - A[i]) * k;
    st.pos.set(L(0), L(1), L(2));
    st.facing = A[3] + wrap(Bs[3] - A[3]) * k;
    st.mode = MODES[Bs[4]] || 'idle';
    const ai = Bs[5];
    if (ai >= 0 && ATT[ai]) {
      if (!st.attack || st.attack.i !== ai || Bs[6] < st.attack.t - 0.2) st.attack = { i: ai, def: ATT[ai], t: Bs[6], dur: ATT[ai].dur, hit: null, fired: true };
      st.attack.t = A[5] === ai ? L(6) : Bs[6];
    } else st.attack = null;
    st.speed = L(7);
    st.enraged = !!Bs[8];
    st.deadT = L(9);
    syncCollider();
  }

  function dispose() {
    const i = colliders.indexOf(collider);
    if (i >= 0) colliders.splice(i, 1);
    health.unregister(life);
  }

  return { id, def, st, life, spawnId, update, onHurt, netState, applyNet, dispose, collider,
    get gone() { return st.gone; } };
}
