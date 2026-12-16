import * as THREE from 'three';
import { terrainHeight } from './terrain.js';

// ---------------------------------------------------------------------------
// Sistema de vida modular.
//
// Todo ser vivo se registra com health.register({...}) e ganha vida (hp/maxHp).
// O sistema não conhece aldeões, animais ou o lobisomem: cada módulo informa só
//   kind, name, maxHp, pos (Vector3 vivo, nos pés), height,
//   getRoot()            → Object3D do corpo (para os efeitos de morte)
//   knock(vx, vy, vz)    → empurrão quando sobrevive a um golpe
//   onDeath(mode)        → parar a IA ('dust' | 'burn' | 'fall')
//   onRevive()           → voltar ao normal (posição, estado)
//   active()             → false se estiver escondido (dentro de casa etc.)
// Dano: health.damage(e, amount, { dk, status, knock, element })
//   dk = distância relativa ao alcance do golpe (0 = no centro, 1 = na borda).
// Morte: perto ou golpe forte demais → vira poeira na hora; média distância →
// carbonizado (escurece, queima e esfarela em cinzas); longe → cai morto.
// Os efeitos visuais de morte ficam em deathfx (definido em main.js com o fx).
// ---------------------------------------------------------------------------

export function createHealth() {
  const settings = {
    enabled: true,
    npcHp: 100,
    animalHp: 100,       // multiplicado pelo tipo (vaca, boi, ovelha)
    werewolfHp: 500,
    playerHp: 100,
    playerEssence: 100,
    essenceRegen: 9,     // por segundo
    healthRegen: 1.5,    // por segundo (só o jogador, fora de combate)
    regenDelay: 5,       // segundos sem levar dano para começar a regenerar
    godMode: false,      // jogador não morre
    // como morrem
    dustNear: 0.35,      // até essa fração do alcance do golpe → vira poeira
    burnNear: 0.75,      // até essa fração → carbonizado (além disso: cai morto)
    overkill: 1.0,       // dano além da vida (em vidas inteiras) que já evapora
    fireDps: 10,         // dano por segundo pegando fogo
    shockDps: 7,         // dano por segundo eletrocutado
    // depois da morte
    respawn: true,
    respawnTime: 25,     // segundos até renascer
    playerRespawn: 4,
    corpseTime: 12,      // segundos que o corpo caído fica no chão
    alive: 0,            // (só leitura)
    dead: 0,             // (só leitura)
  };

  const entities = [];
  let deathfx = null; // { dust(e, element), burn(e, element), fall(e, knock), revive(e), update(dt) }
  const listeners = { damage: [], death: [], revive: [] };

  function register(def) {
    const e = {
      kind: 'npc', name: '', height: 1.8, radius: 0.4, element: null,
      knock: () => {}, onDeath: () => {}, onRevive: () => {}, active: () => true, getRoot: () => null,
      ...def,
      typeId: def.typeId || def.kind || 'npc', // id do TIPO (quests): 'animal:sheep', 'boss:colossus', 'creature:<id do catálogo>'...
      hp: def.maxHp, alive: true, deadT: 0, deathMode: null, lastHit: -1e9, dots: [],
      essence: def.maxEssence || 0,
    };
    entities.push(e);
    return e;
  }
  function unregister(e) {
    const i = entities.indexOf(e);
    if (i >= 0) entities.splice(i, 1);
  }

  let clock = 0;
  // Aplica dano. Devolve { killed, mode }.
  // remote: no multiplayer o servidor decide. O dano daqui vira um pedido (remote(e, amount, opts))
  // e a vida só muda quando o servidor manda (setHp, kill, revive).
  let remote = null;
  function damage(e, amount, opts = {}) {
    if (remote) { if (settings.enabled && e.alive && amount > 0) remote.damage(e, amount, opts); return { killed: false }; }
    const { dk = 1, status = null, knock = null, element = null } = opts;
    if (!settings.enabled || !e.alive || amount <= 0) return { killed: false };
    if (e.kind === 'player' && settings.godMode) amount = 0;
    if (e.resist > 0) amount *= 1 - Math.min(0.95, e.resist); // atributo Resistência (progress.js)
    const er = e.elementResist?.[element || status]; // resistência a um elemento (ex.: Kheigar e o fogo)
    if (er > 0) amount *= 1 - Math.min(0.95, er);
    // imortal (boneco de treino): mostra o dano inteiro, mas a vida não passa de 1
    if (e.immortal && e.immortal() && e.hp - amount < 1) {
      e.lastHit = clock;
      for (const f of listeners.damage) f(e, amount);
      e.hp = Math.max(1, e.hp - amount);
      return { killed: false };
    }
    const before = e.hp;
    e.hp -= amount;
    e.lastHit = clock;
    for (const f of listeners.damage) f(e, amount);
    if (e.hp > 0) return { killed: false };
    // morreu: escolhe como
    let mode = 'fall';
    const excess = amount - before;
    if (status === 'dot') mode = 'burn';
    else if (dk <= settings.dustNear || excess >= e.maxHp * settings.overkill) mode = 'dust';
    else if (dk <= settings.burnNear) mode = 'burn';
    if (mode === 'burn' && (element || status) === 'wind') mode = 'fall'; // vento não carboniza: corta e arremessa
    kill(e, mode, knock, element || status);
    return { killed: true, mode };
  }

  function kill(e, mode, knock = null, element = null) {
    if (!e.alive) return;
    e.alive = false;
    e.hp = 0;
    e.deathMode = mode;
    e.deadT = 0;
    e.dots.length = 0;
    e.onDeath(mode);
    if (deathfx && !e.noDeathFx) { // noDeathFx: o próprio ser cuida da morte (bosses)
      if (mode === 'dust') deathfx.dust(e, element);
      else if (mode === 'burn') deathfx.burn(e, element);
      else deathfx.fall(e, knock);
    }
    for (const f of listeners.death) f(e, mode);
  }

  function revive(e) {
    e.alive = true;
    e.hp = e.maxHp;
    e.essence = e.maxEssence || 0;
    e.deathMode = null;
    e.dots.length = 0;
    deathfx?.revive(e);
    e.onRevive();
    for (const f of listeners.revive) f(e);
  }

  // dano contínuo (fogo, choque)
  function addDot(e, dps, duration, type = 'fire') {
    if (!e.alive || dps <= 0) return;
    if (remote) { remote.dot?.(e, dps, duration, type); return; }
    const d = e.dots.find((x) => x.type === type);
    if (d) { d.left = Math.max(d.left, duration); d.dps = Math.max(d.dps, dps); }
    else e.dots.push({ type, dps, left: duration });
  }

  // Desgaste (poder pago com vida): tira vida sem matar e sem empurrão; mostra como dano
  function drain(e, amount) {
    if (!e.alive || !(amount > 0)) return;
    e.hp = Math.max(1, e.hp - amount);
    e.lastHit = clock;
    for (const f of listeners.damage) f(e, amount);
  }
  function heal(e, amount) { if (e.alive) e.hp = Math.min(e.maxHp, e.hp + amount); }

  // gastando essência continuamente (ctx.drain dos poderes): não regenera
  function channeling(e, dt) { if (!(e.channelT > 0)) return false; e.channelT -= dt; return true; }

  function update(dt) {
    clock += dt;
    let alive = 0, dead = 0;
    if (remote) {
      // espelho: só a essência local (poderes) continua aqui
      for (const e of entities) {
        if (e.alive) alive++; else { dead++; e.deadT += dt; }
        if (e.alive && e.localEssence) if (!channeling(e, dt)) e.essence = Math.min(e.maxEssence, e.essence + settings.essenceRegen * dt);
      }
      settings.alive = alive; settings.dead = dead;
      deathfx?.update(dt);
      return;
    }
    for (const e of entities) {
      if (e.alive) {
        alive++;
        for (let i = e.dots.length - 1; i >= 0; i--) {
          const d = e.dots[i];
          d.left -= dt;
          if (d.left <= 0) { e.dots.splice(i, 1); continue; }
          damage(e, d.dps * dt, { status: 'dot', element: d.type });
          if (!e.alive) break;
        }
        if (!e.alive) continue;
        if (e.kind === 'player') {
          if (clock - e.lastHit > settings.regenDelay) heal(e, settings.healthRegen * dt);
          if (!channeling(e, dt)) e.essence = Math.min(e.maxEssence, e.essence + settings.essenceRegen * dt);
        }
      } else {
        dead++;
        e.deadT += dt;
        const wait = e.kind === 'player' ? settings.playerRespawn : settings.respawnTime;
        if (!e.noRespawn && (settings.respawn || e.kind === 'player') && e.deadT >= wait) revive(e);
      }
    }
    settings.alive = alive;
    settings.dead = dead;
    deathfx?.update(dt);
  }

  // Ajusta a vida máxima de todos pelo painel (mantém a proporção atual)
  function applyMax() {
    if (remote) return; // no multiplayer a vida máxima vem do servidor
    for (const e of entities) {
      // ser com vida máxima própria (ex.: boneco de treino): getMaxHp()
      const base = e.getMaxHp ? e.getMaxHp() : e.kind === 'npc' ? settings.npcHp : e.kind === 'animal' ? settings.animalHp
        : e.kind === 'werewolf' ? settings.werewolfHp : settings.playerHp;
      const m = Math.max(1, base * (e.hpScale || 1));
      if (Math.abs(m - e.maxHp) > 0.01) { const k = e.hp / e.maxHp; e.maxHp = m; e.hp = e.alive ? m * k : 0; }
      const maxEs = Math.max(1, settings.playerEssence + (e.essenceBonus || 0)); // + atributo Essência
      if (e.kind === 'player' && e.maxEssence !== maxEs) {
        e.maxEssence = maxEs;
        e.essence = Math.min(e.essence, e.maxEssence);
      }
    }
  }

  function baseHp(kind, scale = 1) {
    const base = kind === 'npc' ? settings.npcHp : kind === 'animal' ? settings.animalHp
      : kind === 'werewolf' ? settings.werewolfHp : settings.playerHp;
    return base * scale;
  }

  return {
    settings, entities, register, unregister, damage, drain, kill, revive, addDot, heal, update, applyMax, baseHp,
    on(ev, f) { listeners[ev].push(f); },
    setDeathFX(d) { deathfx = d; },
    get deathfx() { return deathfx; },
    get clock() { return clock; },
    // multiplayer: liga o modo espelho ({ damage(e, amount, opts), dot(e, dps, dur, type) } recebem
    // os pedidos) e aplica o que o servidor manda
    setRemote(r) { remote = r; },
    get remote() { return remote; },
    setHp(e, hp, maxHp) {
      if (maxHp) e.maxHp = maxHp;
      if (e.alive && hp < e.hp - 0.01) { e.lastHit = clock; for (const f of listeners.damage) f(e, e.hp - hp); }
      e.hp = hp;
    },
    // posição do centro do corpo (para mira e distância)
    center(e, out = new THREE.Vector3()) { return out.set(e.pos.x, e.pos.y + e.height * 0.5, e.pos.z); },
    groundAt: terrainHeight,
  };
}
