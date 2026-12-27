import { PLACES, CHESTS, CHEST_TIERS, TRIALS } from '../world/wilds.js';
import { terrainHeight } from '../terrain.js';
import { addXp } from '../progress.js';
import { addMoney } from '../economy/index.js';
import { trainXp } from '../training/gym.js';

// ---------------------------------------------------------------------------
// Exploração (sem navegador: solo e servidor usam o mesmo): lugares descobertos, baús e corridas de anéis.
//   const ex = createExplore({ players, xpSettings, onProgress, onQuests, emit })
//     players() → [{ id, pos, life, progress, quests }]
//   ex.command(p, { t: 'explore', a: 'chest' | 'trial' | 'quit', id })      ex.update(dt)      ex.leave(id)
// O que a pessoa já fez fica junto das quests dela (quests.done): 'lugar:<id>', 'bau:<id>', 'corrida:<id>' (3 ouro, 2 prata, 1 bronze).
// Avisos (emit): { k: 'explore', t: id, e: 'place' | 'chest' | 'trial' | 'ring' | 'end' | 'lost', id, ... }
// Dados (lugares, baús, corridas, prêmios): src/world/wilds.js. Ajustes gerais: EXPLORE (painel dev → Mundo → Exploração)
// ---------------------------------------------------------------------------
export const EXPLORE = {
  enabled: true,
  xpMul: 1,          // XP de tudo (x)
  moneyMul: 1,       // moedas de tudo (x)
  agiMul: 1,         // treino de Agilidade das corridas (x)
  again: 0.35,       // corrida repetida: fração do prêmio
  ring: 4.2,         // m: distância para o anel contar
  start: 4,          // m: distância da largada para começar
  chestRange: 3.2,   // m: distância para abrir o baú
  giveUp: 3,         // a corrida acaba depois de (x) o tempo de prata
};
export const chestY = (c) => c.y ?? terrainHeight(c.x, c.z);
export const medal = (T, t) => (t <= T.ouro ? 3 : t <= T.prata ? 2 : 1);
const SHARE = [0, 0.5, 0.75, 1];

export function createExplore({ players, xpSettings, onProgress = () => {}, onQuests = () => {}, emit = () => {}, settings: S = EXPLORE }) {
  const runs = new Map(); let acc = 0;
  const pay = (p, { xp = 0, money = 0, agi = 0 }) => {
    const r = { xp: Math.round(xp * S.xpMul), money: Math.round(money * S.moneyMul) };
    if (r.xp) addXp(p.progress, r.xp, xpSettings); if (r.money) addMoney(p.progress, r.money);
    if (agi) { r.agi = trainXp(p.progress, 'agi', agi * S.agiMul); } onProgress(p); return r;
  };
  const dist = (p, x, z) => Math.hypot(p.pos.x - x, p.pos.z - z);
  const quit = (id, e = 'lost') => { const r = runs.get(id); if (!r) return; runs.delete(id); emit({ k: 'explore', t: id, e, id: r.T.id }); };
  return {
    settings: S, runs,
    command(p, c) {
      if (!S.enabled || !p?.life?.alive) return false;
      if (c.a === 'chest') {
        const b = CHESTS.find((q) => q.id === c.id), key = 'bau:' + c.id; if (!b || p.quests.done[key] || dist(p, b.x, b.z) > S.chestRange + 1 || Math.abs(p.pos.y - chestY(b)) > 4) return false;
        const t = CHEST_TIERS[b.tier]; p.quests.done[key] = 1; const r = pay(p, t); onQuests(p); emit({ k: 'explore', t: p.id, e: 'chest', id: b.id, ...r }); return true;
      }
      if (c.a === 'trial') {
        const T = TRIALS.find((q) => q.id === c.id); if (!T || dist(p, T.pts[0][0], T.pts[0][1]) > S.start + 1.5) return false;
        runs.set(p.id, { T, i: 1, time: 0 }); emit({ k: 'explore', t: p.id, e: 'trial', id: T.id }); return true;
      }
      if (c.a === 'quit') { quit(p.id); return true; }
      return false;
    },
    leave(id) { runs.delete(id); },
    update(dt) {
      if (!S.enabled) return; const slow = (acc += dt) > 0.4; if (slow) acc = 0;
      if (!slow && !runs.size) return;
      for (const p of players()) {
        if (!p.quests) continue;
        const r = runs.get(p.id);
        if (r) {
          r.time += dt; const T = r.T, g = T.pts[r.i];
          if (!p.life?.alive || r.time > T.prata * S.giveUp) quit(p.id);
          else if (dist(p, g[0], g[1]) < S.ring && Math.abs(p.pos.y - terrainHeight(g[0], g[1]) - g[2]) < S.ring + 2.5) {
            if (++r.i < T.pts.length) emit({ k: 'explore', t: p.id, e: 'ring', id: T.id, i: r.i });
            else {
              runs.delete(p.id); const m = medal(T, r.time), key = 'corrida:' + T.id, best = p.quests.done[key] | 0, k = m > best ? SHARE[m] - (SHARE[best] || 0) * 0.7 : S.again * SHARE[m];
              p.quests.done[key] = Math.max(best, m); const w = pay(p, { xp: T.xp * k, money: T.money * k, agi: T.agi * Math.max(k, 0.5) }); onQuests(p);
              emit({ k: 'explore', t: p.id, e: 'end', id: T.id, m, s: +r.time.toFixed(1), ...w });
            }
          }
        }
        if (slow && p.life?.alive !== false) for (const L of PLACES) {
          const key = 'lugar:' + L.id; if (p.quests.done[key] || dist(p, L.x, L.z) > L.r || (L.y ? p.pos.y < L.y[0] || p.pos.y > L.y[1] : p.pos.y < -3)) continue;
          p.quests.done[key] = 1; const w = pay(p, { xp: L.xp }); onQuests(p); emit({ k: 'explore', t: p.id, e: 'place', id: L.id, xp: w.xp }); break;
        }
      }
    },
  };
}
