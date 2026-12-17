import * as THREE from 'three';
import { terrainHeight } from '../terrain.js';
import { WEAPONS } from '../combat/weapons.js';
import { rivalSettings } from './rival.js';

// ---------------------------------------------------------------------------
// Equipamentos de treino (sem navegador: o servidor roda igual no multiplayer).
// São objetos do mapa (editor → Mapa) que viram seres vivos do sistema de vida, mas NUNCA morrem:
//   type 'bag'      saco de pancada de chão: balança com os golpes e enche a vida sozinho
//   type 'striker'  boneco que ataca: arma o golpe devagar (dá para ver) e bate em quem estiver perto.
//                   Serve para treinar esquiva, defesa e contra-ataque (passa pelo mesmo
//                   receiveHit dos lutadores, então aparar/esquivar/choque valem de verdade)
//
//   const training = createTrainingSim({ health, core, emit })
//   training.sync(mapa.objects)     sempre que o mapa mudar
//   training.update(dt)
//   training.lifeById('T<id>')  training.attacker('T<id>')
//   training.onEvent(ev)            navegador no multiplayer (authority = false)
// Eventos emitidos (multiplayer): { k: 'tr', id, e: 'kn', x, z } balanço  |  { k: 'tr', id, e: 'wind', a } armou o golpe
//                                 { k: 'tr', id, e: 'stun', s }
// ---------------------------------------------------------------------------
export const TRAINING_TYPES = ['bag', 'striker'];

export function trainingSettings() {
  return {
    hp: 300,            // vida (só para a barra: nunca chega a zero)
    regenDelay: 2,      // s sem apanhar para encher
    swing: 1,           // quanto o saco balança
    stiffness: 46,      // força da mola que traz o saco de volta
    damping: 3.2,       // freio do balanço
    maxTilt: 34,        // inclinação máxima (graus)
    attack: true,       // bonecos de ataque batem
    strikeDamage: 8,    // dano do golpe do boneco (nunca mata)
    strikeRange: 2.5,   // m: distância em que ele começa a atacar e até onde acerta
    windup: 0.8,        // s armando o golpe (o aviso)
    strikeTime: 0.16,   // s do golpe saindo
    pause: 1.3,         // s parado entre um golpe e outro
    stun: 1.6,          // s tonto depois de ser aparado
    ...rivalSettings(), // adversário da luta de treino (rival.js)
  };
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createTrainingSim({ health, core = null, emit = null, authority = true, settings = trainingSettings(), canTarget = null }) {
  const units = new Map(); // id do objeto → unidade
  let time = 0;
  const lastDodge = new WeakMap(); // lutador → quando esquivou
  core?.on('dodge', (f) => lastDodge.set(f, time));

  function createUnit(o) {
    const u = {
      id: o.id, netId: 'T' + o.id, type: o.type, obj: o,
      pos: new THREE.Vector3(),
      // balanço (inclinação em radianos no mundo: x = para +x, z = para +z) e amassado do golpe
      tx: 0, tz: 0, vx: 0, vz: 0, squash: 0,
      // boneco de ataque
      state: 'idle', t: 0, angle: 0, spin: 0,
    };
    u.life = health.register({
      kind: o.type, typeId: 'training:' + o.type, name: o.name, maxHp: settings.hp, getMaxHp: () => settings.hp,
      pos: u.pos, height: o.h, radius: o.w / 2, fixed: true, noDeathFx: true,
      immortal: () => true,
      knock: (x, y, z) => { if (!authority) return; knock(u, x, z); emit?.({ k: 'tr', id: u.id, e: 'kn', x: +x.toFixed(2), z: +z.toFixed(2) }); },
      onDeath() {}, onRevive() {},
    });
    u.life.netId = u.netId;
    if (o.type === 'striker') u.attacker = createAttacker(u);
    units.set(o.id, u);
    place(u, o);
    return u;
  }
  function place(u, o) {
    u.obj = o;
    u.pos.set(o.x, terrainHeight(o.x, o.z) + o.y, o.z);
    u.life.name = o.name; u.life.height = o.h; u.life.radius = o.w / 2;
    if (u.state === 'idle') u.angle = (o.ry * Math.PI) / 180;
  }
  function knock(u, x, z) {
    const k = 0.42 * settings.swing * (u.type === 'striker' ? 0.35 : 1);
    u.vx += THREE.MathUtils.clamp(x * k, -6, 6); u.vz += THREE.MathUtils.clamp(z * k, -6, 6);
    u.squash = 1;
  }

  // ---------- boneco de ataque ----------
  const HIT_WEAPON = 'fists', HIT_MOVE = 'cross';
  // "lutador" mínimo: só o que receiveHit / efeitos leem de quem bateu
  function createAttacker(u) {
    return {
      netId: u.netId, life: u.life, weapons: { id: HIT_WEAPON, def: WEAPONS[HIT_WEAPON] }, weapon: WEAPONS[HIT_WEAPON],
      moveId: HIT_MOVE, get move() { return WEAPONS[HIT_WEAPON].moves[HIT_MOVE]; },
      character: { position: u.pos, get facing() { return u.angle; }, velocity: new THREE.Vector3(), height: u.life.height },
      dmgMul: 1, strikeMul: () => 1, moveMul: () => 1, alive: true, state: 'attack', hitStreak: 0, target: null,
      stagger() { stun(u, settings.stun); },
      clash() { u.state = 'pause'; u.t = 0; },
      interrupt() {},
    };
  }
  function stun(u, s) {
    u.state = 'stun'; u.t = 0; u.stunDur = s;
    if (authority) emit?.({ k: 'tr', id: u.id, e: 'stun', s });
  }
  function nearest(u) {
    let best = null, bd = settings.strikeRange + u.obj.w / 2;
    for (const t of core.world.targets(u.attacker)) {
      if (!t.fighter || t.life.kind !== 'player' || !t.life.alive || (canTarget && !canTarget(t.life))) continue;
      const d = Math.hypot(t.life.pos.x - u.pos.x, t.life.pos.z - u.pos.z);
      if (d < bd && Math.abs(t.life.pos.y - u.pos.y) < 2) { bd = d; best = t; }
    }
    return best;
  }
  function strike(u) {
    const w = core.world, S = w.settings, h = WEAPONS[HIT_WEAPON].moves[HIT_MOVE].hits[0];
    for (const t of w.targets(u.attacker)) {
      const L = t.life;
      if (!t.fighter || L.kind !== 'player' || !L.alive || (canTarget && !canTarget(L))) continue;
      const dx = L.pos.x - u.pos.x, dz = L.pos.z - u.pos.z, d = Math.hypot(dx, dz);
      const near = d < settings.strikeRange + u.obj.w / 2 && Math.abs(L.pos.y - u.pos.y) < 1.8 && Math.abs(wrap(Math.atan2(dx, dz) - u.angle)) < 1.05;
      const dodged = time - (lastDodge.get(t.fighter) ?? -9) < settings.windup * 0.75 + 0.1;
      if (!near) { if (dodged && L === u.target?.life) core.events.emit('evade', t.fighter, u.attacker); continue; } // saiu do alcance esquivando
      // nunca mata: no máximo metade da vida que resta
      u.attacker.dmgMul = Math.min(settings.strikeDamage, L.hp * 0.5) / Math.max(0.01, h.dmg * (S.damage || 1));
      const nx = d > 0.01 ? dx / d : Math.sin(u.angle), nz = d > 0.01 ? dz / d : Math.cos(u.angle);
      const res = t.fighter.receiveHit(u.attacker, h, nx, nz);
      core.events.emit('hit', { attacker: u.attacker, target: L, fighter: t.fighter, hit: h, res, nx, nz, moveId: HIT_MOVE, weaponId: HIT_WEAPON });
    }
  }
  function updateStriker(u, dt) {
    u.t += dt;
    if (u.state === 'idle') {
      if (!authority || !settings.attack || !core) return;
      const t = nearest(u);
      if (!t) return;
      u.target = t;
      u.angle = Math.atan2(t.life.pos.x - u.pos.x, t.life.pos.z - u.pos.z);
      u.state = 'wind'; u.t = 0;
      emit?.({ k: 'tr', id: u.id, e: 'wind', a: +u.angle.toFixed(3) });
    } else if (u.state === 'wind') {
      if (u.t >= settings.windup) { u.state = 'strike'; u.t = 0; u.done = false; }
    } else if (u.state === 'strike') {
      if (!u.done && u.t >= settings.strikeTime * 0.6) { u.done = true; if (authority && !u.fake) strike(u); u.fake = false; }
      if (u.state === 'strike' && u.t >= settings.strikeTime) { u.state = 'pause'; u.t = 0; }
    } else if (u.state === 'pause') {
      if (u.t >= settings.pause) { u.state = 'idle'; u.t = 0; }
    } else if (u.state === 'stun' && u.t >= u.stunDur) { u.state = 'idle'; u.t = 0; }
  }

  function update(dt) {
    time += dt;
    const max = (settings.maxTilt * Math.PI) / 180;
    for (const u of units.values()) {
      place(u, u.obj); // presos no chão: nada arrasta
      const L = u.life;
      if (authority && L.hp < L.maxHp && health.clock - L.lastHit > settings.regenDelay) health.heal(L, L.maxHp * dt * 0.8);
      // mola do balanço (passos pequenos: não explode com quadro lento)
      for (let left = Math.min(dt, 0.1); left > 0; left -= 0.016) {
        const s = Math.min(left, 0.016);
        u.vx += (-u.tx * settings.stiffness - u.vx * settings.damping) * s;
        u.vz += (-u.tz * settings.stiffness - u.vz * settings.damping) * s;
        u.tx += u.vx * s; u.tz += u.vz * s;
        const l = Math.hypot(u.tx, u.tz);
        if (l > max) { u.tx *= max / l; u.tz *= max / l; u.vx *= 0.5; u.vz *= 0.5; }
      }
      u.squash = Math.max(0, u.squash - dt * 6);
      if (u.type === 'striker') updateStriker(u, dt);
    }
  }

  return {
    settings, units, update,
    sync(objects = []) {
      const seen = new Set();
      for (const o of objects) {
        if (!TRAINING_TYPES.includes(o.type)) continue;
        seen.add(o.id);
        const u = units.get(o.id);
        if (u && u.type === o.type) place(u, o);
        else { if (u) remove(u); createUnit(o); }
      }
      for (const u of [...units.values()]) if (!seen.has(u.id)) remove(u);
    },
    lifeById: (id) => units.get(String(id).slice(1))?.life || null,
    attacker: (id) => (String(id)[0] === 'T' ? units.get(String(id).slice(1))?.attacker || null : null),
    // ---------- cutscenes (só aparência: ninguém leva dano) ----------
    // empurra os equipamentos perto do ponto, para longe dele
    nudge(p, radius = 2, power = 1) {
      for (const u of units.values()) {
        const dx = u.pos.x - p.x, dz = u.pos.z - p.z, d = Math.hypot(dx, dz);
        if (d > radius) continue;
        knock(u, (dx / (d || 1)) * 5 * power, (dz / (d || 1)) * 5 * power);
        if (u.type === 'striker') { u.state = 'stun'; u.t = 0; u.stunDur = 1.2; u.fake = false; }
      }
    },
    // o boneco mais perto do ponto arma e solta o golpe nessa direção
    demoStrike(p, radius = 6) {
      let best = null, bd = radius;
      for (const u of units.values()) { const d = Math.hypot(u.pos.x - p.x, u.pos.z - p.z); if (u.type === 'striker' && d < bd) { bd = d; best = u; } }
      if (best) Object.assign(best, { angle: Math.atan2(p.x - best.pos.x, p.z - best.pos.z), state: 'wind', t: 0, fake: true });
    },
    // ---------- multiplayer ----------
    snapshot() { // só quem está machucado
      const out = [];
      for (const u of units.values()) if (u.life.hp < u.life.maxHp) out.push([u.id, Math.round(u.life.hp)]);
      return out;
    },
    applySnapshot(list = []) {
      const hp = new Map(list);
      for (const u of units.values()) health.setHp(u.life, hp.get(u.id) ?? u.life.maxHp);
    },
    onEvent(ev) {
      const u = units.get(ev.id);
      if (!u) return;
      if (ev.e === 'kn') knock(u, ev.x, ev.z);
      else if (ev.e === 'wind') { u.angle = ev.a; u.state = 'wind'; u.t = 0; }
      else if (ev.e === 'stun') { u.state = 'stun'; u.t = 0; u.stunDur = ev.s; }
    },
  };
  function remove(u) { health.unregister(u.life); units.delete(u.id); }
}
