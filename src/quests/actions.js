// ---------------------------------------------------------------------------
// Liga o combate às quests: transforma acertos, esquivas e contra-ataques em ações contadas
// pelos objetivos do tipo 'action' (ACTIONS em core.js). Vale no solo e no servidor.
//   bindQuestActions(core, (lutador, acao, vidaDoAlvo) => quests.action(jogador, acao, vida))
// Poder usado ('power') e Power Up ('powerup') vêm de quem lança (main.js no solo, room-sim.js no servidor).
// ---------------------------------------------------------------------------
import { WEAPONS } from '../combat/weapons.js';

export function bindQuestActions(core, cb) {
  core.on('hit', ({ attacker, target, fighter, res, hit, moveId, weaponId }) => {
    if (res === 'parry') { if (fighter) cb(fighter, 'parry', attacker.life); return; }
    if (res !== 'hit' && res !== 'chit' && res !== 'armor') return;
    const kind = WEAPONS[weaponId]?.moves[moveId]?.kind || (hit.heavy ? 'heavy' : 'light');
    if (moveId === 'launcher') { cb(attacker, 'launch', target); return; }
    cb(attacker, kind === 'heavy' ? 'heavy' : 'light', target);
  });
  core.on('dodge', (f) => cb(f, 'dodge', null));
  core.on('evade', (f, att) => cb(f, 'evade', att?.life || null));
  core.on('block', (f, att) => cb(f, 'block', att?.life || null));
  core.on('weapon', (f, id) => { if (id !== 'fists') cb(f, 'weapon', null); });
  core.on('grab', ({ e, attacker, target }) => { if (e === 'take' && attacker) cb(attacker, 'grab', target); });
}
