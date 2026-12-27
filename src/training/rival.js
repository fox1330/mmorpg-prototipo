import * as THREE from 'three';
import { createDummy } from '../combat/dummy.js';
import { terrainHeight } from '../terrain.js';

// ---------------------------------------------------------------------------
// Adversário de treino: um lutador completo (mesmo corpo e golpes do jogador, IA de combat/ai.js) que
// só luta com quem estiver na hora da luta de uma quest. Fica no objeto do mapa do tipo 'rival'.
// Sem navegador: o servidor roda igual no multiplayer (aparece para todos com o id 'rival').
//
//   const rival = createRival({ scene, colliders, health, combat, settings, opponents })
//   rival.sync(mapa.objects)     sempre que o mapa mudar (sem objeto 'rival' = sem adversário)
//   rival.update(dt)
// opponents() → [{ fighter, stage, wait }]   stage (rivalStage em quests/core.js):
//   0 não luta · 1 treino: não cai, recupera o fôlego · 2 pode ser derrotado
//   wait: s de espera antes de atacar (a pessoa está vendo a cutscene); se ela bater antes, começa
// Nunca mata: com a pessoa quase sem vida, os golpes dele quase não tiram nada.
// ---------------------------------------------------------------------------
export const RIVAL_TYPE = 'rival';
export const RIVAL_ID = 'rival';
export const RIVAL_LOOK = { skinColor: 0xb9825a, clothColor: 0x23395b, pantsColor: 0xd8d2c2 };

export function rivalSettings() {
  return {
    rivalHp: 350, rivalDamage: 0.6, rivalStr: 5, rivalRes: 6, rivalTech: 5, // Força e Resistência (combat/poise.js)
    rivalAggression: 0.4, // quanto ataca (0..1)
    rivalCombo: 2,         // golpes seguidos no máximo (deixa espaço para a pessoa responder)
    rivalRespawn: 5,       // s até levantar depois de derrotado
    rivalDodge: 0.15, rivalParry: 0.1, rivalEscape: 0.12, rivalGrab: 0.06,
    rivalArea: 32,         // m: só luta com quem estiver até essa distância do lugar dele
  };
}

// faixa na testa (enfeite)
export function dressRival(model) {
  const red = new THREE.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.8 });
  const band = (parent, r, h, y) => { if (!parent) return; const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24, 1, true), red); red.side = THREE.DoubleSide; m.position.y = y; m.castShadow = true; parent.add(m); };
  band(model.head, 0.213, 0.05, 0.21);
}

export function createRival({ scene, colliders, health, combat, settings, opponents, stepFighter = false }) {
  let d = null, obj = null, wait = 0, foe = null, lost = 0, down = 0;
  const home = new THREE.Vector3();
  const idle = { forward: 0, right: 0, run: false, jump: false, flyToggle: false, up: 0, down: 0 };

  function place() {
    home.set(obj.x, terrainHeight(obj.x, obj.z), obj.z);
    d.home.copy(home); d.life.name = obj.name;
  }
  function goHome() {
    d.character.position.copy(home); d.character.velocity.set(0, 0, 0); d.character.facing = (obj.ry * Math.PI) / 180;
  }
  function remove() {
    if (!d) return;
    scene.remove(d.character.object); combat.removeFighter(d.fighter); health.unregister(d.life);
    d = null; foe = null;
  }
  // sem luta: volta andando para o lugar dele
  function drive(dt) {
    if (foe && wait <= 0) return null;
    const c = d.character, dx = home.x - c.position.x, dz = home.z - c.position.z, dist = Math.hypot(dx, dz);
    d.fighter.target = null; c.faceTarget = null; c.speedScale = 1;
    if (foe) c.faceTarget = Math.atan2(foe.character.position.x - c.position.x, foe.character.position.z - c.position.z);
    else if (dist < 0.8) { lost = 0; c.faceTarget = (obj.ry * Math.PI) / 180; }
    else {
      if (d.fighter.state === 'free' && !c.heldBy && (lost += dt) > 12) { lost = 0; goHome(); }
      return { input: { ...idle, forward: 1, run: dist > 8 }, camYaw: Math.atan2(-dx, -dz) };
    }
    return { input: idle, camYaw: c.facing + Math.PI };
  }

  return {
    get active() { return !!d; }, get life() { return d?.life || null; }, get fighter() { return d?.fighter || null; },
    get character() { return d?.character || null; }, get foe() { return foe; },
    sync(objects = []) {
      const o = objects.find((x) => x.type === RIVAL_TYPE);
      if (!o) { remove(); obj = null; return; }
      const moved = !obj || obj.x !== o.x || obj.z !== o.z || obj.ry !== o.ry;
      obj = { ...o };
      if (!d) {
        d = createDummy({ scene, colliders, health, combat, position: o, name: o.name, enemy: () => foe, typeId: 'training:rival', look: RIVAL_LOOK, mark: false, team: 'rival', drive });
        d.life.netId = d.fighter.netId = RIVAL_ID;
        dressRival(d.character.model);
      }
      place();
      if (moved) goHome();
    },
    update(dt) {
      if (!d) return;
      // quem está na hora da luta e mais perto
      let best = null, bd = Infinity, stage = 0;
      for (const o of opponents()) {
        if (!o.stage || !o.fighter.life.alive) continue;
        const p = o.fighter.character.position;
        if (Math.hypot(p.x - home.x, p.z - home.z) > settings.rivalArea) continue;
        stage = Math.max(stage, o.stage);
        const q = p.distanceTo(d.character.position) * (o.fighter === foe ? 0.7 : 1); // não fica trocando de alvo
        if (q < bd) { bd = q; best = o; }
      }
      if (!foe && best) wait = best.wait ?? 1.5;
      foe = best?.fighter || null;
      if (foe && wait > 0) { wait -= dt; if (health.clock - d.life.lastHit < 0.2) wait = 0; }
      const S = d.settings, L = d.life, f = foe?.life;
      Object.assign(S, {
        mode: foe ? 'duelo' : 'saco', faceYou: false, hp: settings.rivalHp, str: settings.rivalStr, res: settings.rivalRes, tech: settings.rivalTech, aggression: settings.rivalAggression, comboMax: settings.rivalCombo,
        dodgeChance: settings.rivalDodge, parryChance: settings.rivalParry, escapeChance: settings.rivalEscape, grabChance: settings.rivalGrab,
        immortal: stage !== 2, regenDelay: foe ? 1e9 : 2,
        damage: f && f.hp < f.maxHp * 0.25 ? 0.02 : settings.rivalDamage,
      });
      if (S.immortal && L.alive && L.hp < L.maxHp * 0.3) health.heal(L, L.maxHp * 0.3 - L.hp); // segundo fôlego
      if (L.alive) down = 0; else if ((down += dt) > settings.rivalRespawn) { down = 0; health.revive(L); goHome(); }
      d.update(dt);
      if (stepFighter) d.fighter.update(dt);
      // jogado longe demais: volta para a arena
      if (Math.hypot(d.character.position.x - home.x, d.character.position.z - home.z) > settings.rivalArea + 15 && d.fighter.state === 'free' && !d.character.heldBy) goHome();
    },
  };
}
