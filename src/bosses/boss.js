import * as THREE from 'three';
import { terrainHeight, WORLD_HALF, WORLD_ZMAX } from '../terrain.js';
import { createGrabber } from '../combat/grab.js';
import { stopShot } from '../powers/barrier.js';
import { pinned, sealed } from '../combat/press.js';
import { createGait, createSprings, over } from './motion.js';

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
//   springs     { canal: [frequência, amortecimento] }  molas das juntas (motion.js)
// Poses: objeto { canal: [x, y, z] | número }. Quadros-chave, passos e molas: motion.js.
// Campos de um ataque: any (não precisa estar de frente) · when(c, distância, ângulo) (peso extra) · phase: 2 (só na fúria)
//   skill (cortado pela gravidade) · auto: false (só em cenas) · lunge(t) (avanço, m/s) · keepVel(t) (o ataque manda na velocidade)
// ---------------------------------------------------------------------------

const V = () => new THREE.Vector3();
const smooth = (x) => x * x * (3 - 2 * x);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const BOSS_COMMON = {
  hp: 6000,
  scale: 1,            // tamanho (1 = altura do modelo)
  damage: 1,           // multiplicador de dano de todos os ataques
  speed: 3.4,          // m/s andando
  turnRate: 1.6,       // rad/s girando para o alvo
  attackSpeed: 1,      // velocidade das animações de ataque (x)
  restTime: 0.5,       // pausa entre ataques (s)
  chain: 0.4,          // chance de emendar outro ataque sem pausa (na fúria: +0.25)
  variety: 0.2,        // repetir um dos 2 últimos ataques: peso (x). 0 = nunca repete, 1 = tanto faz
  runMul: 2.2,         // corre quando o alvo está longe (x a velocidade)
  runAt: 16,           // a partir de (m)
  minRest: 0.4,        // respiro mínimo entre dois ataques (s)
  punish: 1,           // depois dos golpes gigantes fica preso no chão: tempo da brecha (x; 0 = sem brecha)
  march: 4.5,          // a cada quantos ataques para e só caminha até o alvo, tremendo o chão (0 = nunca)
  marchTime: 2.2,      // quanto dura essa caminhada (s)
  strafe: 0.75,        // entre os ataques anda em volta do alvo (x a velocidade; 0 = fica parado)
  aggroRange: 70,      // vê jogadores até essa distância
  stopDistance: 6,     // para de andar a essa distância do alvo
  enrageAt: 0.5,       // fúria com essa fração de vida
  enrageSpeed: 1.3,    // na fúria: anda e ataca mais rápido (x)
  enrageDamage: 1.25,  // na fúria: dano (x)
  corpseTime: 15,      // segundos caído antes de sumir
  knockResist: 0.97,   // quanto ignora empurrões (1 = nada)
  str: 25, res: 40, tech: 20,    // atributos: Força e Resistência (barra, combat/poise.js); quebrou: ele para por breakRest segundos
  breakRest: 2.5,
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
    waves: [], zones: [],  // ondas no chão e pontos que vão explodir (simulação)
    air: 0,                // altura do salto (m)
    recent: [], circ: 1, circT: 0, away: 0,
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
  life.attrs = () => S;
  life.onPoiseBreak = () => {
    const i = ATT.findIndex((a) => a.id === 'kneel'); st.rest = Math.max(st.rest, S.breakRest || 0);
    if (i < 0 || st.mode === 'dead' || !(S.breakRest > 0) || st.air > 0.5) return;
    st.attack?.def.end?.(ctx); grabber.drop(); startAttack(i); emit({ k: 'boss', b: id, e: 'break' });
  };
  grabber.owner = life;

  const speedMul = () => (st.enraged ? S.enrageSpeed : 1) * (life.slow ? life.slow.k : 1); // lentidão: combat/slow.js
  const dmgMul = () => S.damage * (st.enraged ? S.enrageDamage : 1) * (health.might?.(life) ?? 1); // might: enfraquecido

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
    if (t.life.ward?.block && health.guarded(t.life, life, damage * dmgMul())) return; // campo protetor (powers/custom/field.js)
    health.damage(t.life, damage * dmgMul(), { dk: 1 });
    const held = t.fighter?.staggers ? !t.fighter.staggers(damage, life) : false; // a barra de resistência dele aguentou
    if (t.life.alive && !held) t.fighter?.hurt({ stun, heavy: true, up }, kx, kz, null);
    emit({ k: 'boss', b: id, e: 'hurt', t: t.id, ...(held ? { hd: 1 } : {}), kx: +kx.toFixed(2), kz: +kz.toFixed(2), up: +up.toFixed(2), st: +stun.toFixed(2) });
  }

  // projétil: sai de from e explode em to (o navegador desenha pelo evento 'shot')
  function shoot({ from, to, speed = 40, radius = 5, damage = 30, kind = 'orb', ...opts }) {
    const dist = from.distanceTo(to);
    const dur = Math.max(0.1, dist / speed);
    st.shots.push({ from: from.clone(), to: to.clone(), t: 0, dur, radius, damage, kind, opts });
    emit({ k: 'boss', b: id, e: 'shot', kind, f: from.toArray().map((v) => +v.toFixed(2)), to: to.toArray().map((v) => +v.toFixed(2)), d: +dur.toFixed(3), r: radius });
  }

  // onda que corre pelo chão a partir de um ponto (quem pula não leva). delay em segundos
  function wave({ x, z, speed = 16, max = 24, damage = 20, width = 1.3, height = 1.1, delay = 0 }) {
    st.waves.push({ x, z, speed, max, damage, width, height, t: -delay, hit: new Set() });
    emit({ k: 'boss', b: id, e: 'wave', x: +x.toFixed(2), z: +z.toFixed(2), sp: speed, mx: +max.toFixed(1), d: delay });
  }
  // ponto marcado no chão que explode depois de delay segundos
  function zone({ x, z, r = 4, delay = 1, damage = 25 }) {
    st.zones.push({ x, z, r, t: delay, damage });
    emit({ k: 'boss', b: id, e: 'zone', x: +x.toFixed(2), z: +z.toFixed(2), r: +r.toFixed(2), d: +delay.toFixed(2) });
  }
  function runGround(dt) {
    for (let i = st.waves.length; i--;) {
      const w = st.waves[i]; w.t += dt; if (w.t < 0) continue; const R = w.t * w.speed; if (R > w.max) { st.waves.splice(i, 1); continue; }
      for (const t of targets()) {
        const p = t.character.position; if (!t.life.alive || t.character.heldBy || w.hit.has(t.id)) continue;
        const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz) || 1; if (Math.abs(d - R) > w.width) continue;
        if (p.y - terrainHeight(p.x, p.z) > w.height) continue; // pulou
        w.hit.add(t.id); if (t.fighter?.iframes > 0) { emit({ k: 'boss', b: id, e: 'evade', t: t.id }); continue; }
        hurt(t, w.damage * (1 - 0.4 * R / w.max), dx / d * 9, dz / d * 9, 8, 0.5);
      }
    }
    for (let i = st.zones.length; i--;) { const z = st.zones[i]; if ((z.t -= dt) > 0) continue; st.zones.splice(i, 1); hitArea({ x: z.x, y: terrainHeight(z.x, z.z), z: z.z }, z.r, z.damage, { falloff: 0.7, up: 12, knock: 6, stun: 0.7, height: 5 }); }
  }
  // onde o alvo vai estar daqui a t segundos
  const lead = (tg, t) => { const c = tg.character, v = c.velocity, p = c.position.clone(); if (v) { const n = Math.hypot(v.x, v.z), k = n > 12 ? 12 / n : 1; p.x += v.x * t * k; p.z += v.z * t * k; } return p; };

  // contexto passado aos ataques
  const ctx = {
    id, st, S, model, life, grabber, hitArea, hitCone, shoot, wave, zone, lead, pinned: () => pinned(life), socketPos, hurt, targets, attackSettings,
    view: null, // navegador: efeitos (bosses/index.js)
    get A() { return st.attack ? attackSettings[st.attack.def.id] : null; },
    get target() { return st.target; },
    fx: (e, data = {}) => emit({ k: 'boss', b: id, e, ...data }),
    endAt: (t) => { if (st.attack) st.attack.dur = t; },
    dmg: (x) => x,
  };

  // ---------- IA ----------
  function pickTarget() {
    const see = S.aggroRange * (life.hp < life.maxHp ? 2.6 : 1); // já lutando: não desiste de quem foge
    let best = null, bd = see * see;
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
    st.recent = [a.id, ...st.recent].slice(0, 2);
    a.start?.(ctx);
  }

  // caindo morto: tira quem está embaixo do corpo (senão a câmera fica dentro dele)
  function clearFall(dt) {
    const s = S.scale, fx0 = Math.sin(st.facing), fz0 = Math.cos(st.facing); if ((def.height || 0) * s < 7) return;
    for (const t of targets()) {
      const p = t.character.position, x = p.x - st.pos.x, z = p.z - st.pos.z, u = Math.max(0, Math.min(12 * s, x * fx0 + z * fz0)); let ox = x - fx0 * u, oz = z - fz0 * u; const d = Math.hypot(ox, oz), R = 5.2 * s;
      if (d >= R || p.y - st.pos.y > 6 * s) continue; if (d < 0.1) { ox = fz0; oz = -fx0; } const h = Math.hypot(ox, oz), k = Math.min(R - d, 9 * dt); p.x += ox / h * k; p.z += oz / h * k;
    }
  }

  function chooseAttack(dist, ang) {
    const opts = [];
    let sum = 0;
    ATT.forEach((a, i) => {
      const A = attackSettings[a.id];
      if (a.skill && sealed(life)) return; // esmagado pela gravidade: só golpes comuns
      if (!A || !A.enabled || a.auto === false || (st.cds[a.id] || 0) > 0 || (a.phase === 2 && !st.enraged) || (ang > 0.6 && !a.any)) return;
      if (dist < A.minRange * S.scale || dist > A.maxRange * S.scale) return;
      const w = A.weight * (a.when?.(ctx, dist, ang) ?? 1) * (st.recent.includes(a.id) ? S.variety : 1); if (w <= 0) return;
      opts.push([i, w]); sum += w;
    });
    // alvo fugindo para longe: vai atrás com investida, salto ou pedra mesmo além do alcance normal
    if (!opts.length && dist > 40 * S.scale) for (const [k, m] of [['rush', 1], ['leap', 75], ['boulder', 1e3]]) { const i = ATT.findIndex((a) => a.id === k), A = attackSettings[k]; if (i < 0 || !A?.enabled || A.weight <= 0 || (st.cds[k] || 0) > 0 || (ATT[i].skill && sealed(life)) || (m > 1 && dist > m * S.scale) || (ang > 0.6 && !ATT[i].any)) continue; opts.push([i, 1]); sum += 1; }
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
    if (st.mode === 'dead') { st.deadT += dt; if (st.deadT >= S.corpseTime + 3) st.gone = true; grabber.drop(); if (S.height !== 0 && st.deadT < 4) clearFall(dt); return; }
    if (st.mode === 'intro') {
      const r = ATT.findIndex((a) => a.id === 'roar');
      st.mode = 'attack';
      if (r >= 0) startAttack(r); else st.mode = 'idle';
    }
    pickTarget();
    const tg = st.target;
    const tp = tg ? tg.character.position : null;
    const dist = tp ? Math.hypot(tp.x - st.pos.x, tp.z - st.pos.z) : Infinity;

    // Aumento Gravitacional: a habilidade que ele estava preparando é cortada; esmagado, não avança
    const seal = sealed(life), pin = pinned(life);
    if (seal && st.attack?.def.skill && !st.wasSeal) {
      const ad = st.attack.def;
      st.cds[ad.id] = attackSettings[ad.id]?.cooldown ?? 3;
      ad.end?.(ctx); grabber.drop(); st.attack = null; st.rest = Math.max(st.rest, S.restTime);
    }
    st.wasSeal = seal;
    let want = 0, side = 0;
    if (tp && !st.attack) { const k = 1 - Math.exp(-5 * dt); st.aim.x += (tp.x - st.aim.x) * k; st.aim.y += (tp.y + 1 - st.aim.y) * k; st.aim.z += (tp.z - st.aim.z) * k; } // olhar
    if (st.attack) {
      const a = st.attack, ad = a.def;
      const sp = S.attackSpeed * speedMul();
      // preso no chão depois de um golpe gigante: é a janela para bater
      const hold = ad.hold && a.t >= ad.hold[0] && (a.held || 0) < ad.hold[1] * S.punish * (st.enraged ? 0.6 : 1);
      if (hold) a.held = (a.held || 0) + dt; else a.t += dt * sp;
      // vira para o alvo até o ponto de travar (a.def.track)
      if (tp && a.t < (ad.trackUntil ?? 0.5)) turnTo(tp.x, tp.z, dt, S.turnRate * (ad.turnMul ?? 1.5));
      ad.update?.(ctx, a.t, dt * sp);
      for (const [at, fn] of ad.events || []) {
        if (a.t >= at && !a.fired.has(at)) { a.fired.add(at); fn(ctx); }
      }
      // ataque pode empurrar o corpo para frente (avanço)
      const lunge = pin ? 0 : ad.lunge?.(a.t) || 0;
      if (ad.keepVel?.(a.t) && !pin) { /* o ataque manda na velocidade */ } else if (lunge) { st.vel.x = Math.sin(st.facing) * lunge * S.scale; st.vel.z = Math.cos(st.facing) * lunge * S.scale; }
      else st.vel.multiplyScalar(Math.exp(-8 * dt));
      if (a.t >= a.dur) {
        st.cds[ad.id] = attackSettings[ad.id]?.cooldown ?? 3;
        ad.end?.(ctx);
        grabber.drop();
        st.attack = null;
        st.air = 0;
        st.rest = ad.id === 'kneel' ? 0.2 : Math.random() < S.chain + (st.enraged ? 0.25 : 0) ? S.minRest : Math.max(S.minRest, S.restTime * (0.7 + Math.random() * 0.8) / speedMul());
        st.count = (st.count || 0) + 1; st.march = 0;
        if (S.march > 0 && ad.id !== 'kneel' && ad.id !== 'roar' && st.count >= S.march * (0.8 + Math.random() * 0.4)) { st.count = 0; st.march = 1; st.rest = S.marchTime * (st.enraged ? 0.6 : 1); }
        st.circ = Math.random() < 0.5 ? -1 : 1; st.away = Math.random() < 0.3 ? 1 : 0;
      }
    } else if (tg) {
      st.rest -= dt;
      const ang = turnTo(tp.x, tp.z, dt);
      const roar = st.pendingRoar && !seal ? ATT.findIndex((a) => a.id === 'roar') : -1;
      if (!seal) st.pendingRoar = false;
      st.under = dist < 3.6 * S.scale ? (st.under || 0) + dt : Math.max(0, (st.under || 0) - dt * 2);
      const tr = ATT.findIndex((a) => a.id === 'trample'), TA = attackSettings.trample, stamp = tr >= 0 && TA?.enabled && !pin && st.under > TA.after && !(st.cds.trample > 0); if (stamp) st.under = 0;
      const i = roar >= 0 ? roar : stamp ? tr : st.rest <= 0 ? chooseAttack(dist, ang) : -1;
      const stop = S.stopDistance * S.scale, sp = S.speed * speedMul() * S.scale;
      if (i >= 0) startAttack(i);
      else if (pin) want = 0;
      else if (dist > S.runAt * S.scale) want = sp * S.runMul * (ang > 1.2 ? 0.25 : 1); // longe: corre
      else {
        if (dist > stop) want = sp * (ang > 1.2 ? 0.25 : 1) * (st.rest > 0 && S.strafe > 0 && !st.march ? 0.35 : 1);
        else if (st.away && st.rest > 0) want = -sp * 0.8; // às vezes recua um passo antes do próximo golpe
        if (st.rest > 0) side = st.circ * sp * S.strafe * (st.march && dist > stop ? 0.25 : 1); // rodeia o alvo
      }
      st.mode = st.attack ? 'attack' : want || side ? 'move' : 'idle';
    } else st.mode = 'idle';
    if (st.attack) st.mode = 'attack';

    if (!st.attack) {
      const k = 1 - Math.exp(-3 * dt);
      const fs = Math.sin(st.facing), fc = Math.cos(st.facing);
      st.vel.x += (fs * want + fc * side - st.vel.x) * k;
      st.vel.z += (fc * want - fs * side - st.vel.z) * k;
    }
    st.pos.x += (st.vel.x + st.knock.x) * dt;
    st.pos.z += (st.vel.z + st.knock.z) * dt;
    st.knock.multiplyScalar(Math.exp(-3 * dt));
    st.pos.x = THREE.MathUtils.clamp(st.pos.x, -WORLD_HALF, WORLD_HALF);
    st.pos.z = THREE.MathUtils.clamp(st.pos.z, -WORLD_HALF, WORLD_ZMAX);
    st.pos.y = terrainHeight(st.pos.x, st.pos.z) + (st.air || 0);
    runGround(dt);

    if (life.slow && (life.slow.t -= dt) <= 0) life.slow = null;
    // projéteis
    for (let i = st.shots.length - 1; i >= 0; i--) {
      const s = st.shots[i];
      s.t += dt;
      if (s.t < s.dur) continue;
      st.shots.splice(i, 1);
      if (stopShot(colliders, s.to, s.radius * 0.5, st.pos, (s.damage || 0) * dmgMul())) { emit({ k: 'boss', b: id, e: 'boom', kind: s.kind, at: s.to.toArray().map((v) => +v.toFixed(2)), r: s.radius * 0.5 }); continue; } // barreira de um poder (powers/barrier.js)
      hitArea(s.to, s.radius, s.damage, { sphere: s.opts.sphere ?? true, falloff: 0.45, up: 8, knock: 16, stun: 0.8 });
      emit({ k: 'boss', b: id, e: 'boom', kind: s.kind, at: s.to.toArray().map((v) => +v.toFixed(2)), r: s.radius });
    }
    grabber.update(dt);
  }

  function die() {
    if (st.mode === 'dead') return;
    st.mode = 'dead'; st.deadT = 0; st.air = 0; st.vel.set(0, 0, 0); st.waves.length = st.zones.length = 0; st.pos.y = terrainHeight(st.pos.x, st.pos.z);
    if (st.attack) { st.attack.def.end?.(ctx); st.attack = null; }
    grabber.drop();
    emit({ k: 'boss', b: id, e: 'die' });
  }

  // ---------- pose ----------
  const gait = createGait(def.stance), springs = createSprings(def.springs || {});
  function applyPose(dt) {
    model.root.position.copy(st.pos);
    model.root.rotation.y = st.facing;
    model.root.scale.setScalar(S.scale);
    const spd = Math.hypot(st.vel.x, st.vel.z) / Math.max(0.1, S.scale);
    st.phase += dt;
    const g = gait.update(st, S.scale, Math.min(dt, 0.1)); st.steps = gait.steps;
    let p = def.locomotion(st, spd, g);
    if (st.attack) {
      const a = st.attack, w = Math.min(1, a.t / 0.12, Math.max(0, a.dur - a.t) / 0.4);
      p = over(p, a.def.pose(a.t, ctx, a), smooth(Math.max(0, Math.min(1, w))));
    }
    if (st.mode === 'dead') p = def.deathPose(st.deadT, p);
    else for (const f of g && st.steps) springs.kick('lift', 0, -5 * f.k); // o corpo sente cada passo
    springs.follow(p, Math.min(dt, 0.1));
    model.apply(p, g);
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
      r3(st.vel.x), r3(st.vel.z), health.poise?.frac(life) ?? null];
  }
  function applyNet(A, B, k, dt) {
    const L = (i) => A[i] + (B[i] - A[i]) * k;
    st.pos.set(L(0), L(1), L(2)); st.air = Math.max(0, st.pos.y - terrainHeight(st.pos.x, st.pos.z));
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
    life.pf = B[18] ?? null; // barra de resistência (servidor)
    applyPose(dt);
  }

  function dispose() {
    scene.remove(model.root);
    const i = colliders.indexOf(collider);
    if (i >= 0) colliders.splice(i, 1);
    health.unregister(life);
    grabber.drop();
  }

  // teste: força um ataque pelo nome
  const force = (aid) => { const i = ATT.findIndex((a) => a.id === aid); if (i < 0 || st.mode === 'dead') return false; pickTarget(); st.attack?.def.end?.(ctx); grabber.drop(); st.air = 0; startAttack(i); return true; };
  return { id, force, def, settings: S, attackSettings, st, model, life, grabber, ctx, update, netState, applyNet, dispose, socketPos, applyPose,
    get gone() { return st.gone; } };
}
