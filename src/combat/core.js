import { createFighter } from './fighter.js';
import { createWeaponHolder, WEAPONS, comboList } from './weapons.js';
import { createProceduralAnimator } from './anim/animator.js';

// ---------------------------------------------------------------------------
// Núcleo do combate: lutadores, acertos e regras. NÃO desenha nada, então roda igual
// no navegador e no servidor (multiplayer). Os efeitos ficam em view.js e as teclas em controls.js.
//
//   const core = createCombatCore({ health, authority })
//     authority: true  = este lado decide acertos e dano (solo, ou o servidor)
//                false = só prevê animações/movimento; acertos vêm do servidor
//   core.addFighter({ name, character, life, team, weapon })
//   core.on('hit' | 'slam' | 'move' | 'dodge' | 'evade' | 'weapon' | 'clashWin', fn)
//   core.update(dt)
// ---------------------------------------------------------------------------

export function combatSettings() {
  return {
    enabled: true,
    damage: 1,           // dano dos golpes (x)
    knock: 1,            // empurrão (x)
    stun: 1,             // tempo apanhando (x)
    range: 1,            // alcance dos golpes (x)
    speed: 1,            // duração dos golpes (x; maior = mais lento)
    lunge: 1,            // avanço dos golpes (x)
    softAim: 3.5,        // mira automática no inimigo mais perto na frente (m)
    dashSpeed: 6.5,      // correndo acima disso o ataque leve vira o golpe de corrida
    // parada de impacto (o jogo congela um instante no acerto; só no modo solo)
    hitstop: 0.06,
    hitstopHeavy: 0.11,
    hitstopScale: 0.05,
    shake: 1,            // tremor no acerto (x)
    // esquiva
    dodgeDist: 4.2,
    dodgeTime: 0.42,
    iframes: 0.6,
    dodgeCooldown: 0.15,
    dodgeCancelAll: false,
    airAttack: true,     // golpear voando
    // choque (troca de socos)
    clash: true,
    clashStun: 0.35,
    clashWindow: 0.1,
    clashPush: 6,
    // postura de luta
    stanceTime: 4,
    streakTime: 1.6,
    requirePointerLock: false,
  };
}

export function createCombatCore({ health, authority = true, settings = combatSettings() }) {
  const fighters = [];
  const byLife = new Map();
  const listeners = {};
  const events = { emit(name, ...a) { for (const f of listeners[name] || []) f(...a); } };
  const on = (name, fn) => (listeners[name] ||= []).push(fn);

  const world = {
    settings, health, events, authority,
    targets(self) {
      const out = [];
      for (const e of health.entities) {
        if (e === self.life || !e.alive || !e.active()) continue;
        out.push({ life: e, fighter: byLife.get(e) || null });
      }
      return out;
    },
  };

  function addFighter({ name, character, life, team = 'neutral', weapon = 'fists', owned = ['fists', 'sword'] }) {
    const animator = createProceduralAnimator(character);
    const weapons = createWeaponHolder(character.model, { start: weapon, owned });
    const f = createFighter({ name, character, life, animator, weapons, world, team });
    fighters.push(f);
    byLife.set(life, f);
    events.emit('added', f);
    return f;
  }
  function removeFighter(f) {
    const i = fighters.indexOf(f);
    if (i >= 0) fighters.splice(i, 1);
    byLife.delete(f.life);
    events.emit('removed', f);
  }

  // corpo vira para o alvo travado (anda de lado)
  function faceLocked(f) {
    const ch = f.character, t = f.target;
    if (t && (!t.alive || !t.active())) f.target = null;
    ch.faceTarget = f.target && !ch.flying ? Math.atan2(f.target.pos.x - ch.position.x, f.target.pos.z - ch.position.z) : null;
  }

  return {
    settings, world, fighters, byLife, events, on, WEAPONS, comboList,
    addFighter, removeFighter, faceLocked,
    fighterOf: (life) => byLife.get(life) || null,
    update(dt) { for (const f of fighters) f.update(dt); },
  };
}
