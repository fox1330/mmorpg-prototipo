import * as THREE from 'three';
import { createDummy } from '../combat/dummy.js';
import { hairGeo, hairMaterial } from '../look/body.js';
import { bindQuestActions } from '../quests/actions.js';
import { DUEL, DOJO_F } from '../world/dojo.js';

// ---------------------------------------------------------------------------
// Sala de Combate (Centro de Treino): a Mestra Kaede, no meio da sala, luta com quem pedir.
// Lutar com ela treina Agilidade (e um pouco de Resistência). Ela fica mais forte junto com a pessoa.
// Sem navegador: o servidor roda igual (ela aparece para todos com o id 'kaede').
//
//   const duel = createDuel({ scene, colliders, health, combat, stepFighter, onReward, onState })
//   duel.start({ id, fighter, agi, res })  → true se começou     duel.stop(id)     duel.update(dt)
//   onReward(id, { agi, res, xp, win })     acertos, desvios e o fim da luta
//   onState({ e: 'start' | 'end', id, win })
// Ninguém morre: com a pessoa quase sem vida a luta acaba.
// ---------------------------------------------------------------------------
export const DUEL_ID = 'kaede', DUEL_NAME = 'Mestra Kaede';
export const DUEL_LOOK = { skinColor: 0xe6b48c, clothColor: 0x15161c, pantsColor: 0x1d1e26 };
export const DUEL_DEFAULTS = {
  enabled: true,
  hp: 260, hpPer: 16,            // vida e quanto cresce por ponto de Agilidade da pessoa
  damage: 0.4, damagePer: 0.011, // dano (x)
  dodge: 0.2, dodgeMax: 0.62,    // esquiva dela: começo e teto
  parry: 0.08, parryMax: 0.3,
  aggression: 0.5, combo: 2,
  speed: 1.05, speedMax: 1.55,
  loseAt: 0.12,                  // fração da vida em que a pessoa perde a luta
  respawn: 4,                    // s até ela levantar
  hitAgi: 1.2, heavyAgi: 2, evadeAgi: 5, parryAgi: 7, // treino de Agilidade por acerto / desvio / contra-ataque
  blockRes: 1.4,                 // treino de Resistência por golpe defendido
  winAgi: 55, winAgiPer: 4, winRes: 16, winResPer: 0.9, winXp: 45, winXpPer: 5, // vitória (e a mais por ponto de Agilidade)
  loseShare: 0.35,               // parte do prêmio ao perder, conforme a vida que tirou dela
};
export const nearDuel = (p, r = 3.4) => Math.hypot(p.x - DUEL.x, p.z - DUEL.z) < r && Math.abs(p.y - 0.5 - DOJO_F) < 2.5;
export const inDuelRoom = (p, m = 0) => p.x > DUEL.x0 - m && p.x < DUEL.x1 + m && p.z > DUEL.z0 - m && p.z < DUEL.z1 + m && p.y < 0;

// rabo de cavalo, faixa roxa na cintura e nos punhos
export function dressDuel(model) {
  if (!model?.head) return;
  const cloth = new THREE.MeshStandardMaterial({ color: 0x6a3fa8, roughness: 0.8, side: THREE.DoubleSide });
  const g = hairGeo('rabo'); if (g) { const h = new THREE.Mesh(g, hairMaterial(0x1a1420)); h.castShadow = true; model.head.add(h); }
  const band = (parent, r, h, y) => { if (!parent) return; const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20, 1, true), cloth); m.position.y = y; m.castShadow = true; parent.add(m); };
  band(model.torso, 0.172, 0.1, 0.03); band(model.elbowL, 0.052, 0.09, -0.2); band(model.elbowR, 0.052, 0.09, -0.2);
}

export function createDuel({ scene, colliders, health, combat, stepFighter = false, settings = { ...DUEL_DEFAULTS }, onReward = () => {}, onState = () => {} }) {
  const G = settings, home = { x: DUEL.x, y: 0.5 + DOJO_F, z: DUEL.z };
  let foe = null, wait = 0, dealt = 0, down = 0, over = 0;
  const idle = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };
  const d = createDummy({ scene, colliders, health, combat, position: home, name: DUEL_NAME, enemy: () => foe?.fighter || null, typeId: 'training:kaede', look: DUEL_LOOK, mark: false, team: 'rival', drive });
  d.life.netId = d.fighter.netId = DUEL_ID; dressDuel(d.character.model);
  const goHome = () => { d.character.position.set(home.x, home.y, home.z); d.character.velocity.set(0, 0, 0); d.character.facing = DUEL.facing; };
  goHome();

  function drive() {
    if (foe && wait <= 0) return null;
    const c = d.character, dx = home.x - c.position.x, dz = home.z - c.position.z; d.fighter.target = null; c.speedScale = 1; c.faceTarget = null;
    if (foe) c.faceTarget = Math.atan2(foe.fighter.character.position.x - c.position.x, foe.fighter.character.position.z - c.position.z);
    else if (Math.hypot(dx, dz) > 0.6) return { input: { ...idle, forward: 1 }, camYaw: Math.atan2(-dx, -dz) };
    else c.faceTarget = DUEL.facing;
    return { input: idle, camYaw: c.facing + Math.PI };
  }
  function end(win) {
    if (!foe) return;
    const f = foe, share = win ? 1 : G.loseShare * Math.min(1, dealt); foe = null; over = 1.5;
    if (share > 0.02) onReward(f.id, { agi: (G.winAgi + f.agi * G.winAgiPer) * share, res: (G.winRes + f.agi * G.winResPer) * share, xp: Math.round((G.winXp + f.agi * G.winXpPer) * share), win, end: true });
    onState({ e: 'end', id: f.id, win });
  }
  const mine = (f) => foe && f === foe.fighter;
  bindQuestActions(combat, (f, kind, life) => {
    if (!mine(f) || (life && life !== d.life)) return;
    const p = { light: G.hitAgi, heavy: G.heavyAgi, evade: G.evadeAgi, parry: G.parryAgi, launch: G.heavyAgi, grab: G.heavyAgi }[kind];
    if (p) onReward(f === foe.fighter ? foe.id : '', { agi: p, res: 0, xp: 0 });
    else if (kind === 'block') onReward(foe.id, { agi: 0, res: G.blockRes, xp: 0 });
  });

  return {
    settings: G, character: d.character, fighter: d.fighter, life: d.life,
    get foe() { return foe?.id ?? null; }, get busy() { return !!foe || over > 0 || !d.life.alive; },
    start(p) {
      if (!G.enabled || foe || over > 0 || !d.life.alive || !p.fighter.life.alive || !nearDuel(p.fighter.character.position, 5)) return false;
      foe = p; wait = 1.6; dealt = 0; const L = Math.max(0, p.agi | 0), S = d.settings, up = (a, b, k) => Math.min(b, a + (b - a) * (1 - Math.exp(-L * k)));
      Object.assign(S, { mode: 'duelo', faceYou: false, hp: Math.round(G.hp + G.hpPer * L), damage: G.damage + G.damagePer * L, dodgeChance: up(G.dodge, G.dodgeMax, 0.03), parryChance: up(G.parry, G.parryMax, 0.025),
        aggression: up(G.aggression, 0.85, 0.02), comboMax: Math.min(5, G.combo + Math.floor(L / 12)), speed: up(G.speed, G.speedMax, 0.02), grabChance: 0.05, escapeChance: up(0.15, 0.5, 0.02), str: L * 0.6, res: L * 0.8, tech: 0, immortal: false, regenDelay: 1e9, weapon: 'fists' });
      health.applyMax?.(); d.life.maxHp = S.hp; d.life.hp = S.hp;
      onState({ e: 'start', id: p.id }); return true;
    },
    stop(id) { if (foe && foe.id === id) end(false); },
    update(dt) {
      const L = d.life; over = Math.max(0, over - dt);
      if (foe) {
        const f = foe.fighter;
        if (wait > 0) wait -= dt;
        dealt = 1 - L.hp / Math.max(1, L.maxHp);
        d.character.runMul = d.settings.speed;
        const base = G.damage + G.damagePer * foe.agi; d.settings.damage = f.life.hp < f.life.maxHp * 0.25 ? base * 0.3 : base;
        if (!L.alive) end(true);
        else if (!f.life.alive || f.life.hp <= f.life.maxHp * G.loseAt || !inDuelRoom(f.character.position, 1.5)) end(false);
      } else if (L.alive) { Object.assign(d.settings, { mode: 'saco', faceYou: false, immortal: true, regenDelay: 0.5 }); d.character.runMul = 1; }
      if (L.alive) down = 0; else if ((down += dt) > G.respawn) { down = 0; health.revive(L); goHome(); }
      d.update(dt);
      if (stepFighter) d.fighter.update(dt);
      const c = d.character;
      if (!c.heldBy && !inDuelRoom(c.position, 0.5)) goHome(); // nunca sai da sala
    },
  };
}
