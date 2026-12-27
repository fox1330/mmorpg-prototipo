import { GYM, createGymJudge, trainXp } from './gym.js';
import { createDuel, DUEL_DEFAULTS } from './duel.js';
import { SPOTS } from '../world/dojo.js';
import { addXp } from '../progress.js';

// ---------------------------------------------------------------------------
// Centro de Treino: junta os aparelhos (gym.js) e a Mestra Kaede (duel.js) e entrega os prêmios.
// Sem navegador: o solo usa com o jogador 'me'; o servidor, com todos da sala.
//   const c = createTrainingCenter({ scene, colliders, health, combat, stepFighter, who, xpSettings, onProgress, emit })
//     who(id) → { fighter, progress } | null
//   c.command(id, { t: 'gym', a: 'start' | 'wave' | 'stop' | 'duel' | 'duelStop', m, n, q })   → true/false
//   c.update(dt)      c.leave(id)
// Avisos (emit): { k: 'gym', e: 'gain', t: id, a: 'res' | 'agi', n, v }   { k: 'gym', e: 'duel', t: id, on, win }
// ---------------------------------------------------------------------------
export const DUEL_SETTINGS = { ...DUEL_DEFAULTS };
export function createTrainingCenter({ scene, colliders, health, combat, stepFighter = false, who, xpSettings, onProgress = () => {}, emit = () => {} }) {
  const judge = createGymJudge();
  const give = (id, { res = 0, agi = 0, xp = 0 }) => {
    const p = who(id); if (!p) return;
    for (const [a, v] of [['res', res], ['agi', agi * GYM.agiMul]]) { const n = trainXp(p.progress, a, v); if (n) emit({ k: 'gym', e: 'gain', t: id, a, n, v: p.progress.attrs[a] }); }
    if (xp) addXp(p.progress, xp, xpSettings);
    onProgress(id);
  };
  const duel = createDuel({ scene, colliders, health, combat, stepFighter, settings: DUEL_SETTINGS, onReward: give,
    onState: (s) => emit({ k: 'gym', e: 'duel', t: s.id, on: s.e === 'start' ? 1 : 0, win: s.win ? 1 : 0 }) });
  return {
    duel, judge,
    command(id, c) {
      const p = who(id); if (!p) return false;
      const pos = p.fighter.character.position;
      switch (c.a) {
        case 'start': {
          if (!p.fighter.life.alive || !judge.start(id, p.progress, pos, String(c.m))) return false;
          const s = SPOTS[c.m], ch = p.fighter.character; ch.position.x = s.x; ch.position.z = s.z; ch.velocity.set(0, 0, 0); ch.facing = s.facing; return true; // sobe no aparelho
        }
        case 'wave': { const r = judge.wave(id, p.progress, pos, c.n | 0, c.q); if (r) give(id, { res: r.train, xp: r.xp }); return !!r; }
        case 'stop': judge.stop(id); return true;
        case 'duel': return duel.start({ id, fighter: p.fighter, agi: p.progress.attrs.agi, res: p.progress.attrs.res });
        case 'duelStop': duel.stop(id); return true;
        default: return false;
      }
    },
    leave(id) { judge.stop(id); duel.stop(id); },
    update: (dt) => duel.update(dt),
  };
}
