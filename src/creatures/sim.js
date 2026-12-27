import * as THREE from 'three';
import { terrainHeight, WORLD_HALF, WORLD_ZMAX } from '../terrain.js';
import { pushOut, nearby } from '../collision.js';
import { flyMove } from '../combat/fly.js';
import { stopShot } from '../powers/barrier.js';
import { pinned, sealed } from '../combat/press.js';

// ---------------------------------------------------------------------------
// Uma criatura do catálogo: IA, movimento, ataques (hitboxes e projéteis), vida.
// Só simulação (sem modelo, sem navegador): roda no jogo solo e no servidor.
// No multiplayer o navegador não simula: recebe o estado (applyNet) e o desenho (view.js) segue.
//
//   const c = createCreature(def, { id, colliders, health, emit, targets, position, facing, remote })
//   c.update(dt) · c.netState() · c.applyNet(A, B, k) · c.dispose() · c.gone
// targets() → [{ id, life, fighter, character }]  quem ela pode atacar (jogadores)
// emit(ev)  → eventos { k: 'cr', c: id, e: 'hurt' | 'shot' | 'boom' | 'die' | 'title' | 'enrage' | 'cast' | 'rel' | 'dodge', ... }
// power     → { cast(id, opts) → true se lançou, release(caster, id) }  poderes elementais (ataque kind 'power')
// c.caster  → "corpo" que o sistema de poderes usa para lançar (posição, virada, mão)
// c.alert() → chamada para a luta (outra criatura perto foi atacada)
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

export function createCreature(def, { id, colliders, health, emit = () => {}, targets = () => [], position, facing = 0, remote = false, spawnId = null, home = null, power = null }) {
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
    dodgeT: 0, dodgeDir: 0, seenMove: null, strafeT: 0, strafeSide: 0,
  };

  // corpo para o jogador não atravessar
  const collider = { x: st.pos.x, z: st.pos.z, r: BD.radius, h: BD.height, dyn: true, creature: true };
  if (BD.solid) colliders.push(collider);

  const life = health.register({
    kind: 'creature', typeId: 'creature:' + def.id, name: def.name, maxHp: S.hp, pos: st.pos, height: BD.height, radius: BD.radius,
    getMaxHp: () => S.hp, getRoot: () => null, active: () => !st.gone,
    noRespawn: true, noDeathFx: true, boss: !!B.enabled,
    // arremessada por um lutador: voa em arco até cair (sem atrito do empurrão comum)
    fling: (vx, vy, vz) => { st.flingV = { x: vx, z: vz }; st.vy = vy; st.pos.y = Math.max(st.pos.y, terrainHeight(st.pos.x, st.pos.z)) + 0.1; st.flingT = 0; st.attack = null; },
    knock: (vx, vy, vz) => { const k = 1 - Math.min(1, S.knockResist); st.knock.x += vx * k; st.knock.z += vz * k; if (st.pos.y > terrainHeight(st.pos.x, st.pos.z) + 0.05) st.vy = vy * k; },
    onDeath() { die(); },
    onRevive() { st.mode = 'idle'; st.deadT = 0; st.gone = false; },
  });
  life.netId = 'C' + id;
  life.attrs = () => S;
  Object.defineProperty(life, 'knockResist', { configurable: true, get: () => S.knockResist }); // quem tem muito não é engolido (combat/slow.js)

  // "corpo" para os poderes elementais (powers/index.js castRemote): o mesmo formato do jogador
  const caster = {
    position: st.pos, velocity: st.vel, creature: true, heldBy: null, action: null, model: null, selfCollider: collider,
    get facing() { return st.facing; }, set facing(v) { /* a IA decide a virada */ },
    // a pose vem da animação do ataque; a ação só existe para os poderes que conferem player.action
    playAction(o) { const act = { ...o, t: 0 }; caster.action = act; return act; },
    handPos(side = 'R', out = new THREE.Vector3()) {
      const f = st.attack?.def.from || { x: 0.3, y: BD.height * 0.6, z: BD.radius + 0.3 };
      return localToWorld(st.pos, st.facing, side === 'L' ? -f.x : f.x, f.y, f.z, out);
    },
  };

  const enrageMul = () => (st.enraged ? B.enrageSpeed : 1);
  const dmgMul = () => S.damage * (st.enraged ? B.enrageDamage : 1) * (health.might?.(life) ?? 1); // might: enfraquecida

  // ---------- dano nos alvos ----------
  function hurt(t, damage, kx, kz, up, stun) {
    if (t.life.ward?.block && health.guarded(t.life, life, damage * dmgMul())) return; // campo protetor (powers/custom/field.js)
    health.damage(t.life, damage * dmgMul(), { dk: 1 });
    const held = t.fighter?.staggers ? !t.fighter.staggers(damage, life, stun > 0.5) : false; // a barra de resistência dele aguentou
    if (t.life.alive && !held) t.fighter?.hurt({ stun, heavy: stun > 0.5, up }, kx, kz, null);
    emit({ k: 'cr', c: id, e: 'hurt', t: t.id, ...(held ? { hd: 1 } : {}), kx: +kx.toFixed(2), kz: +kz.toFixed(2), up: +up.toFixed(2), st: +stun.toFixed(2) });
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
    const seal = sealed(life); // esmagada pela gravidade: só golpes de perto
    ATT.forEach((a, i) => {
      if (seal && a.kind !== 'melee') return;
      if (!a.enabled || (st.cds[a.id] || 0) > 0 || dist < a.minRange || dist > a.maxRange) return;
      let w = Math.max(0, a.weight);
      if (S.smartPick) {
        // prefere o ataque feito para essa distância (meio da faixa mín..máx)
        const mid = (a.minRange + a.maxRange) / 2, span = (a.maxRange - a.minRange) / 2 + 0.5, x = (dist - mid) / span;
        w *= 0.4 + 1 / (1 + x * x);
      }
      opts.push([i, w]); sum += w;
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
    if (a.def.kind === 'power') { releasePower(); caster.action = null; } // poderes seguráveis (Tornado...) param no fim do ataque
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
    const lunging = !pinned(life) && A.lunge > 0 && k >= A.lungeFrom && k <= A.lungeTo;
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
      if (A.kind === 'power') firePower(A); else fire(A);
    }
    if (a.t >= a.dur) endAttack();
  }

  // ---------- mira ----------
  // centro do corpo do alvo; com "lead", onde ele vai estar quando o tiro chegar
  function aimPoint(t, speed, out) {
    const p = t.character.position, v = t.character.velocity;
    out.set(p.x, p.y + (t.life.height || 1.8) * 0.55, p.z);
    if (S.lead > 0 && v && speed > 0) {
      const tt = Math.min(1.5, Math.hypot(p.x - st.pos.x, p.z - st.pos.z) / speed) * S.lead;
      out.x += v.x * tt; out.z += v.z * tt;
    }
    return out;
  }

  // ---------- poderes elementais ----------
  const POWER_SPEED = 30; // m/s (para a mira adiantada; os poderes têm velocidades parecidas)
  const r3 = (v) => Math.round(v * 1000) / 1000;
  function firePower(A) {
    if (!A.power || !power?.cast) return;
    const t = st.target;
    const from = localToWorld(st.pos, st.facing, A.from.x, A.from.y, A.from.z, new THREE.Vector3());
    const to = t ? aimPoint(t, POWER_SPEED, new THREE.Vector3()) : localToWorld(st.pos, st.facing, 0, A.from.y, 20, new THREE.Vector3());
    const dir = to.clone().sub(from).normalize();
    const scale = { dmg: dmgMul() / (health.might?.(life) || 1), size: 1 }; // o enfraquecimento entra na hora do dano (powers/index.js)
    // mira viva (poderes que seguem a mira enquanto duram, ex.: Tornado): continua no alvo
    const aimRay = () => {
      const tg = st.target;
      if (!tg) return null;
      const o = from.clone().set(st.pos.x, st.pos.y + BD.height * 0.8, st.pos.z);
      return { origin: o, dir: aimPoint(tg, POWER_SPEED, new THREE.Vector3()).sub(o).normalize() };
    };
    if (power.cast(A.power, { caster, casterLife: life, aim: to.toArray(), dir: dir.toArray(), scale, aimRay })) {
      st.casting = A.power;
      emit({ k: 'cr', c: id, e: 'cast', id: A.power, aim: to.toArray().map(r2), dir: dir.toArray().map(r3), b: +scale.dmg.toFixed(3) });
    }
  }
  function releasePower() {
    if (!st.casting) return;
    power?.release?.(caster, st.casting);
    emit({ k: 'cr', c: id, e: 'rel', id: st.casting });
    st.casting = null;
  }

  // ---------- projéteis ----------
  let nextShot = 1;
  function fire(A) {
    const from = localToWorld(st.pos, st.facing, A.from.x, A.from.y, A.from.z, new THREE.Vector3());
    const t = st.target;
    const to = t ? aimPoint(t, A.projSpeed, _w)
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
      if (!boom && stopShot(colliders, s.pos, A.projRadius, st.pos, (A.damage || 0) * dmgMul())) { // barreira de um poder (powers/barrier.js)
        st.shots.splice(i, 1);
        emit({ k: 'cr', c: id, e: 'boom', n: s.n, at: s.pos.toArray().map((v) => +v.toFixed(2)), r: A.projRadius, col: A.color });
        continue;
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
    if (st.attack && st.attack.def.kind !== 'melee' && sealed(life)) endAttack();
    if (pinned(life)) st.dodgeT = 0;
    st.provoked = Math.max(0, st.provoked - dt);
    st.fleeT = Math.max(0, st.fleeT - dt);
    const homeD = Math.hypot(st.pos.x - st.home.x, st.pos.z - st.home.z);
    let want = 0, wantMode = 'idle', goal = null, mdir = null; // mdir: anda nessa direção sem virar (recuar, de lado)

    if (st.hurtT > 0) {
      st.hurtT -= dt;
      st.mode = 'hurt';
      st.vel.multiplyScalar(Math.exp(-10 * dt));
      return move(dt, 0);
    }
    if (st.attack) { st.mode = 'attack'; stepAttack(dt); return move(dt, 0, true); }
    // esquiva: pulo rápido para o lado, ainda olhando o alvo
    if (st.dodgeT > 0) {
      st.dodgeT -= dt;
      const sp = S.runSpeed * 2.2;
      st.vel.x = Math.sin(st.dodgeDir) * sp; st.vel.z = Math.cos(st.dodgeDir) * sp;
      if (st.target) turnTo(st.target.character.position.x, st.target.character.position.z, dt);
      st.mode = 'run';
      return move(dt, 0, true);
    }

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
        const toT = Math.atan2(tp.x - st.pos.x, tp.z - st.pos.z);
        // o alvo começou um golpe perto: chance de esquivar (uma vez por golpe)
        const fm = tg.fighter?.move || null;
        if (fm !== st.seenMove) {
          st.seenMove = fm;
          if (fm && S.dodge > 0 && !pinned(life) && dist < 4.5 && Math.random() < S.dodge) {
            st.dodgeT = 0.32; st.dodgeDir = toT + (Math.random() < 0.5 ? 1 : -1) * (Math.PI / 2 + (Math.random() - 0.5) * 0.8);
            emit({ k: 'cr', c: id, e: 'dodge' });
            st.mode = 'run';
            return move(dt, 0, true);
          }
        }
        st.rest -= dt;
        const i = st.rest <= 0 && ang < 0.6 ? chooseAttack(dist) : -1;
        if (i >= 0) { startAttack(i); st.mode = 'attack'; return move(dt, 0, true); }
        const keep = S.keepDistance;
        if (keep > 0 && dist < keep * 0.75) {
          // perto demais (quem usa poderes): recua sem dar as costas
          mdir = toT + Math.PI; want = S.runSpeed * 0.75; wantMode = 'run';
        } else if (dist > (keep > 0 ? keep : stopAt())) { goal = tp; want = S.runSpeed * (ang > 1.2 ? 0.3 : 1); wantMode = 'run'; }
        else if (S.strafe > 0) {
          // esperando a recarga: anda de lado em volta do alvo (troca de lado às vezes ou se trombar)
          st.strafeT -= dt;
          if (st.strafeT <= 0) { st.strafeSide = Math.random() < S.strafe ? (Math.random() < 0.5 ? 1 : -1) : 0; st.strafeT = 1 + Math.random() * 2; }
          if ((st.stuckT || 0) > 0.5) { st.strafeSide = -st.strafeSide; st.stuckT = 0; }
          if (st.strafeSide) { mdir = toT + st.strafeSide * Math.PI / 2; want = S.walkSpeed; wantMode = 'walk'; }
        }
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
    return move(dt, want * enrageMul(), false, mdir);
  }

  function move(dt, want, keepVel = false, dirAng = null) {
    if (!keepVel) {
      const k = 1 - Math.exp(-6 * dt), fa = dirAng ?? st.facing;
      if (life.slow) { if ((life.slow.t -= dt) <= 0) life.slow = null; else want *= life.slow.k; } // lentidão (combat/slow.js)
      st.vel.x += (Math.sin(fa) * want - st.vel.x) * k;
      st.vel.z += (Math.cos(fa) * want - st.vel.z) * k;
    }
    const ox = st.pos.x, oz = st.pos.z;
    // no ar (arremessada, empurrada para cima, em cima de algo): voo com colisão de verdade (combat/fly.js):
    // paredes em qualquer altura, sem atravessar em alta velocidade, impacto ao bater forte e atravessa prédios
    if (st.flingV || st.pos.y > terrainHeight(st.pos.x, st.pos.z) + 0.02) {
      const fb = (st._fly ??= { pos: st.pos, vel: { x: 0, y: 0, z: 0 } });
      const hx = st.vel.x + st.knock.x + (st.flingV ? st.flingV.x : 0), hz = st.vel.z + st.knock.z + (st.flingV ? st.flingV.z : 0);
      st.vy = (st.vy || 0) - 25 * dt;
      fb.vel.x = hx; fb.vel.y = st.vy; fb.vel.z = hz;
      const fr = flyMove(fb, dt, colliders, { radius: BD.radius, crash: life.crash, ignore: (c) => c === collider || c.creature || c.body || c.low, mid: BD.height * 0.5 });
      const dx = fb.vel.x - hx, dz = fb.vel.z - hz; // o que a parede tirou
      if (st.flingV) { st.flingV.x += dx; st.flingV.z += dz; } else { st.knock.x += dx; st.knock.z += dz; }
      st.vy = fb.vel.y;
      st.knock.multiplyScalar(Math.exp(-4 * dt));
      st.pos.x = THREE.MathUtils.clamp(st.pos.x, -WORLD_HALF, WORLD_HALF);
      st.pos.z = THREE.MathUtils.clamp(st.pos.z, -WORLD_HALF, WORLD_ZMAX);
      if (fr.landed) { st.vy = 0; st.flingV = null; }
      if (st.flingV) st.flingT = (st.flingT || 0) + dt;
      st.speed = Math.hypot(st.pos.x - ox, st.pos.z - oz) / Math.max(dt, 1e-4);
      st.stuckT = 0;
      return;
    }
    st.pos.x += (st.vel.x + st.knock.x + (st.flingV ? st.flingV.x : 0)) * dt;
    st.pos.z += (st.vel.z + st.knock.z + (st.flingV ? st.flingV.z : 0)) * dt;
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
    st.pos.z = THREE.MathUtils.clamp(st.pos.z, -WORLD_HALF, WORLD_ZMAX);
    // no chão; solta no ar (ex.: presa e arremessada): cai
    const gy = terrainHeight(st.pos.x, st.pos.z);
    if (st.pos.y > gy + 0.02) { st.vy = (st.vy || 0) - 25 * dt; st.pos.y = Math.max(gy, st.pos.y + st.vy * dt); }
    else { st.pos.y = gy; st.vy = 0; st.flingV = null; }
    if (st.flingV) st.flingT = (st.flingT || 0) + dt;
    const moved = Math.hypot(st.pos.x - ox, st.pos.z - oz) / Math.max(dt, 1e-4);
    st.speed = moved;
    st.stuckT = want > 0.5 && moved < want * 0.2 ? (st.stuckT || 0) + dt : 0;
  }

  function die() {
    if (st.mode === 'dead') return;
    releasePower();
    st.mode = 'dead'; st.deadT = 0; st.attack = null; st.hurtT = 0; st.shots.length = 0; st.dodgeT = 0;
    emit({ k: 'cr', c: id, e: 'die' });
  }
  // levou um golpe (o sistema chama pelo health.on('damage'))
  function onHurt(amount) {
    if (st.mode === 'dead' || remote) return;
    st.provoked = 12;
    if (S.behavior === 'passive') st.fleeT = 6;
    if (st.mode === 'return') st.mode = 'idle';
    // boss e quem está atacando não param (só os pequenos levam "susto")
    if (S.hurtStun > 0 && !B.enabled && !st.attack && amount > 0 && !(health.poise?.frac(life) > 0)) st.hurtT = S.hurtStun * (health.poise?.stun(life) ?? 1); // barra de resistência em pé: não para
  }
  // outra criatura perto foi atacada e chamou ajuda
  function alert() {
    if (st.mode === 'dead' || remote || S.behavior === 'passive') return;
    st.provoked = Math.max(st.provoked, 10);
    if (st.mode === 'return') st.mode = 'idle';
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
      r2(st.speed), st.enraged ? 1 : 0, r2(st.deadT), Math.round(life.hp), Math.round(life.maxHp), health.poise?.frac(life) ?? null];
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
    life.pf = Bs[12] ?? null; // barra de resistência (servidor)
    st.deadT = L(9);
    syncCollider();
  }

  function dispose() {
    const i = colliders.indexOf(collider);
    if (i >= 0) colliders.splice(i, 1);
    health.unregister(life);
  }

  return { id, def, st, life, spawnId, caster, update, onHurt, alert, netState, applyNet, dispose, collider,
    get gone() { return st.gone; } };
}
