import * as THREE from 'three';
import { Player } from '../player.js';
import { terrainHeight, WORLD_HALF, WORLD_ZMAX } from '../terrain.js';
import { createFighterBrain, brainSettings } from '../combat/ai.js';
import { BANDIT_DEFAULTS, normalizeBandits, applyBanditTypes } from './defaults.js';

// ---------------------------------------------------------------------------
// Bandidos: lutadores de verdade (mesmo corpo, golpes e regras do jogador, IA de combat/ai.js)
// que ficam parados no lugar deles, atacam quem chega perto, chamam os parceiros, desistem
// longe demais de casa e voltam depois de um tempo. Os mini chefes também lançam poderes.
// O mesmo código roda no jogo solo e no servidor (sem navegador). No multiplayer os navegadores
// recebem cada bandido como um personagem (k: 'b' na foto) e o vestem com ./view.js.
//
//   const bandits = createBandits({ scene, colliders, health, combat, targets, castPower, emit, stepFighter, view })
//     targets()                 → [{ id, life, fighter, character }] quem eles atacam (jogadores)
//     castPower(b, id, aim, dir) lança um poder com o corpo do bandido (solo: castRemote; servidor: power-sim)
//     emit(ev)                  eventos { k: 'bd', e: 'aggro' | 'die', a: netId, ... } (recompensa, título)
//     stepFighter               servidor: o lutador é atualizado aqui (no solo o combate atualiza)
//     view                      navegador: visual (./view.js)
//   bandits.update(dt) · bandits.list · bandits.byNetId(id) · bandits.nearestBoss(pos, alcance)
//   bandits.respawnAll() · bandits.settings · bandits.types
//   bandits.setData(json)     dados do editor (assets/creatures/bandits.json): refaz todos os bandidos
// ---------------------------------------------------------------------------
const NO = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };
const rnd = (a, b) => a + Math.random() * (b - a);
// tamanho do corpo (brutamontes e chefes são maiores): modelo + colisão
function applySize(ch, k) {
  if (Math.abs(ch.model.root.scale.x - k) < 1e-3) return;
  ch.model.root.scale.setScalar(k);
  const c = ch.selfCollider;
  if (c) { c.baseR ??= c.r; c.baseH ??= c.h; c.r = c.baseR * k; c.h = c.baseH * k; }
}

export function banditSettings() { return { ...BANDIT_DEFAULTS }; }
// tipos editáveis no painel (cópia: o painel mexe aqui)
export function banditTypes() { return normalizeBandits(null).types; }

export function createBandits({ scene, colliders, health, combat, targets = () => [], castPower = () => false, emit = () => {},
  stepFighter = false, view = null, settings = banditSettings(), types = banditTypes(), spawns = normalizeBandits(null).spawns }) {
  const S = settings;
  const list = [];
  let tick = 0;

  function make(sp, i) {
    const T = types[sp.type];
    if (!T) return null;
    const home = new THREE.Vector3(sp.x, terrainHeight(sp.x, sp.z), sp.z);
    const ch = new Player(colliders, { position: { x: sp.x, z: sp.z }, model: { ...T.look } });
    ch.facing = sp.facing || 0;
    applySize(ch, T.size || 1);
    scene.add(ch.object);
    const b = { i, netId: 'B' + i, type: sp.type, T, sp, home, character: ch, enemy: null, foe: null, deadT: 0, hidden: false,
      cds: { power: rnd(1, 3) }, calm: 0, hurt: 0, lastHp: Infinity, announced: false, lost: 0 };
    const life = health.register({
      kind: 'bandit', typeId: 'bandit:' + sp.type, name: T.name, boss: !!T.boss, noRespawn: true,
      maxHp: T.hp * S.hpMul, getMaxHp: () => types[b.type].hp * S.hpMul, pos: ch.position, body: ch, ownFall: true, maxEssence: 9999,
      get height() { return 1.8 * (ch.model.root.scale.y || 1); }, get radius() { return 0.42 * (ch.model.root.scale.x || 1); },
      getRoot: () => ch.object, active: () => !b.hidden,
      knock(vx, vy, vz) { const r = 1 - (types[b.type].knockResist || 0); ch.velocity.x += vx * r; ch.velocity.z += vz * r; ch.velocity.y = Math.max(ch.velocity.y, vy * r); },
      onDeath() { die(b); },
      onRevive() {
        ch.action = null; ch.object.rotation.x = 0; ch.object.visible = true; ch.model.root.rotation.x = 0;
        ch.position.copy(b.home); ch.velocity.set(0, 0, 0); ch.facing = sp.facing || 0;
      },
    });
    life.netId = b.netId;
    life.attrs = () => types[b.type]; // Força e Resistência (combat/poise.js)
    b.life = life;
    const f = combat.addFighter({ name: T.name, character: ch, life, team: 'bandit', weapon: T.weapon || 'fists' });
    f.netId = b.netId;
    b.fighter = f;
    b.ai = brainSettings({ mode: 'duelo', reaction: T.boss ? 0.16 : 0.26 });
    b.brain = createFighterBrain(f, b.ai, () => b.enemy);
    list.push(b);
    view?.dress(b);
    return b;
  }

  function die(b) {
    b.dead = true; b.deadT = 0; b.enemy = null; b.foe = null;
    b.fighter.interrupt?.();
    const ch = b.character;
    ch.playAction({ dur: 1e9, lockMove: true, pose(m, t) { m.root.rotation.x = -1.5 * THREE.MathUtils.smoothstep(t, 0, 0.5); } });
    // recompensa: quem estava perto e vivo
    const to = [];
    for (const t of targets()) if (t.life.alive && t.character.position.distanceTo(ch.position) <= S.xpRange) to.push(t.id);
    const [m0, m1] = b.T.money || [0, 0];
    emit({ k: 'bd', e: 'die', a: b.netId, n: b.T.name, xp: Math.round(b.T.xp || 0), m: Math.round(rnd(m0, m1)), to, boss: b.T.boss ? 1 : 0 });
  }

  // alvo: quem está perto (ou o que já estava brigando, enquanto não fugir para longe de casa)
  function pickTarget(b) {
    const p = b.character.position;
    let best = null, bd = Infinity;
    for (const t of targets()) {
      if (!t.life.alive) continue;
      const tp = t.character.position;
      if (Math.hypot(tp.x - b.home.x, tp.z - b.home.z) > S.leash) continue;
      const d = tp.distanceTo(p);
      const range = b.foe === t || b.called === t || b.hurt > 0 ? S.leash : S.aggroRange; // apanhou de longe: vai atrás
      if (d > range) continue;
      const q = d * (b.foe === t ? 0.6 : 1);
      if (q < bd) { bd = q; best = t; }
    }
    return best;
  }

  function cast(b, id, tp) {
    const ch = b.character;
    const aim = new THREE.Vector3(tp.x, tp.y + 1.0, tp.z);
    const dir = aim.clone().sub(ch.position).setY(0).normalize();
    ch.facing = Math.atan2(dir.x, dir.z);
    return castPower(b, id, aim.toArray(), dir.toArray());
  }

  function think(b, dt) {
    const ch = b.character, f = b.fighter, L = b.life, T = types[b.type];
    b.T = T;
    if (b.dead) {
      ch.update(dt, NO, ch.facing + Math.PI);
      b.deadT += dt;
      if (b.deadT > 10 && !b.hidden) { b.hidden = true; ch.object.visible = false; } // o corpo some (cinzas no navegador)
      if (b.deadT > (T.boss ? S.bossRespawn : S.respawn)) revive(b);
      return;
    }
    for (const c in b.cds) b.cds[c] = Math.max(0, b.cds[c] - dt);
    L.essence = L.maxEssence;
    // levou dano (mesmo de longe): está em briga, não se recupera e procura quem bateu
    if (L.hp < b.lastHp - 0.01) { b.calm = 0; b.hurt = S.healDelay; }
    b.hurt = Math.max(0, b.hurt - dt);
    f.dmgMul = (T.damage || 0.6) * S.damageMul;
    applySize(ch, T.size || 1);
    ch.runMul = T.speed || 1;
    Object.assign(b.ai, { aggression: T.aggression, comboMax: T.comboMax, dodgeChance: T.dodge, parryChance: T.parry, grabChance: T.grab, escapeChance: T.escape, speed: T.speed || 1 });
    if (f.weapons.id !== (T.weapon || 'fists') && f.state === 'free') f.weapons.set(T.weapon || 'fists');

    const tg = S.enabled ? pickTarget(b) : null;
    if (tg && !b.foe) {
      // começou a briga: chama os parceiros perto
      for (const o of list) if (o !== b && !o.dead && !o.foe && o.character.position.distanceTo(ch.position) < S.callRange) o.called = tg;
      if (T.boss && !b.announced) { b.announced = true; emit({ k: 'bd', e: 'aggro', a: b.netId, to: [tg.id] }); }
    }
    b.foe = tg;
    b.enemy = tg?.fighter || null;
    if (!tg) b.called = null;

    let out;
    if (tg) {
      b.lost = 0; b.calm = 0;
      out = b.brain.update(dt);
      // mini chefe: poderes de longe (ou bem perto, conforme o poder)
      const tp = tg.character.position;
      const d = Math.hypot(tp.x - ch.position.x, tp.z - ch.position.z);
      if (T.powers?.length && b.cds.power <= 0 && f.state === 'free' && ch.grounded && (!ch.action || ch.action.combat) && tg.fighter?.state !== 'hurt') {
        const near = { firepalm: [1.5, 6], lshock: [0, 6], windpalm: [1.5, 7], wprison: [4, 16], cp_aumento_gravitacional: [3, 22], cp_orbita_celestial: [0, 7], cp_campo_astral: [0, 14] };
        const ok = T.powers.filter((id) => { const [a, z] = near[id] || [5, 24]; return d >= a && d <= z; });
        if (ok.length && Math.random() < dt * 2) {
          const id = ok[Math.floor(Math.random() * ok.length)];
          if (cast(b, id, tp)) b.cds.power = (T.powerCd || 5) * rnd(0.8, 1.3);
        }
      }
    } else {
      // sem briga: volta para o lugar dele; só se recupera depois de um tempo em paz
      b.calm += dt;
      f.target = null; ch.faceTarget = null; ch.speedScale = 1;
      const dx = b.home.x - ch.position.x, dz = b.home.z - ch.position.z, dist = Math.hypot(dx, dz);
      if (L.hp < L.maxHp && b.calm >= S.healDelay) health.heal(L, L.maxHp * (T.boss ? S.bossHeal : S.homeHeal) * dt);
      if (dist < 0.8 || f.state !== 'free') {
        ch.faceTarget = b.sp.facing || 0;
        out = { input: NO, camYaw: ch.facing + Math.PI };
        if (dist < 0.8) b.announced = false;
      } else {
        // preso em algum lugar por muito tempo: aparece em casa
        if ((b.lost += dt) > 15 && !ch.heldBy) { b.lost = 0; ch.position.copy(b.home); ch.velocity.set(0, 0, 0); }
        out = { input: { ...NO, forward: 1, run: dist > 6 }, camYaw: Math.atan2(-dx, -dz) };
      }
    }
    b.lastHp = L.hp;
    ch.update(dt, out.input, out.camYaw);
    ch.position.x = THREE.MathUtils.clamp(ch.position.x, -WORLD_HALF, WORLD_HALF);
    ch.position.z = THREE.MathUtils.clamp(ch.position.z, -WORLD_HALF, WORLD_ZMAX);
  }

  function revive(b) {
    b.dead = false; b.hidden = false; b.deadT = 0; b.announced = false; b.cds.power = rnd(1, 3);
    health.revive(b.life);
    b.life.hp = b.life.maxHp;
  }

  function nearestBoss(pos, range = Infinity) {
    let best = null, bd = range;
    for (const b of list) {
      if (!b.T.boss || !b.life.alive || b.hidden) continue;
      const d = Math.hypot(b.character.position.x - pos.x, b.character.position.z - pos.z);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  function remove(b) {
    combat.removeFighter(b.fighter);
    health.unregister(b.life);
    scene.remove(b.character.object);
    const i = colliders.indexOf(b.character.selfCollider);
    if (i >= 0) colliders.splice(i, 1);
  }
  let seq = 0; // ids de rede novos a cada troca (os navegadores refazem os corpos)
  function build(list2) { for (const sp of list2) make(sp, seq++); }
  build(spawns);

  return {
    settings: S, types, list,
    update(dt) {
      tick++;
      const T0 = targets();
      list.forEach((b, i) => {
        // parado e longe de todo mundo (100 m+): pensa 1 a cada 4 quadros, com o tempo somado (ninguém vê a diferença)
        const p = b.character.position;
        b.wait = (b.wait || 0) + dt;
        if (!b.foe && !b.called && !b.dead && !b.life.held && b.character.grounded && (tick + i) % 4 && !T0.some((t) => { const q = t.character.position; return Math.hypot(q.x - p.x, q.z - p.z) < 100; })) return;
        const d = Math.min(0.1, b.wait); b.wait = 0;
        think(b, d);
        if (stepFighter) b.fighter.update(d);
      });
      view?.update(dt, list);
    },
    byNetId: (id) => list.find((b) => b.netId === id) || null,
    nearestBoss,
    setData(json) {
      const d = normalizeBandits(json);
      for (const b of list) remove(b);
      list.length = 0;
      applyBanditTypes(types, d.types);
      build(d.spawns);
    },
    respawnAll() { for (const b of list) { if (b.dead) revive(b); else { b.life.hp = b.life.maxHp; b.character.position.copy(b.home); b.foe = null; b.enemy = null; } } },
  };
}
