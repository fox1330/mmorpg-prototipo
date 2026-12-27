import { EXPLORE } from './sim.js';
import { PLACES, CHEST_TIERS, TRIALS } from '../world/wilds.js';
// Painel dev → Mundo → Exploração: prêmios de lugares, baús e corridas, e atalhos para testar.
export function buildExplorePanel({ T, expandable }, { goto }) {
  const f = T('world').addFolder('Exploração'); f.close?.(); const row = (g, o, list) => { for (const [k, n, a, b, s] of list) expandable(g.add(o, k, a, b, s).name(n)); };
  f.add(EXPLORE, 'enabled').name('Ligada');
  row(f, EXPLORE, [['xpMul', 'XP (x)', 0, 20, 0.1], ['moneyMul', 'Moedas (x)', 0, 20, 0.1], ['agiMul', 'Agilidade das corridas (x)', 0, 20, 0.1], ['again', 'Prêmio ao repetir corrida', 0, 1, 0.05], ['ring', 'Tamanho do anel (m)', 1, 15, 0.1], ['chestRange', 'Distância do baú (m)', 1, 10, 0.1]]);
  const g = f.addFolder('Ir para...'); g.close?.(); for (const L of PLACES) g.add({ go: () => goto(L) }, 'go').name(L.name);
  const c = f.addFolder('Baús'); c.close?.(); for (const q of Object.values(CHEST_TIERS)) row(c, q, [['xp', q.name + ': XP', 0, 20000, 10], ['money', q.name + ': moedas', 0, 20000, 10]]);
  for (const t of TRIALS) { const h = f.addFolder(t.name); h.close?.(); row(h, t, [['ouro', 'Tempo de ouro (s)', 1, 600, 1], ['prata', 'Tempo de prata (s)', 1, 600, 1], ['xp', 'XP', 0, 20000, 10], ['money', 'Moedas', 0, 20000, 10], ['agi', 'Treino de Agilidade', 0, 500, 1]]); }
}
